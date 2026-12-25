import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import "./setup";
import { installBrowserStorage, keepOldAudioOnDisk } from "../../src/shared/lib/storage/browserStorage";
import { backupPaths, configureBackup } from "../../src/shared/lib/storage/diskBackup";
import { restoreFromBackup } from "../../src/shared/lib/storage/restoreBackup";

// Stands in for the local server's backup folders: "folder|path" -> bytes.
const disk = new Map<string, Uint8Array>();
let serverUp = true;
let refuseWrites = false;
const audioFile = (id: string, dir = "~/A") => `${dir}|${backupPaths.audio("c", id)}`;

beforeAll(() => {
  installBrowserStorage();
  vi.spyOn(console, "warn").mockImplementation(() => undefined);
  vi.stubGlobal("fetch", async (input: string, init?: RequestInit) => {
    if (!serverUp) throw new TypeError("Failed to fetch");
    const url = new URL(input, "http://x");
    const file = `${url.searchParams.get("dir")}|${url.searchParams.get("path")}`;
    const endpoint = url.pathname.replace("/api/backup/", "");
    if (endpoint === "write") {
      if (refuseWrites) return new Response("disk full", { status: 500 });
      disk.set(file, new Uint8Array(await new Response(init?.body).arrayBuffer()));
    } else if (endpoint === "trash") {
      for (const key of [...disk.keys()]) {
        if (key === file || key.startsWith(`${file}/`)) disk.delete(key);
      }
    } else if (endpoint === "list") {
      const sessions = [...disk.keys()].filter((k) => k.endsWith(".session.json")).map((k) => k.split("/").pop()!.replace(".session.json", ""));
      const recordings = sessions.map((sessionId) => ({ sessionId, hasAudio: disk.has(audioFile(sessionId)), hasJudge: false }));
      return Response.json({ dir: "/home/me/A", canvases: [{ id: "c", meta: { id: "c", name: "Chat App" }, hasCanvas: false, hasChat: false, recordings }] });
    } else {
      const data = disk.get(file);
      return data ? new Response(data) : new Response("missing", { status: 404 });
    }
    return Response.json({ ok: true });
  });
});

