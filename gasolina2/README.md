# Gasolina cerca (PWA)

Precios de carburantes cerca de ti. Vanilla JS, **sin dependencias**. Datos con GitHub Actions, web en GitHub Pages.

## Estructura
- `.github/workflows/update.yml`: cron diario (05:30 UTC) + ejecución manual.
- `scripts/update.js`: genera `docs/data/latest.json` y `docs/data/history.json`.
- `docs/`: la app (`index.html`, `style.css`, `app.js`, `sw.js`, `manifest.webmanifest`, `icon.svg`).

## Despliegue
1. Crea un repo en GitHub y sube todo el contenido.
2. **Settings → Pages**: *Deploy from a branch*, rama `main`, carpeta `/docs`.
3. **Settings → Actions → General → Workflow permissions**: *Read and write*.
4. **Actions → update → Run workflow** (primera carga de datos).
5. Abre `https://<usuario>.github.io/<repo>/`.

## Local
```bash
node scripts/update.js          # requiere Node 18+
cd docs && python3 -m http.server 8000
```
Abre `http://localhost:8000`.

## Otra provincia
Variables `PROV` (código INE, p. ej. `28`) y `SCOPE` (nombre) en el paso `node scripts/update.js` del workflow.

## Offline
- App: *cache-first*. `data/*.json`: *stale-while-revalidate*.
- Al cambiar archivos de la app, sube `APP` en `docs/sw.js` (`app-v3`…).

## Instalar
Chrome/Edge: icono de instalar. iOS: Compartir → *Añadir a pantalla de inicio* (opcional: `apple-touch-icon` PNG 180×180).
