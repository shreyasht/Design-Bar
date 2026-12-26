// Temporary: uses the app by itself and refreshes it again and again.
(() => {
  const q = new URLSearchParams(location.search);
  for (const k of ["kind", "total", "rep", "started", "audio", "nav"]) if (q.has(k)) localStorage["d." + k] = q.get(k);
  const kind = localStorage["d.kind"], total = +localStorage["d.total"], started = localStorage["d.started"] === "1", audio = localStorage["d.audio"] === "1";
  const say = (o) => fetch(localStorage["d.rep"], { method: "POST", mode: "no-cors", body: JSON.stringify({ kind, started, n: +(localStorage["d.n"] ?? 0), ...o }) });
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const p = (r) => new Promise((ok, no) => { r.onsuccess = () => ok(r.result); r.onerror = () => no(r.error); });
  const until = async (what, f, s = 10) => { for (const end = performance.now() + s * 1000; performance.now() < end; await sleep(50)) { const v = f(); if (v) return v; } throw new Error("no " + what + " | " + document.body.innerText.slice(0, 300)); };
  const button = (t) => [...document.querySelectorAll("button")].find((b) => b.textContent.trim().startsWith(t) && !b.disabled);
  navigator.mediaDevices && (navigator.mediaDevices.getUserMedia = async () => { if (!audio) throw new DOMException("no", "NotAllowedError"); const c = new AudioContext(); const d = c.createMediaStreamDestination(); const o = c.createOscillator(); o.connect(d); o.start(); return d.stream; });
  window.confirm = () => true;
  // As if you chose Leave at once when Safari asks.
  const prevent = Event.prototype.preventDefault; Event.prototype.preventDefault = function () { if (this.type !== "beforeunload") prevent.call(this); };
  Element.prototype.setPointerCapture = () => {};
  const read = async (name, store, key) => { const db = await p(indexedDB.open(name)); const v = await p(db.transaction(store).objectStore(store).get(key)); db.close(); return v; };
  const probe = async (name, store, mode) => { const db = await Promise.race([p(indexedDB.open(name)), sleep(3000)]); if (!db) return "OPEN STUCK"; return Promise.race([p(db.transaction(store, mode).objectStore(store).count()).then(() => "ok"), sleep(4000).then(() => "STUCK")]); };
  const view = () => { const t = document.querySelector(".cm-content")?.cmTile; return t?.view ?? t?.root?.view; };
  const notes = () => [...document.querySelectorAll("main textarea")].find((t) => !t.closest(".chatbot-panel"));
  async function edit(n) {
    if (view()) return view().dispatch({ changes: { from: 0, insert: `// mark ${n}\n` } });
    if (notes()) { const t = notes(); Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, "value").set.call(t, `mark ${n}`); return t.dispatchEvent(new Event("input", { bubbles: true })); }
    const c = document.querySelector("canvas.interactive"); if (!c) return;
    const r = c.getBoundingClientRect(), x = r.left + 300 + (n % 20) * 20, y = r.top + 250;
    document.dispatchEvent(new KeyboardEvent("keydown", { key: "r", code: "KeyR", bubbles: true })); await sleep(60);
    const ev = (t, type, dx) => t.dispatchEvent(new PointerEvent(type, { bubbles: true, cancelable: true, clientX: x + dx, clientY: y + dx, button: 0, buttons: type === "pointerup" ? 0 : 1, pointerId: 1, pointerType: "mouse", isPrimary: true }));
    ev(c, "pointerdown", 0); await sleep(20); ev(window, "pointermove", 30); await sleep(20); ev(window, "pointermove", 60); await sleep(20); ev(window, "pointerup", 60);
  }
  const index = () => read("system-design-ai", "kv", "canvas-index");
  /** What's saved now: how much of the drawing, code or notes, and of the recording. */
  async function kept() {
    const id = (await index()).lastActiveId;
    const c = await read("system-design-ai", "kv", "canvas:" + id);
    const d = await read("system-design-ai-drafts", "drafts", "recording:" + id);
    return { content: c.coding ? +(/mark (\d+)/.exec(c.coding.code)?.[1] ?? 0) : c.leadership ? +(/mark (\d+)/.exec(JSON.stringify(c.leadership.notes))?.[1] ?? 0) : c.elements.filter((e) => !e.isDeleted).length, events: d?.events?.length ?? 0, pieces: d?.audioParts?.reduce((s, a) => s + a.pieces, 0) ?? 0 };
  }
  async function create() {
    await until("home", () => document.querySelector(`.home-kinds [data-kind="${kind}"]`), 20);
    const s = await window.settingsAPI.load(); await window.settingsAPI.save({ ...s, enableAudioRecording: audio });
    localStorage["d.set"] = "1";
    document.querySelector(`.home-kinds [data-kind="${kind}"]`).click(); await sleep(200);
    if (kind === "system-design") button("New interview").click();
    else if (kind === "low-level-design") { button("Browse problems").click(); (await until("a problem", () => document.querySelector("main li button, .problem-list button, table button, li button"))).click(); }
    else button("Surprise me").click();
    (await until("level", () => document.querySelector(".level-choices button"))).click();
    (await until("interviewer", () => button("Surprise meYou"))).click();
  }
  const inInterview = () => document.querySelector('[aria-label="Home"], .record-button, .stop-button') && !document.querySelector(".home-kinds");
  let at = "loading";
  const dog = async () => { const probes = {}; for (const [a, b] of [["system-design-ai", "kv"], ["system-design-ai-drafts", "drafts"]]) for (const m of ["readonly", "readwrite"]) probes[b + " " + m] = await probe(a, b, m).catch(String); say({ stuck: Object.values(probes).some((v) => v !== "ok"), hung: at, probes, text: document.body.innerText.slice(0, 150) }); };
  let timer = setTimeout(dog, 25000);
  addEventListener("pageshow", (e) => { if (e.persisted) { say({ note: "came back from the cache" }); } });
  (async () => {
    await new Promise((r) => addEventListener("load", r)); await sleep(100);
    let n = +(localStorage["d.n"] ?? 0);
    if (!localStorage["d.made"]) {
      if (!localStorage["d.set"]) { await until("home", () => window.settingsAPI); const s = await window.settingsAPI.load(); await window.settingsAPI.save({ ...s, enableAudioRecording: audio }); localStorage["d.set"] = "1"; return location.reload(); }
      await create(); await until("the interview", inInterview); localStorage["d.made"] = "1"; await sleep(1500);
    } else {
      const t = performance.now();
      const open = () => inInterview() && !document.querySelector(".center-state") && (kind === "system-design" ? document.querySelector("canvas.interactive") : kind === "leadership" ? notes() : view());
      try {
        await until("a page", () => inInterview() || button("Past interviews"));
        if (!inInterview()) { button("Past interviews").click(); (await until("past interviews", () => document.querySelector(".home-session"), 8)).click(); }
        await until("open interview", open, 8);
      }
      catch (e) {
        const probes = {}; for (const [a, b] of [["system-design-ai", "kv"], ["system-design-ai-drafts", "drafts"]]) for (const m of ["readonly", "readwrite"]) probes[b + " " + m] = await probe(a, b, m).catch(String);
        return say({ stuck: true, screen: document.querySelector(".center-state")?.textContent, probes, text: document.body.innerText.slice(0, 200) });
      }
      const ms = Math.round(performance.now() - t);
      const was = JSON.parse(localStorage["d.was"] ?? "{}"), now = await Promise.race([kept(), sleep(6000).then(() => null)]);
      if (!now) return say({ stuck: true, screen: "opened, then storage stuck" });
      if (now.content < was.content || now.events < was.events) say({ lost: true, was, now });
      if (n >= total) return say({ finished: true, now, ms });
    }
    at = "opened";
    if (started) {
      await sleep(150);
      if (button("Resume") && document.querySelector('[role="dialog"]')) button("Resume").click();
      else if (!document.querySelector(".stop-button")) (await until("start", () => button("Start interview"))).click();
      await until("running", () => document.querySelector(".stop-button"));
    }
    at = "running";
    n++; localStorage["d.n"] = n;
    if (n % 10 === 1) say({ note: "round", kept: await kept() });
    await edit(n); at = "edited";
    // Sometimes right after a change, sometimes once it has been saved.
    await sleep(Math.random() * (n % 2 ? 300 : 2600));
    const before = view() || notes() ? n : undefined;
    const k = await Promise.race([kept(), sleep(3000).then(() => null)]);
    if (!k) return say({ stuck: true, screen: "before a refresh" });
    localStorage["d.was"] = JSON.stringify({ content: before ?? k.content, events: k.events });
    at = "leaving";
    const nav = localStorage["d.nav"], to = encodeURIComponent(location.origin + "/");
    if (nav === "script") location.reload();
    else if (nav === "away") location.href = "http://127.0.0.1:7100/away?to=" + to;
    else if (nav === "awayx") location.href = "http://localhost:7100/away?to=" + to;
    else say({ go: nav, url: location.origin + "/" });
  })().catch((e) => say({ error: String(e.message ?? e) }));
})();
