// Gehirn-Karte: Punkte und feine Linien auf Dunkelblau, leichte Kräfte-Simulation,
// Verschieben mit einem Finger, Zoomen mit zwei Fingern (oder Mausrad).
import { content } from './content.js';
import { topicStats, subjectStats, isUnlocked, inFocus, visibleTopic, topicChosen } from './learn.js';
import { dayNum, store } from './store.js';

const LAYOUT_KEY = 'lumen.layout.v2';
const BG = '#0F1E3D';

export class BrainMap {
  constructor(canvas, opts = {}) {
    this.c = canvas;
    this.ctx = canvas.getContext('2d');
    this.opts = Object.assign({ interactive: true, labels: true, onTap: null }, opts);
    this.view = { x: 0, y: 0, k: 1 };
    this.pointers = new Map();
    this.alpha = 0;
    this.raf = 0;
    this.build();
    this.resize();
    this.fit(false);
    if (this.opts.interactive) this.bind();
    this._onResize = () => { this.resize(); this.draw(); };
    window.addEventListener('resize', this._onResize);
    this.kick(this.isNew ? 0.5 : 0.04);
  }

  destroy() {
    cancelAnimationFrame(this.raf);
    window.removeEventListener('resize', this._onResize);
    this.saveLayout();
  }

  // ---------- Aufbau ----------
  build() {
    const today = dayNum();
    let cache = {};
    cache = (store.layout && store.layout[LAYOUT_KEY]) || {};
    const nodes = [];
    const links = [];
    const byId = {};
    const now = performance.now();
    const add = n => { nodes.push(n); byId[n.id] = n; return n; };

    const hub = add({ id: 'hub', kind: 'hub', r: 4, fixed: true, x: 0, y: 0, b: 0.5 });
    // Nur gewählte Fächer; mit „Alle Fächer zeigen“ die anderen grau
    const all = !!this.opts.showAll;
    const chosenSub = id => id === 'own' || content.topics.some(t => t.subject === id && visibleTopic(t) && topicChosen(t));
    const subs = content.subjects.filter(s => s.id === 'own' || content.topics.some(t => t.subject === s.id && visibleTopic(t) && (all || topicChosen(t))));
    subs.forEach((s, k) => {
      const ang = -Math.PI / 2 + (k / subs.length) * Math.PI * 2;
      const st = subjectStats(s.id, today);
      // Hauptpunkte fest auf einer hohen Ellipse: ruhiges, stabiles Bild im Hochformat
      const many = content.topics.length > 45;
      add({ id: s.id, kind: 'subject', name: s.name, r: many ? 14 : 11, x: Math.cos(ang) * (many ? 250 : 125), y: Math.sin(ang) * (many ? 430 : 235),
            b: st.brightness, due: st.due, ang, fixed: true, off: !chosenSub(s.id) });
      links.push({ a: hub, b: byId[s.id], len: 0, str: 0 });
    });
    for (const t of content.topics) {
      if (!isUnlocked(t.id) || !visibleTopic(t) || (!all && !topicChosen(t))) continue;
      const parent = byId[t.subject];
      const st = topicStats(t.id, today);
      const cached = cache[t.id];
      const seed = hashUnit(t.id);
      const ang = parent.ang + (seed - 0.5) * 1.6;
      const p = cached || { x: parent.x + Math.cos(ang) * 75, y: parent.y + Math.sin(ang) * 75 };
      add({ id: t.id, kind: 'topic', name: t.name, r: 6.5, x: p.x, y: p.y, b: st.brightness, due: st.due,
            faded: st.faded && !st.fresh, fresh: st.fresh, born: cached ? 0 : now, subj: t.subject, dim: !inFocus(t.id), off: !topicChosen(t), level: t.level || 1 });
      links.push({ a: parent, b: byId[t.id], len: 44 + 18 * (t.level || 1), str: 0.16 });
    }
    for (const t of content.topics) {
      if (!byId[t.id]) continue;
      for (const r of t.requires || []) if (byId[r]) links.push({ a: byId[r], b: byId[t.id], len: 60, str: 0.01, pre: true });
    }
    for (const n of nodes) { n.vx = 0; n.vy = 0; }
    this.nodes = nodes; this.links = links; this.byId = byId;
    const isNew = nodes.some(n => n.kind === 'topic' && !cache[n.id]);
    this.isNew = isNew;
    if (isNew) { for (let i = 0; i < 260; i++) this.step(Math.max(0.02, 1 - i / 260)); }
    // frisch geborene Punkte starten am Hauptpunkt und wandern an ihren Platz
    if (Object.keys(cache).length) {
      for (const n of nodes) if (n.born) { const p = byId[content.byTopic[n.id].subject]; n.tx = n.x; n.ty = n.y; n.x = p.x; n.y = p.y; }
    }
  }

