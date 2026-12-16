// Full-page screenshot by scroll-and-stitch.
//
// 1. A script injected into the page finds what actually scrolls: the page
//    itself, or (in app-style layouts like GitHub's new PR view) the largest
//    inner scroll panel.
// 2. We capture the visible tab, scroll that element one screen, capture
//    again, and so on. Fixed/sticky elements are hidden after the first
//    screen so headers don't repeat.
// 3. Each slice is drawn onto an OffscreenCanvas at its scroll offset, and
//    the result is saved as a PNG. The page's scroll position and styles are
//    restored afterwards.
// 4. The PNG is written straight into a folder the user picked once on the
//    options page (File System Access API), not through Chrome's downloads.

import { getFolder, hasAccess, writeFile, addPending } from "./storage.js";

const MENU_ID = "capture-full-page-screenshot";
const CAPTURE_INTERVAL_MS = 550; // captureVisibleTab allows ~2 calls/second
const SETTLE_MS = 200; // time for lazy content / repaint after each scroll
const MAX_STEPS = 300;
const TARGET_SCALE = 2; // render at least 2 image pixels per CSS pixel
const HIRES_SETTLE_MS = 600;
const MAX_CANVAS_SIDE = 32000; // Chrome's canvas limits (px)
const MAX_CANVAS_AREA = 250_000_000;

chrome.runtime.onInstalled.addListener(() => {
  chrome.contextMenus.create({
    id: MENU_ID,
    title: "Capture full page screenshot",
    contexts: ["all"],
  });
});

chrome.contextMenus.onClicked.addListener((info, tab) => {
  if (info.menuItemId === MENU_ID && tab?.id) run(tab);
});
chrome.action.onClicked.addListener((tab) => run(tab));

const busy = new Set();

async function run(tab) {
  if (busy.has(tab.id)) return;
  busy.add(tab.id);
  setBadge(tab.id, "…", "#666", "Capturing…");
  try {
    const blob = await captureFullPage(tab);
    // Copy first, while the page still has focus (saving may open a tab).
    const copyError = await copyToClipboard(tab.id, blob);
    if (copyError) console.warn("Could not copy screenshot to clipboard:", copyError);
    const copyNote = copyError ? ` (not copied to clipboard: ${copyError})` : "";

    if (await save(buildFilename(tab.url), blob)) {
      if (copyError) setBadge(tab.id, "!", "#e65100", `Saved${copyNote}`);
      else setBadge(tab.id, "", "#666", "Capture full page screenshot");
    } else {
      setBadge(tab.id, "DIR", "#e65100", `Choose a folder to save screenshots in${copyNote}`);
    }
  } catch (err) {
    console.error("Full page screenshot failed:", err);
    setBadge(tab.id, "ERR", "#c62828", `Screenshot failed: ${err?.message || err}`);
  } finally {
    busy.delete(tab.id);
  }
}

function setBadge(tabId, text, color, title) {
  chrome.action.setBadgeText({ tabId, text }).catch(() => {});
  chrome.action.setBadgeBackgroundColor({ tabId, color }).catch(() => {});
  chrome.action.setTitle({ tabId, title }).catch(() => {});
}

// ---------------------------------------------------------------------------
// Capture loop (service worker)

