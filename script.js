const f = (v, d) => v.toFixed(d).replace(".", ",");

// ---------- Utilidad para graficar en canvas (sin librerías) ----------
function plot(canvas, series, opts) {
  const ctx = canvas.getContext("2d");
  const W = canvas.width, H = canvas.height;
  const m = { l: 64, r: 30, t: 28, b: 48 };
  ctx.clearRect(0, 0, W, H);
  ctx.fillStyle = "#fff";
  ctx.fillRect(0, 0, W, H);

  let xs = [], ys = [];
  series.forEach(s => { xs.push(...s.x); ys.push(...s.y); });
  let xmin = opts.xmin ?? Math.min(...xs), xmax = opts.xmax ?? Math.max(...xs);
  let ymin = opts.ymin ?? Math.min(...ys), ymax = opts.ymax ?? Math.max(...ys);
  if (ymin === ymax) { ymin -= 1; ymax += 1; }
  const pad = (ymax - ymin) * 0.08;
  if (opts.ymin === undefined) ymin -= pad;
  if (opts.ymax === undefined) ymax += pad;
  if (opts.equal) {
    // misma escala en x e y (para trayectorias)
    const sx = (W - m.l - m.r) / (xmax - xmin), sy = (H - m.t - m.b) / (ymax - ymin);
    if (sx < sy) { const c = (ymin + ymax) / 2, h = (H - m.t - m.b) / sx / 2; ymin = c - h; ymax = c + h; }
    else { const c = (xmin + xmax) / 2, w = (W - m.l - m.r) / sy / 2; xmin = c - w; xmax = c + w; }
  }
  const X = v => m.l + (v - xmin) / (xmax - xmin) * (W - m.l - m.r);
  const Y = v => H - m.b - (v - ymin) / (ymax - ymin) * (H - m.t - m.b);

  // rejilla y marcas
  ctx.font = "12px system-ui, sans-serif";
  ctx.strokeStyle = "#e6e8eb"; ctx.fillStyle = "#5b6168"; ctx.lineWidth = 1;
  const ticks = (a, b, n) => {
    const step = Math.pow(10, Math.floor(Math.log10((b - a) / n)));
    const err = (b - a) / n / step;
    const s = step * (err >= 5 ? 10 : err >= 2 ? 5 : err >= 1.5 ? 2 : 1);
    const out = [];
    for (let v = Math.ceil(a / s) * s; v <= b + 1e-9; v += s) out.push(+v.toFixed(10));
    return out;
  };
  ctx.textAlign = "center";
  ticks(xmin, xmax, 8).forEach(v => {
    ctx.beginPath(); ctx.moveTo(X(v), m.t); ctx.lineTo(X(v), H - m.b); ctx.stroke();
    ctx.fillText(+v.toFixed(2), X(v), H - m.b + 16);
  });
  ctx.textAlign = "right";
  ticks(ymin, ymax, 6).forEach(v => {
    ctx.beginPath(); ctx.moveTo(m.l, Y(v)); ctx.lineTo(W - m.r, Y(v)); ctx.stroke();
    ctx.fillText(+v.toFixed(2), m.l - 6, Y(v) + 4);
  });
  // ejes
  ctx.strokeStyle = "#1f2328";
  ctx.strokeRect(m.l, m.t, W - m.l - m.r, H - m.t - m.b);
  ctx.fillStyle = "#1f2328"; ctx.textAlign = "center";
  ctx.fillText(opts.xlabel, (m.l + W - m.r) / 2, H - 10);
  ctx.save(); ctx.translate(16, (m.t + H - m.b) / 2); ctx.rotate(-Math.PI / 2);
  ctx.fillText(opts.ylabel, 0, 0); ctx.restore();

  // marcas verticales opcionales (por ejemplo, encuentros planetarios)
  (opts.marks || []).forEach(mk => {
    ctx.strokeStyle = "#adb5bd"; ctx.setLineDash([3, 3]); ctx.lineWidth = 1;
    ctx.beginPath(); ctx.moveTo(X(mk.x), m.t); ctx.lineTo(X(mk.x), H - m.b); ctx.stroke();
    ctx.setLineDash([]); ctx.fillStyle = "#5b6168"; ctx.textAlign = "left";
    ctx.fillText(mk.label, X(mk.x) + 4, m.t + 14 + (mk.dy || 0));
  });

  // series
  ctx.save();
  ctx.beginPath(); ctx.rect(m.l, m.t, W - m.l - m.r, H - m.t - m.b); ctx.clip();
  series.forEach(s => {
    ctx.strokeStyle = s.color; ctx.lineWidth = s.width || 2;
    ctx.setLineDash(s.dash || []);
    ctx.beginPath();
    s.x.forEach((x, i) => i ? ctx.lineTo(X(x), Y(s.y[i])) : ctx.moveTo(X(x), Y(s.y[i])));
    ctx.stroke();
    (s.points || []).forEach(p => {
      ctx.fillStyle = s.color; ctx.beginPath(); ctx.arc(X(p[0]), Y(p[1]), 5, 0, 2 * Math.PI); ctx.fill();
    });
  });
  ctx.restore();
  ctx.setLineDash([]);

  // leyenda
  let lx = m.l + 10;
  ctx.textAlign = "left";
  series.filter(s => s.label).forEach(s => {
    ctx.strokeStyle = s.color; ctx.lineWidth = 3; ctx.setLineDash(s.dash || []);
    ctx.beginPath(); ctx.moveTo(lx, m.t - 12); ctx.lineTo(lx + 22, m.t - 12); ctx.stroke();
    ctx.setLineDash([]);
    ctx.fillStyle = "#1f2328"; ctx.fillText(s.label, lx + 28, m.t - 8);
    lx += 40 + ctx.measureText(s.label).width;
  });
  return { X, Y };
}

const C1 = "#1f6feb", C2 = "#d1495b", C3 = "#2a9d8f", C4 = "#6c757d";