  saveLayout() {
    const out = {};
    for (const n of this.nodes) if (n.kind !== 'hub') out[n.id] = { x: Math.round(n.x), y: Math.round(n.y) };
    store.saveLayout({ ...(store.layout || {}), [LAYOUT_KEY]: out });
  }

  // ---------- Kräfte ----------
  step(alpha) {
    const N = this.nodes;
    for (let i = 0; i < N.length; i++) {
      const a = N[i];
      for (let j = i + 1; j < N.length; j++) {
        const b = N[j];
        let dx = b.x - a.x, dy = b.y - a.y;
        let d2 = dx * dx + dy * dy;
        if (d2 < 1) { dx = Math.random() - 0.5; dy = Math.random() - 0.5; d2 = 1; }
        const d = Math.sqrt(d2);
        // gleiche Familie stößt sich schwächer ab als fremde Punkte, damit Unterpunkte bei ihrem Fach bleiben
        const fam = (a.kind === 'topic' ? a.subj : a.id) === (b.kind === 'topic' ? b.subj : b.id);
        const strength = (a.kind === 'hub' || b.kind === 'hub') ? 2200 : fam ? 650 : 1100;
        const f = (strength / d2) * alpha;
        const fx = dx / d * f, fy = dy / d * f;
        a.vx -= fx; a.vy -= fy; b.vx += fx; b.vy += fy;
      }
    }
    for (const l of this.links) {
      const dx = l.b.x - l.a.x, dy = l.b.y - l.a.y;
      const d = Math.sqrt(dx * dx + dy * dy) || 1;
      const f = (d - l.len) * l.str * alpha;
      const fx = dx / d * f, fy = dy / d * f;
      l.a.vx += fx; l.a.vy += fy; l.b.vx -= fx; l.b.vy -= fy;
    }
    for (const n of N) {
      if (n.fixed) { n.vx = n.vy = 0; continue; }
      // Hochformat: seitlich stärker zur Mitte ziehen als nach oben und unten
      n.vx -= n.x * 0.0045 * alpha; n.vy -= n.y * 0.0012 * alpha;
      n.vx *= 0.6; n.vy *= 0.6;
      n.x += n.vx; n.y += n.vy;
    }
  }

  kick(a) { this.alpha = Math.max(this.alpha, a); this.loop(); }

  loop() {
    if (this.raf) return;
    const tick = () => {
      this.raf = 0;
      const now = performance.now();
      let busy = false;
      // Geburts-Animation
      for (const n of this.nodes) {
        if (n.tx != null) {
          n.x += (n.tx - n.x) * 0.06; n.y += (n.ty - n.y) * 0.06;
          if (Math.abs(n.tx - n.x) + Math.abs(n.ty - n.y) < 0.5) { n.tx = n.ty = null; }
          busy = true;
        }
        if (n.born && now - n.born < 1400) busy = true;
      }
      if (this.alpha > 0.01) { this.step(this.alpha); this.alpha *= 0.96; busy = true; }
      this.draw();
      if (busy) this.raf = requestAnimationFrame(tick);
      else { this.saveLayout(); if (!this.userMoved && this.opts.autoFit !== false) this.fit(true); }
    };
    this.raf = requestAnimationFrame(tick);
  }

  // ---------- Ansicht ----------
  resize() {
    const dpr = Math.min(window.devicePixelRatio || 1, 2.5);
    const r = this.c.getBoundingClientRect();
    this.w = Math.max(1, r.width); this.h = Math.max(1, r.height);
    this.c.width = Math.round(this.w * dpr); this.c.height = Math.round(this.h * dpr);
    this.dpr = dpr;
  }

  // Bildschirm-Lage eines Punkts (in der Vorschau quer gedreht)
  pos(x, y) { return this.opts.rotate ? { x: y, y: -x } : { x, y }; }