async function captureFullPage(tab) {
  const tabId = tab.id;
  const capturer = await makeCapturer(tab);
  const grab = capturer.grab;

  let info;
  try {
    info = await inPage(tabId, pagePrepare);
    if (!info) throw new Error("Could not run in this page");
  } catch (err) {
    await capturer.close();
    throw err;
  }

  try {
    const { vw, vh, rect, clientH, isRoot } = info;

    let pos = await inPage(tabId, pageScrollTo, 0, SETTLE_MS);
    const first = await grab();
    const ratio = first.width / vw; // device pixels per CSS pixel, incl. zoom

    // For the whole-page case, crop off the page scrollbar on the right.
    const outW = isRoot ? rect.w : vw;
    const sheet = new Sheet(outW, vh + (pos.scrollHeight - clientH), ratio);

    // First screen: everything above the bottom of the scroll area, as-is
    // (headers, sidebars, the first screen of content).
    const rectBottom = rect.y + rect.h;
    sheet.draw(first, ratio, 0, 0, outW, rectBottom, 0, 0);

    let t = pos.top;
    for (let step = 0; step < MAX_STEPS; step++) {
      const maxScroll = pos.scrollHeight - clientH;
      if (t >= maxScroll - 1) break;
      if (step === 0) await inPage(tabId, pageHideFloating);

      pos = await inPage(tabId, pageScrollTo, t + rect.h, SETTLE_MS);
      if (pos.top <= t) break; // could not scroll any further
      t = pos.top;

      const bmp = await grab();
      sheet.ensureHeight(vh + Math.max(t, pos.scrollHeight - clientH));
      // Viewport row y at scroll offset t lands at output row y + t.
      sheet.draw(bmp, ratio, rect.x, rect.y, rect.w, rect.h, rect.x, rect.y + t);
      bmp.close();
    }

    // Anything below the scroll area (e.g. a footer bar) goes at the very end.
    if (rectBottom < vh) {
      sheet.ensureHeight(vh + t);
      sheet.draw(first, ratio, 0, rectBottom, outW, vh - rectBottom, 0, rectBottom + t);
    }
    first.close();

    return await sheet.toBlob(vh + t);
  } finally {
    await inPage(tabId, pageRestore).catch(() => {});
    await capturer.close();
  }
}

// How screen slices are taken.
//
// On a screen below TARGET_SCALE (e.g. a 1x monitor), the visible tab only
// has 1 pixel per CSS pixel, which looks soft. There we attach the DevTools
// protocol and override the device scale factor, so Chrome renders the page
// at 2x without changing its layout, and take each slice with
// Page.captureScreenshot. Chrome shows its "started debugging this browser"
// bar while attached. On a Retina screen, or if attaching fails (e.g. DevTools
// is open on the tab), we use captureVisibleTab at the screen's resolution.
async function makeCapturer(tab) {
  const [{ result: dpr }] = await chrome.scripting.executeScript({
    target: { tabId: tab.id },
    func: () => window.devicePixelRatio,
  });

  if (dpr < TARGET_SCALE) {
    const target = { tabId: tab.id };
    try {
      await chrome.debugger.attach(target, "1.3");
      try {
        await chrome.debugger.sendCommand(target, "Emulation.setDeviceMetricsOverride", {
          width: 0, // 0 = keep the real viewport size
          height: 0,
          deviceScaleFactor: TARGET_SCALE,
          mobile: false,
        });
      } catch (err) {
        await chrome.debugger.detach(target).catch(() => {});
        throw err;
      }
      // Let the debugging bar settle (it resizes the viewport) and hi-res
      // images load before measuring the page.
      await sleep(HIRES_SETTLE_MS);
      return {
        grab: async () => {
          await ensureActive(tab.id, tab.windowId);
          const { data } = await chrome.debugger.sendCommand(target, "Page.captureScreenshot", {
            format: "png",
            fromSurface: true,
          });
          return createImageBitmap(await (await fetch(`data:image/png;base64,${data}`)).blob());
        },
        close: async () => {
          await chrome.debugger.sendCommand(target, "Emulation.clearDeviceMetricsOverride").catch(() => {});
          await chrome.debugger.detach(target).catch(() => {});
        },
      };
    } catch (err) {
      console.warn("High-resolution capture unavailable, using screen resolution:", err);
    }
  }

  return { grab: () => grabVisible(tab.id, tab.windowId), close: async () => {} };
}

async function ensureActive(tabId, windowId) {
  const [active] = await chrome.tabs.query({ active: true, windowId });
  if (active?.id !== tabId) throw new Error("Tab was switched during capture");
}

let lastCapture = 0;

async function grabVisible(tabId, windowId) {
  await ensureActive(tabId, windowId);

  for (let attempt = 0; ; attempt++) {
    const wait = lastCapture + CAPTURE_INTERVAL_MS - Date.now();
    if (wait > 0) await sleep(wait);
    try {
      const url = await chrome.tabs.captureVisibleTab(windowId, { format: "png" });
      lastCapture = Date.now();
      return await createImageBitmap(await (await fetch(url)).blob());
    } catch (err) {
      lastCapture = Date.now();
      if (attempt >= 3 || !/MAX_CAPTURE_VISIBLE_TAB_CALLS_PER_SECOND/.test(err?.message)) throw err;
    }
  }
}

