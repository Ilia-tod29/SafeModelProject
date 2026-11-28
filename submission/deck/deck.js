/*
 * Deck engine: loads data.json, binds placeholders, builds one timeline per slide, handles keys,
 * and exposes window.__deck for the frame-by-frame export (tools/capture.mjs).
 *
 * Keys: Right / Space / PageDown next, Left / PageUp previous, Home, End, 1..9 and 0 jump,
 *       R replay, F fullscreen, N speaker notes, T timer.
 * URL:  #4 opens slide 4.  ?capture=1 hides the chrome and does not autoplay.
 */
(async function () {
  const qs = new URLSearchParams(location.search);
  const capture = qs.has("capture");
  if (capture) document.body.classList.add("capture");

  // ---- data: data.json over http; data.js (generated copy) when opened as a file -------------
  let data = window.SMP_DATA || null;
  if (location.protocol !== "file:") {
    try { data = await (await fetch("data.json", { cache: "no-store" })).json(); } catch (e) { /* keep data.js */ }
  }
  if (!data) { document.body.innerHTML = '<p style="color:#fff;font:20px monospace;padding:40px">data.js is missing. Run: node submission/tools/sync-data.mjs, or serve the folder (npm run dev).</p>'; return; }

  const isTBD = (v) => v == null || /^\s*TBD/i.test(String(v));
  const get = (path) => path.split(".").reduce((o, k) => (o == null ? o : o[k]), data);
  const css = (n) => getComputedStyle(document.documentElement).getPropertyValue(n).trim();
  if (data.provenance === "mock") document.body.classList.add("is-mock");

  // ---- bind result-dependent text ----------------------------------------------------------
  document.querySelectorAll("[data-bind]").forEach((el) => {
    const v = get(el.dataset.bind);
    if (isTBD(v)) { el.textContent = "TBD"; el.classList.add("is-tbd"); return; }
    el.textContent = String(v);
    if (/^NOT /.test(String(v))) el.classList.add("is-not");
    if ("count" in el.dataset && isFinite(Number(v))) el._target = Number(v);
  });

  // ---- progress checklist ------------------------------------------------------------------
  const list = document.getElementById("pg-list");
  (data.progress || []).filter((p) => p.status !== "cut").forEach((p) => {
    const li = document.createElement("li");
    const done = p.status === "done";
    if (done) li.className = "done";
    li.innerHTML = '<span class="box">' + (done ? '<svg viewBox="0 0 34 34"><path d="M8 18 l6 6 l12 -14"/></svg>' : "") + "</span><span></span>" + (done ? "" : '<span class="st"></span>');
    li.children[1].textContent = p.label;
    if (!done) { li.children[2].textContent = isTBD(p.status) ? "TBD" : String(p.status).toUpperCase(); if (isTBD(p.status)) li.children[2].classList.add("is-tbd-tag"); }
    list.appendChild(li);
  });

  // ---- team ----------------------------------------------------------------------------------
  const team = document.getElementById("team");
  (data.team || []).forEach((m) => {
    const d = document.createElement("div");
    d.className = "member";
    d.innerHTML = '<div class="photo"><div class="ph">PHOTO</div><div class="photo-in" style="position:absolute;inset:0"><img alt=""></div><div class="scan"></div></div>' +
      '<div class="who"><div class="name"></div><div class="role"></div><div class="what"></div></div>';
    const img = d.querySelector("img");
    img.onerror = () => img.remove();
    img.src = m.photo || "";
    d.querySelector(".name").textContent = m.name || "Name Surname";
    d.querySelector(".role").textContent = m.role || "";
    d.querySelector(".what").textContent = m.line || "";
    if (/^Name Surname$/i.test(m.name || "Name Surname")) d.querySelector(".name").classList.add("is-tbd");
    team.appendChild(d);
  });

  // ---- assets that timelines depend on ------------------------------------------------------
  const loadImg = (src) => new Promise((res) => { if (!src) return res(null); const i = new Image(); i.onload = () => res(i); i.onerror = () => res(null); i.src = src; });
  const imgClean = await loadImg(data.chip && data.chip.image_clean);
  const imgAfter = await loadImg(data.chip && data.chip.image_after);
  const demo = data.demo || {};
  const video = document.getElementById("demo-video"), frame = document.getElementById("de-frame");
  document.getElementById("demo-poster").src = demo.poster || "";
  let demoSeconds = 0;
  await new Promise((res) => {
    const fail = () => { frame.classList.add("no-video"); res(); };
    if (!demo.video) return fail();
    const to = setTimeout(fail, 4000);
    video.addEventListener("loadeddata", () => { clearTimeout(to); frame.classList.add("has-video"); demoSeconds = Math.min(video.duration || 0, demo.max_seconds || 20); res(); }, { once: true });
    video.addEventListener("error", () => { clearTimeout(to); fail(); }, { once: true });
    video.src = demo.video;
  });
  if (document.fonts && document.fonts.ready) {
    await Promise.all(["500 60px 'Archivo'", "400 38px 'Archivo'", "600 38px 'Archivo'", "500 24px 'JetBrains Mono'", "400 24px 'JetBrains Mono'"].map((f) => document.fonts.load(f).catch(() => {})));
    await document.fonts.ready;
  }

  // ---- stage scaling -------------------------------------------------------------------------
  const stage = document.getElementById("stage");
  const fit = () => { const s = Math.min(innerWidth / 1920, innerHeight / 1080); stage.style.transform = "translate(-50%, -50%) scale(" + s + ")"; };
  addEventListener("resize", fit); fit();

  // ---- timelines -----------------------------------------------------------------------------
  const slides = Array.from(document.querySelectorAll(".slide"));
  const ctx = { data, isTBD, imgClean, imgAfter, demoSeconds, accent: css("--accent"), lost: css("--lost"), text: css("--text"), dim: css("--dim") };
  const tls = slides.map((sl) => {
    sl.classList.add("is-active"); // must be laid out while its timeline is built
    const tl = gsap.timeline({ paused: true });
    const build = window.SMP_SLIDES[sl.id];
    if (build) build(tl, ctx);
    tl.progress(1, false).progress(0, false);
    sl.classList.remove("is-active");
    return tl;
  });

  let cur = -1;
  const idx = document.getElementById("hud-idx"), bar = document.querySelector("#hud-bar i"), notes = document.getElementById("notes-panel");
  const two = (n) => String(n).padStart(2, "0");
  function show(i, play = true) {
    i = Math.max(0, Math.min(slides.length - 1, i));
    if (cur >= 0) { tls[cur].pause(); slides[cur].classList.remove("is-active"); }
    cur = i;
    slides[i].classList.add("is-active");
    idx.textContent = two(i + 1) + " / " + two(slides.length);
    bar.style.width = ((i + 1) / slides.length) * 100 + "%";
    notes.textContent = slides[i].querySelector(".notes")?.textContent || "";
    if (!capture) history.replaceState(null, "", "#" + (i + 1));
    video.pause();
    if (play) {
      tls[i].time(0, false); tls[i].play();
      if (slides[i].id === "s-demo" && demoSeconds) { video.currentTime = 0; video.play().catch(() => {}); }
    } else { tls[i].pause(); tls[i].time(0, false); }
  }
  video.addEventListener("timeupdate", () => { if (!capture && video.currentTime >= demoSeconds) video.pause(); });

  // ---- presenter timer -----------------------------------------------------------------------
  let t0 = null; const timer = document.getElementById("timer");
  setInterval(() => { if (t0 == null) return; const s = Math.floor((Date.now() - t0) / 1000); timer.textContent = Math.floor(s / 60) + ":" + two(s % 60); timer.style.opacity = s >= 180 ? 1 : 0.7; }, 250);

  addEventListener("keydown", (e) => {
    const k = e.key;
    if (k === "ArrowRight" || k === " " || k === "PageDown" || k === "Enter") { e.preventDefault(); show(cur + 1); }
    else if (k === "ArrowLeft" || k === "PageUp" || k === "Backspace") { e.preventDefault(); show(cur - 1); }
    else if (k === "Home") show(0);
    else if (k === "End") show(slides.length - 1);
    else if (/^[0-9]$/.test(k)) show(k === "0" ? 9 : Number(k) - 1);
    else if (k === "r" || k === "R") show(cur);
    else if (k === "f" || k === "F") { document.fullscreenElement ? document.exitFullscreen() : document.documentElement.requestFullscreen(); }
    else if (k === "n" || k === "N") document.body.classList.toggle("show-notes");
    else if (k === "t" || k === "T") { const on = document.body.classList.toggle("show-timer"); t0 = on ? Date.now() : null; timer.textContent = "0:00"; }
  });
  addEventListener("click", (e) => { if (!capture) show(cur + (e.clientX < innerWidth * 0.25 ? -1 : 1)); });

  // ---- export hooks ---------------------------------------------------------------------------
  const textOf = (sl) => {
    const c = sl.cloneNode(true);
    c.querySelectorAll(".notes, canvas, video, img" + (data.provenance === "mock" ? "" : ", .sim")).forEach((n) => n.remove());
    c.querySelectorAll("br").forEach((n) => n.replaceWith(" "));
    const out = [];
    c.querySelectorAll(".kicker, p, li, .label, .figure:not(.mid2), .report-head, .report-row, .report-foot, .chips span, .hash-row, .hash-state, .name, .role, .what, .steps .sub, text")
      .forEach((n) => { if (n.closest("p, li, .report-row, .hash-row") && !n.matches("p, li, .report-row, .hash-row")) return; const t = n.textContent.replace(/\s+/g, " ").trim(); if (t) out.push(t); });
    return out.join("\n");
  };
  window.__deck = {
    count: slides.length,
    info: () => slides.map((sl, i) => ({ id: sl.id, title: sl.dataset.title, duration: tls[i].duration(), text: textOf(sl), notes: sl.querySelector(".notes")?.textContent.trim() || "" })),
    // put slide i at time t (seconds) and resolve when the frame is ready to be photographed
    seek: async (i, t) => {
      if (cur !== i) show(i, false);
      tls[i].pause(); tls[i].time(Math.min(t, tls[i].duration()), false);
      if (slides[i].id === "s-demo" && demoSeconds) {
        const vt = Math.min(Math.max(0, t - 0.6), demoSeconds - 0.05);
        if (Math.abs(video.currentTime - vt) > 0.001) await new Promise((res) => { video.addEventListener("seeked", res, { once: true }); video.currentTime = vt; setTimeout(res, 1500); });
      }
      await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
    },
  };

  const start = Math.max(1, parseInt(location.hash.slice(1), 10) || 1) - 1;
  show(start, !capture);
  window.__deck.ready = true;
})();
