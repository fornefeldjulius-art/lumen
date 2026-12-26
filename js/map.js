// Gehirn-Karte: Punkte und feine Linien auf Dunkelblau. Die Anordnung füllt die freie Fläche zwischen
// Kopf und Knopf und hält Platz für die Namen. Verschieben mit einem Finger, Zoomen mit zwei (oder Mausrad),
// langes Drücken auf zusätzliche Themen.
import { NS } from './ns.js';
import { content } from './content.js';
import { topicStats, subjectStats, isUnlocked, onMap, extraKind } from './learn.js';
import { dayNum, store } from './store.js';
import { farben, rgb } from './farben.js';

const LAYOUT_KEY = NS + '.layout.v3';
const FONT = '-apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, system-ui, sans-serif';
const LONG_MS = 550;      // so lange gedrückt halten
const SLOP = 10;          // so weit darf der Finger dabei wackeln
const FAR_FROM = 45;      // ab so vielen Themen zeigt die Karte von weitem nur die Fächer
const LINE_W = 108;       // breiteste Zeile eines Themen-Namens
const NAH_DUNKEL = 0.42;  // Leo-Muster: so viel dunkler, sobald die Themen zu sehen sind
const PAD = { x: 46, top: 24, bottom: 40 }; // Platz um einen Punkt am Rand, damit auch sein Name zu lesen ist
export const LIT_AT = 0.4; // ab hier „leuchtet“ ein Thema (gleiche Schwelle wie UNLOCK_AT in learn.js)

// Fächer, die auf der Karte stehen
export function mapSubjects() {
  const on = new Set(content.topics.filter(onMap).map(t => t.subject));
  return content.subjects.filter(s => on.has(s.id));
}

export class BrainMap {
  // opts: onTap(knoten), onLong(knoten), onView(), area() → { top, bottom } freier Bereich in Pixeln, rand() → [Unterkante Kopf, Oberkante Fuß]
  constructor(canvas, opts = {}) {
    this.c = canvas;
    this.ctx = canvas.getContext('2d');
    this.opts = opts;
    this.view = { x: 0, y: 0, k: 1 };
    this.f = farben();
    this.pointers = new Map();
    this.raf = 0;
    this.still = matchMedia('(prefers-reduced-motion: reduce)').matches;
    this.resize();
    this.build();
    this.fit(false);
    this.bind();
    this._onResize = () => {
      const w = this.w, bot = this.area.bottom;
      this.resize();
      // Neu anordnen nur, wenn sich die Fläche wirklich ändert (nicht bei jeder Bewegung der Browser-Leiste)
      if (Math.abs(this.w - w) > 2 || Math.abs(this.area.bottom - bot) > 60) this.build();
      this.fit(false);
    };
    window.addEventListener('resize', this._onResize);
  }

  destroy() {
    this.dead = true;
    cancelAnimationFrame(this.raf);
    clearTimeout(this.longTimer);
    window.removeEventListener('resize', this._onResize);
  }

  // Nach einer Änderung am Stoff: neu aufbauen, Punkte gleiten an ihren neuen Platz
  rebuild() { this.build(); this.fit(true); }

  // ---------- Aufbau ----------
  build() {
    const today = dayNum(), now = performance.now();
    const fs = parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--fs')) || 1;
    this.fs = fs * (document.body.classList.contains('kid') ? 1.12 : 1);
    const nodes = [], links = [], byId = {};
    const add = n => { nodes.push(n); byId[n.id] = n; return n; };

    const subs = mapSubjects();
    const topics = content.topics.filter(t => onMap(t) && isUnlocked(t.id));
    this.total = topics.length;
    this.far = subs.length > 1 && topics.length > FAR_FROM;
    const few = topics.length <= 14;
    const hub = subs.length > 2 ? add({ id: 'hub', kind: 'hub', r: 4, b: 0.5, box: { w: 20, t: 10, b: 10 } }) : null;
    for (const s of subs) {
      const st = subjectStats(s.id, today);
      const mine = topics.filter(t => t.subject === s.id);
      const n = add({ id: s.id, kind: 'subject', name: s.name, r: subs.length === 1 ? 20 : few ? 16 : 14, b: st.brightness, due: st.due, count: mine.length,
        extra: mine.map(t => extraKind(t.id)).sort((a, b) => (a === 'review' ? -1 : 0) - (b === 'review' ? -1 : 0)).find(Boolean) || null });
      this.label(n);
      if (hub) links.push({ a: hub, b: n });
    }
    for (const t of topics) {
      const st = topicStats(t.id, today);
      this.label(add({ id: t.id, kind: 'topic', name: t.name, r: few ? 9 : 7.5, b: st.brightness, due: st.due,
        faded: st.faded && !st.fresh, fresh: st.fresh, subj: t.subject, extra: extraKind(t.id), level: t.level || 1 }));
    }
    // Baut ein Thema auf einem anderen auf, hängt es an diesem, sonst am Fach
    for (const t of topics) {
      const req = (t.requires || []).filter(r => byId[r] && content.byTopic[r].subject === t.subject);
      for (const r of req.length ? req : [t.subject]) links.push({ a: byId[r], b: byId[t.id], pre: !!req.length });
    }

    // Lage: gemerkt, solange dieselben Punkte auf derselben Fläche stehen
    const W = this.w - 16, H = this.area.bottom - this.area.top;
    const sig = [Math.round(W), Math.round(H / 24), this.fs, nodes.map(n => n.id).join()].join('|');
    const old = (store.layout || {})[LAYOUT_KEY];
    let lay = old && old.sig === sig ? old : null;
    if (!lay) {
      lay = { sig, ...arrange(nodes, links, W, H) };
      store.saveLayout({ [LAYOUT_KEY]: lay });
    }
    this.scale = lay.scale; this.worldW = W * lay.scale; this.worldH = H * lay.scale;

    // Übergang: bekannte Punkte gleiten von der alten Stelle, neue wachsen aus ihrem Fach
    const from = this.nodes ? Object.fromEntries(this.nodes.map(n => [n.id, n])) : old && !this.still ? old.pos : null;
    for (const n of nodes) {
      const p = lay.pos[n.id];
      n.x = p.x; n.y = p.y;
      if (this.still) continue;
      const f = from && (from[n.id] || (n.subj && from[n.subj]));
      if (f && Math.hypot(f.x - p.x, f.y - p.y) > 1) { n.fx = f.x; n.fy = f.y; }
      if (n.kind === 'topic' && !(from && from[n.id])) n.born = !old || (from && !from[n.id]);
    }
    this.nodes = nodes; this.links = links; this.byId = byId;
    const dots = nodes.filter(n => n.kind !== 'hub'), xs = dots.map(n => n.x), ys = dots.map(n => n.y);
    this.edge = { x0: Math.min(...xs), x1: Math.max(...xs), y0: Math.min(...ys), y1: Math.max(...ys) }; // äußerste Punkte
    this.t0 = nodes.some(n => n.fx != null || n.born) ? now : 0;
    if (this.t0) this.loop();
  }