// Output canvas, in CSS pixels scaled by `s`. Grows as lazy-loaded pages get
// longer, and scales itself down if it would exceed Chrome's canvas limits.
class Sheet {
  constructor(wCss, hCss, ratio) {
    this.wCss = wCss;
    this.s = ratio;
    this.canvas = null;
    this.ensureHeight(hCss);
  }

  fitScale(hCss) {
    return Math.min(
      this.s,
      MAX_CANVAS_SIDE / this.wCss,
      MAX_CANVAS_SIDE / hCss,
      Math.sqrt(MAX_CANVAS_AREA / (this.wCss * hCss)),
    );
  }

  ensureHeight(hCss) {
    if (this.canvas && hCss * this.s <= this.canvas.height) return;
    const target = this.canvas ? hCss * 1.25 : hCss; // slack for further growth
    const s = this.fitScale(target);
    const next = new OffscreenCanvas(Math.ceil(this.wCss * s), Math.ceil(target * s));
    const ctx = next.getContext("2d");
    ctx.fillStyle = "#fff";
    ctx.fillRect(0, 0, next.width, next.height);
    if (this.canvas) {
      ctx.drawImage(this.canvas, 0, 0, this.canvas.width * (s / this.s), this.canvas.height * (s / this.s));
    }
    this.canvas = next;
    this.ctx = ctx;
    this.s = s;
  }

  // Copy a CSS-pixel region of a captured bitmap to a CSS-pixel position.
  draw(bmp, ratio, sx, sy, sw, sh, dx, dy) {
    if (sw <= 0 || sh <= 0) return;
    const s = this.s;
    this.ctx.drawImage(bmp, sx * ratio, sy * ratio, sw * ratio, sh * ratio, dx * s, dy * s, sw * s, sh * s);
  }

  async toBlob(hCss) {
    const h = Math.min(this.canvas.height, Math.ceil(hCss * this.s));
    const out = new OffscreenCanvas(this.canvas.width, h);
    out.getContext("2d").drawImage(this.canvas, 0, 0);
    return out.convertToBlob({ type: "image/png" });
  }
}

async function inPage(tabId, func, ...args) {
  const [res] = await chrome.scripting.executeScript({ target: { tabId }, func, args });
  return res?.result;
}

function sleep(ms) {
  return new Promise((r) => setTimeout(r, ms));
}

// The service worker has no clipboard, so the image is handed to a script in
// the (focused) page, which writes it with the async Clipboard API. Returns
// an error message, or null on success.
async function copyToClipboard(tabId, blob) {
  try {
    const b64 = toBase64(await blob.arrayBuffer());
    const result = await inPage(tabId, pageCopyImage, b64);
    return result === true ? null : String(result);
  } catch (err) {
    return err?.message || String(err);
  }
}

function toBase64(buffer) {
  const bytes = new Uint8Array(buffer);
  let bin = "";
  for (let i = 0; i < bytes.length; i += 0x8000) {
    bin += String.fromCharCode.apply(null, bytes.subarray(i, i + 0x8000));
  }
  return btoa(bin);
}

// Write into the chosen folder. If no folder is chosen yet, or Chrome needs
// the user to grant access again, keep the screenshot and open the options
// page, which saves it once the user picks or allows the folder.
async function save(name, blob) {
  const dir = await getFolder();
  if (await hasAccess(dir)) {
    await writeFile(dir, name, blob);
    return true;
  }
  await addPending(name, blob);
  await chrome.runtime.openOptionsPage();
  return false;
}

function buildFilename(pageUrl) {
  let host = "page";
  try {
    host = new URL(pageUrl).hostname.replace(/[^a-z0-9.-]/gi, "_") || host;
  } catch {}
  const stamp = new Date().toISOString().replace(/[:.]/g, "-");
  return `${host}_${stamp}.png`;
}

// ---------------------------------------------------------------------------
// Functions injected into the page. Each must be self-contained; state is
// kept on window.__fps in the extension's isolated world between calls.