// ---------- Tema 1: ruta del dron ----------
// Ruta declarada (plano horizontal, origen en el centro de distribución, x = este, y = norte):
// A) 0–10 s: acelera hacia el este a 1,5 m/s² desde el reposo
// B) 10–30 s: crucero al este a 15 m/s
// C) giro a la izquierda en arco de radio 60 m a 15 m/s (90°)
// D) 20 s de crucero al norte a 15 m/s
// E) 10 s frenando a 1,5 m/s² hasta detenerse sobre el punto de entrega
function rutaDron(dt = 0.1) {
  const a0 = 1.5, v = 15, R = 60, w = v / R;
  const tA = 10, tB = 30, tC = tB + (Math.PI / 2) / w, tD = tC + 20, tE = tD + 10;
  const xB = 0.5 * a0 * tA * tA + v * (tB - tA); // 375 m
  const yC = R, xC = xB + R;                     // fin del arco: (435, 60)
  const yD = yC + v * (tD - tC);
  const d = [];
  for (let t = 0; t <= tE + 1e-9; t += dt) {
    let x, y, vx, vy, ax, ay;
    if (t <= tA) { x = 0.5 * a0 * t * t; y = 0; vx = a0 * t; vy = 0; ax = a0; ay = 0; }
    else if (t <= tB) { x = 0.5 * a0 * tA * tA + v * (t - tA); y = 0; vx = v; vy = 0; ax = 0; ay = 0; }
    else if (t <= tC) {
      const th = -Math.PI / 2 + w * (t - tB);
      x = xB + R * Math.cos(th); y = R + R * Math.sin(th);
      vx = -R * w * Math.sin(th); vy = R * w * Math.cos(th);
      ax = -R * w * w * Math.cos(th); ay = -R * w * w * Math.sin(th);
    }
    else if (t <= tD) { x = xC; y = yC + v * (t - tC); vx = 0; vy = v; ax = 0; ay = 0; }
    else { const s = t - tD; x = xC; y = yD + v * s - 0.5 * a0 * s * s; vx = 0; vy = v - a0 * s; ax = 0; ay = -a0; }
    d.push({ t, x, y, vx, vy, ax, ay });
  }
  return d;
}

function tema1() {
  const d = rutaDron();
  const t = d.map(p => p.t);
  plot(document.getElementById("t1-tray"), [
    { x: d.map(p => p.x), y: d.map(p => p.y), color: C1, label: "trayectoria",
      points: [[0, 0], [d.at(-1).x, d.at(-1).y]] }
  ], { xlabel: "x (este) [m]", ylabel: "y (norte) [m]", equal: true });
  plot(document.getElementById("t1-pos"), [
    { x: t, y: d.map(p => p.x), color: C1, label: "x(t)" },
    { x: t, y: d.map(p => p.y), color: C2, label: "y(t)" }
  ], { xlabel: "tiempo [s]", ylabel: "posición [m]" });
  plot(document.getElementById("t1-vel"), [
    { x: t, y: d.map(p => p.vx), color: C1, label: "vx" },
    { x: t, y: d.map(p => p.vy), color: C2, label: "vy" },
    { x: t, y: d.map(p => Math.hypot(p.vx, p.vy)), color: C4, dash: [6, 4], label: "|v|" }
  ], { xlabel: "tiempo [s]", ylabel: "velocidad [m/s]" });
  plot(document.getElementById("t1-acc"), [
    { x: t, y: d.map(p => p.ax), color: C1, label: "ax" },
    { x: t, y: d.map(p => p.ay), color: C2, label: "ay" },
    { x: t, y: d.map(p => Math.hypot(p.ax, p.ay)), color: C4, dash: [6, 4], label: "|a|" }
  ], { xlabel: "tiempo [s]", ylabel: "aceleración [m/s²]" });

  document.getElementById("t1-csv").addEventListener("click", () => {
    const rows = ["t_s,x_m,y_m,vx_ms,vy_ms,ax_ms2,ay_ms2"].concat(
      d.map(p => [p.t, p.x, p.y, p.vx, p.vy, p.ax, p.ay].map(v => v.toFixed(3)).join(",")));
    const a = document.createElement("a");
    a.href = URL.createObjectURL(new Blob([rows.join("\n")], { type: "text/csv" }));
    a.download = "ruta_dron.csv"; a.click();
  });
}

// ---------- Tema 2: simulación del salto ----------
function tema2() {
  const cv = document.getElementById("t2-canvas");
  const sV = document.getElementById("t2-v0"), sG = document.getElementById("t2-g"), sM = document.getElementById("t2-m");
  const oV = document.getElementById("t2-v0-o"), oG = document.getElementById("t2-g-o"), oM = document.getElementById("t2-m-o");
  const out = document.getElementById("t2-out");
  const vx = 6; // velocidad horizontal fija del personaje [m/s]
  let anim = null;

  function trayectoria(v0, g, mult) {
    const tUp = v0 / g, h = v0 * v0 / (2 * g);
    const tDown = Math.sqrt(2 * h / (g * mult));
    const xs = [], ys = [], N = 200, T = tUp + tDown;
    for (let i = 0; i <= N; i++) {
      const t = T * i / N;
      const y = t <= tUp ? v0 * t - 0.5 * g * t * t : h - 0.5 * g * mult * (t - tUp) ** 2;
      xs.push(vx * t); ys.push(Math.max(0, y));
    }
    return { xs, ys, h, tUp, tDown, T };
  }

  function dibujar() {
    const v0 = +sV.value, g = +sG.value, mult = +sM.value;
    oV.textContent = f(v0, 1) + " m/s";
    oG.textContent = f(g, 2) + " m/s²";
    oM.textContent = "× " + f(mult, 1);
    const j = trayectoria(v0, g, mult);
    const real = trayectoria(v0, 9.81, 1);
    const maxX = Math.max(12, real.xs.at(-1), j.xs.at(-1)) * 1.05;
    const maxY = Math.max(2, real.h, j.h) * 1.15;
    const ax = plot(cv, [
      { x: real.xs, y: real.ys, color: C4, dash: [6, 4], label: "mismo impulso con g = 9,81 (realista)" },
      { x: j.xs, y: j.ys, color: C1, width: 3, label: "salto del juego" }
    ], { xlabel: "distancia horizontal [m]", ylabel: "altura [m]", xmin: 0, xmax: maxX, ymin: 0, ymax: maxY });
    out.innerHTML =
      `Altura máxima h = v₀²/(2g) = <b>${f(j.h, 2)} m</b> · ` +
      `subida = v₀/g = <b>${f(j.tUp, 2)} s</b> · bajada = √(2h/(m·g)) = <b>${f(j.tDown, 2)} s</b> · ` +
      `tiempo en el aire = <b>${f(j.T, 2)} s</b> (con g = 9,81 y m = 1 serían ${f(real.T, 2)} s)`;

    // personaje animado recorriendo la trayectoria recalculada
    cancelAnimationFrame(anim);
    const ctx = cv.getContext("2d"), base = ctx.getImageData(0, 0, cv.width, cv.height);
    const t0 = performance.now();
    const paso = now => {
      const t = ((now - t0) / 1000) % (j.T + 0.6);
      const i = Math.min(200, Math.round(200 * Math.min(t, j.T) / j.T));
      ctx.putImageData(base, 0, 0);
      ctx.fillStyle = C2;
      ctx.fillRect(ax.X(j.xs[i]) - 8, ax.Y(j.ys[i]) - 22, 16, 22);
      anim = requestAnimationFrame(paso);
    };
    anim = requestAnimationFrame(paso);
  }
  [sV, sG, sM].forEach(s => s.addEventListener("input", dibujar));
  document.querySelectorAll("[data-preset]").forEach(b => b.addEventListener("click", () => {
    const [v, g, m] = b.dataset.preset.split(",");
    sV.value = v; sG.value = g; sM.value = m; dibujar();
  }));
  dibujar();
}