  // Namen auf höchstens zwei Zeilen umbrechen und den Platz dafür merken
  label(n) {
    const sub = n.kind === 'subject';
    n.font = `${sub ? 600 : 400} ${Math.round((sub ? 14 : 12) * this.fs * 10) / 10}px ${FONT}`;
    n.lh = Math.round((sub ? 17 : 14.5) * this.fs);
    this.ctx.font = n.font;
    n.lines = wrap(this.ctx, n.name, (sub ? 150 : LINE_W) * this.fs);
    n.tw = Math.max(...n.lines.map(l => this.ctx.measureText(l).width));
    n.box = { w: Math.max(n.tw + 10, 46), t: n.r + 9, b: n.r + 8 + n.lines.length * n.lh + 3 };
  }

  loop() {
    if (this.raf || this.dead) return;
    const tick = () => {
      this.raf = 0;
      const t = (performance.now() - this.t0) / 700;
      if (t >= 1) { this.t0 = 0; for (const n of this.nodes) { n.fx = n.fy = null; n.born = false; } }
      this.draw();
      if (this.t0) this.raf = requestAnimationFrame(tick);
    };
    this.raf = requestAnimationFrame(tick);
  }
  // Wo der Punkt gerade ist (auf dem Weg an seinen Platz)
  at(n) {
    if (!this.t0 || n.fx == null) return n;
    const e = ease(Math.min(1, (performance.now() - this.t0) / 700));
    return { x: n.fx + (n.x - n.fx) * e, y: n.fy + (n.y - n.fy) * e };
  }
  screen(n) { const p = this.at(n); return { x: p.x * this.view.k + this.view.x, y: p.y * this.view.k + this.view.y }; }
  born(n) { return n.born && this.t0 ? ease(Math.min(1, (performance.now() - this.t0) / 700)) : 1; }

  // ---------- Ansicht ----------
  resize() {
    const dpr = Math.min(window.devicePixelRatio || 1, 2.5);
    const r = this.c.getBoundingClientRect();
    this.w = Math.max(1, r.width); this.h = Math.max(1, r.height);
    this.c.width = Math.round(this.w * dpr); this.c.height = Math.round(this.h * dpr);
    this.dpr = dpr;
    this.area = this.opts.area ? this.opts.area() : { top: 0, bottom: this.h };
    if (this.area.bottom - this.area.top < 160) this.area.bottom = this.area.top + 160;
  }

  fitView() { return { k: 1 / this.scale, x: this.w / 2, y: (this.area.top + this.area.bottom) / 2 }; }
  fit(animate = true) { this.kFit = 1 / this.scale; this.moveTo(this.fitView(), animate); }
  isFit() { const v = this.view, f = this.fitView(); return Math.abs(v.k / f.k - 1) < 0.03 && Math.hypot(v.x - f.x, v.y - f.y) < 12; }

  moveTo(target, animate = true) {
    const run = this.run = {}; // eine neue Bewegung löst die alte ab
    if (!animate || this.still) { this.view = target; this.changed(); return; }
    const from = { ...this.view }, t0 = performance.now();
    const tick = () => {
      if (this.run !== run || this.dead) return;
      const t = Math.min(1, (performance.now() - t0) / 380), e = ease(t);
      this.view = { k: from.k + (target.k - from.k) * e, x: from.x + (target.x - from.x) * e, y: from.y + (target.y - from.y) * e };
      this.draw();
      if (t < 1) requestAnimationFrame(tick); else this.changed();
    };
    tick();
  }
  changed() { this.draw(); if (this.opts.onView) this.opts.onView(); }