function pagePrepare() {
  // Hide scrollbars for the duration so they don't show up in every slice.
  // Done first, because removing a classic scrollbar changes element widths.
  const styleEl = document.createElement("style");
  styleEl.textContent = "*{scrollbar-width:none!important}*::-webkit-scrollbar{display:none!important}";
  document.documentElement.appendChild(styleEl);

  const vw = window.innerWidth;
  const vh = window.innerHeight;
  const root = document.scrollingElement || document.documentElement;

  // Prefer the page itself if it scrolls meaningfully; otherwise look for the
  // largest visible inner scroll panel.
  let el = null;
  if (root.scrollHeight - root.clientHeight <= 100) {
    let best = 0;
    for (const c of document.querySelectorAll("*")) {
      if (c.scrollHeight <= c.clientHeight + 1 || c.clientHeight < 50) continue;
      const oy = getComputedStyle(c).overflowY;
      if (oy !== "auto" && oy !== "scroll" && oy !== "overlay") continue;
      const r = c.getBoundingClientRect();
      const w = Math.min(r.right, vw) - Math.max(r.left, 0);
      const h = Math.min(r.bottom, vh) - Math.max(r.top, 0);
      if (w > 0 && h > 0 && w * h > best) {
        best = w * h;
        el = c;
      }
    }
    if (el && best < vw * vh * 0.25) el = null;
  }

  const isRoot = !el;
  const scroller = el || root;
  let rect;
  if (isRoot) {
    rect = { x: 0, y: 0, w: document.documentElement.clientWidth, h: document.documentElement.clientHeight };
  } else {
    const r = el.getBoundingClientRect();
    const x0 = Math.max(r.left + el.clientLeft, 0);
    const y0 = Math.max(r.top + el.clientTop, 0);
    const x1 = Math.min(r.left + el.clientLeft + el.clientWidth, vw);
    const y1 = Math.min(r.top + el.clientTop + el.clientHeight, vh);
    rect = { x: x0, y: y0, w: x1 - x0, h: y1 - y0 };
  }

  const saved = {
    top: isRoot ? window.scrollY : el.scrollTop,
    left: isRoot ? window.scrollX : el.scrollLeft,
    styles: [],
  };
  const setStyle = (node, prop, value) => {
    saved.styles.push([node, prop, node.style.getPropertyValue(prop), node.style.getPropertyPriority(prop)]);
    node.style.setProperty(prop, value, "important");
  };
  setStyle(document.documentElement, "scroll-behavior", "auto");
  if (el) setStyle(el, "scroll-behavior", "auto");

  window.__fps = { scroller, isRoot, saved, setStyle, styleEl };
  return { vw, vh, rect, isRoot, clientH: isRoot ? root.clientHeight : el.clientHeight };
}

async function pageScrollTo(y, settleMs) {
  const s = window.__fps;
  if (s.isRoot) window.scrollTo(s.saved.left, y);
  else s.scroller.scrollTop = y;
  await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
  await new Promise((r) => setTimeout(r, settleMs));
  return {
    top: s.isRoot ? window.scrollY : s.scroller.scrollTop,
    scrollHeight: s.scroller.scrollHeight,
  };
}

function pageHideFloating() {
  const s = window.__fps;
  for (const n of document.querySelectorAll("*")) {
    if (n === s.scroller || n.contains(s.scroller)) continue;
    const p = getComputedStyle(n).position;
    if (p === "fixed" || p === "sticky") s.setStyle(n, "visibility", "hidden");
  }
}

// Decode by hand rather than fetch(data:...), which page CSPs can block.
async function pageCopyImage(b64) {
  try {
    const bin = atob(b64);
    const bytes = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
    const blob = new Blob([bytes], { type: "image/png" });
    await navigator.clipboard.write([new ClipboardItem({ "image/png": blob })]);
    return true;
  } catch (err) {
    return err?.message || String(err);
  }
}

function pageRestore() {
  const s = window.__fps;
  if (!s) return;
  if (s.isRoot) window.scrollTo(s.saved.left, s.saved.top);
  else {
    s.scroller.scrollTop = s.saved.top;
    s.scroller.scrollLeft = s.saved.left;
  }
  for (const [node, prop, value, priority] of s.saved.styles.reverse()) {
    if (value) node.style.setProperty(prop, value, priority);
    else node.style.removeProperty(prop);
  }
  s.styleEl.remove();
  delete window.__fps;
}