// ---------- Tema 3: caso numérico de gravedad artificial ----------
function tema3() {
  const g = 9.81, filas = [];
  [1, 2, 3, 4].forEach(rpm => {
    const w = 2 * Math.PI * rpm / 60;
    filas.push(`<tr><td>${rpm}</td><td>${f(w, 4)}</td><td>${f((60 / rpm), 1)}</td><td>${f((g / (w * w)), 1)}</td></tr>`);
  });
  document.getElementById("t3-tabla").innerHTML = filas.join("");
}

// ---------- Tema 4: sensibilidad a la carga de una llanta ----------
function tema4() {
  const mu0 = 1.8, Fz0 = 4000, k = 0.25;
  const mu = Fz => mu0 * (1 - k * (Fz - Fz0) / Fz0) ; // coeficiente que cae con la carga
  const Fz = [], simple = [], real = [];
  for (let f = 0; f <= 10000; f += 100) { Fz.push(f); simple.push(mu0 * f); real.push(mu(f) * f); }
  plot(document.getElementById("t4-plot"), [
    { x: Fz, y: simple, color: C4, dash: [6, 4], label: "modelo simple F = μN (μ = 1,8 fijo)" },
    { x: Fz, y: real, color: C2, width: 3, label: "con sensibilidad a la carga",
      points: [[3000, mu(3000) * 3000], [5000, mu(5000) * 5000], [7000, mu(7000) * 7000]] }
  ], { xlabel: "carga vertical Fz [N]", ylabel: "fuerza lateral máxima Fy,máx [N]", xmin: 0, ymin: 0 });

  const par = 2 * mu(5000) * 5000, trans = mu(7000) * 7000 + mu(3000) * 3000;
  document.getElementById("t4-ej").innerHTML =
    `Eje con 5000 N en cada llanta: Fy = 2 × ${f((mu(5000) * 5000), 0)} = <b>${f(par, 0)} N</b>. ` +
    `Si en la curva pasan 2000 N a la llanta exterior (7000 / 3000 N): ` +
    `${f((mu(7000) * 7000), 0)} + ${f((mu(3000) * 3000), 0)} = <b>${f(trans, 0)} N</b>. ` +
    `La carga total es la misma, pero el eje pierde ${f((par - trans), 0)} N de agarre lateral.`;
}

// ---------- Tema 5: curva fuerza–desplazamiento del gatillo ----------
function tema5() {
  const sK = document.getElementById("t5-k"), oK = document.getElementById("t5-k-o");
  function dibujar() {
    const k = +sK.value; // N/mm
    oK.textContent = f(k, 2) + " N/mm";
    const xs = [], resorte = [], arco = [];
    for (let x = 0; x <= 10; x += 0.05) {
      xs.push(x);
      resorte.push(k * x);                  // resorte ideal: F = k x
      arco.push(x < 2 ? 0 : x <= 8 ? k * (x - 2) : 0); // "arco": tensa entre 2 y 8 mm y suelta
    }
    plot(document.getElementById("t5-plot"), [
      { x: xs, y: resorte, color: C4, dash: [6, 4], label: "resorte ideal F = k·x" },
      { x: xs, y: arco, color: C3, width: 3, label: "efecto «arco» programado" }
    ], { xlabel: "recorrido del gatillo x [mm]", ylabel: "fuerza de resistencia [N]", xmin: 0, xmax: 10, ymin: 0 });
  }
  sK.addEventListener("input", dibujar);
  dibujar();
}