  // Ein Fach groß zeigen: alle seine Themen füllen die freie Fläche
  zoomTo(node) {
    const fam = this.nodes.filter(n => n === node || n.subj === node.id);
    const x0 = Math.min(...fam.map(n => n.x)), x1 = Math.max(...fam.map(n => n.x)), y0 = Math.min(...fam.map(n => n.y)), y1 = Math.max(...fam.map(n => n.y));
    const top = this.area.top, bottom = this.area.bottom;
    const k = Math.max(this.kFit * 1.75, Math.min(1.5, (this.w - 124 * this.fs) / Math.max(1, x1 - x0), (bottom - top - 76) / Math.max(1, y1 - y0)));
    this.moveTo({ k, x: this.w / 2 - (x0 + x1) / 2 * k, y: (top + bottom) / 2 - 10 - (y0 + y1) / 2 * k });
  }

  // Wie sichtbar die Themen sind: bei vielen Themen von weitem nur die Fächer, beim Hineinzoomen alles
  topicVis() { return this.far ? Math.max(0, Math.min(1, (this.view.k / this.kFit - 1.25) / 0.35)) : 1; }

  radius(n) { return n.r * (0.88 + 0.3 * Math.sqrt(n.b || 0)) * Math.max(0.85, Math.min(1.6, Math.sqrt(this.view.k))) * this.born(n) * (n.kind === 'subject' && this.far ? 1 + (this.nodes.length - this.total < 5 ? 0.8 : 0.25) * (1 - this.topicVis()) : 1); }

  // ---------- Zeichnen (alles in Bildschirm-Pixeln, bleibt darum immer scharf) ----------
  draw() {
    const { ctx, dpr, f } = this;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.globalAlpha = 1;
    if (f.muster) ctx.clearRect(0, 0, this.w, this.h);
    else { ctx.fillStyle = f.grund; ctx.fillRect(0, 0, this.w, this.h); }
    const tv = this.topicVis();
    for (const n of this.nodes) { const p = this.screen(n); n.sx = p.x; n.sy = p.y; n.sr = this.radius(n); }

    ctx.lineWidth = 1;
    for (const l of this.links) {
      const vis = (l.b.kind === 'topic' ? tv : 1) * Math.min(this.born(l.a), this.born(l.b));
      if (vis < 0.02) continue;
      const b = Math.sqrt(Math.min(l.a.b || 0, l.b.b || 0));
      ctx.strokeStyle = `rgba(${f.licht},${(0.2 + 0.35 * b) * vis})`;
      ctx.beginPath(); ctx.moveTo(l.a.sx, l.a.sy); ctx.lineTo(l.b.sx, l.b.sy); ctx.stroke();
    }

    for (const n of this.nodes) {
      ctx.globalAlpha = n.kind === 'topic' ? tv : 1;
      if (ctx.globalAlpha < 0.02) continue;
      if (n.kind === 'hub') { ctx.fillStyle = `rgba(${f.mitte},.45)`; circle(ctx, n.sx, n.sy, n.r); continue; }
      const { sx: x, sy: y, sr: r } = n;
      const b = Math.sqrt(n.b || 0); // fürs Auge: schon kleine Fortschritte sichtbar
      if (b > 0.02) {
        const gr = r * (2 + 1.9 * b);
        const g = ctx.createRadialGradient(x, y, r * 0.4, x, y, gr);
        const col = n.faded ? f.grau : f.licht;
        g.addColorStop(0, `rgba(${col},${(n.faded ? 0.25 : 0.55) * b})`);
        g.addColorStop(1, `rgba(${col},0)`);
        ctx.fillStyle = g; circle(ctx, x, y, gr);
      }
      if (n.fresh || b < 0.02) {
        ctx.fillStyle = f.leer; circle(ctx, x, y, r);
        ctx.strokeStyle = `rgba(${f.rand},.7)`; ctx.lineWidth = 1.2; ring(ctx, x, y, r);
      } else if (n.faded) {
        ctx.fillStyle = mix(rgb(f.grau1), rgb(f.grau2), b); circle(ctx, x, y, r);
      } else {
        ctx.fillStyle = mix(rgb(f.matt), rgb(f.licht), Math.min(1, b * 1.4)); circle(ctx, x, y, r);
        if (b > 0.5) { ctx.fillStyle = `rgba(255,255,255,${(b - 0.5) * 1.4})`; circle(ctx, x, y, r * 0.5); }
      }
      // fällig: feiner gestrichelter Ring
      if (n.due > 0 && n.kind === 'topic') {
        ctx.strokeStyle = `rgba(${f.faellig},.9)`; ctx.lineWidth = 1.3;
        ctx.setLineDash([3, 3]); ring(ctx, x, y, r + 4.5); ctx.setLineDash([]);
      }
      // Zeichen für Wiederholung oder Prüfung am Rand; von weitem trägt es das Fach
      const show = n.kind === 'topic' ? 1 : this.far ? 1 - tv : 0;
      if (n.extra && show > 0.02) { ctx.globalAlpha *= show; drawMark(ctx, n.extra, x + r * 0.75 + 4, y - r * 0.75 - 4, 7.5, f); }
    }
    this.drawLabels(tv);
    ctx.globalAlpha = 1;
    if (f.muster) this.freistellen(tv);
  }