  fit(animate = true) {
    let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
    for (const n of this.nodes) {
      const { x, y } = this.pos(n.tx ?? n.x, n.ty ?? n.y);
      x0 = Math.min(x0, x); y0 = Math.min(y0, y); x1 = Math.max(x1, x); y1 = Math.max(y1, y);
    }
    const pad = this.opts.interactive ? 64 : 40;
    const top = this.opts.interactive ? 60 : 0;
    const bottom = this.opts.interactive ? 80 : 14;
    const k = Math.min((this.w - pad * 2) / Math.max(1, x1 - x0), (this.h - pad * 2 - top - bottom) / Math.max(1, y1 - y0), 2.2);
    const target = { k, x: this.w / 2 - ((x0 + x1) / 2) * k, y: (this.h + top - bottom) / 2 - ((y0 + y1) / 2) * k };
    this.kFit = k;
    if (!animate) { this.view = target; return; }
    const from = { ...this.view }; const t0 = performance.now();
    const run = () => {
      const t = Math.min(1, (performance.now() - t0) / 350); const e = 1 - Math.pow(1 - t, 3);
      this.view = { k: from.k + (target.k - from.k) * e, x: from.x + (target.x - from.x) * e, y: from.y + (target.y - from.y) * e };
      this.draw(); if (t < 1) requestAnimationFrame(run);
    };
    run();
  }