// ---------- Tema 6: balance de energía del frenado regenerativo (ciclo EPA UDDS) ----------
function tema6() {
  const v = UDDS_MPH.map(x => x * 0.44704); // mph -> m/s
  const t = v.map((_, i) => i);
  const m = 1600, crr = 0.010, g = 9.81, rho = 1.2, CdA = 0.70;
  const sEta = document.getElementById("t6-eta"), oEta = document.getElementById("t6-eta-o");
  plot(document.getElementById("t6-vel"), [
    { x: t, y: v.map(x => x * 3.6), color: C1, label: "velocidad del ciclo UDDS" }
  ], { xlabel: "tiempo [s]", ylabel: "velocidad [km/h]", ymin: 0 });

  function dibujar() {
    const eta = +sEta.value;
    oEta.textContent = Math.round(eta * 100) + " %";
    let trac = 0, frena = 0, rec = 0, dist = 0;
    const T = [0], F = [0], R = [0], K = [0];
    for (let i = 0; i < v.length - 1; i++) {
      const vm = (v[i] + v[i + 1]) / 2, a = v[i + 1] - v[i];      // dt = 1 s
      const fuerza = m * a + (vm > 0.1 ? crr * m * g : 0) + 0.5 * rho * CdA * vm * vm;
      const P = fuerza * vm;                                         // W, durante 1 s = J
      if (P > 0) trac += P; else { frena += -P; rec += eta * -P; }
      dist += vm;
      T.push(trac / 3600); F.push(frena / 3600); R.push(rec / 3600); K.push(0.5 * m * v[i + 1] ** 2 / 3600);
    }
    plot(document.getElementById("t6-ene"), [
      { x: t, y: T, color: C4, label: "entregada a las ruedas" },
      { x: t, y: F, color: C2, label: "a quitar al frenar" },
      { x: t, y: R, color: C3, width: 3, label: "recuperada" },
      { x: t, y: K, color: C1, dash: [4, 3], label: "cinética ½mv²" }
    ], { xlabel: "tiempo [s]", ylabel: "energía acumulada [Wh]", ymin: 0 });
    document.getElementById("t6-out").innerHTML =
      `Distancia: <b>${f(dist / 1000, 1)} km</b> · energía a las ruedas: <b>${f(trac / 3.6e6, 2)} kWh</b> · ` +
      `energía de frenado: <b>${f(frena / 3.6e6, 2)} kWh</b> (${Math.round(100 * frena / trac)} % de la de tracción) · ` +
      `recuperada: <b>${f(rec / 3.6e6, 2)} kWh</b> (${Math.round(100 * rec / trac)} %) · ` +
      `disipada en el frenado: <b>${f((frena - rec) / 3.6e6, 2)} kWh</b>`;
  }
  sEta.addEventListener("input", dibujar);
  dibujar();
}

// ---------- Tema 7: pelota que rebota con coeficiente de restitución ----------
function tema7() {
  const cv = document.getElementById("t7-canvas");
  const sE = document.getElementById("t7-e"), sU = document.getElementById("t7-u"), cA = document.getElementById("t7-avg");
  const oE = document.getElementById("t7-e-o"), oU = document.getElementById("t7-u-o");
  const out = document.getElementById("t7-out");
  const g = 9.81, h0 = 2, tMax = 8;
  let anim = null;

  function simular(e, umbral) {
    // evento a evento: caída libre entre choques, v' = -e v en cada choque
    const ts = [], hs = [];
    let t = 0, y = h0, vy = 0, rebotes = 0, quieta = false;
    const dt = 0.002;
    while (t < tMax) {
      ts.push(t); hs.push(y);
      if (quieta) { t += dt; continue; }
      vy -= g * dt; y += vy * dt; t += dt;
      if (y <= 0) {
        y = 0;
        if (-vy < Math.max(umbral, 0.05) || e === 0) { vy = 0; quieta = true; }   // por debajo del umbral no rebota
        else { vy = -e * vy; rebotes++; }
      }
      if (y > 50) break;
    }
    return { ts, hs, rebotes, quieta };
  }

  function dibujar() {
    let e = +sE.value; const umbral = +sU.value;
    if (cA.checked) e = (e + 0) / 2;                 // Unity, modo Average con piso de rebote 0
    oE.textContent = f(+sE.value, 2);
    oU.textContent = f(umbral, 1) + " m/s";
    const s = simular(e, umbral);
    const ax = plot(cv, [
      { x: s.ts, y: s.hs, color: C1, width: 2.5, label: `altura de la pelota (e efectivo = ${f(e, 2)})` }
    ], { xlabel: "tiempo [s]", ylabel: "altura [m]", xmin: 0, xmax: tMax, ymin: 0, ymax: Math.max(2.4, ...s.hs) * 1.05 });
    const v0 = Math.sqrt(2 * g * h0);
    const h1 = e * e * h0, perdida = 1 - e * e;
    out.innerHTML =
      `e efectivo = <b>${f(e, 2)}</b> · primer rebote: h₁ = e²h₀ = <b>${f(h1, 2)} m</b> · ` +
      (perdida >= 0 ? `energía perdida en cada choque: 1 − e² = <b>${Math.round(perdida * 100)} %</b> · ` : `energía ganada en cada choque: e² − 1 = <b>${Math.round(-perdida * 100)} %</b> · `) +
      `velocidad al tocar el suelo la primera vez: ${f(v0, 2)} m/s · rebotes en ${tMax} s: <b>${s.rebotes}</b>` +
      (e > 1 ? " · <b>la pelota gana energía en cada choque: el motor tiene un error</b>" :
       e === 1 ? " · <b>no pierde energía: rebota para siempre</b>" :
       s.quieta ? " · se detuvo" : "");

    // pelota animada a la derecha del gráfico
    cancelAnimationFrame(anim);
    const ctx = cv.getContext("2d"), base = ctx.getImageData(0, 0, cv.width, cv.height);
    const t0 = performance.now();
    const paso = now => {
      const t = ((now - t0) / 1000) % tMax;
      const i = Math.min(s.ts.length - 1, Math.round(t / 0.002));
      ctx.putImageData(base, 0, 0);
      ctx.fillStyle = C2; ctx.beginPath();
      ctx.arc(ax.X(s.ts[i]), ax.Y(s.hs[i]) - 9, 9, 0, 2 * Math.PI); ctx.fill();
      anim = requestAnimationFrame(paso);
    };
    anim = requestAnimationFrame(paso);
  }
  [sE, sU].forEach(el => el.addEventListener("input", dibujar));
  cA.addEventListener("change", dibujar);
  document.querySelectorAll("[data-t7]").forEach(b => b.addEventListener("click", () => {
    const [e, u, avg] = b.dataset.t7.split(",");
    sE.value = e; sU.value = u; cA.checked = avg === "1"; dibujar();
  }));
  dibujar();
}