  // Leo und Leo Pink: Hinter der Karte liegt das Muster (css/design.css). Beim Hineinzoomen wird es dunkler, damit die vielen
  // Punkte und Namen gut zu sehen sind. Unter Kopf und Fußleiste laufen verschobene Punkte weich aus.
  freistellen(tv) {
    const { ctx, w, h, f } = this, [kopf, fuss] = this.opts.rand ? this.opts.rand() : [0, h];
    const weg = (y, bis, klar, leer) => {
      const g = ctx.createLinearGradient(0, klar, 0, leer);
      g.addColorStop(0, '#0000'); g.addColorStop(1, '#000');
      ctx.fillStyle = g; ctx.fillRect(0, y, w, bis - y);
    };
    ctx.globalCompositeOperation = 'destination-out';
    weg(0, kopf + 8, kopf + 8, kopf - 8); weg(fuss - 8, h, fuss - 8, fuss + 4);
    ctx.globalCompositeOperation = 'source-over';
    this.c.style.backgroundColor = f.grund + Math.round(NAH_DUNKEL * tv * 255).toString(16).padStart(2, '0');
  }

  // Namen: erst die Fächer, dann zusätzliche und helle Themen. Was andere Namen oder Punkte verdecken würde, bleibt weg.
  drawLabels(tv) {
    const { ctx, f } = this;
    ctx.textAlign = 'center'; ctx.textBaseline = 'top'; ctx.lineJoin = 'round';
    const vis = this.nodes.filter(n => n.kind !== 'hub' && (n.kind === 'subject' || tv > 0.5));
    const rank = n => (n.kind === 'subject' ? 10 : 0) + (n.extra ? 3 : 0) + (n.due ? 1 : 0) + (n.b || 0);
    const placed = [];
    this.hidden = 0;
    for (const n of vis.sort((a, b) => rank(b) - rank(a))) {
      const sub = n.kind === 'subject';
      const hgt = n.lines.length * n.lh;
      let y0 = n.sy + n.sr + 7;
      const box = { x0: n.sx - n.tw / 2 - 2, x1: n.sx + n.tw / 2 + 2, y0: y0 - 1, y1: y0 + hgt };
      const count = sub && this.far && tv < 0.5 ? `${n.count} ${n.count === 1 ? 'Thema' : 'Themen'}` : '';
      if (count) box.y1 += 15 * this.fs;
      const free = () => placed.every(p => box.x0 >= p.x1 || box.x1 <= p.x0 || box.y0 >= p.y1 || box.y1 <= p.y0)
        && vis.every(o => o === n || o.sx + o.sr < box.x0 || o.sx - o.sr > box.x1 || o.sy + o.sr < box.y0 || o.sy - o.sr > box.y1);
      // Fachnamen bleiben immer stehen: unter dem Punkt, sonst darüber, sonst eine Zeile tiefer
      const clear = () => placed.every(p => box.x0 >= p.x1 || box.x1 <= p.x0 || box.y0 >= p.y1 || box.y1 <= p.y0);
      if (sub && !clear()) {
        const low = y0, h = box.y1 - box.y0;
        for (const y of [n.sy - n.sr - 6 - (h - 1), low + n.lh, low + 2 * n.lh, low]) { y0 = y; box.y0 = y - 1; box.y1 = box.y0 + h; if (y >= this.area.top && clear()) break; }
      }
      if (!sub && !free()) {
        // unter dem Punkt kein Platz: darüber versuchen
        y0 = n.sy - n.sr - 6 - hgt; box.y0 = y0 - 1; box.y1 = y0 + hgt;
        if (y0 < this.area.top || !free()) { this.hidden++; continue; }
      }
      placed.push(box);
      ctx.globalAlpha = (sub ? 1 : tv) * this.born(n);
      const klein = `${12 * this.fs}px ${FONT}`;
      ctx.strokeStyle = f.grund; ctx.lineWidth = 4;
      if (count && f.muster) { ctx.font = klein; ctx.strokeText(count, n.sx, y0 + hgt); } // auf dem Muster braucht auch die kleine Zeile einen Rand
      ctx.font = n.font;
      n.lines.forEach((l, i) => ctx.strokeText(l, n.sx, y0 + i * n.lh));
      ctx.fillStyle = sub ? f.text : f.text2;
      n.lines.forEach((l, i) => ctx.fillText(l, n.sx, y0 + i * n.lh));
      if (count) { ctx.font = klein; ctx.fillStyle = f.muster ? f.text2 : f.text3; ctx.fillText(count, n.sx, y0 + hgt); }
    }
  }