/** Clears the browser's storage, not the disk. */
async function freshBrowser() {
  for (const canvas of (await window.canvasAPI.list()).canvases) await window.canvasAPI.delete(canvas.id);
  await inStore((store) => store.clear());
}
async function inStore<T>(work: (store: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  const db = await new Promise<IDBDatabase>((resolve) => {
    const open = indexedDB.open("system-design-ai");
    open.onsuccess = () => resolve(open.result);
  });
  const request = work(db.transaction("kv", "readwrite").objectStore("kv"));
  return new Promise((resolve) => (request.onsuccess = () => (db.close(), resolve(request.result))));
}
const inBrowser = async () =>
  (await inStore((store) => store.getAllKeys())).map(String).filter((k) => k.startsWith("audio:")).map((k) => k.split(":")[2]);

const audioOf = (n: number) => new Uint8Array([n, n, n, 0, 255]);
const played = async (id: string) => {
  const audio = await window.recordingAPI.loadAudio("c", id);
  return audio && new Uint8Array(audio);
};
async function record(n: number) {
  const session = { sessionId: `s${n}`, canvasId: "c", canvasName: "Chat App", startedAt: `2026-01-0${n}T10:00:00.000Z`, hasAudio: true, events: [] };
  await window.recordingAPI.save("c", session as never);
  await window.recordingAPI.saveAudio("c", `s${n}`, audioOf(n).buffer);
}
const settle = () => new Promise((r) => setTimeout(r, 30));

/** s1 is the oldest of seven, so s1 and s2 are the ones to go. */
beforeEach(async () => {
  configureBackup({ enabled: false });
  await freshBrowser();
  disk.clear();
  serverUp = true;
  refuseWrites = false;
  configureBackup({ enabled: true, dir: "~/A", settled: true });
  for (const n of [3, 1, 7, 2, 5, 4, 6]) await record(n);
  await settle();
});

const NEWEST = ["s3", "s4", "s5", "s6", "s7"];
const ALL = ["s1", "s2", ...NEWEST];

describe("audio of older recordings", () => {
  it("leaves the browser once it's in the folder, and still plays", async () => {
    await keepOldAudioOnDisk();
    expect(await inBrowser()).toEqual(NEWEST);
    for (let n = 1; n <= 7; n++) expect(await played(`s${n}`)).toEqual(audioOf(n));
    expect((await window.recordingAPI.list("c")).map((r) => r.sessionId)).toEqual([...ALL].reverse());
    expect(await window.recordingAPI.load("c", "s1")).toMatchObject({ sessionId: "s1", hasAudio: true });
  });

  it("stays while its file is missing or damaged, which is put right, and goes the next time", async () => {
    disk.delete(audioFile("s1"));
    disk.set(audioFile("s2"), audioOf(2).slice(0, 3));
    await keepOldAudioOnDisk();
    expect(await inBrowser()).toEqual(ALL);
    expect(disk.get(audioFile("s1"))).toEqual(audioOf(1));
    expect(disk.get(audioFile("s2"))).toEqual(audioOf(2));
    await keepOldAudioOnDisk();
    expect(await inBrowser()).toEqual(NEWEST);
  });

  it("stays when the file has the right size but other bytes", async () => {
    disk.set(audioFile("s1"), new Uint8Array([1, 1, 1, 0, 254]));
    refuseWrites = true;
    await keepOldAudioOnDisk();
    await keepOldAudioOnDisk();
    expect(await inBrowser()).toEqual(["s1", ...NEWEST]);
  });

  it.each([
    ["backup is off", () => configureBackup({ enabled: false })],
    ["Settings aren't loaded yet", () => configureBackup({ settled: false })],
    ["the server has stopped", () => void (serverUp = false)],
    ["the folder can't be written", () => (disk.clear(), void (refuseWrites = true))],
  ])("stays while %s", async (_, break_) => {
    break_();
    await keepOldAudioOnDisk();
    await keepOldAudioOnDisk();
    expect(await inBrowser()).toEqual(ALL);
  });

  it("stops when an interview opens", async () => {
    const leaving = new AbortController();
    leaving.abort();
    await keepOldAudioOnDisk(leaving.signal);
    expect(await inBrowser()).toEqual(ALL);
  });

  it("is safe with two tabs at it, one of them deleting", async () => {
    await Promise.all([keepOldAudioOnDisk(), keepOldAudioOnDisk(), window.recordingAPI.delete("c", "s1")]);
    await settle();
    expect(await inBrowser()).toEqual(NEWEST);
    expect((await window.recordingAPI.list("c")).map((r) => r.sessionId)).not.toContain("s1");
    expect(await played("s2")).toEqual(audioOf(2));
  });

  it("isn't found, without an error, while the server is stopped", async () => {
    await keepOldAudioOnDisk();
    serverUp = false;
    expect(await played("s1")).toBeNull();
    expect(await played("s7")).toEqual(audioOf(7));
    serverUp = true;
    expect(await played("s1")).toEqual(audioOf(1));
  });

  it("plays after backup is switched off", async () => {
    await keepOldAudioOnDisk();
    configureBackup({ enabled: false });
    expect(await played("s1")).toEqual(audioOf(1));
  });

  it("is brought along to another folder, and plays before and after", async () => {
    await keepOldAudioOnDisk();
    configureBackup({ dir: "~/B" });
    expect(await played("s1")).toEqual(audioOf(1));
    await keepOldAudioOnDisk(); // writes
    await keepOldAudioOnDisk(); // reads back
    for (const file of [...disk.keys()]) if (file.startsWith("~/A")) disk.delete(file);
    expect(await played("s1")).toEqual(audioOf(1));
    expect(await played("s2")).toEqual(audioOf(2));
  });

  it("plays when the folder was moved by hand and Settings has the new place", async () => {
    await keepOldAudioOnDisk();
    for (const [file, data] of [...disk]) (disk.delete(file), disk.set(file.replace("~/A", "~/Moved"), data));
    configureBackup({ dir: "~/Moved" });
    expect(await played("s1")).toEqual(audioOf(1));
    await keepOldAudioOnDisk();
    expect(await played("s1")).toEqual(audioOf(1));
  });

  it("goes with its recording or interview when that's deleted, also with backup off or in an earlier folder", async () => {
    await keepOldAudioOnDisk();
    await window.recordingAPI.delete("c", "s1");
    await settle();
    expect(disk.has(audioFile("s1"))).toBe(false);
    configureBackup({ enabled: false, dir: "~/B" });
    await window.canvasAPI.delete("c");
    await settle();
    expect(disk.has(audioFile("s2"))).toBe(false);
    expect(await played("s2")).toBeNull();
    expect((await inStore((store) => store.getAllKeys())).filter((k) => String(k).includes("audio"))).toEqual([]);
  });

  it("stays in the folder when a fresh browser restores from it", async () => {
    await new Promise((r) => setTimeout(r, 50));
    configureBackup({ enabled: false });
    await freshBrowser();
    configureBackup({ enabled: true });
    expect(await restoreFromBackup()).toMatchObject({ restored: 1, recordings: 7 });
    expect(await inBrowser()).toEqual([]);
    for (let n = 1; n <= 7; n++) expect(await played(`s${n}`)).toEqual(audioOf(n));
  });
});