// ---------- Tema 8: tabla de la rueda de reacción ----------
function tema8() {
  const Is = 40, Ir = 0.005, wmax = 6000 * 2 * Math.PI / 60;
  const filas = [0.5, 1, 2, 3, 4, 4.5].map(gs => {
    const ws = gs * Math.PI / 180, wr = Is / Ir * ws, rpm = wr * 60 / (2 * Math.PI);
    const pct = 100 * wr / wmax;
    return `<tr><td>${f(gs, 1)}</td><td>${Math.round(rpm)}</td><td>${Math.round(pct)} %${pct > 99 ? " (saturada)" : ""}</td></tr>`;
  });
  document.getElementById("t8-tabla").innerHTML = filas.join("");
}

// ---------- Tema 9: rapidez de la Voyager 2 respecto al Sol (JPL Horizons) ----------
function tema9() {
  const GM = 1.32712e11, UA = 1.495979e8;                          // km³/s², km
  const anio = d => { const [y, mo, da] = d.split("-").map(Number); return y + (mo - 1) / 12 + (da - 1) / 365; };
  const x = VOYAGER2.map(r => anio(r[0]));
  const vel = VOYAGER2.map(r => Math.hypot(r[1], r[2], r[3]));
  const esc = VOYAGER2.map(r => Math.sqrt(2 * GM / (r[4] * UA)));
  const marks = [
    { x: anio("1979-07-09"), label: "Júpiter" }, { x: anio("1981-08-26"), label: "Saturno" },
    { x: anio("1986-01-24"), label: "Urano" }, { x: anio("1989-08-25"), label: "Neptuno" }
  ];
  plot(document.getElementById("t9-plot"), [
    { x, y: esc, color: C4, dash: [6, 4], label: "velocidad de escape del Sol √(2GM/r)" },
    { x, y: vel, color: C2, width: 3, label: "rapidez de la Voyager 2 respecto al Sol" }
  ], { xlabel: "año", ylabel: "rapidez [km/s]", xmax: 1991, ymin: 0, ymax: 42, marks });
  // saltos en cada encuentro (dato anterior y posterior)
  const saltos = marks.map(mk => {
    const i = x.findIndex(v => v > mk.x);
    return `${mk.label}: ${f(vel[i - 1], 1)} → ${f(vel[i], 1)} km/s`;
  });
  document.getElementById("t9-out").innerHTML = "Saltos de rapidez en cada encuentro: <b>" + saltos.join(" · ") + "</b>";
}


// ---------- Tema 10: animación con resorte amortiguado ----------
function tema10() {
  const sK = document.getElementById("t10-k"), sC = document.getElementById("t10-c"), sM = document.getElementById("t10-m");
  const oK = document.getElementById("t10-k-o"), oC = document.getElementById("t10-c-o"), oM = document.getElementById("t10-m-o");
  const box = document.getElementById("t10-box"), out = document.getElementById("t10-out");
  const tMax = 3;
  let anim = null, datos = null;

  // m x'' + c x' + k x = 0, con x = posición − destino; arranca en x = −1 (0 % del recorrido) y en reposo
  function simular(k, c, m) {
    const dt = 0.001, ts = [], ys = [];
    let x = -1, v = 0, asentado = 0;
    for (let i = 0; i <= tMax / dt; i++) {
      const t = i * dt;
      if (i % 10 === 0) { ts.push(t); ys.push(1 + x); }
      if (Math.abs(x) > 0.02 || Math.abs(v) > 0.02) asentado = t + dt;
      const a = (-k * x - c * v) / m;   // segunda ley de Newton
      v += a * dt; x += v * dt;         // Euler semi-implícito
    }
    return { ts, ys, asentado };
  }

  function dibujar() {
    const k = +sK.value, c = +sC.value, m = +sM.value;
    oK.textContent = f(k, 0) + " N/m"; oC.textContent = f(c, 1) + " N·s/m"; oM.textContent = f(m, 1) + " kg";
    const w0 = Math.sqrt(k / m), cc = 2 * Math.sqrt(k * m), z = c / cc;
    datos = simular(k, c, m);
    const crit = simular(k, cc, m);
    plot(document.getElementById("t10-plot"), [
      { x: [0, tMax], y: [1, 1], color: C2, dash: [2, 3], width: 1, label: "destino" },
      { x: crit.ts, y: crit.ys, color: C4, dash: [6, 4], label: "crítico (misma k y m)" },
      { x: datos.ts, y: datos.ys, color: C1, width: 3, label: "animación con los valores elegidos" }
    ], { xlabel: "tiempo [s]", ylabel: "fracción del recorrido x/x_f", xmin: 0, xmax: tMax, ymin: Math.min(0, ...datos.ys), ymax: Math.max(1.2, ...datos.ys) * 1.05 });
    const pico = Math.max(...datos.ys);
    const regimen = z < 0.995 ? "subamortiguado (rebota)" : z <= 1.005 ? "crítico (llega sin pasarse, lo más rápido posible)" : "sobreamortiguado (llega lento, sin rebote)";
    out.innerHTML =
      `ω₀ = √(k/m) = <b>${f(w0, 2)} rad/s</b> (período T = 2π/ω₀ = ${f(2 * Math.PI / w0, 3)} s) · ` +
      `c crítico = 2√(km) = ${f(cc, 1)} N·s/m · <b>ζ = ${f(z, 2)}</b> → <b>${regimen}</b> · ` +
      `se pasa del destino: <b>${pico > 1.001 ? f((pico - 1) * 100, 0) + " %" : "nada"}</b> · ` +
      `tiempo hasta quedar dentro del 2 %: <b>${datos.asentado >= tMax ? "más de " + tMax + " s" : f(datos.asentado, 2) + " s"}</b>`;
    animar();
  }

  function animar() {
    cancelAnimationFrame(anim);
    const t0 = performance.now();
    const paso = now => {
      const t = ((now - t0) / 1000) % (tMax + 0.8);
      const i = Math.min(datos.ys.length - 1, Math.round(Math.min(t, tMax) / 0.01));
      box.style.left = (8 + 84 * datos.ys[i]) + "%";
      anim = requestAnimationFrame(paso);
    };
    anim = requestAnimationFrame(paso);
  }
  [sK, sC, sM].forEach(s => s.addEventListener("input", dibujar));
  document.getElementById("t10-play").addEventListener("click", animar);
  document.querySelectorAll("[data-t10]").forEach(b => b.addEventListener("click", () => {
    const [k, c, m] = b.dataset.t10.split(",");
    sK.value = k; sC.value = c; sM.value = m; dibujar();
  }));
  dibujar();
}