  // ---------- Bedienung ----------
  bind() {
    const c = this.c;
    const local = e => { const r = c.getBoundingClientRect(); return [e.clientX - r.left, e.clientY - r.top]; };
    const stopLong = () => { clearTimeout(this.longTimer); this.longTimer = 0; };
    c.addEventListener('pointerdown', e => {
      if (e.pointerType === 'mouse' && e.button !== 0) return;
      try { c.setPointerCapture(e.pointerId); } catch { /* Finger schon weg */ }
      this.run = null;
      this.pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
      this.pinch = null;
      stopLong();
      if (this.pointers.size > 1) { this.tap = null; return; }
      const tap = this.tap = { x: e.clientX, y: e.clientY, t: performance.now(), node: this.hit(...local(e)) };
      if (tap.node && tap.node.extra && tap.node.kind === 'topic' && this.opts.onLong) {
        this.longTimer = setTimeout(() => {
          if (this.tap !== tap || this.dead) return;
          this.tap = null; // danach zählt der Finger nicht mehr als Tippen oder Schieben
          this.pointers.clear();
          if (navigator.vibrate) navigator.vibrate(12);
          this.opts.onLong(tap.node);
        }, LONG_MS);
      }
    });
    c.addEventListener('pointermove', e => {
      const p = this.pointers.get(e.pointerId);
      if (!p) return;
      if (this.pointers.size === 1) {
        // kleines Wackeln ist noch kein Schieben
        if (this.tap && Math.hypot(e.clientX - this.tap.x, e.clientY - this.tap.y) < SLOP) return;
        if (this.tap) { this.tap = null; stopLong(); }
        this.view.x += e.clientX - p.x; this.view.y += e.clientY - p.y;
        p.x = e.clientX; p.y = e.clientY;
      } else if (this.pointers.size === 2) {
        p.x = e.clientX; p.y = e.clientY;
        const [a, b] = [...this.pointers.values()], rect = c.getBoundingClientRect();
        const mx = (a.x + b.x) / 2 - rect.left, my = (a.y + b.y) / 2 - rect.top;
        const dist = Math.max(1, Math.hypot(a.x - b.x, a.y - b.y));
        if (this.pinch) {
          this.zoomAt(this.pinch.mx, this.pinch.my, dist / this.pinch.dist);
          this.view.x += mx - this.pinch.mx; this.view.y += my - this.pinch.my;
        }
        this.pinch = { dist, mx, my };
      }
      this.keepInside();
      this.schedule();
    });
    const end = e => {
      if (!this.pointers.delete(e.pointerId)) return;
      this.pinch = null;
      stopLong();
      const tap = this.tap;
      this.tap = null;
      if (!tap && !this.pointers.size) this.bringBack();
      if (e.type === 'pointerup' && tap && this.pointers.size === 0 && performance.now() - tap.t < 450 && tap.node && this.opts.onTap) this.opts.onTap(tap.node);
    };
    c.addEventListener('pointerup', end);
    c.addEventListener('pointercancel', end);
    // kein nachträglicher Klick (würde ein gerade geöffnetes Blatt gleich wieder schließen), kein iPhone-Menü
    c.addEventListener('touchend', e => { if (e.cancelable) e.preventDefault(); }, { passive: false });
    c.addEventListener('contextmenu', e => e.preventDefault());
    c.addEventListener('wheel', e => {
      e.preventDefault();
      this.run = null;
      this.zoomAt(...local(e), Math.exp(-e.deltaY * 0.0015));
      this.keepInside();
      const s = this.backShift(); this.view.x += s.x; this.view.y += s.y;
      this.schedule();
    }, { passive: false });
  }

  zoomAt(sx, sy, f) {
    const k = Math.max(this.kFit * 0.8, Math.min(Math.max(2.5, this.kFit * 3), this.view.k * f));
    const real = k / this.view.k;
    this.view.x = sx - (sx - this.view.x) * real;
    this.view.y = sy - (sy - this.view.y) * real;
    this.view.k = k;
  }
  // Die Karte lässt sich nicht aus dem Bild schieben: Von weitem bleiben 70 % der freien Fläche mit Karte gefüllt,
  // nah dran die Hälfte. So kommt man noch an jeden Punkt am Rand. Eine kleinere Karte bleibt ganz im Bild.
  keepInside() {
    const v = this.view, e = this.edge, { top, bottom } = this.area;
    const part = 0.5 + 0.25 * clamp((1.75 - v.k / this.kFit) / 0.75, 0, 1);
    const hold = (pos, a, b, from, to) => { // a, b = Rand der Karte ohne Verschiebung, from, to = freie Fläche
      const m = Math.min(b - a, (to - from) * part);
      return clamp(pos, from + m - b, to - m - a);
    };
    v.x = hold(v.x, e.x0 * v.k - PAD.x, e.x1 * v.k + PAD.x, 0, this.w);
    v.y = hold(v.y, e.y0 * v.k - PAD.top, e.y1 * v.k + PAD.bottom, top, bottom);
  }
  // Weg, bis der nächste Punkt gut zu sehen ist (0, wenn schon einer im Bild ist)
  backShift() {
    const tv = this.topicVis(), v = this.view, { top, bottom } = this.area;
    let best = { x: 0, y: 0 }, bd = Infinity;
    for (const n of this.nodes) {
      if (n.kind === 'hub' || (n.kind === 'topic' && tv < 0.5)) continue;
      const sx = n.x * v.k + v.x, sy = n.y * v.k + v.y;
      const x = clamp(sx, PAD.x, this.w - PAD.x) - sx, y = clamp(sy, top + PAD.top, bottom - PAD.bottom) - sy, d = Math.hypot(x, y);
      if (d < bd) { bd = d; best = { x, y }; }
    }
    return best;
  }
  // Nach dem Loslassen in einer leeren Ecke: zum nächsten Punkt gleiten
  bringBack() {
    const s = this.backShift();
    if (Math.hypot(s.x, s.y) > 1) this.moveTo({ k: this.view.k, x: this.view.x + s.x, y: this.view.y + s.y });
  }

  schedule() {
    if (this._pending) return;
    this._pending = true;
    requestAnimationFrame(() => { this._pending = false; if (!this.dead) this.changed(); });
  }

