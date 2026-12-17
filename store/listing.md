# Chrome Web Store listing

Copy these into the Chrome Web Store Developer Dashboard
(https://chrome.google.com/webstore/devconsole) when publishing.

## Package

Upload `store/dist/full-page-screenshot-<version>.zip`, built with
`store/build.sh` (manifest at the zip root; icon sources, docs and store
assets left out).

## Store listing tab

**Name** (from the manifest): Full Page Screenshot (Context Menu)

**Summary** (from the manifest description, max 132 chars):
Right-click any page to capture a full-page screenshot by scrolling and stitching, saved straight into a folder you choose and copied to the clipboard.

**Category:** Tools

**Language:** English

**Description:**

```
Capture an entire web page as one sharp PNG with a right-click.

• Right-click anywhere and choose "Capture full page screenshot", or click the toolbar icon.
• Works on modern web apps that scroll inside a panel instead of the whole window, where many full-page tools just repeat the first screen.
• Sticky headers, floating bars and scrollbars appear once, not on every slice. The page is put back exactly as it was afterwards.
• Sharp on any monitor: on non-Retina screens the page is rendered at 2× while capturing, without changing its layout.
• Saved straight into a folder you pick once. No download dialogs, nothing in your Downloads folder.
• Copied to the clipboard at the same time, ready to paste into a chat, document or issue.

Privacy: everything happens on your computer. Screenshots are never uploaded, and the extension has no analytics or tracking.

Notes
• On non-Retina screens Chrome shows its "started debugging this browser" bar for a moment while the page is rendered at 2×.
• Chrome doesn't allow extensions to capture chrome:// pages or the Chrome Web Store.

Open source (Apache 2.0): https://github.com/jflowers/full-page-screenshot
```

**Graphic assets:**

| Asset | File |
|-------|------|
| Store icon (128×128) | `icons/icon-128.png` |
| Screenshot 1 (1280×800) | `store/screenshot-1.png` |
| Screenshot 2 (1280×800) | `store/screenshot-2.png` |
| Small promo tile (440×280) | `store/promo-small.png` |

**Homepage URL:** https://github.com/jflowers/full-page-screenshot

**Support URL:** https://github.com/jflowers/full-page-screenshot/issues

## Privacy tab

**Single purpose:**

```
Capture a full-page screenshot of the current tab when the user asks for one, and save it to a folder the user chose and to the clipboard.
```

**Permission justifications:**

| Permission | Justification |
|------------|---------------|
| `contextMenus` | Adds the "Capture full page screenshot" item to the page's right-click menu, which is the main way to start a capture. |
| `activeTab` | Grants access to the tab the user invoked the extension on, so it can capture that tab's visible area. No other tabs are accessed. |
| `scripting` | Injects a script into the tab being captured to find its scrolling area, scroll it one screen at a time, hide sticky headers and scrollbars during capture, restore the page afterwards, and write the finished image to the clipboard. |
| `clipboardWrite` | Copies the finished screenshot to the clipboard so the user can paste it. |
| `debugger` | Only on screens below 2× pixel density: attaches to the tab being captured for the duration of the capture to set a 2× device scale factor (Emulation.setDeviceMetricsOverride) and take each slice with Page.captureScreenshot, producing a sharp image without changing the page's layout. It sends no other commands, attaches only to the tab the user asked to capture, and detaches as soon as the capture ends. |

**Remote code:** No, I am not using remote code.

**Data usage:** check none of the data categories. Certify all three:
- I do not sell or transfer user data to third parties, outside of the approved use cases.
- I do not use or transfer user data for purposes that are unrelated to my item's single purpose.
- I do not use or transfer user data to determine creditworthiness or for lending purposes.

**Privacy policy URL:** https://github.com/jflowers/full-page-screenshot/blob/main/PRIVACY.md

## Distribution tab

**Visibility:** Public

**Regions:** All regions

## Review notes

The `debugger` permission usually triggers a longer, manual review. The
justification above explains its narrow use; the review can still take
several days.
