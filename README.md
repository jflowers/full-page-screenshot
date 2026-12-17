# Full Page Screenshot

A Chrome extension that captures a whole web page as one PNG: right-click
anywhere and choose **Capture full page screenshot**, or click the
extension's toolbar icon. Each screenshot is:

- **saved** straight into a folder you pick once (no download dialog), and
- **copied to the clipboard**, ready to paste.

It works on pages that scroll inside an inner panel rather than the whole
window (app-style layouts such as GitHub's new pull request view), where
DevTools' own "Capture full size screenshot" tends to repeat the first
screen.

## Install

1. Open `chrome://extensions` and turn on **Developer mode**.
2. Click **Load unpacked** and select this folder.
3. Take a screenshot. The first time, the extension's settings page opens:
   click **Choose folder…**, pick the folder (e.g. `Documents/chrome-screenshots`),
   and when Chrome asks, choose **Allow on every visit**. That first
   screenshot is saved as soon as the folder is chosen.

After changing the code, click the reload button on the extension's card in
`chrome://extensions`.

## Using it

- **Right-click → Capture full page screenshot**, or click the toolbar icon.
- Files are named `<host>_<UTC timestamp>.png`, e.g.
  `github.com_2026-12-14T15-38-04-932Z.png`.
- To change the folder later, open the extension's **Options** from
  `chrome://extensions` (or right-click the toolbar icon → Options).

The toolbar icon's badge shows what happened; hover over it for details:

| Badge | Meaning |
|-------|---------|
| `…`   | Capturing |
| none  | Saved and copied |
| `DIR` | No folder chosen yet, or Chrome needs permission again. The settings page opens; the screenshot waits and is saved once you choose or allow the folder. |
| `!`   | Saved, but could not be copied to the clipboard (usually because another window took focus). |
| `ERR` | Capture failed; the tooltip has the reason. |

## How it works

1. **Find what scrolls.** A script injected into the page uses the page
   itself if it scrolls; otherwise the largest visible inner scroll panel.
2. **Scroll and stitch.** It captures the first screen as-is (headers,
   sidebars and all), then scrolls the panel one screen at a time and copies
   just the scrolling area of each capture into place on an
   `OffscreenCanvas`. After the first screen it hides fixed and sticky
   elements so headers don't repeat, and it hides scrollbars throughout.
   Scroll position and styles are restored afterwards, even on failure.
3. **Sharp on any screen.** On a screen below 2× (a non-Retina monitor) the
   extension attaches the DevTools protocol, overrides the device scale
   factor to 2 (same layout, twice the pixels) and takes each slice with
   `Page.captureScreenshot`. On a Retina screen it uses
   `chrome.tabs.captureVisibleTab` directly.
4. **Save and copy.** The PNG is handed to the page, which writes it to the
   clipboard with `navigator.clipboard.write`, then written into the chosen
   folder through the File System Access API. The folder handle and any
   waiting screenshots are kept in IndexedDB.

## Files

| File | Purpose |
|------|---------|
| `manifest.json` | Manifest V3: permissions, context menu, options page |
| `background.js` | Service worker: context menu, capture loop, stitching, saving, and the functions injected into the page |
| `storage.js`    | IndexedDB helpers for the folder handle and waiting screenshots; writing files |
| `options.html`, `options.js` | Settings page for choosing the folder and granting access |
| `icons/` | Extension icons (PNG); sources and `render.sh` in `icons/src/` regenerate them with headless Chrome |
| `store/` | Chrome Web Store listing text (`listing.md`), images, and `build.sh` to make the upload zip |
| `PRIVACY.md` | Privacy policy (linked from the store listing) |

## Permissions

| Permission | Why |
|------------|-----|
| `contextMenus` | The right-click menu item |
| `activeTab` | Capture the tab you invoked it on |
| `scripting` | Run the scroll/measure/restore scripts in the page |
| `clipboardWrite` | Copy the screenshot to the clipboard |
| `debugger` | 2× rendering on non-Retina screens |

No host permissions; nothing leaves your machine.

## Limitations

- On a non-Retina screen Chrome shows its "started debugging this browser"
  bar during capture. If DevTools is open on the tab, attaching fails and
  the capture falls back to screen resolution.
- Can't capture `chrome://` pages, the Chrome Web Store, or other
  extensions' pages.
- When only an inner panel scrolls, areas beside it (such as a sidebar) only
  appear for the first screen's height.
- Content that animates or loads late while scrolling can leave a visible
  seam.
- Keep the tab in front until the `…` badge clears; switching tabs stops
  the capture. On a Retina screen Chrome allows about two captures per
  second, so long pages take a few seconds.
- Very tall pages (beyond roughly 16,000 CSS px at 2×) are scaled down to
  stay within Chrome's canvas size limits.

## License

Apache License 2.0. See [LICENSE](LICENSE).