  hit(sx, sy) {
    let best = null, bd = Infinity;
    const tv = this.topicVis();
    for (const n of this.nodes) {
      if (n.kind === 'hub' || (n.kind === 'topic' && tv < 0.5)) continue;
      const p = this.screen(n), r = this.radius(n);
      let d = Math.hypot(sx - p.x, sy - p.y);
      // auch der Name unter dem Punkt ist antippbar
      if (Math.abs(sx - p.x) < n.tw / 2 && sy > p.y && sy < p.y + r + 10 + n.lines.length * n.lh) d = Math.min(d, 18);
      if (d < Math.max(24, r + 12) && d < bd) { bd = d; best = n; }
    }
    return best;
  }

  litCount() {
    const t = this.nodes.filter(n => n.kind === 'topic');
    return { lit: t.filter(n => n.b >= LIT_AT && !n.faded).length, glow: t.some(n => n.b >= 0.04 && !n.faded), total: t.length, due: t.some(n => n.due > 0), faded: t.some(n => n.faded),
      review: t.some(n => n.extra === 'review'), auto: t.some(n => n.extra === 'auto') };
  }
}

// ---------- Anordnung ----------
// Verteilt Punkte samt Namen auf eine Fläche W × H (Mitte = 0,0). Reicht der Platz nicht für alle Namen,
// wächst die Welt um `scale`, und die Namen erscheinen beim Hineinzoomen. Gleiche Punkte ergeben immer dieselbe Lage.
export function arrange(nodes, links, W, H) {
  const need = nodes.reduce((a, n) => a + n.box.w * (n.box.t + n.box.b), 0);
  let scale = Math.max(1, Math.sqrt(need / (0.6 * W * H)));
  let best = null;
  for (let round = 0; round < 6; round++) {
    for (let seed = 1; seed <= (nodes.length > 60 ? 2 : 5); seed++) {
      const r = place(nodes, links, W * scale, H * scale, seed + round * 10, scale);
      if (!best || r.score < best.score) best = { ...r, scale };
    }
    if (best.overlap < 1) break;
    scale *= 1.09;
    if (round < 5) best = null;
  }
  stretch(best.P, 'x', W * best.scale, best.scale, p => [-p.w / 2, p.w / 2]);
  stretch(best.P, 'y', H * best.scale, best.scale, p => [p.oy - p.h / 2, p.oy + p.h / 2]);
  const pos = {};
  nodes.forEach((n, i) => { pos[n.id] = { x: Math.round(best.P[i].x * 10) / 10, y: Math.round(best.P[i].y * 10) / 10 }; });
  return { scale: Math.round(best.scale * 1000) / 1000, pos };
}

// Bleibt am Rand Platz, die Anordnung mittig rücken und bis dorthin auseinanderziehen (dabei kann nichts neu überlappen)
function stretch(P, axis, size, scale, reach) {
  const many = P.filter(p => !p.top).length > 1;
  const edge = f => { let a = Infinity, b = -Infinity; for (const p of P) { const [l, r] = reach(p); a = Math.min(a, p[axis] * f + l * scale); b = Math.max(b, p[axis] * f + r * scale); } return [a, b]; };
  const fits = f => { const [a, b] = edge(f); return many ? b - a <= size : a >= -size / 2 && b <= size / 2; };
  let f = 1;
  while (f < 1.4 && fits(f + 0.02)) f += 0.02;
  const [a, b] = edge(f), shift = many ? -(a + b) / 2 : 0; // ein einzelnes Fach bleibt genau in der Mitte
  for (const p of P) p[axis] = p[axis] * f + shift;
}

