// Descarga precios del Ministerio para varias provincias (PROV, por defecto Cataluña:
// 08 Barcelona, 17 Girona, 25 Lleida, 43 Tarragona) y genera docs/data/latest.json
// y docs/data/history.json. Node 18+, sin dependencias.
const fs = require('node:fs');
const path = require('node:path');

const PROVS = (process.env.PROV || '08,17,25,43').split(',').map((s) => s.trim()).filter(Boolean);
const HIST_PROV = process.env.HIST_PROV || '08'; // el histórico solo usa esta provincia
const SCOPE = process.env.SCOPE || 'Cataluña';
const BASE = 'https://sedeaplicaciones.minetur.gob.es/ServiciosRESTCarburantes/PreciosCarburantes/EstacionesTerrestres/';
const OUT = path.join(__dirname, '..', 'docs', 'data');
const MAX_DAYS = 365;

const FIELDS = {
  g95: 'Precio Gasolina 95 E5',
  g98: 'Precio Gasolina 98 E5',
  goa: 'Precio Gasoleo A',
  gop: 'Precio Gasoleo Premium',
};
const num = (v) => { const n = parseFloat(String(v ?? '').replace(',', '.')); return n > 0 ? n : null; };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const headers = {
  Accept: 'application/json',
  'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/120 Safari/537.36',
};

async function getJSON(u, tries = 4) {
  let err;
  for (let i = 1; i <= tries; i++) {
    try {
      const r = await fetch(u, { headers, signal: AbortSignal.timeout(60000) });
      if (!r.ok) throw new Error('HTTP ' + r.status);
      return await r.json();
    } catch (e) { err = e; console.log(`Intento ${i} (${u.slice(-20)}): ${e.message}`); await sleep(5000 * i); }
  }
  throw err;
}

async function fetchAll() {
  try {
    const out = [];
    for (const p of PROVS) {
      const j = await getJSON(BASE + 'FiltroProvincia/' + p);
      for (const e of j.ListaEESSPrecio || []) out.push({ ...e, IDProvincia: e.IDProvincia || p });
    }
    return out;
  } catch (e) {
    console.log('Fallback a todo el país: ' + e.message);
    const j = await getJSON(BASE);
    return (j.ListaEESSPrecio || []).filter((x) => PROVS.includes(x.IDProvincia));
  }
}

(async () => {
  const list = await fetchAll();
  const s = list.map((e) => {
    const pr = {};
    for (const k in FIELDS) { const n = num(e[FIELDS[k]]); if (n) pr[k] = n; }
    return {
      id: e.IDEESS, r: e['Rótulo'], d: e['Dirección'], m: e.Municipio, p: e.Provincia,
      cp: e['C.P.'], h: e.Horario, lat: parseFloat(String(e.Latitud).replace(',', '.')),
      lon: parseFloat(String(e['Longitud (WGS84)']).replace(',', '.')),
      prov: e.IDProvincia, pr,
    };
  }).filter((x) => isFinite(x.lat) && isFinite(x.lon) && Object.keys(x.pr).length);

  if (!s.length) throw new Error('Sin estaciones: no se escribe nada');

  fs.mkdirSync(OUT, { recursive: true });
  const now = new Date();
  fs.writeFileSync(path.join(OUT, 'latest.json'), JSON.stringify({
    updated: now.toISOString(), scope: SCOPE,
    source: 'Ministerio para la Transición Ecológica y el Reto Demográfico',
    fuels: Object.keys(FIELDS), s,
  }));

  // Histórico: una entrada por día (Madrid), media y mínimo de HIST_PROV
  const day = new Intl.DateTimeFormat('sv-SE', { timeZone: 'Europe/Madrid' }).format(now);
  const base = s.filter((x) => x.prov === HIST_PROV);
  const f = {};
  for (const k in FIELDS) {
    const v = base.map((x) => x.pr[k]).filter(Boolean);
    if (v.length) f[k] = { avg: +(v.reduce((a, b) => a + b, 0) / v.length).toFixed(4), min: Math.min(...v) };
  }
  const hp = path.join(OUT, 'history.json');
  let h = [];
  try { h = JSON.parse(fs.readFileSync(hp, 'utf8')); } catch {}
  h = h.filter((x) => x.d !== day);
  if (Object.keys(f).length) h.push({ d: day, f });
  h.sort((a, b) => a.d.localeCompare(b.d));
  fs.writeFileSync(hp, JSON.stringify(h.slice(-MAX_DAYS)));
  const munis = new Set(s.map((x) => x.m)).size, cps = new Set(s.map((x) => x.cp)).size;
  console.log(`OK ${s.length} estaciones, ${munis} municipios, ${cps} CP, ${day}`);
})().catch((e) => { console.error(e); process.exit(1); });