// ---------- Tema 11: armónicos y timbre ----------
const ARM_A = { 1: 1, 2: 0.20, 3: 0.07, 4: 0.03 };                       // "tipo flauta"
const ARM_B = {}; for (let n = 1; n <= 15; n += 2) ARM_B[n] = 1 / n;      // "tipo clarinete"

function onda(arm, ts, f0) {
  // suma de Fourier y(t) = Σ Aₙ sin(2π n f₀ t), normalizada a RMS = 1 (mismo volumen que los audios)
  const rms = Math.sqrt(Object.values(arm).reduce((s, a) => s + a * a / 2, 0));
  return ts.map(t => Object.entries(arm).reduce((s, [n, a]) => s + a * Math.sin(2 * Math.PI * n * f0 * t), 0) / rms);
}

function espectro(y, fs, fmax) {
  // DFT directa: amplitud de cada componente de frecuencia
  const N = y.length, fr = [], amp = [];
  for (let kb = 0; kb * fs / N <= fmax; kb++) {
    let re = 0, im = 0;
    for (let i = 0; i < N; i++) { const ang = 2 * Math.PI * kb * i / N; re += y[i] * Math.cos(ang); im -= y[i] * Math.sin(ang); }
    fr.push(kb * fs / N); amp.push(2 * Math.hypot(re, im) / N);
  }
  return { fr, amp };
}

function tema11() {
  const f0 = 440;
  // forma de onda: 3 períodos
  const ts = []; for (let i = 0; i <= 600; i++) ts.push(3 / f0 * i / 600);
  plot(document.getElementById("t11-onda"), [
    { x: ts.map(t => t * 1000), y: onda(ARM_A, ts, f0), color: C3, width: 2.5, label: "muestra A (tipo flauta)" },
    { x: ts.map(t => t * 1000), y: onda(ARM_B, ts, f0), color: C2, width: 2.5, label: "muestra B (tipo clarinete)" }
  ], { xlabel: "tiempo [ms]  (un período = 1/440 s = 2,27 ms)", ylabel: "presión sonora (relativa)",
       marks: [1, 2, 3].map(k => ({ x: k * 1000 / f0, label: k + "T" })) });

  // espectro: DFT de 0,05 s de cada onda muestreada a 44,1 kHz
  const fs = 44100, N = 2205, tt = []; for (let i = 0; i < N; i++) tt.push(i / fs);
  const eA = espectro(onda(ARM_A, tt, f0), fs, 7000), eB = espectro(onda(ARM_B, tt, f0), fs, 7000);
  plot(document.getElementById("t11-espectro"), [
    { x: eA.fr.map(v => v + 25), y: eA.amp, color: C3, width: 2, label: "muestra A" },
    { x: eB.fr.map(v => v - 25), y: eB.amp, color: C2, width: 2, label: "muestra B" }
  ], { xlabel: "frecuencia [Hz]  (las barras de A y B se dibujan corridas ±25 Hz para que no se tapen)", ylabel: "amplitud (relativa)", xmin: 0, xmax: 7000, ymin: 0 });

  const filas = [];
  for (let n = 1; n <= 15; n++) {
    const a = ARM_A[n] || 0, b = ARM_B[n] || 0;
    if (n > 8 && !a && !b) continue;
    filas.push(`<tr><td>${n}</td><td>${n * f0}</td><td>${a ? f(a, 2) : "0"}</td><td>${b ? f(b, 3) : "0"}</td></tr>`);
  }
  document.getElementById("t11-tabla").innerHTML = filas.join("");

  // sintetizador aditivo de 8 armónicos
  const cont = document.getElementById("t11-sliders"), sl = [];
  for (let n = 1; n <= 8; n++) {
    const lab = document.createElement("label");
    lab.innerHTML = `Armónico ${n} (${n * f0} Hz) <input type="range" min="0" max="1" step="0.01" value="${ARM_A[n] || 0}"><output></output>`;
    cont.appendChild(lab); sl.push(lab.querySelector("input"));
  }
  const ts2 = []; for (let i = 0; i <= 500; i++) ts2.push(2 / f0 * i / 500);
  function dibujar() {
    const arm = {};
    sl.forEach((s, i) => { s.nextElementSibling.textContent = f(+s.value, 2); if (+s.value > 0) arm[i + 1] = +s.value; });
    const y = Object.keys(arm).length ? onda(arm, ts2, f0) : ts2.map(() => 0);
    plot(document.getElementById("t11-sint"), [
      { x: ts2.map(t => t * 1000), y, color: C1, width: 2.5, label: "y(t) = Σ Aₙ sin(2π n·440·t)" }
    ], { xlabel: "tiempo [ms]", ylabel: "presión (relativa)", ymin: -3, ymax: 3 });
  }
  sl.forEach(s => s.addEventListener("input", dibujar));
  document.querySelectorAll("[data-t11]").forEach(b => b.addEventListener("click", () => {
    b.dataset.t11.split(",").forEach((v, i) => sl[i].value = v); dibujar();
  }));
  let ac = null;
  // toca una lista de amplitudes con la Web Audio API (createPeriodicWave)
  function tocar(amps, dur) {
    ac = ac || new (window.AudioContext || window.webkitAudioContext)();
    if (ac.state === "suspended") ac.resume();
    const N = Math.max(...Object.keys(amps).map(Number)) + 1;
    const real = new Float32Array(N), imag = new Float32Array(N);
    Object.entries(amps).forEach(([n, a]) => imag[n] = a);       // términos seno = amplitudes de los armónicos
    const osc = ac.createOscillator(), gan = ac.createGain();
    osc.setPeriodicWave(ac.createPeriodicWave(real, imag));      // el navegador suma la serie de Fourier
    osc.frequency.value = f0;
    const t = ac.currentTime;
    gan.gain.setValueAtTime(0, t); gan.gain.linearRampToValueAtTime(0.5, t + 0.03);
    gan.gain.setValueAtTime(0.5, t + dur - 0.25); gan.gain.linearRampToValueAtTime(0, t + dur);
    osc.connect(gan).connect(ac.destination); osc.start(t); osc.stop(t + dur + 0.05);
  }
  document.querySelectorAll("[data-t11play]").forEach(b => b.addEventListener("click", () => tocar(b.dataset.t11play === "A" ? ARM_A : ARM_B, 2.5)));
  // si un archivo de audio no carga, se avisa en la página
  document.querySelectorAll("#tema11 audio").forEach(a => a.addEventListener("error", () => {
    const av = document.getElementById("t11-aviso");
    av.hidden = false;
    av.textContent = "No se pudo cargar el archivo " + a.getAttribute("src") + ". Use los botones «generada en vivo», que producen el mismo sonido.";
  }));
  document.getElementById("t11-play").addEventListener("click", () => {
    const amps = {}; sl.forEach((s, i) => { if (+s.value > 0) amps[i + 1] = +s.value; });
    if (Object.keys(amps).length) tocar(amps, 1.5);
  });
  dibujar();
}

