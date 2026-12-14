// Shared by the service worker and the options page: the chosen folder handle
// and any screenshots waiting for it are kept in IndexedDB (handles and Blobs
// can be stored there; chrome.storage can't hold either).

const DB_NAME = "full-page-screenshot";
const STORE = "kv";

function openDb() {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, 1);
    req.onupgradeneeded = () => req.result.createObjectStore(STORE);
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

async function withStore(mode, fn) {
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE, mode);
    const req = fn(tx.objectStore(STORE));
    tx.oncomplete = () => {
      db.close();
      resolve(req?.result);
    };
    tx.onerror = tx.onabort = () => {
      db.close();
      reject(tx.error);
    };
  });
}

const get = (key) => withStore("readonly", (s) => s.get(key));
const set = (key, value) => withStore("readwrite", (s) => s.put(value, key));
const del = (key) => withStore("readwrite", (s) => s.delete(key));

export const getFolder = () => get("folder");
export const setFolder = (dir) => set("folder", dir);

export async function hasAccess(dir) {
  if (!dir) return false;
  try {
    return (await dir.queryPermission({ mode: "readwrite" })) === "granted";
  } catch {
    return false;
  }
}

export async function writeFile(dir, name, blob) {
  const file = await dir.getFileHandle(name, { create: true });
  const out = await file.createWritable();
  await out.write(blob);
  await out.close();
}

export async function getPending() {
  return (await get("pending")) || [];
}

export async function addPending(name, blob) {
  const list = await getPending();
  list.push({ name, blob });
  await set("pending", list);
}

// Write every waiting screenshot into `dir`; returns how many were saved.
export async function flushPending(dir) {
  const list = await getPending();
  for (const { name, blob } of list) await writeFile(dir, name, blob);
  await del("pending");
  return list.length;
}
