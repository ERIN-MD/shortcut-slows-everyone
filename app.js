// DRAFT - author to review, understand and edit the core before submitting
// Hack Club explorable: "The Shortcut That Slows Everyone Down" (Braess's paradox)
//
// Playable-post structure: curiosity hook -> predict (locked before reveal)
// -> YOU open the shortcut and watch drivers migrate 65 -> 81 live ->
// sandbox (design your own network) -> one-paragraph twist + quiz.
//
// MATH MODEL
//   Start --(variable, flowSA/100)--> A --(constant 45)--> End   (upper)
//   Start --(constant 45)--> B --(variable, flowBT/100)--> End   (lower)
//   optional shortcut: A --(shortcutMin + tollMin)--> B          (zigzag)
// Shares u/l/z sum to 1. flowSA=(u+z)N, flowBT=(l+z)N.
// Defaults (shortcutMin=1, tollMin=0, N=4000): closed eq 65, open eq 81,
// system optimum 64.8 at z=0.10. Verified in Node.

function normShares(u, l, z) {
  const uu = Math.max(0, u || 0), ll = Math.max(0, l || 0), zz = Math.max(0, z || 0);
  const s = uu + ll + zz;
  return s > 0 ? { u: uu / s, l: ll / s, z: zz / s } : { u: 0, l: 0, z: 0 };
}

function routeTimes(N, u, l, z, opts) {
  const o = opts || {};
  const shortcutMin = o.shortcutMin == null ? 1 : o.shortcutMin;
  const tollMin = o.tollMin == null ? 0 : o.tollMin;
  const s = normShares(u, l, z);
  const flowSA = (s.u + s.z) * N;
  const flowBT = (s.l + s.z) * N;
  return {
    upper: flowSA / 100 + 45,
    lower: 45 + flowBT / 100,
    zigzag: flowSA / 100 + shortcutMin + tollMin + flowBT / 100
  };
}

function averageTime(N, u, l, z, opts) {
  const s = normShares(u, l, z);
  const t = routeTimes(N, u, l, z, opts);
  if (s.u + s.l + s.z <= 0) return t.upper;
  return s.u * t.upper + s.l * t.lower + s.z * t.zigzag;
}

// Wardrop equilibrium by iterative best response: shift small masses from
// slower routes to a fastest route until nobody wants to move.
function equilibrium(N, shortcutOpen, opts) {
  let u = shortcutOpen ? 1 / 3 : 0.5;
  let l = shortcutOpen ? 1 / 3 : 0.5;
  let z = shortcutOpen ? 1 / 3 : 0;
  const step = 0.005;
  for (let i = 0; i < 4000; i++) {
    const t = routeTimes(N, u, l, z, opts);
    const times = [t.upper, t.lower, t.zigzag];
    const shares = [u, l, z];
    const usable = shortcutOpen ? times : [times[0], times[1], Infinity];
    const minT = Math.min.apply(null, usable);
    const maxUsed = Math.max.apply(null, usable.map(function (x, r) {
      return shares[r] > 1e-9 ? x : -Infinity;
    }));
    if (maxUsed - minT < 1e-4) break;
    let moved = false;
    const best = usable.indexOf(minT);
    for (let r = 0; r < 3; r++) {
      if (!shortcutOpen && r === 2) continue;
      if (times[r] > minT + 1e-6 && shares[r] > 1e-9 && r !== best) {
        const d = Math.min(step, shares[r]);
        shares[r] -= d; shares[best] += d; moved = true;
      }
    }
    u = shares[0]; l = shares[1]; z = shares[2];
    if (!moved) break;
  }
  if (!shortcutOpen) z = 0;
  return { u: u, l: l, z: z, avg: averageTime(N, u, l, z, opts),
           times: routeTimes(N, u, l, z, opts) };
}

// System optimum by grid search over zigzag share (u = l by symmetry).
function systemOptimum(N, opts) {
  let bestZ = 0, bestAvg = Infinity;
  for (let z = 0; z <= 1.0001; z += 0.005) {
    const rest = (1 - z) / 2;
    const avg = averageTime(N, rest, rest, z, opts);
    if (avg < bestAvg) { bestAvg = avg; bestZ = z; }
  }
  return { z: bestZ, avg: bestAvg };
}

if (typeof module !== "undefined") {
  module.exports = { routeTimes, averageTime, equilibrium, systemOptimum };
}

