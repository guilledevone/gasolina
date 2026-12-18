const $ = (id) => document.getElementById(id);
const FUELS = { g95: "Gasolina 95 E5", g98: "Gasolina 98 E5", goa: "Gasóleo A", gop: "Gasóleo Premium" };
const store = {
  get: (k, d) => { try { return localStorage.getItem(k) ?? d; } catch { return d; } },
  set: (k, v) => { try { localStorage.setItem(k, v); } catch {} },
};
const st = { fuel: store.get("fuel", "g95"), radius: +store.get("radius", 5), pos: null, data: null, hist: [] };

const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const eur = (n) => n.toFixed(3).replace(".", ",") + " €/l";
const norm = (s) => String(s ?? "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().trim();
const msg = (t) => ($("msg").textContent = t || "");

// Service worker (offline)
if ("serviceWorker" in navigator) {
  addEventListener("load", () => navigator.serviceWorker.register("sw.js").catch(() => {}));
}

function haversine(a, b, c, d) {
  const R = 6371, r = Math.PI / 180, dLa = (c - a) * r, dLo = (d - b) * r;
  const x = Math.sin(dLa / 2) ** 2 + Math.cos(a * r) * Math.cos(c * r) * Math.sin(dLo / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(x));
}
async function getJSON(u) {
  const r = await fetch(u);
  if (!r.ok) throw new Error("HTTP " + r.status);
  return r.json();
}

// Gráfico SVG del histórico (media y mínimo)
function drawHist(st) {
  const box = $("hist-chart");
  if (!box) return;
  const NS = "http://www.w3.org/2000/svg";
  const el = (t, a = {}, p) => {
    const e = document.createElementNS(NS, t);
    for (const k in a) e.setAttribute(k, a[k]);
    if (p) p.appendChild(e);
    return e;
  };
  $("histFuel").textContent = FUELS[st.fuel] || "";

  const pts = (st.hist || [])
    .filter((x) => x.f && x.f[st.fuel] && isFinite(x.f[st.fuel].avg))
    .map((x) => ({ d: x.d, a: x.f[st.fuel].avg, m: x.f[st.fuel].min }));

  box.textContent = "";
  if (pts.length < 2) { box.textContent = "Aún no hay suficiente histórico."; return; }

  const W = 640, H = 260, L = 48, R = 12, T = 12, B = 28;
  const vals = pts.flatMap((p) => [p.a, p.m]).filter(isFinite);
  let lo = Math.min(...vals), hi = Math.max(...vals);
  const pad = (hi - lo || 0.01) * 0.1;
  lo -= pad; hi += pad;
  const x = (i) => L + ((W - L - R) * i) / (pts.length - 1);
  const y = (v) => T + (H - T - B) * (1 - (v - lo) / (hi - lo));

  const svg = el("svg", { viewBox: `0 0 ${W} ${H}`, role: "img", "aria-label": "Histórico de precio medio y mínimo" });

  for (let i = 0; i <= 4; i++) {
    const v = lo + ((hi - lo) * i) / 4, yy = y(v);
    el("line", { x1: L, x2: W - R, y1: yy, y2: yy, class: "h-grid" }, svg);
    el("text", { x: L - 6, y: yy + 4, "text-anchor": "end", class: "h-txt" }, svg).textContent = v.toFixed(3).replace(".", ",");
  }

  [[0, "start"], [Math.floor((pts.length - 1) / 2), "middle"], [pts.length - 1, "end"]].forEach(([i, anchor]) => {
    el("text", { x: x(i), y: H - 8, "text-anchor": anchor, class: "h-txt" }, svg).textContent = pts[i].d;
  });

  const path = (key) =>
    pts.map((p, i) =>
      isFinite(p[key]) ? `${i && isFinite(pts[i - 1][key]) ? "L" : "M"}${x(i).toFixed(1)},${y(p[key]).toFixed(1)}` : ""
    ).join("");
  el("path", { d: path("m"), class: "h-min" }, svg);
  el("path", { d: path("a"), class: "h-avg" }, svg);

  pts.forEach((p, i) => {
    const c = el("circle", { cx: x(i), cy: y(p.a), r: 6, fill: "transparent" }, svg);
    el("title", {}, c).textContent =
      `${p.d}\nMedia: ${p.a.toFixed(3).replace(".", ",")} €/l` +
      (isFinite(p.m) ? `\nMínimo: ${p.m.toFixed(3).replace(".", ",")} €/l` : "");
  });

  box.appendChild(svg);
}

function render() {
  const list = $("list"), sum = $("summary");
  list.innerHTML = ""; sum.innerHTML = "";
  if (!st.data) return;
  if (!st.pos) return msg("Pulsa «Usar mi ubicación» o escribe un municipio o código postal.");
  const rows = st.data.s
    .filter((s) => s.pr[st.fuel])
    .map((s) => ({ ...s, price: s.pr[st.fuel], dist: haversine(st.pos.lat, st.pos.lon, s.lat, s.lon) }))
    .filter((s) => s.dist <= st.radius)
    .sort((a, b) => a.price - b.price || a.dist - b.dist);
  if (!rows.length) return msg(`Sin estaciones con ${FUELS[st.fuel]} en ${st.radius} km. Amplía el radio.`);
  msg(`${rows.length} estaciones en ${st.radius} km` + (rows.length > 100 ? " (mostrando las 100 más baratas)" : ""));

  const avg = rows.reduce((a, s) => a + s.price, 0) / rows.length;
  const h = st.hist.filter((x) => x.f && x.f[st.fuel]);
  let diff = "—";
  if (h.length >= 2) {
    const d = h.at(-1).f[st.fuel].avg - h.at(-2).f[st.fuel].avg;
    diff = `<span class="${d > 0 ? "up" : "down"}">${d > 0 ? "+" : ""}${d.toFixed(3).replace(".", ",")} €</span>`;
  }
  sum.innerHTML =
    `<div>Más barata<strong>${eur(rows[0].price)}</strong>${esc(rows[0].r)}</div>` +
    `<div>Media zona<strong>${eur(avg)}</strong></div>` +
    `<div>Prov. BCN vs ayer<strong>${diff}</strong></div>`;

  for (const s of rows.slice(0, 100)) {
    const li = document.createElement("li");
    li.innerHTML =
      `<div><strong>${esc(s.r)}</strong><div class="sub">${esc(s.d)}, ${esc(s.m)}</div>` +
      `<div class="sub">${s.dist.toFixed(1).replace(".", ",")} km · ${esc(s.h)}</div></div>` +
      `<div><div class="price">${eur(s.price)}</div>` +
      `<a class="go" target="_blank" rel="noopener" href="https://www.google.com/maps/dir/?api=1&destination=${s.lat},${s.lon}">Cómo llegar</a></div>`;
    list.appendChild(li);
  }
}

function locate() {
  if (!navigator.geolocation) return msg("Tu navegador no tiene geolocalización. Escribe un municipio o código postal.");
  msg("Buscando tu ubicación…");
  navigator.geolocation.getCurrentPosition(
    (p) => { st.pos = { lat: p.coords.latitude, lon: p.coords.longitude }; render(); },
    () => msg("No se pudo obtener tu ubicación. Escribe un municipio o código postal."),
    { timeout: 10000, maximumAge: 300000 }
  );
}

// Respaldo online (OpenStreetMap Nominatim) para municipios o CP sin gasolinera en los datos
async function geocode(q) {
  const p = new URLSearchParams({ format: "jsonv2", countrycodes: "es", limit: "1", "accept-language": "es" });
  if (/^\d{5}$/.test(q)) p.set("postalcode", q); else p.set("q", q + ", Catalunya");
  const r = await fetch("https://nominatim.openstreetmap.org/search?" + p);
  if (!r.ok) throw new Error("HTTP " + r.status);
  const j = await r.json();
  return j[0] ? { lat: +j[0].lat, lon: +j[0].lon } : null;
}

async function searchPlace(raw) {
  const q = norm(raw);
  if (!q || !st.data) return;
  const m = st.data.s.filter((s) => s.cp === q || norm(s.m) === q);
  const found = m.length ? m : q.length >= 4 ? st.data.s.filter((s) => norm(s.m).includes(q)) : [];
  if (found.length) {
    st.pos = {
      lat: found.reduce((a, s) => a + s.lat, 0) / found.length,
      lon: found.reduce((a, s) => a + s.lon, 0) / found.length,
    };
    return render();
  }
  msg("Buscando…");
  try {
    const p = await geocode(raw.trim());
    if (!p) return msg("No encuentro ese municipio o código postal.");
    st.pos = p;
    render();
  } catch {
    msg("No está en los datos locales y no hay red para buscarlo online.");
  }
}

async function init() {
  const sel = $("fuel");
  for (const [k, v] of Object.entries(FUELS)) sel.add(new Option(v, k));
  if (!FUELS[st.fuel]) st.fuel = "g95";
  sel.value = st.fuel;
  $("radius").value = st.radius; $("radiusOut").textContent = st.radius;

  sel.onchange = () => { st.fuel = sel.value; store.set("fuel", st.fuel); render(); drawHist(st); };
  $("radius").oninput = (e) => {
    st.radius = +e.target.value; $("radiusOut").textContent = st.radius;
    store.set("radius", st.radius); render();
  };
  $("locate").onclick = locate;
  $("placeForm").onsubmit = (e) => { e.preventDefault(); searchPlace($("place").value); };

  try {
    st.data = await getJSON("data/latest.json");
    $("updated").textContent = new Date(st.data.updated).toLocaleString("es-ES", { dateStyle: "long", timeStyle: "short" });
  } catch {
    return msg("No se pudieron cargar los precios. ¿Sin red? Reintenta más tarde.");
  }
  if (!st.data.s?.length) return msg("Los datos están vacíos. Lanza el workflow de GitHub Actions.");
  const dl = $("places");
  if (dl) {
    for (const m of [...new Set(st.data.s.map((s) => s.m).filter(Boolean))].sort((a, b) => a.localeCompare(b, "es")))
      dl.appendChild(new Option(m));
  }
  try { st.hist = await getJSON("data/history.json"); } catch { st.hist = []; }
  drawHist(st);
  locate();
}
init();