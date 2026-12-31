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

const pinIcon = (p, big, dx = 0, dy = 0) => {
  const d = big ? 46 : 38;
  return window.L.divIcon({ className: 'st-leafpin', html: `<span class="st-pin${big ? ' big' : ''}" style="--c:${esc(p.color)}">${esc(p.initials)}</span>`, iconSize: [d, d], iconAnchor: [d / 2 - dx, d / 2 - dy] });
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
  const rec = { key, el, map, markers: {}, icons: {}, people: [], focus: null, sig: '' };
  if (full) map.on('zoomend', () => spread(rec));
  return rec;
}

/** Wer am selben Ort ist, läge übereinander: solche Pins beim aktuellen Zoom nebeneinander zeichnen. */
function spread(rec) {
  const z = rec.map.getZoom(), GAP = 42, groups = [];
  rec.people.forEach((p) => {
    const pt = rec.map.project(pos(p), z);
    const g = groups.find((q) => q.some((o) => o.pt.distanceTo(pt) < GAP * 0.8));
    if (g) g.push({ p, pt }); else groups.push([{ p, pt }]);
  });
  groups.forEach((g) => {
    const cx = g.reduce((a, o) => a + o.pt.x, 0) / g.length, cy = g.reduce((a, o) => a + o.pt.y, 0) / g.length;
    g.forEach(({ p, pt }, i) => {
      const dx = g.length > 1 ? Math.round(cx - pt.x + (i - (g.length - 1) / 2) * GAP) : 0;
      const dy = g.length > 1 ? Math.round(cy - pt.y) : 0;
      const big = p.id === rec.focus;
      const sig = [p.initials, p.color, big, dx, dy].join('|');
      if (rec.icons[p.id] === sig) return;
      rec.icons[p.id] = sig;
      rec.markers[p.id].setIcon(pinIcon(p, big, dx, dy)).setZIndexOffset(big ? 1000 : 0);
    });
  });
}

/** Ausschnitt so wählen, dass alle Personen zu sehen sind. Bei der kleinen Karte bleibt unten Platz für die Namen. */
function fitAll(rec, animate) {
  if (!rec.people.length) return;
  const full = rec.key === 'full';
  rec.map.fitBounds(window.L.latLngBounds(rec.people.map(pos)), full
    ? { paddingTopLeft: [80, 90], paddingBottomRight: [80, 60], maxZoom: 16, animate }
    : { paddingTopLeft: [34, 28], paddingBottomRight: [34, 70], maxZoom: 14, animate });
}

function update(rec, D, ph) {
  const L = window.L;
  rec.people = D.persons.filter(pos);
  // Pins von Personen, die nicht mehr dabei sind (z. B. Beispieldaten aus der Startphase), entfernen
  const ids = new Set(rec.people.map((p) => p.id));
  Object.keys(rec.markers).forEach((id) => { if (!ids.has(id)) { rec.markers[id].remove(); delete rec.markers[id]; delete rec.icons[id]; } });
  rec.people.forEach((p) => {
    if (rec.markers[p.id]) rec.markers[p.id].setLatLng(pos(p));
    else rec.markers[p.id] = L.marker(pos(p), { icon: pinIcon(p), interactive: false, keyboard: false }).addTo(rec.map);
  });
  if (rec.key === 'full') {
    if (rec.focus !== ph.dataset.focus) {
      const first = rec.focus === null;
      rec.focus = ph.dataset.focus;
      const ll = pos(D.persons.find((p) => p.id === rec.focus));
      if (ll) rec.map.setView(ll, 15, { animate: !first });
      else fitAll(rec, !first);
    }
  } else {
    // Nur neu ausrichten, wenn sich jemand bewegt hat oder die Karte eine andere Größe hat
    const sig = `${rec.size};${rec.people.map(pos).join(';')}`;
    if (ph.clientWidth && rec.sig !== sig) { rec.sig = sig; fitAll(rec, false); }
  }
  spread(rec);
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
    // Neu geöffnet: Ausschnitt frisch wählen, sonst stünde dort noch der vom letzten Mal
    if (rec.el.parentNode !== ph) { ph.appendChild(rec.el); rec.focus = null; }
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
  else if (act === 'home' && rec.markers[rec.focus]) m.setView(rec.markers[rec.focus].getLatLng(), 15);
  else if (act === 'home' || act === 'all') fitAll(rec, true);
}