  // ---------- Zeichnen ----------
  draw() {
    const { ctx, dpr, view } = this;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.fillStyle = BG; ctx.fillRect(0, 0, this.w, this.h);
    ctx.save();
    ctx.translate(view.x, view.y); ctx.scale(view.k, view.k);
    if (this.opts.rotate) ctx.rotate(-Math.PI / 2);
    const now = performance.now();
    const tv = this.topicVis();

    // Linien
    ctx.lineWidth = 1 / view.k;
    for (const l of this.links) {
      const b = Math.sqrt(Math.min(l.a.b ?? 0, l.b.b ?? 0));
      const grow = Math.min(bornScale(l.a, now), bornScale(l.b, now)) * (l.a.kind === 'topic' || l.b.kind === 'topic' ? tv : 1);
      if (grow < 0.02) continue;
      ctx.strokeStyle = `rgba(110,168,255,${((l.pre ? 0.06 : 0.12) + 0.4 * b) * grow})`;
      ctx.beginPath(); ctx.moveTo(l.a.x, l.a.y); ctx.lineTo(l.b.x, l.b.y); ctx.stroke();
    }

    // Punkte
    for (const n of this.nodes) {
      const s = bornScale(n, now);
      const b = Math.sqrt(n.b || 0); // fürs Auge: schon kleine Fortschritte sichtbar
      ctx.globalAlpha = n.off ? (n.kind === 'topic' ? tv * 0.3 : 0.45) : n.kind === 'topic' ? tv * (n.dim ? 0.4 : 1) : 1;
      if (ctx.globalAlpha < 0.02) continue;
      if (n.kind === 'hub') {
        ctx.fillStyle = 'rgba(233,238,247,.35)'; circle(ctx, n.x, n.y, n.r); continue;
      }
      const r = n.r * (0.85 + 0.35 * b) * s;
      const grey = n.faded || n.off;
      // Leuchten
      if (b > 0.02) {
        const gr = r * (2.4 + 3.2 * b);
        const g = ctx.createRadialGradient(n.x, n.y, r * 0.4, n.x, n.y, gr);
        const col = grey ? '138,148,166' : '110,168,255';
        g.addColorStop(0, `rgba(${col},${(grey ? 0.25 : 0.55) * b * s})`);
        g.addColorStop(1, `rgba(${col},0)`);
        ctx.fillStyle = g; circle(ctx, n.x, n.y, gr);
      }
      // Kern
      if (n.fresh || b < 0.02) {
        ctx.fillStyle = 'rgba(138,148,166,.28)'; circle(ctx, n.x, n.y, r);
        ctx.strokeStyle = 'rgba(138,148,166,.6)'; ctx.lineWidth = 1 / view.k; ctx.beginPath(); ctx.arc(n.x, n.y, r, 0, Math.PI * 2); ctx.stroke();
      } else if (grey) {
        ctx.fillStyle = `rgba(138,148,166,${0.45 + 0.4 * b})`; circle(ctx, n.x, n.y, r);
      } else {
        ctx.fillStyle = mix([74, 107, 158], [110, 168, 255], Math.min(1, b * 1.6), 1);
        circle(ctx, n.x, n.y, r);
        if (b > 0.5) { ctx.fillStyle = `rgba(255,255,255,${(b - 0.5) * 1.4})`; circle(ctx, n.x, n.y, r * 0.5); }
      }
      // fällig: feiner Ring
      if (n.due > 0) {
        ctx.strokeStyle = 'rgba(201,211,230,.85)'; ctx.lineWidth = 1.2 / view.k;
        ctx.setLineDash([2.5 / view.k, 2.5 / view.k]);
        ctx.beginPath(); ctx.arc(n.x, n.y, r + 4.5, 0, Math.PI * 2); ctx.stroke();
        ctx.setLineDash([]);
      }
    }
    ctx.globalAlpha = 1;
    ctx.restore();

    // Beschriftung in Bildschirm-Pixeln (bleibt scharf). Überlappende Namen werden weggelassen:
    // erst die Hauptpunkte, dann die hellsten Unterpunkte.
    if (this.opts.labels) {
      ctx.textAlign = 'center'; ctx.textBaseline = 'top';
      const placed = [];
      const order = this.nodes.filter(n => n.kind !== 'hub')
        .sort((a, b) => (a.kind === 'subject' ? -1 : 0) - (b.kind === 'subject' ? -1 : 0) || (b.b || 0) - (a.b || 0));
      for (const n of order) {
        const isSub = n.kind === 'subject';
        if (!isSub && (tv < 0.6 || !this.opts.interactive)) continue;
        ctx.globalAlpha = n.off ? (isSub ? 0.5 : tv * 0.4) : isSub ? 1 : tv * (n.dim ? 0.55 : 1);
        const P = this.pos(n.x, n.y);
        const sx = P.x * view.k + view.x, sy = P.y * view.k + view.y;
        const r = n.r * (0.85 + 0.35 * Math.sqrt(n.b || 0)) * view.k;
        const s = bornScale(n, now);
        ctx.font = isSub ? '600 13px -apple-system, system-ui, sans-serif' : '12px -apple-system, system-ui, sans-serif';
        const w = ctx.measureText(n.name).width;
        const box = { x0: sx - w / 2 - 3, x1: sx + w / 2 + 3, y0: sy + r + 5, y1: sy + r + 5 + (isSub ? 17 : 15) };
        if (placed.some(p => box.x0 < p.x1 && box.x1 > p.x0 && box.y0 < p.y1 && box.y1 > p.y0)) continue;
        placed.push(box);
        ctx.fillStyle = isSub ? `rgba(233,238,247,${0.95 * s})` : `rgba(169,180,200,${0.9 * s})`;
        ctx.fillText(n.name, sx, sy + r + 7);
      }
      ctx.globalAlpha = 1;
    }
  }

  // ---------- Bedienung ----------
  bind() {
    const c = this.c;
    c.addEventListener('pointerdown', e => {
      c.setPointerCapture(e.pointerId);
      this.userMoved = true;
      this.pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
      if (this.pointers.size === 1) this.tap = { x: e.clientX, y: e.clientY, t: performance.now(), moved: 0 };
      else this.tap = null;
      this.pinch = null;
    });
    c.addEventListener('pointermove', e => {
      const p = this.pointers.get(e.pointerId);
      if (!p) return;
      const rect = c.getBoundingClientRect();
      if (this.pointers.size === 1) {
        const dx = e.clientX - p.x, dy = e.clientY - p.y;
        this.view.x += dx; this.view.y += dy;
        if (this.tap) this.tap.moved += Math.abs(dx) + Math.abs(dy);
        p.x = e.clientX; p.y = e.clientY;
      } else if (this.pointers.size === 2) {
        p.x = e.clientX; p.y = e.clientY;
        const [a, b] = [...this.pointers.values()];
        const mx = (a.x + b.x) / 2 - rect.left, my = (a.y + b.y) / 2 - rect.top;
        const dist = Math.hypot(a.x - b.x, a.y - b.y);
        if (this.pinch) {
          const f = dist / this.pinch.dist;
          this.zoomAt(this.pinch.mx, this.pinch.my, f);
          this.view.x += mx - this.pinch.mx; this.view.y += my - this.pinch.my;
        }
        this.pinch = { dist, mx, my };
      }
      this.schedule();
    });
    const end = e => {
      if (!this.pointers.has(e.pointerId)) return;
      this.pointers.delete(e.pointerId);
      this.pinch = null;
      if (this.tap && this.pointers.size === 0 && this.tap.moved < 10 && performance.now() - this.tap.t < 450) {
        const rect = c.getBoundingClientRect();
        const hit = this.hit(e.clientX - rect.left, e.clientY - rect.top);
        if (hit && this.opts.onTap) this.opts.onTap(hit);
      }
      if (this.pointers.size === 0) this.tap = null;
    };
    c.addEventListener('pointerup', end);
    c.addEventListener('pointercancel', end);
    c.addEventListener('wheel', e => {
      e.preventDefault();
      this.userMoved = true;
      const rect = c.getBoundingClientRect();
      this.zoomAt(e.clientX - rect.left, e.clientY - rect.top, Math.exp(-e.deltaY * 0.0015));
      this.schedule();
    }, { passive: false });
  }

