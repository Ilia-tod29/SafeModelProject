/*
 * One GSAP timeline per slide. Every motion lives in the timeline (nothing runs on its own clock),
 * so a slide can be played live, replayed, or stepped frame by frame for the video export.
 * Each builder receives (tl, ctx). ctx = { data, isTBD, accent, lost, text, dim, rule, imgClean, imgAfter, demoSeconds }.
 */
(function () {
  const S = (window.SMP_SLIDES = {});
  const $ = (s) => document.querySelector(s);
  const NS = "http://www.w3.org/2000/svg";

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
  // counts up to the number bound from data.json; leaves placeholders alone
  const count = (tl, el, at, d = 1.4) => {
    if (!el || el._target == null) return;
    const p = { v: 0 };
    el.textContent = "0";
    tl.fromTo(p, { v: 0 }, { v: el._target, duration: d, ease: "power2.out", onUpdate: () => (el.textContent = String(Math.round(p.v))) }, at);
  };
  const pad = (tl, total) => { if (tl.duration() < total) tl.to({}, { duration: total - tl.duration() }, tl.duration()); };
  const svg = (parent, tag, attrs, text) => { const e = document.createElementNS(NS, tag); for (const k in attrs) e.setAttribute(k, attrs[k]); if (text != null) e.textContent = text; parent.appendChild(e); return e; };

  // ---- 01 WHY: one real chip, two detectors; the crafted noise rises, A's boxes blink out, B's mostly hold ----
  S["s-hook"] = (tl, ctx) => {
    const chip = ctx.data.chip || {};
    const st = { img: 0, shown: 0, level: 0 };
    const B = 38;
    const panels = ["a", "b"].map((k) => {
      const cv = $("#radar-" + k), side = chip[k] || { boxes: [], clean: 0 };
      const boxes = side.boxes.slice();
      const lostIdx = boxes.map((b, i) => (b.status === "lost" ? i : -1)).filter((i) => i >= 0);
      // each lost box goes at its own noise level, spread over the rise
      const at = {}; lostIdx.forEach((i, j) => (at[i] = 0.25 + (0.65 * (j + 1)) / (lostIdx.length + 0.5)));
      return { g: cv.getContext("2d"), W: cv.width, boxes, at, out: $("#hk-" + k + "-n") };
    });
    const render = () => {
      panels.forEach((p) => {
        const { g, W } = p;
        g.globalAlpha = 1; g.fillStyle = "#000"; g.fillRect(0, 0, W, W);
        if (ctx.imgClean) { g.globalAlpha = st.img; g.drawImage(ctx.imgClean, 0, 0, W, W); }
        if (ctx.imgAfter && st.level > 0) { g.globalAlpha = st.img * st.level; g.drawImage(ctx.imgAfter, 0, 0, W, W); }
        g.globalAlpha = 1;
        const n = Math.min(p.boxes.length, Math.floor(st.shown * p.boxes.length + 1e-6));
        let lost = 0;
        p.boxes.forEach((b, i) => {
          if (i >= n) return;
          const cx = b.x * W, cy = b.y * W, t = p.at[i];
          let col = ctx.accent, a = 1, dash = [];
          if (t != null && st.level >= t) {
            const d = st.level - t; col = ctx.lost; lost++;
            if (d < 0.08) a = Math.floor(d / 0.02) % 2 ? 0.2 : 1; else { a = 0.9; dash = [5, 5]; }
          }
          g.globalAlpha = a; g.strokeStyle = col; g.lineWidth = 3; g.setLineDash(dash);
          g.strokeRect(cx - B / 2, cy - B / 2, B, B); g.setLineDash([]); g.globalAlpha = 1;
        });
        p.out.textContent = String(n - lost);
        p.out.style.color = lost ? ctx.lost : "";
      });
      $("#hk-meter-fill").style.width = st.level * 100 + "%";
    };
    render();
    tl.eventCallback("onUpdate", render);

    fade(tl, "#hk-a .radar", 0, 0.5, { y: 0 }); fade(tl, "#hk-b .radar", 0, 0.5, { y: 0 });
    tl.fromTo(st, { img: 0 }, { img: 1, duration: 0.9, ease: "power1.out" }, 0);
    wipe(tl, "#hk-l1", 0.3); fade(tl, "#hk-cap", 0.6);
    wipe(tl, "#hk-l2", 1.5);
    fade(tl, "#hk-a > .label", 1.6, 0.4); fade(tl, "#hk-b > .label", 1.9, 0.4);
    fade(tl, "#hk-a .duo-count", 1.8, 0.4); fade(tl, "#hk-b .duo-count", 2.1, 0.4);
    tl.fromTo(st, { shown: 0 }, { shown: 1, duration: 1.3, ease: "power1.inOut" }, 1.9);
    wipe(tl, "#hk-l3", 3.8); fade(tl, "#hk-meter", 4.0);
    tl.fromTo(st, { level: 0 }, { level: 1, duration: 3.4, ease: "none" }, 4.3);
    wipe(tl, "#hk-l4", 7.9);
    pad(tl, 10);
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

  // ---- 03 SOLUTION: each probe fires into the model in turn and fills its rows of the report ----
  S["s-solution"] = (tl) => {
    wipe(tl, "#so-l0", 0.2);
    fade(tl, "#so-model", 0.7); fade(tl, "#so-report", 1.0);
    ["#so-g1", "#so-g2", "#so-g3", "#so-g4", "#so-g5", "#so-foot"].forEach((r) => tl.set(r, { autoAlpha: 0 }, 0));
    fade(tl, "#so-r1", 1.6, 0.4, { x: -24, y: 0 });
    draw(tl, "#so-b1", 1.9, 0.45, "power2.in");
    tl.fromTo("#so-hit1", { opacity: 0 }, { opacity: 0.95, duration: 0.14, repeat: 3, yoyo: true }, 2.32);
    tl.to("#so-g1", { autoAlpha: 1, duration: 0.3 }, 2.6); tl.to("#so-g2", { autoAlpha: 1, duration: 0.3 }, 2.9);
    [2, 3].forEach((k) => {
      const t = 3.6 + (k - 2) * 1.1;
      fade(tl, "#so-r" + k, t, 0.4, { x: -24, y: 0 });
      draw(tl, "#so-b" + k, t + 0.3, 0.4, "power2.in");
      tl.fromTo("#so-hit" + k, { opacity: 0 }, { opacity: 0.95, duration: 0.12, repeat: 3, yoyo: true }, t + 0.68);
      tl.to("#so-g" + (k + 1), { autoAlpha: 1, duration: 0.3 }, t + 0.8);
    });
    draw(tl, "#so-out", 6.0, 0.5);
    tl.to("#so-g5", { autoAlpha: 1, duration: 0.3 }, 6.1);
    tl.to("#so-foot", { autoAlpha: 1, duration: 0.4 }, 6.5);
    wipe(tl, "#so-l4", 6.8);
    pad(tl, 8.8);
  };

  // ---- 04 PROTOTYPE: the recording plays; A's loss counts up and its bar grows, B's stays at zero ----
  S["s-demo"] = (tl, ctx) => {
    const o = ctx.data.overall || {};
    wipe(tl, "#de-l1", 0.2);
    fade(tl, "#de-frame", 0.4, 0.5, { y: 0 });
    fade(tl, "#de-a", 1.0); count(tl, $("#de-a [data-count]"), 1.2, 1.6);
    tl.fromTo("#de-a-bar", { width: "0%" }, { width: ((o.a && o.a.pct) || 0) + "%", duration: 1.6, ease: "power2.out" }, 1.2);
    fade(tl, "#de-b", 3.0); count(tl, $("#de-b [data-count]"), 3.1, 0.6);
    tl.fromTo("#de-b-bar", { width: "0%" }, { width: ((o.b && o.b.pct) || 0) + "%", duration: 0.8, ease: "power2.out" }, 3.1);
    fade(tl, "#de-sim", 3.4);
    wipe(tl, "#de-head", 4.2, 0.9);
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

  // ---- 06 FIT: a swath sweeps the globe; four uses of Copernicus; one byte changes and the checksum flags it ----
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
    fade(tl, "#fi-note", 7.6);
    pad(tl, 9.4);
  };

  // ---- 07 NOVELTY: the measured curves draw themselves. A climbs past its safe limit, B holds longer, full access has no limit ----
  S["s-novel"] = (tl, ctx) => {
    const d = ctx.data, sw = d.sweep || { a: [], b: [] }, root = $("#no-chart");
    const X0 = 216, X1 = 900, Y0 = 820, Y1 = 380;            // plot box
    const lv = sw.a.map((q) => q.strength);
    const lx = (s) => { const a = Math.log2(lv[0]), b = Math.log2(lv[lv.length - 1]); return X0 + 60 + ((Math.log2(s) - a) / (b - a || 1)) * (X1 - X0 - 120); };
    const ly = (r) => Y0 - r * (Y0 - Y1);
    // strength labels: dB for crafted noise, 1/looks for speckle
    const dB = /db/i.test(sw.unit || "") || (d.test && d.test.kind === "perturbation");
    const frac = (s) => (dB ? String(+s.toFixed(2)) : s >= 1 ? "1" : "1/" + Math.round(1 / s));

    const grid = svg(root, "g", { id: "no-grid", class: "grid" });
    [0, 0.5, 1].forEach((r) => { svg(grid, "path", { d: `M${X0} ${ly(r)} H${X1}` }); svg(grid, "text", { x: X0 - 18, y: ly(r) + 8, "text-anchor": "end" }, r * 100 + "%"); });
    lv.forEach((s) => svg(grid, "text", { x: lx(s), y: Y0 + 44, "text-anchor": "middle" }, frac(s)));
    svg(grid, "text", { x: X0, y: Y1 - 40, class: "axis-title" }, "SHIPS LOST");
    svg(grid, "text", { x: (X0 + X1) / 2, y: Y0 + 92, "text-anchor": "middle", class: "axis-title" },
      dB ? "CRAFTED NOISE, MAX dB PER PIXEL →" : "ADDED SPECKLE (1 / LOOKS) →");
    svg(grid, "text", { x: X1, y: Y1 - 40, "text-anchor": "end", class: "axis-title" }, String((d.chip && d.chip.chip_id) || "").toUpperCase() + " · REAL RUNS");

    const series = (key, cls, hollow, name) => {
      const pts = (sw[key] || []).map((q) => [lx(q.strength), ly(q.vanish_rate)]);
      const g = svg(root, "g", { class: "series " + cls });
      const path = svg(g, "path", { d: "M" + pts.map((q) => q[0].toFixed(1) + " " + q[1].toFixed(1)).join(" L") });
      const dots = pts.map((q) => svg(g, "circle", { cx: q[0], cy: q[1], r: 8, class: hollow ? "hollow" : "" }));
      const last = pts[pts.length - 1] || [X1, Y0], end = (sw[key] || [])[pts.length - 1] || { vanish_rate: 0 };
      const lab = svg(g, "g", { class: "endlabel" });
      svg(lab, "rect", { x: last[0] + 22, y: last[1] - 13, width: 22, height: 6, class: "swatch" });
      svg(lab, "text", { x: last[0] + 54, y: last[1] + 2 }, (name || key.toUpperCase()) + "  " + Math.round(end.vanish_rate * 100) + "%");
      return { path, dots, lab };
    };
    const A = series("a", "sa", false), Bs = series("b", "sb", true);
    const W = (sw.a_full_access || []).length ? series("a_full_access", "sw", true, "A · FULL ACCESS") : null;
    // the end labels of A and A-with-full-access sit close together: keep them apart
    if (W) {
      W.lab.setAttribute("transform", "translate(0 -18)");
      A.lab.setAttribute("transform", "translate(0 18)");
    }

    let lim = null;
    if (sw.safe_up_to != null) {
      lim = svg(root, "g", { id: "no-limit", class: "limit" });
      svg(lim, "path", { d: `M${lx(sw.safe_up_to)} ${Y0} V${Y1 - 6}` });
      // two short lines, high up: clear of the curves that rise to the right of the limit
      svg(lim, "text", { x: lx(sw.safe_up_to) + 14, y: ly(0.86) }, "A · SAFE");
      svg(lim, "text", { x: lx(sw.safe_up_to) + 14, y: ly(0.86) + 30 }, "UP TO " + frac(sw.safe_up_to) + (dB ? " dB" : ""));
    }

    const line = (s, at, dur) => {
      draw(tl, s.path, at, dur, "none");
      s.dots.forEach((c, i) => tl.fromTo(c, { autoAlpha: 0, scale: 0, transformOrigin: "50% 50%" }, { autoAlpha: 1, scale: 1, duration: 0.25, ease: "back.out(3)" }, at + (dur * i) / Math.max(1, s.dots.length - 1)));
      fade(tl, s.lab, at + dur, 0.3, { y: 0 });
    };
    wipe(tl, "#no-l0", 0.2);
    fade(tl, "#no-grid", 0.8, 0.5, { y: 0 });
    line(A, 1.5, 2.2);
    if (lim) { fade(tl, lim, 3.9, 0.4, { y: 0 }); }
    fade(tl, "#no-l1", 4.0);
    line(Bs, 5.0, 1.4); fade(tl, "#no-l2", 5.2);
    if (W) line(W, 6.6, 1.0);
    fade(tl, "#no-l3", 7.1);
    fade(tl, "#no-l4", 8.0);
    pad(tl, 9.6);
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
      const x = pt.x, y = pt.y, sideLab = k === 3 || k === 4, tx = sideLab ? x + 24 : x;
      if (sideLab) gEl.querySelectorAll(".what, .more").forEach((t) => (t.style.textAnchor = "end"));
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