// ---------- Tema 12: curva de resonancia ----------
function tema12() {
  const sZ = document.getElementById("t12-z"), oZ = document.getElementById("t12-z-o");
  const f0 = 2;
  const A = (fr, z) => { const r = fr / f0; return 1 / Math.sqrt((1 - r * r) ** 2 + (2 * z * r) ** 2); };
  function dibujar() {
    const z = +sZ.value;
    oZ.textContent = f(z, 3);
    const fr = [], a = [], ref = [];
    for (let x = 0; x <= 4.0001; x += 0.005) { fr.push(x); a.push(A(x, z)); ref.push(A(x, 0.1)); }
    plot(document.getElementById("t12-plot"), [
      { x: fr, y: ref, color: C4, dash: [6, 4], label: "ζ = 0,10 (con amortiguadores)" },
      { x: fr, y: a, color: C2, width: 3, label: "ζ elegido" }
    ], { xlabel: "frecuencia de la excitación f [Hz]", ylabel: "amplitud / deflexión estática", xmin: 0, xmax: 4, ymin: 0,
         ymax: Math.min(110, Math.max(6, A(f0, z)) * 1.1),
         marks: [{ x: f0, label: "f₀ = 2 Hz (frecuencia natural)" }, { x: 1.6, label: "" }, { x: 2.4, label: "← caminata 1,6–2,4 Hz →", dy: 18 }] });
    document.getElementById("t12-out").innerHTML =
      `En resonancia (f = f₀) la amplitud es <b>${f(A(f0, z), 1)} veces</b> la deflexión estática (≈ 1/(2ζ)). ` +
      `A 1,6 Hz es ${f(A(1.6, z), 2)} veces y a 0,5 Hz solo ${f(A(0.5, z), 2)} veces: lejos de f₀ la estructura casi no amplifica.`;
  }
  sZ.addEventListener("input", dibujar);
  dibujar();
}

// ---------- Tema 13: continuidad y Bernoulli en un circuito de enfriamiento líquido ----------
function circuito(PkW, dT, b) {
  const rho = 996, cp = 4180, mu = 0.80e-3, g = 9.81, P0 = 300e3, N = 18;
  const Q = PkW * 1000 / (rho * cp * dT);               // m³/s, de q = ṁ c_p ΔT
  const q = Q / N;
  const circ = D => ({ A: Math.PI * D * D / 4, Dh: D, D });
  const tubo = circ(0.0525), col = circ(0.045), mang = circ(0.0127);
  const placa = { A: 60 * 0.5e-3 * 3e-3, Dh: 2 * 0.5e-3 * 3e-3 / (0.5e-3 + 3e-3), D: null };
  const zb = j => 1.8 * (j - 0.5) / N;                   // altura de la bandeja j
  const seg = [];
  seg.push({ n: "tubería principal", s: tubo, L: 10, Q, dz: 0 });
  for (let j = 1; j <= b; j++) seg.push({ n: "colector de suministro", s: col, L: zb(j) - (j > 1 ? zb(j - 1) : 0), Q: Q * (N - j + 1) / N, dz: zb(j) - (j > 1 ? zb(j - 1) : 0) });
  seg.push({ n: "manguera (ida)", s: mang, L: 1, Q: q, dz: 0 });
  seg.push({ n: "placas frías", s: placa, L: 0.3, Q: q, dz: 0 });
  seg.push({ n: "manguera (vuelta)", s: mang, L: 1, Q: q, dz: 0 });
  for (let j = b; j >= 1; j--) seg.push({ n: "colector de retorno", s: col, L: zb(j) - (j > 1 ? zb(j - 1) : 0), Q: Q * (N - j + 1) / N, dz: -(zb(j) - (j > 1 ? zb(j - 1) : 0)) });
  seg.push({ n: "tubería de retorno", s: tubo, L: 10, Q, dz: 0 });

  let x = 0, P = P0, Pi = P0, vPrev = null;
  const X = [], V = [], PR = [], PI = [], marcas = [];
  seg.forEach(sg => {
    const v = sg.Q / sg.s.A, Re = rho * v * sg.s.Dh / mu;
    const fd = Re < 2300 ? 64 / Re : 0.316 * Math.pow(Re, -0.25);           // laminar o Blasius
    sg.v = v; sg.Re = Re; sg.dPf = fd * sg.L / sg.s.Dh * 0.5 * rho * v * v;   // Darcy–Weisbach
    if (vPrev !== null) { const dk = 0.5 * rho * (vPrev * vPrev - v * v); P += dk; Pi += dk; }  // Bernoulli en el cambio de sección
    X.push(x); V.push(v); PR.push(P / 1000); PI.push(Pi / 1000);
    P -= sg.dPf + rho * g * sg.dz; Pi -= rho * g * sg.dz;
    x += sg.L;
    X.push(x); V.push(v); PR.push(P / 1000); PI.push(Pi / 1000);
    vPrev = v;
    if (!marcas.length || marcas.at(-1).n !== sg.n) marcas.push({ n: sg.n, x: x - sg.L });
  });
  const perdida = n => seg.filter(s => s.n.startsWith(n)).reduce((a, s) => a + s.dPf, 0);
  return { Q, q, seg, X, V, PR, PI, marcas, P0, Pfin: P, perdida, rho, mu };
}