  zoomAt(sx, sy, f) {
    const k = Math.max(0.35, Math.min(4, this.view.k * f));
    const real = k / this.view.k;
    this.view.x = sx - (sx - this.view.x) * real;
    this.view.y = sy - (sy - this.view.y) * real;
    this.view.k = k;
  }

  schedule() {
    if (this._pending) return;
    this._pending = true;
    requestAnimationFrame(() => { this._pending = false; this.draw(); });
  }

  // Wie sichtbar die Unterpunkte sind: weit weg nur die Hauptbereiche, beim Reinzoomen alles
  topicVis() {
    const topics = this.nodes.filter(n => n.kind === 'topic').length;
    if (!this.opts.interactive) return topics > 45 ? 0.35 : 0.8;
    if (topics <= 45 || !this.kFit) return 1;
    const r = this.view.k / this.kFit;
    return Math.max(0, Math.min(1, (r - 1.3) / 0.5));
  }

  zoomTo(node, factor = 2.3) {
    const k = Math.min(4, (this.kFit || this.view.k) * factor);
    const P = this.pos(node.x, node.y);
    const target = { k, x: this.w / 2 - P.x * k, y: this.h / 2 - P.y * k };
    const from = { ...this.view }; const t0 = performance.now();
    const run = () => { const t = Math.min(1, (performance.now() - t0) / 400); const e = 1 - Math.pow(1 - t, 3); this.view = { k: from.k + (target.k - from.k) * e, x: from.x + (target.x - from.x) * e, y: from.y + (target.y - from.y) * e }; this.draw(); if (t < 1) requestAnimationFrame(run); };
    run();
  }

  hit(sx, sy) {
    let best = null, bd = Infinity;
    const tv = this.topicVis();
    for (const n of this.nodes) {
      if (n.kind === 'hub' || (n.kind === 'topic' && tv < 0.3)) continue;
      const P = this.pos(n.x, n.y);
      const x = P.x * this.view.k + this.view.x, y = P.y * this.view.k + this.view.y;
      const d = Math.hypot(sx - x, sy - y);
      const reach = n.r * this.view.k + 22;
      if (d < reach && d < bd) { bd = d; best = n; }
    }
    return best;
  }

  litCount() {
    const t = this.nodes.filter(n => n.kind === 'topic');
    return { lit: t.filter(n => n.b >= 0.04 && !n.faded).length, total: t.length };
  }
}

function circle(ctx, x, y, r) { ctx.beginPath(); ctx.arc(x, y, Math.max(0, r), 0, Math.PI * 2); ctx.fill(); }
function mix(a, b, t, alpha) { return `rgba(${a.map((v, i) => Math.round(v + (b[i] - v) * t)).join(',')},${alpha})`; }
function bornScale(n, now) { if (!n.born) return 1; const t = Math.min(1, (now - n.born) / 1200); return t * t * (3 - 2 * t); }
function hashUnit(s) { let h = 2166136261; for (const ch of s) { h ^= ch.charCodeAt(0); h = Math.imul(h, 16777619); } return (h >>> 0) / 4294967295; }
