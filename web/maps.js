import { esc } from './util.js';

// Karten mit Leaflet (lokal unter vendor/leaflet). Die Karten bleiben bestehen, auch wenn die Seite neu gezeichnet wird:
// Die Oberfläche setzt nur einen Platzhalter (data-map), die Karte wird hineingehängt (siehe syncMaps).
// Kacheln: standardmäßig von OpenStreetMap (ohne Schlüssel, für den privaten Gebrauch erlaubt).
// Wer lieber einen eigenen Anbieter nutzt, trägt in settings.yaml unter home.map_tiles eine URL mit {z}/{x}/{y} ein.
// Eingezeichnet wird alles lokal, Positionen verlassen die App nicht.
// Standard: der Server holt die Kacheln (siehe app/tiles.py), weil OpenStreetMap Browser hinter dem HA-Ingress sperrt.
const OSM = () => window.__bedApi('api/tiles/{z}/{x}/{y}.png');
const ATTR = '© OpenStreetMap-Mitwirkende';
const reg = {};

const pinIcon = (p, big) => {
  const d = big ? 46 : 38;
  return window.L.divIcon({ className: 'st-leafpin', html: `<span class="st-pin${big ? ' big' : ''}" style="--c:${esc(p.color)}">${esc(p.initials)}</span>`, iconSize: [d, d], iconAnchor: [d / 2, d / 2] });
};
const pos = (p) => (p && Number.isFinite(p.lat) && Number.isFinite(p.lon) ? [p.lat, p.lon] : null);

function create(key, ph, tiles) {
  const L = window.L;
  const el = document.createElement('div');
  el.className = 'st-leaf';
  ph.appendChild(el);
  const full = key === 'full';
  const map = L.map(el, full
    ? { zoomControl: false, zoomSnap: 0.5, minZoom: 3, maxZoom: 19 }
    : { zoomControl: false, attributionControl: false, dragging: false, touchZoom: false, scrollWheelZoom: false, doubleClickZoom: false, boxZoom: false, keyboard: false, tap: false, zoomSnap: 0.5 });
  // Standardkarte ist hell: in dunklen Themes per CSS abgedunkelt (.st-osm), eigene Kacheln bleiben unverändert
  if (!tiles) el.classList.add('st-osm');
  L.tileLayer(tiles || OSM(), { maxZoom: 19, attribution: ATTR }).addTo(map);
  if (full) map.attributionControl.setPrefix(false);
  map.setView([53.89, 11.46], full ? 15 : 14); // vorläufig, setzt update() gleich neu
  return { key, el, map, markers: {}, focus: null, last: {} };
}

function update(rec, D, ph) {
  const L = window.L;
  const full = rec.key === 'full';
  const mine = full ? D.persons : D.persons.filter((p) => `mini:${p.id}` === rec.key);
  // Pins von Personen, die nicht mehr dabei sind (z. B. Beispieldaten aus der Startphase), entfernen
  const ids = new Set(mine.filter((p) => pos(p)).map((p) => p.id));
  Object.keys(rec.markers).forEach((id) => { if (!ids.has(id)) { rec.markers[id].remove(); delete rec.markers[id]; } });
  mine.forEach((p) => {
    const ll = pos(p);
    if (!ll) return;
    const m = rec.markers[p.id];
    if (!m) rec.markers[p.id] = L.marker(ll, { icon: pinIcon(p, full && p.id === ph.dataset.focus), interactive: false, keyboard: false }).addTo(rec.map);
    else { m.setLatLng(ll); m.setIcon(pinIcon(p, full && p.id === ph.dataset.focus)); }
    if (!full && (rec.last[p.id] || []).join() !== ll.join()) { rec.last[p.id] = ll; rec.map.setView(ll, 14, { animate: false }); }
  });
  if (full && rec.focus !== ph.dataset.focus) {
    const first = rec.focus === null;
    rec.focus = ph.dataset.focus;
    const ll = pos(D.persons.find((p) => p.id === rec.focus));
    if (ll) rec.map.setView(ll, 15, { animate: !first });
  }
}

/** Nach jedem Zeichnen aufrufen: hängt die bestehenden Karten in ihre Platzhalter. */
export function syncMaps(D) {
  if (!window.L || !D?.persons) return;
  document.querySelectorAll('[data-map]').forEach((ph) => {
    const key = ph.dataset.map;
    let rec = reg[key];
    // Absicherung: Ist das Element der Karte nicht mehr ihres (z. B. von außen verändert), Karte neu anlegen
    if (rec && !rec.el.classList.contains('leaflet-container')) {
      try { rec.map.remove(); } catch { /* egal */ }
      rec = null;
    }
    if (!rec) rec = reg[key] = create(key, ph, D.map_tiles || '');
    [...ph.children].forEach((c) => { if (c !== rec.el) c.remove(); });
    if (rec.el.parentNode !== ph) { ph.appendChild(rec.el); }
    // Größe nur neu messen lassen, wenn sie sich geändert hat: invalidateSize liest das Layout aus und kostet bei jedem Zeichnen
    const size = `${ph.clientWidth}x${ph.clientHeight}`;
    if (rec.size !== size) { rec.size = size; rec.map.invalidateSize(); }
    update(rec, D, ph);
  });
}

/** Knöpfe der Vollbildkarte. */
export function mapAction(act) {
  const rec = reg.full;
  if (!rec) return;
  const m = rec.map;
  if (act === 'in') m.zoomIn();
  else if (act === 'out') m.zoomOut();
  else if (act === 'home' || act === 'all') {
    const pts = Object.values(rec.markers).map((x) => x.getLatLng());
    if (act === 'all' && pts.length > 1) m.fitBounds(window.L.latLngBounds(pts), { padding: [80, 80], maxZoom: 16 });
    else if (rec.markers[rec.focus]) m.setView(rec.markers[rec.focus].getLatLng(), 15);
  }
}