function tema13() {
  const sP = document.getElementById("t13-p"), sT = document.getElementById("t13-dt"), sB = document.getElementById("t13-b");
  const oP = document.getElementById("t13-p-o"), oT = document.getElementById("t13-dt-o"), oB = document.getElementById("t13-b-o");
  const corto = { "tubería principal": "tubo", "colector de suministro": "colector", "manguera (ida)": "mang.", "placas frías": "placa", "manguera (vuelta)": "mang.", "colector de retorno": "colector", "tubería de retorno": "tubo" };
  function dibujar() {
    const PkW = +sP.value, dT = +sT.value, b = +sB.value;
    oP.textContent = f(PkW, 0) + " kW"; oT.textContent = f(dT, 0) + " °C"; oB.textContent = "n.º " + b;
    const r = circuito(PkW, dT, b);
    const marks = r.marcas.map((m, i) => ({ x: m.x, label: corto[m.n], dy: (i % 3) * 14 }));
    plot(document.getElementById("t13-vel"), [
      { x: r.X, y: r.V, color: C1, width: 3, label: `velocidad v = Q/A a lo largo del camino hasta la bandeja ${b}` }
    ], { xlabel: "distancia recorrida por el agua desde la CDU [m]", ylabel: "velocidad [m/s]", ymin: 0, marks });
    plot(document.getElementById("t13-pres"), [
      { x: r.X, y: r.PI, color: C4, dash: [6, 4], label: "Bernoulli ideal (sin fricción)" },
      { x: r.X, y: r.PR, color: C2, width: 3, label: "con pérdidas por fricción (Darcy–Weisbach)" }
    ], { xlabel: "distancia recorrida por el agua desde la CDU [m]", ylabel: "presión manométrica [kPa]", marks });

    // v en función del diámetro para el caudal total y para el de una bandeja
    const Ds = [], vT = [], vB = [];
    for (let d = 8; d <= 80; d += 0.5) { const A = Math.PI * (d / 1000) ** 2 / 4; Ds.push(d); vT.push(r.Q / A); vB.push(r.q / A); }
    plot(document.getElementById("t13-vd"), [
      { x: Ds, y: vT, color: C1, width: 2.5, label: "caudal total Q", points: [[52.5, r.Q / (Math.PI * 0.0525 ** 2 / 4)], [45, r.Q / (Math.PI * 0.045 ** 2 / 4)]] },
      { x: Ds, y: vB, color: C3, width: 2.5, label: "caudal de una bandeja Q/18", points: [[12.7, r.q / (Math.PI * 0.0127 ** 2 / 4)]] }
    ], { xlabel: "diámetro interior del tubo D [mm]", ylabel: "velocidad v = 4Q/(πD²) [m/s]", xmin: 8, xmax: 80, ymin: 0, ymax: 4 });

    const r1 = circuito(PkW, dT, 1), r18 = circuito(PkW, dT, 18);
    const tot1 = r1.P0 - r1.Pfin, tot18 = r18.P0 - r18.Pfin;
    const placa = r.seg.find(s => s.n === "placas frías"), mg = r.seg.find(s => s.n.startsWith("manguera")), tp = r.seg[0];
    document.getElementById("t13-out").innerHTML =
      `Caudal total Q = q/(ρ c_p ΔT) = <b>${f(r.Q * 60000, 0)} L/min</b> · por bandeja: <b>${f(r.q * 60000, 1)} L/min</b> · ` +
      `velocidades: tubería ${f(tp.v, 2)} m/s, manguera ${f(mg.v, 2)} m/s, microcanales ${f(placa.v, 2)} m/s · ` +
      `Re: tubería ${f(tp.Re, 0)} (turbulento), microcanal ${f(placa.Re, 0)} (laminar) · ` +
      `caída de presión total del circuito para la bandeja ${b}: <b>${f((r.P0 - r.Pfin) / 1000, 1)} kPa</b>, de la cual ${Math.round(100 * r.perdida("placas") / (r.P0 - r.Pfin))} % ocurre en las placas frías · ` +
      `bandeja 1 frente a bandeja 18: ${f(tot1 / 1000, 1)} kPa contra ${f(tot18 / 1000, 1)} kPa (diferencia de ${f(100 * Math.abs(tot18 - tot1) / tot1, 1)} %): el reparto de caudal entre bandejas queda parejo.`;
  }
  [sP, sT, sB].forEach(s => s.addEventListener("input", dibujar));
  dibujar();
}

tema1(); tema2(); tema3(); tema4(); tema5(); tema6(); tema7(); tema8(); tema9(); tema10(); tema11(); tema12(); tema13();

// ---------- Menú: bajada suave y tema resaltado ----------
const enlaces = document.querySelectorAll("nav a");
enlaces.forEach(a => a.addEventListener("click", e => {
  const destino = document.querySelector(a.getAttribute("href"));
  if (!destino) return;
  e.preventDefault();
  const altoMenu = document.querySelector("nav").offsetHeight;
  const inicio = window.scrollY;
  const fin = destino.getBoundingClientRect().top + window.scrollY - altoMenu - 12;
  const duracion = 1200; // ms
  const t0 = performance.now();
  const suave = t => t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
  const paso = ahora => {
    const t = Math.min(1, (ahora - t0) / duracion);
    window.scrollTo(0, inicio + (fin - inicio) * suave(t));
    if (t < 1) requestAnimationFrame(paso);
  };
  requestAnimationFrame(paso);
  history.replaceState(null, "", a.getAttribute("href"));
}));

const marcarActivo = () => {
  const altoMenu = document.querySelector("nav").offsetHeight + 40;
  let actual = null;
  enlaces.forEach(a => {
    const s = document.querySelector(a.getAttribute("href"));
    if (s && s.getBoundingClientRect().top <= altoMenu) actual = a;
  });
  enlaces.forEach(a => a.classList.toggle("activo", a === actual));
};
window.addEventListener("scroll", marcarActivo, { passive: true });
marcarActivo();