function place(nodes, links, W, H, seed, scale) {
  const rnd = random(seed);
  const idx = new Map(nodes.map((n, i) => [n.id, i]));
  const subs = nodes.filter(n => n.kind === 'subject');
  const fam = id => nodes.filter(n => n.subj === id);
  // 1) Fächer: jedes bekommt Platz nach der Zahl seiner Themen
  const C = subs.map((s, k) => {
    const size = Math.sqrt(fam(s.id).length + 2);
    const a = -Math.PI / 2 + (k / subs.length) * Math.PI * 2 + (subs.length === 2 ? 0.25 : (rnd() - 0.5) * 0.5);
    const far = subs.length === 1 ? 0 : 0.28;
    return { id: s.id, size, w: 0, h: 0, min: 0, x: Math.cos(a) * W * far, y: Math.sin(a) * H * far };
  });
  if (C.length > 1) {
    const sum = C.reduce((a, c) => a + c.size * c.size, 0);
    for (const c of C) {
      const s = subs.find(x => x.id === c.id);
      const part = Math.sqrt(0.8 * c.size * c.size / sum);
      c.min = s.box.w; c.w = Math.min(W * 0.9, Math.max(W * part, s.box.w)); c.h = Math.min(H * 0.9, Math.max(H * part, 80));
    }
    for (let i = 0; i < 300; i++) {
      push(C, 1.05, 0.12);
      for (const c of C) {
        // die Mitte bleibt für den kleinen Mittelpunkt frei
        if (C.length > 2) { const d = Math.hypot(c.x / W, c.y / H) || 0.01, m = Math.min(0.2, 0.09 + C.length * 0.015); if (d < m) { c.x *= m / d; c.y *= m / d; } }
        const w = Math.max(c.w, c.min * scale); c.x = clamp(c.x, -(W - w) / 2, (W - w) / 2); c.y = clamp(c.y, -(H - c.h) / 2, (H - c.h) / 2);
      }
    }
  }
  const home = Object.fromEntries(C.map(c => [c.id, c]));
  // 2) Themen: gleichmäßig um ihr Fach starten, nach außen gerichtet
  const P = nodes.map(n => ({ x: 0, y: 0, w: n.box.w, h: n.box.t + n.box.b, oy: (n.box.b - n.box.t) / 2, fix: n.kind === 'hub' ? 0 : n.kind === 'subject' ? 0.15 : 1, home: home[n.subj] || home[n.id] || null, top: n.kind === 'topic' }));
  for (const s of subs) {
    const c = home[s.id], list = fam(s.id);
    Object.assign(P[idx.get(s.id)], { x: c.x, y: c.y });
    const out = C.length > 1 ? Math.atan2(c.y / H, c.x / W) : -Math.PI / 2;
    list.forEach((t, k) => {
      const a = out + ((k + 0.5) / list.length) * Math.PI * 2 + (rnd() - 0.5) * 0.4;
      const rr = (0.6 + 0.4 * ((k % 2) || rnd())) * 0.42;
      const w = C.length > 1 ? c.w : W, h = C.length > 1 ? c.h : H;
      Object.assign(P[idx.get(t.id)], { x: c.x + Math.cos(a) * w * rr, y: c.y + Math.sin(a) * h * rr });
    });
  }
  const L = links.map(l => [P[idx.get(l.a.id)], P[idx.get(l.b.id)]]);
  // Am Rand zählt die Größe der Namen in der Gesamtansicht (dort ist die Welt um `scale` verkleinert)
  const wall = p => { const w = p.w * scale; p.x = clamp(p.x, -(W - w) / 2, (W - w) / 2); p.y = clamp(p.y, -H / 2 + (p.h / 2 - p.oy) * scale, H / 2 - (p.h / 2 + p.oy) * scale); };
  // Abstand, bei dem alle Punkte die Fläche gleichmäßig füllen (bei wenigen Themen nicht bis in die Ecken)
  const avg = P.reduce((a, p) => a + p.w * p.h, 0) / P.length;
  const reach = clamp(Math.sqrt(W * H / (P.length * avg)) * 1.12, 1.05, P.length < 9 ? 2.7 : 1.9);
  for (let i = 0; i < 260; i++) {
    const cool = 1 - i / 300;
    push(P, reach, 0.1 * cool);
    for (const [a, b] of L) {
      if (!b.top) continue;
      const dx = b.x - a.x, dy = b.y - a.y, f = 0.012 * cool;
      b.x -= dx * f * b.fix; b.y -= dy * f * 0.6 * b.fix;
    }
    for (const p of P) { if (p.top && C.length > 1) { p.x += (p.home.x - p.x) * 0.025 * cool; p.y += (p.home.y - p.y) * 0.025 * cool; } else if (!p.top && p.home) { p.x += (p.home.x - p.x) * 0.1; p.y += (p.home.y - p.y) * 0.1; } wall(p); }
  }
  // 3) Restliche Überschneidungen auflösen
  let overlap = 0;
  for (let i = 0; i < 160; i++) { overlap = separate(P); P.forEach(wall); if (!overlap) break; }
  let len = 0;
  for (const [a, b] of L) len += Math.hypot((b.x - a.x) / W, (b.y - a.y) / H);
  return { P, overlap, score: overlap * 10 + len * 20 + crossings(L) * 12 };
}

// weiches Abstoßen im Maß der Namen-Kästen (breit, aber flach)
function push(P, reach, f) {
  for (let i = 0; i < P.length; i++) for (let j = i + 1; j < P.length; j++) {
    const a = P[i], b = P[j], w = (a.w + b.w) / 2, h = (a.h + b.h) / 2;
    let ux = (b.x - a.x) / w, uy = (b.y + (b.oy || 0) - a.y - (a.oy || 0)) / h;
    let d = Math.hypot(ux, uy);
    if (d >= reach) continue;
    if (d < 0.01) { ux = 0.01 * (i % 2 ? 1 : -1); uy = 0.01; d = 0.014; }
    const s = (reach - d) * f / d, fa = a.fix ?? 1, fb = b.fix ?? 1;
    a.x -= ux * s * w * fa; a.y -= uy * s * h * fa; b.x += ux * s * w * fb; b.y += uy * s * h * fb;
  }
}
// überlappende Kästen auf dem kürzesten Weg auseinanderschieben; Ergebnis = Überlappung in Pixeln
function separate(P) {
  let sum = 0;
  for (let i = 0; i < P.length; i++) for (let j = i + 1; j < P.length; j++) {
    const a = P[i], b = P[j];
    const dx = b.x - a.x, dy = b.y + b.oy - a.y - a.oy;
    const ox = (a.w + b.w) / 2 - Math.abs(dx), oy = (a.h + b.h) / 2 - Math.abs(dy);
    if (ox <= 0.5 || oy <= 0.5) continue;
    sum += Math.min(ox, oy);
    const t = a.fix + b.fix || 1;
    if (ox < oy) { const m = ox * 0.55 * (dx < 0 ? -1 : 1); a.x -= m * a.fix / t; b.x += m * b.fix / t; }
    else { const m = oy * 0.55 * (dy < 0 ? -1 : 1); a.y -= m * a.fix / t; b.y += m * b.fix / t; }
  }
  return sum;
}
function crossings(L) {
  const side = (a, b, c) => (b.x - a.x) * (c.y - a.y) - (b.y - a.y) * (c.x - a.x) > 0;
  let n = 0;
  for (let i = 0; i < L.length; i++) for (let j = i + 1; j < L.length; j++) {
    const [a, b] = L[i], [c, d] = L[j];
    if (a === c || a === d || b === c || b === d) continue;
    if (side(a, b, c) !== side(a, b, d) && side(c, d, a) !== side(c, d, b)) n++;
  }
  return n;
}

