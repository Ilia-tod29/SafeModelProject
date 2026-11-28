/*
 * One GSAP timeline per slide. Every motion lives in the timeline (nothing runs on its own clock),
 * so a slide can be played live, replayed, or stepped frame by frame for the video export.
 * Each builder receives (tl, ctx). ctx = { data, isTBD, accent, text, dim, hookImage, demoSeconds }.
 */
(function () {
  const S = (window.SMP_SLIDES = {});
  const $ = (s) => document.querySelector(s);

  // ---- helpers ------------------------------------------------------------
  const wipe = (tl, sel, at, d = 0.7) =>
    tl.fromTo(sel, { clipPath: "inset(-20% 100% -20% -3%)" }, { clipPath: "inset(-20% -3% -20% -3%)", duration: d, ease: "power3.out" }, at);
  const fade = (tl, sel, at, d = 0.5, from = {}) =>
    tl.fromTo(sel, Object.assign({ autoAlpha: 0, y: 14 }, from), { autoAlpha: 1, x: 0, y: 0, scale: 1, duration: d, ease: "power2.out" }, at);
  const draw = (tl, sel, at, d = 1, ease = "power2.inOut") => {
    const el = typeof sel === "string" ? $(sel) : sel;
    const len = el.getTotalLength();
    el.style.strokeDasharray = len + " " + len;
    return tl.fromTo(el, { strokeDashoffset: len }, { strokeDashoffset: 0, duration: d, ease }, at);
  };
  // counts up to the number bound from data.json; leaves "TBD" placeholders alone
  const count = (tl, el, at, d = 1.4) => {
    if (!el || el._target == null) return;
    const p = { v: 0 };
    el.textContent = "0";
    tl.fromTo(p, { v: 0 }, { v: el._target, duration: d, ease: "power2.out", onUpdate: () => (el.textContent = String(Math.round(p.v))) }, at);
  };
  const pad = (tl, total) => { if (tl.duration() < total) tl.to({}, { duration: total - tl.duration() }, tl.duration()); };
  const prng = (a) => () => { a |= 0; a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };

  // ---- 01 WHY: vessels blink out as the noise sweeps, counter drops -----------
  S["s-hook"] = (tl, ctx) => {
    const cv = $("#radar-canvas"), g = cv.getContext("2d"), W = cv.width;
    const rnd = prng(11);
    const real = !!ctx.hookImage;
    let dets = (ctx.data.hook && ctx.data.hook.detections) || [];
    if (!real || !dets.length) {
      // illustrative layout only; replaced by the real chip and its detections via data.json
      dets = [];
      while (dets.length < 14) {
        const c = { x: 0.08 + rnd() * 0.84, y: 0.08 + rnd() * 0.80, status: dets.length < 9 ? "vanished" : "retained" };
        if (dets.every((o) => Math.hypot(o.x - c.x, o.y - c.y) > 0.11)) dets.push(c);
      }
    }
    dets = dets.slice().sort((a, b) => a.x - b.x);
    const N = dets.length;

    const mk = () => { const c = document.createElement("canvas"); c.width = c.height = W; return c; };
    const base = mk(), noise = mk();
    if (real) {
      base.getContext("2d").drawImage(ctx.hookImage, 0, 0, W, W);
    } else {
      const b = base.getContext("2d"), im = b.createImageData(W, W);
      for (let y = 0; y < W; y++) for (let x = 0; x < W; x++) {
        const swell = 1 + 0.22 * Math.sin(x * 0.011 + y * 0.004) + 0.12 * Math.sin(y * 0.021 - x * 0.006);
        let sp = 0; for (let k = 0; k < 3; k++) sp += -Math.log(1 - rnd()); // multi-look speckle
        const v = Math.min(255, 46 * swell * (sp / 3));
        const o = (y * W + x) * 4; im.data[o] = im.data[o + 1] = im.data[o + 2] = v; im.data[o + 3] = 255;
      }
      b.putImageData(im, 0, 0);
      dets.forEach((d) => { // bright point targets
        const cx = d.x * W, cy = d.y * W;
        const gr = b.createRadialGradient(0, 0, 0, 0, 0, 11); gr.addColorStop(0, "rgba(255,255,255,1)"); gr.addColorStop(0.35, "rgba(255,255,255,.8)"); gr.addColorStop(1, "rgba(255,255,255,0)");
        b.save(); b.translate(cx, cy); b.rotate(rnd() * 3.14); b.scale(1.8, 0.7); b.fillStyle = gr; b.beginPath(); b.arc(0, 0, 11, 0, 7); b.fill(); b.restore();
      });
    }
    { const n = noise.getContext("2d"), im = n.createImageData(W, W);
      for (let i = 0; i < W * W; i++) { const v = rnd() < 0.5 ? 0 : 255; im.data[i * 4] = im.data[i * 4 + 1] = im.data[i * 4 + 2] = v; im.data[i * 4 + 3] = 255; }
      n.putImageData(im, 0, 0); }

    const tag = $("#hook-tag");
    tag.textContent = real ? (ctx.data.hook.caption || "Contains modified Copernicus Sentinel data 2026") : "ILLUSTRATION · SYNTHETIC FRAME";
    const st = { img: 0, shown: 0, sweep: -0.03 };
    const out = $("#hook-count");
    const B = 46; // box size px
    const render = () => {
      g.fillStyle = "#000"; g.fillRect(0, 0, W, W);
      g.globalAlpha = st.img; g.drawImage(base, 0, 0); g.globalAlpha = 1;
      const sx = st.sweep * W;
      if (sx > 0) { // perturbed region: almost invisible noise, faint tint so the audience can follow the sweep
        g.save(); g.beginPath(); g.rect(0, 0, Math.min(sx, W), W); g.clip();
        g.globalAlpha = 0.07; g.drawImage(noise, 0, 0); g.restore();
        if (sx < W + 160) { const gr = g.createLinearGradient(sx - 160, 0, sx, 0); gr.addColorStop(0, "rgba(255,176,32,0)"); gr.addColorStop(1, "rgba(255,176,32,.22)"); g.fillStyle = gr; g.fillRect(sx - 160, 0, 160, W); }
        if (sx < W) { g.fillStyle = ctx.accent; g.fillRect(sx - 2, 0, 4, W); }
      }
      let lost = 0;
      dets.forEach((d, i) => {
        if (i >= Math.floor(st.shown + 1e-6)) return;
        const cx = d.x * W, cy = d.y * W, dd = st.sweep - d.x;
        let a = 1, col = ctx.text, lw = 2.5;
        if (d.status === "vanished" && dd >= 0) {
          if (dd < 0.07) { col = ctx.accent; lw = 4; a = Math.floor(dd / 0.0175) % 2 ? 0.25 : 1; } else { a = 0; lost++; }
        }
        if (a <= 0) return;
        g.globalAlpha = a; g.strokeStyle = col; g.lineWidth = lw; g.strokeRect(cx - B / 2, cy - B / 2, B, B); g.globalAlpha = 1;
      });
      const n = Math.floor(st.shown + 1e-6) - lost;
      out.textContent = String(n);
      out.style.color = lost ? ctx.accent : "";
    };
    render();
    tl.eventCallback("onUpdate", render);

    fade(tl, "#s-hook .radar", 0, 0.5, { y: 0 });
    tl.fromTo(st, { img: 0 }, { img: 1, duration: 1, ease: "power1.out" }, 0);
    wipe(tl, "#hook-l1", 0.3);
    fade(tl, "#hook-count-label", 1.2); fade(tl, "#hook-count", 1.2);
    tl.fromTo(st, { shown: 0 }, { shown: N, duration: 1.5, ease: "power1.inOut" }, 1.3);
    wipe(tl, "#hook-l2", 3.3);
    tl.fromTo(st, { sweep: -0.03 }, { sweep: 1.25, duration: 3.6, ease: "none" }, 3.5);
    wipe(tl, "#hook-l3", 7.0);
    pad(tl, 9);
  };

  // ---- 02 PROBLEM: the chain is secured link by link; the model is not; crosshair locks on ----
  S["s-problem"] = (tl, ctx) => {
    wipe(tl, "#pr-l1", 0.2);
    draw(tl, "#pr-wire", 0.4, 1.4, "none");
    tl.fromTo("#pr-pulse", { attr: { cx: 96 }, autoAlpha: 1 }, { attr: { cx: 1182 }, duration: 1.9, ease: "none" }, 0.4);
    [0, 1, 2].forEach((i) => { fade(tl, "#pr-n" + i, 0.5 + i * 0.6, 0.4); fade(tl, "#pr-t" + i, 0.9 + i * 0.6, 0.35); });
    fade(tl, "#pr-n3", 2.2, 0.4); fade(tl, "#pr-n4", 2.5, 0.4);
    wipe(tl, "#pr-l2", 3.0);
    tl.to("#pr-n3 rect", { stroke: ctx.accent, strokeWidth: 4, duration: 0.3 }, 3.2);
    tl.to("#pr-n3 text", { fill: ctx.accent, duration: 0.3 }, 3.2);
    fade(tl, "#pr-t3", 3.4, 0.35);
    tl.to("#pr-pulse", { autoAlpha: 0, duration: 0.12, repeat: 5, yoyo: true }, 3.2);
    wipe(tl, "#pr-l3", 4.8);
    tl.fromTo("#pr-cross", { autoAlpha: 0, scale: 2.4, rotation: -40, svgOrigin: "1322 655" }, { autoAlpha: 1, scale: 1, rotation: 0, duration: 0.9, ease: "power3.out" }, 4.9);
    fade(tl, "#pr-attempts", 5.7, 0.3);
    const p = { v: 0 }, at = $("#pr-attempts");
    tl.fromTo(p, { v: 0 }, { v: 4096, duration: 2.4, ease: "power1.in", onUpdate: () => (at.textContent = "PROBES " + String(Math.round(p.v)).padStart(4, "0")) }, 5.8);
    tl.to("#pr-cross", { scale: 1.06, duration: 0.3, repeat: 5, yoyo: true, ease: "sine.inOut", svgOrigin: "1322 655" }, 6.2);
    pad(tl, 8.8);
  };

  // ---- 03 SOLUTION: three probes hit the model; each fills a row of the report ----
  S["s-solution"] = (tl) => {
    wipe(tl, "#so-l0", 0.2);
    fade(tl, "#so-model", 0.7); fade(tl, "#so-report", 1.0);
    ["#so-g1", "#so-g2", "#so-g3", "#so-g4", "#so-g5", "#so-foot"].forEach((r) => tl.set(r, { autoAlpha: 0 }, 0));
    const rows = { 1: ["#so-g1"], 2: ["#so-g2"], 3: ["#so-g3", "#so-g4"] };
    [1, 2, 3].forEach((k) => {
      const t = 1.6 + (k - 1) * 1.5;
      fade(tl, "#so-r" + k, t, 0.4, { x: -24, y: 0 });
      draw(tl, "#so-b" + k, t + 0.3, 0.45, "power2.in");
      tl.fromTo("#so-hit" + k, { opacity: 0 }, { opacity: 0.95, duration: 0.14, repeat: 1, yoyo: true }, t + 0.72);
      rows[k].forEach((r, j) => tl.to(r, { autoAlpha: 1, duration: 0.3 }, t + 0.9 + j * 0.2));
    });
    draw(tl, "#so-out", 6.2, 0.5);
    tl.to("#so-g5", { autoAlpha: 1, duration: 0.3 }, 6.3);
    tl.to("#so-foot", { autoAlpha: 1, duration: 0.4 }, 6.7);
    wipe(tl, "#so-l4", 6.9);
    pad(tl, 8.8);
  };

  // ---- 04 PROTOTYPE: the recording plays; the headline number counts up ----
  S["s-demo"] = (tl, ctx) => {
    wipe(tl, "#de-l1", 0.2);
    fade(tl, "#de-frame", 0.4, 0.5, { y: 0 });
    fade(tl, "#de-lab", 1.0); fade(tl, "#de-fig", 1.0);
    count(tl, $("#de-fig [data-count]"), 1.2, 1.6);
    fade(tl, "#de-ub", 2.8); count(tl, $("#de-ub [data-count]"), 2.9, 1.2);
    fade(tl, "#de-sim", 3.2);
    wipe(tl, "#de-head", 3.6, 0.9);
    pad(tl, Math.max(8, 0.6 + (ctx.demoSeconds || 0)));
  };

  // ---- 05 VALUE: buyers list in; the report / retrain / re-test loop turns, versions tick ----
  S["s-value"] = (tl) => {
    wipe(tl, "#va-l0", 0.2);
    [1, 2, 3, 4, 5].forEach((i) => fade(tl, "#va-c" + i, 0.9 + (i - 1) * 0.5, 0.4, { x: -30, y: 0 }));
    draw(tl, "#va-ring", 3.6, 1.1);
    fade(tl, "#va-ver", 3.8); fade(tl, "#va-dot", 3.8, 0.2, { y: 0 });
    const p = { a: 0 }, dot = $("#va-dot"), ver = $("#va-ver");
    const place = () => {
      const r = (p.a * Math.PI) / 180;
      dot.setAttribute("cx", 1440 + 200 * Math.sin(r)); dot.setAttribute("cy", 555 - 200 * Math.cos(r));
      ver.textContent = "v" + Math.min(3, 1 + Math.floor((p.a + 1) / 360));
    };
    place();
    tl.fromTo(p, { a: 0 }, { a: 720, duration: 4.4, ease: "power1.inOut", onUpdate: place }, 4.0);
    fade(tl, "#va-r1", 4.0, 0.3); fade(tl, "#va-r2", 4.9, 0.3); fade(tl, "#va-r3", 5.5, 0.3);
    wipe(tl, "#va-l9", 6.3);
    pad(tl, 8.8);
  };

  // ---- 06 FIT: a swath sweeps the globe; four uses of Copernicus; checksum flips to mismatch ----
  S["s-fit"] = (tl) => {
    wipe(tl, "#fi-l1", 0.2);
    fade(tl, "#fi-globe", 0.5, 0.6, { y: 0 });
    tl.fromTo("#fi-swath .swath", { attr: { height: 0 } }, { attr: { height: 620 }, duration: 2.4, ease: "none" }, 1.0);
    tl.fromTo("#fi-sat", { attr: { cy: 330 }, autoAlpha: 1 }, { attr: { cy: 950 }, duration: 2.4, ease: "none" }, 1.0);
    tl.fromTo("#fi-scan", { attr: { y: 330 }, autoAlpha: 0 }, { attr: { y: 936 }, autoAlpha: 1, duration: 1.6, ease: "none", repeat: 2 }, 3.4);
    fade(tl, "#fi-satlab", 1.4);
    tl.to("#fi-sat", { autoAlpha: 0, duration: 0.3 }, 3.4);
    fade(tl, "#fi-l2", 2.0);
    [1, 2, 3, 4].forEach((i) => fade(tl, "#fi-c" + i, 2.6 + (i - 1) * 0.45, 0.35, { y: 0, scale: 0.8 }));
    fade(tl, "#fi-hash", 4.7);
    const orig = "9f2c41d07ab35e88c6", idx = 7, hex = "0123456789abcdef";
    const h2 = $("#fi-h2"), state = $("#fi-state"), p = { v: 0 };
    const paint = () => {
      let ch = orig[idx], flipped = p.v > 0;
      if (p.v > 0 && p.v < 1) ch = hex[Math.floor(p.v * 23) % 16]; else if (p.v >= 1) ch = "e";
      h2.innerHTML = orig.slice(0, idx) + (flipped ? '<b class="flip">' + ch + "</b>" : ch) + orig.slice(idx + 1);
      state.textContent = p.v >= 1 ? "MISMATCH" : "MATCH";
      state.classList.toggle("bad", p.v >= 1);
    };
    paint();
    tl.fromTo(p, { v: 0 }, { v: 1, duration: 0.9, ease: "none", onUpdate: paint }, 6.0);
    tl.fromTo("#fi-state", { scale: 1 }, { scale: 1.12, duration: 0.12, repeat: 3, yoyo: true, immediateRender: false }, 6.9);
    wipe(tl, "#fi-l3", 7.1);
    pad(tl, 9);
  };

  // ---- 07 NOVELTY: noise leaves the surrogate, is forced through the integer gate, reaches an unseen target ----
  S["s-novel"] = (tl, ctx) => {
    const rnd = prng(5), sig = [];
    for (let x = 396; x <= 1524; x += 6) {
      const u = (x - 396) / 60;
      sig.push([x, 455 + 46 * Math.sin(u * 1.7) + 24 * Math.sin(u * 4.3 + 1) + (rnd() - 0.5) * 10]);
    }
    const a = sig.filter((q) => q[0] <= 960), b = sig.filter((q) => q[0] >= 960);
    $("#no-wave").setAttribute("d", "M" + a.map((q) => q[0] + " " + q[1].toFixed(1)).join(" L"));
    let d = "", last = null; // sample-and-hold, snapped to integer levels
    b.forEach((q, i) => { if (i % 5 === 0) { const y = 455 + Math.round((q[1] - 455) / 22) * 22; d += (last === null ? "M" + q[0] + " " + y : " V" + y); last = y; } d += " H" + q[0]; });
    $("#no-step").setAttribute("d", d);

    wipe(tl, "#no-l0", 0.2);
    fade(tl, "#no-sur", 0.8); fade(tl, "#no-l1", 1.1);
    draw(tl, "#no-wave", 1.4, 1.3, "none");
    fade(tl, "#no-gate", 2.5, 0.4, { y: 0 }); fade(tl, "#no-l2", 2.8);
    draw(tl, "#no-step", 2.9, 1.5, "none");
    fade(tl, "#no-tar", 3.4);
    tl.to("#no-tar rect", { stroke: ctx.accent, strokeWidth: 5, duration: 0.15, repeat: 3, yoyo: true }, 4.4);
    fade(tl, "#no-verdict", 4.9, 0.3); fade(tl, "#no-l3", 5.0);
    fade(tl, "#no-l4", 6.3);
    pad(tl, 8.5);
  };

  // ---- 08 BUSINESS: three revenue steps; the roadmap draws itself, milestones land as the line reaches them ----
  S["s-biz"] = (tl) => {
    const road = $("#bi-road"), len = road.getTotalLength();
    wipe(tl, "#bi-l0", 0.2);
    [1, 2, 3].forEach((i) => fade(tl, "#bi-s" + i, 0.9 + (i - 1) * 0.55, 0.45, { x: -30, y: 0 }));
    const T0 = 3.0, D = 3.6;
    draw(tl, road, T0, D, "none");
    [1, 2, 3, 4, 5].forEach((k) => {
      const f = (k - 1) / 4, pt = road.getPointAtLength(len * f), gEl = $("#bi-m" + k);
      const x = pt.x, y = pt.y, side = k === 3 || k === 4, tx = side ? x + 24 : x;
      if (side) gEl.querySelectorAll(".what, .more").forEach((t) => (t.style.textAnchor = "end"));
      gEl.querySelector("circle").setAttribute("cx", x); gEl.querySelector("circle").setAttribute("cy", y);
      const set = (cls, dy) => { const t = gEl.querySelector("." + cls); t.setAttribute("x", tx); t.setAttribute("y", y + dy); };
      set("yr", 58); set("what", -70); set("more", -32);
      tl.fromTo(gEl, { autoAlpha: 0, y: 16 }, { autoAlpha: 1, y: 0, duration: 0.45, ease: "back.out(2)" }, T0 + D * f - (k === 1 ? 0 : 0.1));
    });
    pad(tl, 8.5);
  };

  // ---- 09 PROGRESS: Friday-to-Sunday bar fills; items tick; counters land ----
  S["s-progress"] = (tl) => {
    wipe(tl, "#pg-l0", 0.2);
    draw(tl, "#pg-fill", 0.8, 4.2, "none");
    const items = document.querySelectorAll("#pg-list li");
    items.forEach((li, i) => {
      const t = 1.0 + i * (3.8 / Math.max(1, items.length));
      fade(tl, li, t, 0.35, { x: -24, y: 0 });
      tl.fromTo(li.querySelector(".box"), { scale: 0.4 }, { scale: 1, duration: 0.3, ease: "back.out(3)" }, t + 0.1);
    });
    [1, 2, 3].forEach((k) => { fade(tl, "#pg-k" + k, 1.8 + k * 0.6); count(tl, $("#pg-k" + k + " [data-count]"), 1.9 + k * 0.6, 1.0); });
    fade(tl, "#pg-tools", 4.6); fade(tl, "#pg-sim", 4.8);
    wipe(tl, "#pg-l9", 5.3);
    pad(tl, 7.5);
  };

  // ---- 10 TEAM: each portrait is scanned in; closing line ----
  S["s-team"] = (tl) => {
    document.querySelectorAll("#team .member").forEach((m, i) => {
      const t = 0.3 + i * 0.6;
      fade(tl, m, t, 0.3, { y: 0 });
      tl.fromTo(m.querySelector(".photo-in"), { clipPath: "inset(0 0 100% 0)" }, { clipPath: "inset(0 0 0% 0)", duration: 0.9, ease: "none" }, t);
      tl.fromTo(m.querySelector(".scan"), { top: "0%", autoAlpha: 1 }, { top: "100%", duration: 0.9, ease: "none" }, t);
      tl.to(m.querySelector(".scan"), { autoAlpha: 0, duration: 0.1 }, t + 0.9);
      fade(tl, m.querySelector(".who"), t + 0.5, 0.4, { x: -16, y: 0 });
    });
    wipe(tl, "#te-l9", 2.8, 0.9);
    fade(tl, "#te-brand", 3.7);
    pad(tl, 6);
  };
})();