// ---------------------------------------------------------------------------
// Browser UI
// ---------------------------------------------------------------------------
if (typeof document !== "undefined") {
  (function () {
    "use strict";
    const $ = function (id) { return document.getElementById(id); };
    const canvas = $("map");
    const els = {
      avg: $("avg-time"), upper: $("upper-time"), lower: $("lower-time"),
      zigzag: $("zigzag-time"), baseline: $("baseline-result"),
      predict: $("predict-result"), toggle: $("shortcut-toggle"),
      shortcut: $("shortcut-result"), drivers: $("drivers"),
      driversOut: $("drivers-out"), share: $("zigzag-share"),
      shareOut: $("share-out"), shortcutMin: $("shortcut-min"),
      shortcutMinOut: $("shortcut-min-out"), toll: $("toll"),
      tollOut: $("toll-out"), challenge: $("challenge-result"),
      best: $("best-avg"), yourBest: $("your-best"),
      quiz: $("quiz-result"), live: $("live"),
      before: $("compare-before"), after: $("compare-after"),
      free: $("free-choice-btn"), dispatch: $("dispatch-btn"),
      reset: $("reset-btn")
    };
    const ctx = canvas && canvas.getContext ? canvas.getContext("2d") : null;

    const state = {
      drivers: 4000, shortcutOpen: false, shareZ: 0,
      shortcutMin: 1, tollMin: 0,
      prediction: null, revealed: false, yourBest: null
    };
    let reduceMotion = false;
    let cancelAnim = null;

    function opts() { return { shortcutMin: state.shortcutMin, tollMin: state.tollMin }; }
    function fmt(x) {
      const r = Math.round(x * 10) / 10;
      return (Math.abs(r % 1) < 0.05 ? Math.round(r) : r.toFixed(1)) + " min";
    }
    function announce(m) { if (els.live) els.live.textContent = m; }
    function shares() {
      if (!state.shortcutOpen) return { u: 0.5, l: 0.5, z: 0 };
      const z = Math.min(1, Math.max(0, state.shareZ));
      return { u: (1 - z) / 2, l: (1 - z) / 2, z: z };
    }

    // Animated migration: ease shareZ so drivers visibly switch routes and
    // the average counter ticks live. Reduced motion = instant jump.
    function animateShare(toZ, durationMs, onDone) {
      if (cancelAnim) { cancelAnim(); cancelAnim = null; }
      const fromZ = state.shareZ;
      if (reduceMotion || typeof requestAnimationFrame === "undefined" ||
          Math.abs(toZ - fromZ) < 0.001) {
        state.shareZ = toZ; update();
        if (onDone) onDone();
        return;
      }
      let raf = 0, start = null, cancelled = false;
      cancelAnim = function () { cancelled = true; if (raf && typeof cancelAnimationFrame !== "undefined") cancelAnimationFrame(raf); };
      function frame(now) {
        if (cancelled) return;
        if (start === null) start = now;
        const p = Math.min(1, (now - start) / durationMs);
        const e = p < 0.5 ? 4 * p * p * p : 1 - Math.pow(-2 * p + 2, 3) / 2;
        state.shareZ = fromZ + (toZ - fromZ) * e;
        if (els.share) els.share.value = String(Math.round(state.shareZ * 100));
        update();
        if (p < 1) { raf = requestAnimationFrame(frame); }
        else { cancelAnim = null; if (onDone) onDone(); }
      }
      raf = requestAnimationFrame(frame);
    }

    function narration(z, avg) {
      if (z < 0.05) return "The shortcut is open. Watch the drivers notice it\u2026";
      if (z < 0.45) return "Drivers are switching. The bridges are emptying, the crowded roads are filling\u2026 average " + fmt(avg) + " and climbing.";
      if (z < 0.9) return "Almost everyone is on the shortcut now. Both crowded roads carry nearly all 4,000 drivers\u2026";
      return "Everyone took it. 40 + 1 + 40 = 81 minutes \u2014 16 minutes SLOWER than before your shortcut. And no lone driver gains by switching back (the old routes would take 85).";
    }

    function update() {
      const N = state.drivers, s = shares(), o = opts();
      const t = routeTimes(N, s.u, s.l, s.z, o);
      const avg = averageTime(N, s.u, s.l, s.z, o);
      const closed = equilibrium(N, false, o);

      if (els.upper) els.upper.textContent = fmt(t.upper);
      if (els.lower) els.lower.textContent = fmt(t.lower);
      if (els.zigzag) els.zigzag.textContent = state.shortcutOpen ? fmt(t.zigzag) : "\u2014";
      if (els.avg) {
        els.avg.textContent = fmt(avg);
        els.avg.classList.toggle("bad", avg > closed.avg + 2);
        els.avg.classList.toggle("good", state.shortcutOpen && avg < closed.avg - 0.05);
      }
      if (els.baseline) {
        els.baseline.textContent = "Before: " + N.toLocaleString("en-US") +
          " drivers, no shortcut, average " + fmt(closed.avg) + ". That's your baseline to beat.";
      }
      if (els.toggle) {
        els.toggle.setAttribute("aria-pressed", String(state.shortcutOpen));
        els.toggle.textContent = state.shortcutOpen ? "Close the shortcut" : "Open the shortcut";
      }
      if (els.before) els.before.classList.toggle("selected", !state.shortcutOpen);
      if (els.after) els.after.classList.toggle("selected", state.shortcutOpen);
      if (els.driversOut) els.driversOut.textContent = N.toLocaleString("en-US");
      if (els.shareOut) els.shareOut.textContent = Math.round(s.z * 100) + "%";
      if (els.shortcutMinOut) els.shortcutMinOut.textContent = state.shortcutMin + " min";
      if (els.tollOut) els.tollOut.textContent = state.tollMin + " min";

      // Challenge + bests (only count open-shortcut states you reached).
      if (state.shortcutOpen && (state.yourBest === null || avg < state.yourBest)) {
        state.yourBest = avg;
      }
      if (els.yourBest) els.yourBest.textContent = state.yourBest === null ? "none yet" : fmt(state.yourBest);
      const opt = systemOptimum(N, o);
      if (els.best) els.best.textContent = fmt(opt.avg) + " (at " + Math.round(opt.z * 100) + "% via shortcut)";
      if (els.challenge) {
        if (!state.shortcutOpen) {
          els.challenge.textContent = "Shortcut's closed: " + fmt(avg) + ". Open it, then keep the average under 66 by designing the city.";
          els.challenge.className = "result info";
        } else if (avg < 66) {
          els.challenge.textContent = "Challenge met: " + fmt(avg) + " with the shortcut open. " +
            (avg <= opt.avg + 0.15 ? "That's basically the optimum \u2014 you found what selfish drivers couldn't." :
             "Can you get closer to " + fmt(opt.avg) + "?");
          els.challenge.className = "result success";
        } else {
          els.challenge.textContent = "Average " + fmt(avg) + " \u2014 over 66. Fewer drivers on the shortcut, a toll, or a slower shortcut might fix what freedom broke.";
          els.challenge.className = "result warning";
        }
      }
      drawMap(s);
    }

    // --- Predict BEFORE reveal: toggle stays disabled until a guess. ---
    const predictBtns = document.querySelectorAll(".predict-btn");
    predictBtns.forEach(function (btn) {
      btn.addEventListener("click", function () {
        predictBtns.forEach(function (b) { b.classList.remove("selected"); });
        btn.classList.add("selected");
        state.prediction = btn.getAttribute("data-predict");
        if (els.toggle) els.toggle.disabled = false;
        if (els.predict) {
          els.predict.textContent = state.revealed
            ? "Prediction updated. Flip Before/After above the map to feel it again."
            : "Locked in: \u201C" + btn.textContent.trim() + "\u201D Now cut the ribbon below \u2014 open it yourself.";
          els.predict.className = "result info";
        }
        announce("Prediction locked in. The open button is unlocked.");
      });
    });

    function openShortcut(animated) {
      state.shortcutOpen = true;
      const eq = equilibrium(state.drivers, true, opts());
      if (els.shortcut) els.shortcut.className = "result warning";
      animateShare(eq.z, animated ? 2800 : 0, function () {
        state.revealed = true;
        const avg = averageTime(state.drivers, shares().u, shares().l, shares().z, opts());
        if (els.shortcut) {
          els.shortcut.textContent = narration(1, avg) +
            (state.prediction === "slower" ? " You called it." :
             state.prediction ? " Your prediction said otherwise \u2014 that's the paradox." : "");
        }
        announce("Shortcut open. Average trip " + fmt(avg) + ".");
        update();
      });
      // Live narration while migrating.
      if (animated && !reduceMotion) {
        const iv = setInterval(function () {
          if (!state.shortcutOpen || !cancelAnim) { clearInterval(iv); return; }
          const s = shares();
          if (els.shortcut) els.shortcut.textContent = narration(s.z,
            averageTime(state.drivers, s.u, s.l, s.z, opts()));
        }, 450);
      } else if (els.shortcut) {
        els.shortcut.textContent = narration(state.shareZ, 81);
      }
      update();
    }
    function closeShortcut(animated) {
      const finish = function () {
        state.shortcutOpen = false; state.shareZ = 0;
        if (els.share) els.share.value = "0";
        if (els.shortcut) {
          els.shortcut.textContent = "Closed. Everyone's back to " +
            fmt(equilibrium(state.drivers, false, opts()).avg) +
            " \u2014 removing a road just made your city faster.";
          els.shortcut.className = "result success";
        }
        announce("Shortcut closed.");
        update();
      };
      if (animated && state.shareZ > 0) animateShare(0, 1600, finish);
      else finish();
    }

    if (els.toggle) els.toggle.addEventListener("click", function () {
      if (state.shortcutOpen) closeShortcut(true); else openShortcut(true);
    });
    // Instant Before/After compare flip (no animation, no lecture).
    if (els.before) els.before.addEventListener("click", function () {
      if (cancelAnim) { cancelAnim(); cancelAnim = null; }
      state.shortcutOpen = false; state.shareZ = 0;
      if (els.share) els.share.value = "0";
      if (els.shortcut) { els.shortcut.textContent = "Before: no shortcut, average " + fmt(equilibrium(state.drivers, false, opts()).avg) + "."; els.shortcut.className = "result info"; }
      update();
    });
    if (els.after) els.after.addEventListener("click", function () {
      if (cancelAnim) { cancelAnim(); cancelAnim = null; }
      if (!state.prediction && els.toggle) { /* compare still allowed; predict gate is for the ceremony */ }
      state.shortcutOpen = true;
      state.shareZ = equilibrium(state.drivers, true, opts()).z;
      state.revealed = true;
      if (els.share) els.share.value = String(Math.round(state.shareZ * 100));
      if (els.shortcut) { els.shortcut.textContent = narration(state.shareZ, averageTime(state.drivers, shares().u, shares().l, shares().z, opts())); els.shortcut.className = "result warning"; }
      update();
    });

    // --- Sandbox controls ---
    function bindRange(el, fn) {
      if (!el) return;
      el.addEventListener("input", function () {
        if (cancelAnim) { cancelAnim(); cancelAnim = null; }
        fn(parseInt(el.value, 10) || 0);
        update();
      });
    }
    bindRange(els.drivers, function (v) { state.drivers = v || 4000; });
    bindRange(els.share, function (v) {
      state.shareZ = v / 100;
      if (!state.shortcutOpen && v > 0) state.shortcutOpen = true;
    });
    bindRange(els.shortcutMin, function (v) { state.shortcutMin = Math.max(1, v); });
    bindRange(els.toll, function (v) { state.tollMin = Math.max(0, v); });

    if (els.free) els.free.addEventListener("click", function () {
      state.shortcutOpen = true;
      const eq = equilibrium(state.drivers, true, opts());
      animateShare(eq.z, 1800, function () {
        if (els.shortcut) {
          els.shortcut.textContent = "Everyone chose freely and settled at " + fmt(eq.avg) +
            " (" + Math.round(eq.z * 100) + "% via shortcut). Nobody can do better alone \u2014 that's the trap.";
          els.shortcut.className = "result warning";
        }
        announce("Free choice settled at " + fmt(eq.avg) + ".");
        update();
      });
      update();
    });
    if (els.dispatch) els.dispatch.addEventListener("click", function () {
      state.shortcutOpen = true;
      const opt = systemOptimum(state.drivers, opts());
      animateShare(opt.z, 1800, function () {
        if (els.shortcut) {
          els.shortcut.textContent = "Dispatched for the whole city: " + fmt(opt.avg) + " at " +
            Math.round(opt.z * 100) + "% via shortcut. Coordination beats freedom here.";
          els.shortcut.className = "result success";
        }
        announce("Best average " + fmt(opt.avg) + ".");
        update();
      });
      update();
    });
    if (els.reset) els.reset.addEventListener("click", function () {
      if (cancelAnim) { cancelAnim(); cancelAnim = null; }
      state.drivers = 4000; state.shortcutOpen = false; state.shareZ = 0;
      state.shortcutMin = 1; state.tollMin = 0; state.yourBest = null;
      if (els.drivers) els.drivers.value = "4000";
      if (els.share) els.share.value = "0";
      if (els.shortcutMin) els.shortcutMin.value = "1";
      if (els.toll) els.toll.value = "0";
      if (els.shortcut) { els.shortcut.textContent = "City reset. 65 minutes, shortcut waiting. Open it again?"; els.shortcut.className = "result info"; }
      announce("City reset.");
      update();
    });

    const quizBtns = document.querySelectorAll(".quiz-btn");
    quizBtns.forEach(function (btn) {
      btn.addEventListener("click", function () {
        quizBtns.forEach(function (b) { b.classList.remove("selected"); });
        btn.classList.add("selected");
        const ok = btn.getAttribute("data-quiz") === "a";
        if (els.quiz) {
          els.quiz.textContent = ok
            ? "Exactly. Ripping out the shortcut drops everyone from 81 back to 65. Less road, faster city."
            : "Nope \u2014 it's about 65. Without the shortcut, drivers split evenly again and everyone wins. Try Close above and watch.";
          els.quiz.className = "result " + (ok ? "success" : "warning");
        }
        announce(ok ? "Quiz correct." : "Quiz: answer is about 65 minutes.");
      });
    });

    // --- Canvas transit diagram (preserved identity) ---
    const VW = 1120, VH = 680;
    const NODES = {
      start: { x: 130, y: 340, label: "Start" },
      a: { x: 560, y: 130, label: "A" },
      b: { x: 560, y: 550, label: "B" },
      end: { x: 990, y: 340, label: "End" }
    };
    let cars = [], lastFrame = 0;

    function checkReduceMotion() {
      reduceMotion = !!(typeof window !== "undefined" && window.matchMedia &&
        window.matchMedia("(prefers-reduced-motion: reduce)").matches);
    }
    function resizeCanvas() {
      if (!canvas || !ctx) return;
      const dpr = (typeof window !== "undefined" && window.devicePixelRatio) || 1;
      const rect = canvas.getBoundingClientRect();
      canvas.width = Math.max(1, Math.round(rect.width * dpr));
      canvas.height = Math.max(1, Math.round(rect.height * dpr));
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      update();
    }
    function mapPt(p) {
      const rect = canvas.getBoundingClientRect();
      return { x: (p.x / VW) * rect.width, y: (p.y / VH) * rect.height };
    }
    function routePoint(route, t) {
      const paths = { upper: ["start", "a", "end"], lower: ["start", "b", "end"], zigzag: ["start", "a", "b", "end"] };
      const pts = (paths[route] || paths.upper).map(function (k) { return mapPt(NODES[k]); });
      const s = Math.min(0.9999, Math.max(0, t)) * (pts.length - 1);
      const i = Math.floor(s), f = s - i;
      return { x: pts[i].x + (pts[i + 1].x - pts[i].x) * f, y: pts[i].y + (pts[i + 1].y - pts[i].y) * f };
    }
    function syncCars(s) {
      const target = { upper: Math.round(s.u * 44), lower: Math.round(s.l * 44),
                       zigzag: state.shortcutOpen ? Math.round(s.z * 44) : 0 };
      const count = { upper: 0, lower: 0, zigzag: 0 };
      cars = cars.filter(function (c) {
        if (c.route === "zigzag" && !state.shortcutOpen) return false;
        count[c.route]++; return true;
      });
      ["upper", "lower", "zigzag"].forEach(function (route) {
        while (count[route] < target[route]) {
          cars.push({ route: route, t: Math.random(), speed: 0.05 + Math.random() * 0.04 });
          count[route]++;
        }
        let excess = count[route] - target[route];
        if (excess > 0) cars = cars.filter(function (c) {
          if (c.route === route && excess > 0) { excess--; return false; } return true;
        });
      });
    }
    function drawRoad(fromKey, toKey, color, width, dash, label) {
      const p1 = mapPt(NODES[fromKey]), p2 = mapPt(NODES[toKey]);
      ctx.save();
      ctx.strokeStyle = color; ctx.lineWidth = width; ctx.lineCap = "round";
      if (dash) ctx.setLineDash(dash);
      ctx.beginPath(); ctx.moveTo(p1.x, p1.y); ctx.lineTo(p2.x, p2.y); ctx.stroke();
      if (label) {
        const mx = (p1.x + p2.x) / 2, my = (p1.y + p2.y) / 2;
        const dx = p2.x - p1.x, dy = p2.y - p1.y, len = Math.hypot(dx, dy) || 1;
        ctx.setLineDash([]);
        ctx.font = "13px system-ui, sans-serif"; ctx.fillStyle = "#3b3530";
        ctx.textAlign = "center"; ctx.textBaseline = "middle";
        ctx.fillText(label, mx + (-dy / len) * 18, my + (dx / len) * 18);
      }
      ctx.restore();
    }
    function drawMap(s) {
      if (!canvas || !ctx) return;
      const rect = canvas.getBoundingClientRect();
      if (!rect || rect.width < 2) return;
      s = s || shares();
      syncCars(s);
      const N = state.drivers;
      const wSA = 6 + (s.u + s.z) * (N / 6000) * 12;
      const wBE = 6 + (s.l + s.z) * (N / 6000) * 12;
      ctx.save();
      ctx.fillStyle = "#faf5ea"; ctx.fillRect(0, 0, rect.width, rect.height);
      ctx.fillStyle = "rgba(60,50,40,0.10)";
      const gx = rect.width / 28, gy = rect.height / 17;
      for (let i = 1; i < 28; i++) for (let j = 1; j < 17; j++) {
        ctx.beginPath(); ctx.arc(i * gx, j * gy, 1.3, 0, Math.PI * 2); ctx.fill();
      }
      ctx.restore();
      drawRoad("start", "a", "#1d8a84", wSA, null, "Start\u2192A: " + Math.round((s.u + s.z) * N) + " cars");
      drawRoad("a", "end", "#7cc7c2", 10, [14, 10], "A\u2192End: 45 min");
      drawRoad("start", "b", "#e8a08a", 10, [14, 10], "Start\u2192B: 45 min");
      drawRoad("b", "end", "#d95f43", wBE, null, "B\u2192End: " + Math.round((s.l + s.z) * N) + " cars");
      if (state.shortcutOpen) {
        drawRoad("a", "b", "#e0a400", 7, [10, 8],
          "shortcut: " + state.shortcutMin + " min" + (state.tollMin ? " + toll " + state.tollMin : ""));
      } else {
        drawRoad("a", "b", "rgba(120,110,100,0.25)", 4, [4, 10], "shortcut (closed)");
      }
      cars.forEach(function (c) {
        const p = routePoint(c.route, c.t);
        ctx.beginPath(); ctx.arc(p.x, p.y, 4, 0, Math.PI * 2);
        ctx.fillStyle = c.route === "zigzag" ? "#e0a400" : (c.route === "upper" ? "#1d8a84" : "#d95f43");
        ctx.fill();
        ctx.strokeStyle = "rgba(255,255,255,0.8)"; ctx.lineWidth = 1; ctx.stroke();
      });
      Object.keys(NODES).forEach(function (key) {
        const n = NODES[key], p = mapPt(n);
        ctx.beginPath(); ctx.arc(p.x, p.y, 13, 0, Math.PI * 2); ctx.fillStyle = "#2c2620"; ctx.fill();
        ctx.beginPath(); ctx.arc(p.x, p.y, 7, 0, Math.PI * 2); ctx.fillStyle = "#faf5ea"; ctx.fill();
        ctx.font = "bold 15px system-ui, sans-serif"; ctx.fillStyle = "#2c2620"; ctx.textAlign = "center";
        const above = key === "a" || key === "start";
        ctx.textBaseline = above ? "bottom" : "top";
        ctx.fillText(n.label, p.x, p.y + (above ? -20 : 20));
      });
    }
    function tick(now) {
      if (reduceMotion) return;
      const dt = Math.min(0.05, (now - lastFrame) / 1000 || 0.016);
      lastFrame = now;
      cars.forEach(function (c) { c.t += c.speed * dt * 2; if (c.t > 1) c.t -= 1; });
      drawMap();
      if (typeof requestAnimationFrame !== "undefined") requestAnimationFrame(tick);
    }

    checkReduceMotion();
    if (typeof window !== "undefined" && window.matchMedia) {
      const mq = window.matchMedia("(prefers-reduced-motion: reduce)");
      if (mq.addEventListener) mq.addEventListener("change", checkReduceMotion);
    }
    if (canvas) {
      resizeCanvas();
      if (typeof window !== "undefined" && window.addEventListener)
        window.addEventListener("resize", resizeCanvas);
    }
    update();
    if (!reduceMotion && typeof requestAnimationFrame !== "undefined") {
      lastFrame = (typeof performance !== "undefined" ? performance.now() : 0);
      requestAnimationFrame(tick);
    }
  })();
}