// Höchstens zwei Zeilen; was nicht passt, endet mit …
function wrap(ctx, text, max) {
  const fits = s => ctx.measureText(s).width <= max;
  const cut = s => { if (fits(s)) return s; while (s.length > 3 && !fits(s + '…')) s = s.slice(0, -1); return s.replace(/[\s,:;.–-]+$/, '') + '…'; };
  if (fits(text)) return [text];
  // „Satzbau und Anrede: Ellipse, Inversion und Co.“: der Teil vor dem Doppelpunkt sagt genug
  const head = text.split(': ')[0];
  if (head !== text && head.includes(' ') && ctx.measureText(text).width > max * 1.8) return wrap(ctx, head, max);
  const dash = text.includes(' ') ? 0 : text.lastIndexOf('-') + 1; // „Verwechslungs-Paare“
  if (dash) return [cut(text.slice(0, dash)), cut(text.slice(dash))];
  const words = text.split(' ');
  let first = words.shift();
  while (words.length && fits(first + ' ' + words[0])) first += ' ' + words.shift();
  if (!words.length || !fits(first)) return [cut(first + (words.length ? ' ' + words.join(' ') : ''))];
  const rest = words.join(' ');
  if (!fits(rest)) return [first, cut(rest)];
  // passt in zwei Zeilen: möglichst gleich lang aufteilen
  const all = text.split(' ');
  let best = [first, rest], bw = Infinity;
  for (let i = 1; i < all.length; i++) {
    const a = all.slice(0, i).join(' '), b = all.slice(i).join(' '), w = Math.max(ctx.measureText(a).width, ctx.measureText(b).width);
    if (w < bw) { bw = w; best = [a, b]; }
  }
  return best;
}

// ---------- Zeichen ----------
// 'review' = kreisförmiger Pfeil, 'auto' = kleine Fahne (aus Fokus oder Prüfung). s = Radius des runden Untergrunds
export function drawMark(ctx, kind, x, y, s, f = farben()) {
  ctx.save();
  ctx.translate(x, y);
  ctx.fillStyle = f.markengrund; circle(ctx, 0, 0, s);
  ctx.strokeStyle = `rgba(${f.mitte},.45)`; ctx.lineWidth = s * 0.12; ring(ctx, 0, 0, s);
  ctx.strokeStyle = ctx.fillStyle = kind === 'review' ? f.marke : f.fahne;
  ctx.lineWidth = s * 0.2; ctx.lineCap = ctx.lineJoin = 'round';
  if (kind === 'review') {
    const r = s * 0.5, end = -0.5;
    ctx.beginPath(); ctx.arc(0, 0, r, 0.45, Math.PI * 2 + end - 0.25); ctx.stroke();
    // Pfeilspitze in Laufrichtung am Ende des Bogens
    ctx.translate(Math.cos(end) * r, Math.sin(end) * r); ctx.rotate(end + Math.PI / 2);
    ctx.beginPath(); ctx.moveTo(s * 0.24, 0); ctx.lineTo(-s * 0.24, -s * 0.32); ctx.lineTo(-s * 0.24, s * 0.32); ctx.closePath(); ctx.fill();
  } else {
    ctx.beginPath(); ctx.moveTo(-s * 0.28, s * 0.55); ctx.lineTo(-s * 0.28, -s * 0.52); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(-s * 0.28, -s * 0.52); ctx.lineTo(s * 0.5, -s * 0.22); ctx.lineTo(-s * 0.28, s * 0.1); ctx.closePath(); ctx.fill();
  }
  ctx.restore();
}
// dasselbe Zeichen als kleines Bild für Legende und Listen
export function markIcon(kind, size = 16) {
  const c = document.createElement('canvas');
  c.width = c.height = size * 3; c.className = 'mark-icon'; c.setAttribute('aria-hidden', 'true');
  const ctx = c.getContext('2d'); ctx.scale(3, 3);
  drawMark(ctx, kind, size / 2, size / 2, size / 2 - 0.7);
  return c;
}

const clamp = (x, a, b) => (a > b ? (a + b) / 2 : Math.max(a, Math.min(b, x)));
const ease = t => 1 - Math.pow(1 - t, 3);
function circle(ctx, x, y, r) { ctx.beginPath(); ctx.arc(x, y, Math.max(0, r), 0, Math.PI * 2); ctx.fill(); }
function ring(ctx, x, y, r) { ctx.beginPath(); ctx.arc(x, y, Math.max(0, r), 0, Math.PI * 2); ctx.stroke(); }
function mix(a, b, t) { return `rgb(${a.map((v, i) => Math.round(v + (b[i] - v) * t)).join(',')})`; }
// fester Zufall: dieselbe Zahl ergibt immer dieselbe Folge
function random(seed) { let s = seed * 2654435761 >>> 0; return () => { s = (s + 0x6D2B79F5) >>> 0; let t = Math.imul(s ^ s >>> 15, 1 | s); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }
