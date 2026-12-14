import { getFolder, setFolder, hasAccess, getPending, flushPending } from "./storage.js";

const $ = (id) => document.getElementById(id);

async function refresh(message) {
  const dir = await getFolder();
  const granted = await hasAccess(dir);

  if (granted && (await getPending()).length) {
    try {
      const n = await flushPending(dir);
      message = `Saved ${n} waiting screenshot${n === 1 ? "" : "s"} to “${dir.name}”.`;
    } catch (err) {
      message = `Could not save to “${dir.name}”: ${err.message}`;
    }
  }

  const waiting = (await getPending()).length;
  $("folder").textContent = dir ? dir.name : "not chosen";
  $("grant").hidden = !dir || granted;
  $("status").textContent =
    message ||
    (granted
      ? "Ready. Screenshots are saved here without asking."
      : dir
        ? "Chrome needs your permission again to save into this folder."
        : "Choose the folder where screenshots should be saved.");
  $("pending").textContent =
    !granted && waiting ? `${waiting} screenshot${waiting === 1 ? " is" : "s are"} waiting to be saved.` : "";
}

$("choose").addEventListener("click", async () => {
  try {
    const dir = await showDirectoryPicker({ id: "screenshots", mode: "readwrite", startIn: "documents" });
    await setFolder(dir);
    await refresh();
  } catch (err) {
    if (err.name !== "AbortError") await refresh(`Could not use that folder: ${err.message}`);
  }
});

$("grant").addEventListener("click", async () => {
  const dir = await getFolder();
  const result = await dir.requestPermission({ mode: "readwrite" });
  await refresh(result === "granted" ? undefined : "Permission was not granted.");
});

// A capture that needs the folder opens this page; if access is already
// granted (e.g. another tab granted it), save immediately.
refresh();
