/*
 * InoxEngine — motore di calcolo serramenti/vetrine in tubolare inox.
 * Puro JavaScript, nessun DOM, nessuna dipendenza esterna oltre InoxCatalog.
 * Gira nel browser (window.InoxEngine) e in Node (require('./core.js')).
 * Tutte le misure in millimetri, prezzi in euro.
 *
 * API principali (vedi INTEGRAZIONE_WINSTUDIO.md):
 *   defaultProject()            -> progetto di esempio
 *   migrate(p)                  -> normalizza/aggiorna un progetto (anche v1)
 *   layout(p)                   -> geometria vista frontale (campi, ante, vetri)
 *   nodeRects(p, nodeId)        -> rettangoli di sezione di un nodo
 *   contacts(rects, tolMax)     -> contatti, giochi, interferenze
 *   pieces(p)                   -> distinta di taglio
 *   optimize(p, pieces)         -> piano di taglio su barre
 *   calc(p)                     -> tutto: distinta, barre, vetri, costi, totali
 *   svg.front(p, opts) / svg.node(p, id, opts)
 *   html.sheet(p) / html.quote(p) / text.quote(p) / csv.cutList(p)
 */
// Involucro UMD originale sostituito da un modulo ES (WinStudio): la logica non e' cambiata.
import catalogo from './catalogo.js';
const InoxEngine = (function (C) {
  'use strict';
  const VERSION = '2.0.0', SCHEMA = 'inox-serramento/2';
  const { CAT, SIZES, GLASS } = C;
  const ROLES = { telaio: 'Telaio', anta: 'Anta', fermavetro: 'Fermavetro', montante: 'Montante', riporto: 'Battuta centrale' };
  const NODES = {
    TA: { name: 'Telaio con anta', roles: ['telaio', 'anta', 'fermavetro'], glass: 'A', help: 'È la sezione principale: qui decidi i tubi del telaio e dell\'anta. Le altre sezioni la riprendono da sola.' },
    TF: { name: 'Telaio con vetro fisso', roles: ['fermavetro'], glass: 'F', help: 'Il telaio è già preso dalla sezione «Telaio con anta». Qui scegli il fermavetro e dove sta il vetro fisso.' },
    MA: { name: 'Montante con anta', roles: ['montante'], glass: 'A', help: 'Il montante divide due campi (linea rossa = centro). L\'anta è ripresa da «Telaio con anta»: trascinala per avvicinarla o allontanarla.' },
    MF: { name: 'Montante con vetro fisso', roles: ['fermavetro'], glass: 'F', help: 'Il montante è ripreso da «Montante con anta». Qui scegli il fermavetro del vetro fisso; il lato sinistro si copia da solo.' },
    AA: { name: 'Incontro tra due ante', roles: ['riporto'], glass: 'A', help: 'Le due ante sono copiate da «Telaio con anta». Qui aggiungi la battuta centrale che chiude la fessura tra le ante.' }
  };
  const CELL_TYPES = { F: 'Fisso', A: 'Anta', AA: '2 ante' };
  const ACC_MODES = { v: 'serramento', a: 'anta', p: 'apertura', d: 'doppia anta', f: 'fisso' };

  /* ---------------- utilità ---------------- */
  const r1 = x => Math.round(x * 10) / 10;
  const r2 = x => Math.round(x * 100) / 100;
  const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const f1 = x => (Math.round(x * 10) / 10).toLocaleString('it-IT', { maximumFractionDigits: 1 });
  const f0 = x => Math.round(x).toLocaleString('it-IT');
  const eur = x => (x || 0).toLocaleString('it-IT', { style: 'currency', currency: 'EUR' });
  const clone = o => JSON.parse(JSON.stringify(o));
  const kname = k => { const c = CAT[k]; return c ? `${c.A}×${c.B}×${String(c.s).replace('.', ',')}` : k; };
  // WinStudio 2026-12-13: 5 finiture (inox S/L/G, ferro N/Z) e etichetta 40x20x2.S — solo nomi, nessun calcolo
  const FIN = { sat: ['satinato', 'S'], lucido: ['lucido', 'L'], grezzo: ['grezzo', 'G'], nero: ['nero', 'N'], zincato: ['zincato', 'Z'] };
  const finName = f => (FIN[f] || FIN.sat)[0];
  const ktag = (k, f) => { const c = CAT[k]; const m = c ? `${c.A}x${c.B}x${String(c.s).replace('.', ',')}` : k; return `${m}.${(FIN[f] || FIN.sat)[1]}`; };
  const dims = it => { const c = CAT[it.k] || { A: 20, B: 20 }; return it.rot ? { w: c.B, h: c.A } : { w: c.A, h: c.B }; };
  const rect = (it, x) => { const d = dims(it), X = x ?? it.x; return { x1: X, y1: it.y, x2: X + d.w, y2: it.y + d.h }; };
  const pm = (p, k, f) => { const o = p.prices.over[k + '|' + f]; if (o != null && o !== '') return +o; const c = CAT[k]; return c ? c.kg * (+p.prices.kg[f] || 0) : 0; };
  let _uid = 1000;
  const newId = (p) => { const all = p ? allItems(p).map(i => i.id).concat(p.frame.cols.flatMap(c => [c.id, ...c.rows.map(r => r.id)])) : []; _uid = Math.max(_uid, ...all.filter(n => typeof n === 'number')); return ++_uid; };
  const allItems = p => ['TA', 'TF', 'MA', 'MF', 'AA'].flatMap(n => p.nodes[n].items);

  /* ---------------- progetto di esempio ---------------- */
  function defaultProject() {
    let id = 0; const it = (k, x, y, role, o = {}) => ({ id: ++id, k, fin: 'sat', x, y, rot: 0, role, cut: '45', ...o });
    const p = {
      schema: SCHEMA, version: VERSION,
      name: 'Vetrina inox 2 ante 1880×2550', cliente: '', ditta: 'A.L.M. Infissi',
      note: 'Offerta valida 30 giorni. Misure da verificare in cantiere.',
      frame: { L: 1880, H: 2550, gPav: 8, gCen: 4, cols: [{ id: 501, w: null, soglia: false, rows: [{ id: 601, h: null, type: 'AA', hinge: 'SX', split: null, active: 'SX' }] }] },
      nodes: {
        TA: { items: [it('50x10x1.5', 0, 0, 'telaio', { fin: 'grezzo' }), it('50x20x2', 30, 10, 'telaio', { rot: 1 }), it('40x10x1.5', 30, 60, 'telaio'),
          it('40x40x2', 55, 0, 'anta'), it('60x20x1.5', 55, 40, 'anta'), it('20x20x1.5', 95, 0, 'fermavetro', { cut: '90' })], glass: { x: 98, y: 24.62 } },
        TF: { items: [it('20x20x1.5', 50, 20, 'fermavetro', { cut: '90' })], glass: { x: 53, y: 44.62 } },
        MA: { items: [it('60x20x1.5', -10, 0, 'montante', { rot: 1, cut: '90' }), it('50x10x1.5', -25, 60, 'montante', { cut: '90' })], A: 15 },
        MF: { items: [it('20x20x1.5', 10, 20, 'fermavetro', { cut: '90' })], glass: { x: 13, y: 44.62 } },
        AA: { items: [it('40x10x1.5', -20, 60, 'riporto', { side: 'SX', ded: 0, cut: '90' })] }
      },
      glass: { A: { type: '55.1', t: 10.76, p: 48 }, F: { type: '55.1', t: 10.76, p: 48 } },
      prices: {
        kg: { sat: 5.8, lucido: 0, grezzo: 5.4, nero: 0, zincato: 0 }, gasket: 1.2,
        over: { '40x40x2|sat': 11.492, '20x20x1.5|sat': 5.068, '50x10x1.5|grezzo': 7.481, '40x10x1.5|sat': 10.802, '60x20x1.5|sat': 11.159, '50x20x2|sat': 11.090 }
      },
      cut: { bar: 6000, kerf: 3, trim: 10, rem: 500, full: 1 },
      acc: [
        { c: '11604214', d: 'Cerniera inox a 2 ali da 140 a sfilare (402I-140)', q: 4, m: 'a', p: 13.328 },
        { c: '11901216', d: 'Catenaccio ad incasso a leva 160 mm mod. 704-24', q: 2, m: 'd', p: 1.96 },
        { c: 'D820003097', d: 'Chiudiporta a scomparsa a camme F.2-4', q: 1, m: 'p', p: 174.006 },
        { c: '07209000', d: 'Kit arresto per chiudiporta D8200', q: 1, m: 'p', p: 9.484 },
        { c: '07209010', d: 'Ammortizzatore di chiusura per D8200', q: 1, m: 'p', p: 7.687 },
        { c: '0E30023012', d: 'Cilindro sagomato nichelato L99 50/50', q: 1, m: 'p', p: 29.295 },
        { c: '4972635000RC', d: 'Serratura Multitop Pro inox scrocco+mandata E35', q: 1, m: 'p', p: 77.906 },
        { c: '06000000', d: 'Rullo a gruppo per serratura Multitop Pro', q: 1, m: 'p', p: 10.151 },
        { c: '06461300', d: 'Contropiastra multipunto reg. centrale', q: 1, m: 'p', p: 7.85 },
        { c: '06461340', d: 'Contropiastra per maniglione Sicurexit', q: 2, m: 'p', p: 6.14 },
        { c: '', d: 'Maniglione / maniglia (da definire)', q: 1, m: 'p', p: 0 }],
      lab: { rate: 32, tCut: 4, tWeld: 20, tSeam: 6, tSat: 12, hGl: 1.5, hFix: 0.5, hPosa: 6, hExtra: 0 },
      quote: { ric: 30, sc: 0, iva: 22 },
      view: { tolMax: 12 }
    };
    return p;
  }

  /* ---------------- migrazione / normalizzazione ---------------- */
  function migrate(src) {
    const d = defaultProject();
    if (!src || typeof src !== 'object') return d;
    let p = clone(src);
    if (p.lat && !p.nodes) { // formato v1 (prima versione del programma)
      const v1 = p; p = d;
      p.name = v1.name || p.name; p.cliente = v1.cli || ''; p.ditta = v1.ditta || p.ditta; p.note = v1.note || p.note;
      p.frame.L = +v1.L || p.frame.L; p.frame.H = +v1.H || p.frame.H; p.frame.gPav = +v1.gPav || 8; p.frame.gCen = +v1.gCen || 4;
      p.frame.cols[0].soglia = v1.lati == 4; p.frame.cols[0].rows[0].type = v1.n == 1 ? 'A' : 'AA';
      p.nodes.TA = { items: v1.lat.items, glass: v1.lat.glass }; p.nodes.AA = { items: v1.cen.items };
      if (v1.glass) { p.glass.A = { ...v1.glass }; p.glass.F = { ...v1.glass }; }
      if (v1.kg) p.prices.kg = v1.kg; if (v1.over) p.prices.over = v1.over; if (v1.gask != null) p.prices.gasket = v1.gask;
      p.cut = { bar: v1.bar || 6000, kerf: v1.kerf ?? 3, trim: v1.trim ?? 10, rem: v1.rem ?? 500, full: v1.full ?? 1 };
      if (v1.acc) p.acc = v1.acc.map(a => ({ ...a, m: a.m === 'a' ? 'a' : 'p' }));
      if (v1.lab) p.lab = { ...d.lab, ...v1.lab };
      p.quote = { ric: v1.ric ?? 30, sc: v1.sc ?? 0, iva: v1.iva ?? 22 };
      return p;
    }
    for (const k of Object.keys(d)) if (p[k] == null) p[k] = clone(d[k]);
    for (const n of Object.keys(d.nodes)) { p.nodes[n] = { ...clone(d.nodes[n]), ...(p.nodes[n] || {}) }; if (!Array.isArray(p.nodes[n].items)) p.nodes[n].items = []; }
    for (const k of ['prices', 'cut', 'lab', 'quote', 'view', 'glass']) p[k] = { ...clone(d[k]), ...p[k] };
    p.frame = { ...clone(d.frame), ...p.frame };
    if (!Array.isArray(p.frame.cols) || !p.frame.cols.length) p.frame.cols = clone(d.frame.cols);
    p.frame.cols.forEach(c => { if (!Array.isArray(c.rows) || !c.rows.length) c.rows = [{ id: newId(), h: null, type: 'F' }]; c.rows.forEach(r => { r.type = CELL_TYPES[r.type] ? r.type : 'F'; }); });
    p.schema = SCHEMA; p.version = VERSION;
    return p;
  }

  /* ---------------- parametri derivati dai nodi ---------------- */
  function params(p) {
    const N = p.nodes, ta = N.TA.items;
    const tel = ta.filter(i => i.role === 'telaio'), antS = ta.filter(i => i.role === 'anta'), antAll = ta.filter(i => i.role !== 'telaio');
    const tR = tel.length ? Math.min(...tel.map(i => i.x)) : 0;
    const aR = antS.length ? Math.min(...antS.map(i => i.x)) : tR;
    const telR = tel.map(i => rect(i));
    const tFaceAll = telR.length ? Math.max(...telR.map(r => r.x2 - tR)) : 0;
    const ov = (r, y1, y2) => Math.min(r.y2, y2) - Math.max(r.y1, y1) > 0.05;
    const tFace = (y1, y2) => { const o = telR.filter(r => ov(r, y1, y2)); return o.length ? Math.max(...o.map(r => r.x2 - tR)) : tFaceAll; };
    const mon = N.MA.items.filter(i => i.role === 'montante').map(i => rect(i));
    const half = r => Math.max(Math.abs(r.x1), Math.abs(r.x2));
    const mHalfAll = mon.length ? Math.max(...mon.map(half)) : 0;
    const mHalf = (y1, y2) => { const o = mon.filter(r => ov(r, y1, y2)); return o.length ? Math.max(...o.map(half)) : mHalfAll; };
    const aFace = antAll.length ? Math.max(...antAll.map(i => rect(i).x2)) - aR : 0;
    return { tR, aR, AT: aR - tR, AM: +N.MA.A || 0, dgA: N.TA.glass.x - aR, gT: N.TF.glass.x - tR, gM: +N.MF.glass.x, tFace, tFaceAll, mHalf, mHalfAll, aFace, gPav: +p.frame.gPav || 0, gCen: +p.frame.gCen || 0 };
  }

  /* ---------------- vista frontale ---------------- */
  // larghezze/altezze: valore > 0 = fisso in mm (asse-asse), null = automatico (si divide il resto)
  function distribute(total, arr, key, warn, label) {
    const fixed = arr.reduce((a, x) => a + (+x[key] > 0 ? +x[key] : 0), 0), nA = arr.filter(x => !(+x[key] > 0)).length;
    const auto = nA ? (total - fixed) / nA : 0; let pos = 0;
    if (nA && auto < 50) warn.push(`${label}: le misure fisse superano il totale`);
    if (!nA && Math.abs(fixed - total) > 0.5) warn.push(`${label}: la somma (${f1(fixed)}) non è uguale al totale (${f1(total)}), l'ultima viene adattata`);
    return arr.map((x, i) => { let s = +x[key] > 0 ? +x[key] : auto; if (!nA && i === arr.length - 1) s = total - pos; const o = { a: pos, b: pos + s, size: s }; pos += s; return o; });
  }
  function layout(p) {
    const F = p.frame, P = params(p), warn = [];
    const cs = distribute(+F.L, F.cols, 'w', warn, 'Larghezze colonne');
    const cells = [], mullions = [], transoms = [], nc = F.cols.length;
    F.cols.forEach((col, j) => {
      const c = cs[j];
      if (j > 0) mullions.push({ j, x: c.a, botOpen: !(F.cols[j - 1].soglia && col.soglia) });
      const rs = distribute(+F.H, col.rows, 'h', warn, `Altezze colonna ${j + 1}`);
      col.rows.forEach((row, k) => {
        const r = rs[k];
        if (k > 0) transoms.push({ j, k, y: r.a, x0: c.a, x1: c.b, L: j === 0, R: j === nc - 1 });
        const sides = { L: j === 0 ? 'T' : 'M', R: j === nc - 1 ? 'T' : 'M', T: k === 0 ? 'T' : 'M', B: k === col.rows.length - 1 ? (col.soglia ? 'T' : 'F') : 'M' };
        const box = { x0: c.a, x1: c.b, y0: r.a, y1: r.b };
        const cell = { id: row.id, j, k, type: row.type, sides, box, leaves: [], glass: null };
        const ins = (s, kind) => sides[s] === 'T' ? (kind === 'A' ? P.AT : P.gT) : sides[s] === 'M' ? (kind === 'A' ? P.AM : P.gM) : (kind === 'A' ? P.gPav : P.gT);
        if (row.type === 'F') {
          if (sides.B === 'F') warn.push(`Fisso in colonna ${j + 1} senza traverso inferiore: attiva la soglia o aggiungi un traverso`);
          cell.glass = { x0: box.x0 + ins('L', 'F'), x1: box.x1 - ins('R', 'F'), y0: box.y0 + ins('T', 'F'), y1: box.y1 - ins('B', 'F') };
        } else {
          const ax0 = box.x0 + ins('L', 'A'), ax1 = box.x1 - ins('R', 'A'), ay0 = box.y0 + ins('T', 'A'), ay1 = box.y1 - ins('B', 'A');
          if (row.type === 'A') cell.leaves = [{ x0: ax0, x1: ax1, y0: ay0, y1: ay1, hinge: row.hinge === 'DX' ? 'DX' : 'SX', active: true }];
          else {
            const s = box.x0 + (+row.split > 0 ? +row.split : (box.x1 - box.x0) / 2); cell.split = s;
            cell.leaves = [{ x0: ax0, x1: s - P.gCen / 2, y0: ay0, y1: ay1, hinge: 'SX', active: row.active !== 'DX' }, { x0: s + P.gCen / 2, x1: ax1, y0: ay0, y1: ay1, hinge: 'DX', active: row.active === 'DX' }];
          }
          cell.leaves.forEach(l => { l.w = l.x1 - l.x0; l.h = l.y1 - l.y0; l.glass = { x0: l.x0 + P.dgA, x1: l.x1 - P.dgA, y0: l.y0 + P.dgA, y1: l.y1 - P.dgA }; if (l.w < 150 || l.h < 150) warn.push(`Anta troppo piccola in colonna ${j + 1}`); });
        }
        cells.push(cell);
      });
    });
    return { P, cols: cs, cells, mullions, transoms, warn };
  }

  /* ---------------- nodi (sezioni) ---------------- */
  function nodeRects(p, id) {
    const N = p.nodes, P = params(p), o = [];
    const add = (i, x, gen, extra) => o.push({ ...rect(i, x), it: i, role: i.role, lab: ktag(i.k, i.fin), gen: !!gen, ...(extra || {}) });
    const G = (gl, x1, x2, kind, extra) => o.push({ x1, x2, y1: gl.y, y2: gl.y + (+p.glass[kind].t || 0), glass: 1, role: 'vetro', lab: 'Vetro ' + p.glass[kind].type, kind, ...(extra || {}) });
    const anta = (base, mir, extra) => {
      for (const i of N.TA.items) { if (i.role === 'telaio') continue; const d = i.x - P.aR, w = dims(i).w; add(i, mir ? base - d - w : base + d, 1, extra); }
      const dg = P.dgA; if (mir) G(N.TA.glass, base - dg - 80, base - dg, 'A', { brk: 'L' }); else G(N.TA.glass, base + dg, base + dg + 80, 'A', { brk: 'R' });
    };
    if (id === 'TA') { N.TA.items.forEach(i => add(i, i.x, 0)); G(N.TA.glass, N.TA.glass.x, N.TA.glass.x + 80, 'A', { edit: 'TA', brk: 'R' }); }
    if (id === 'TF') { N.TA.items.filter(i => i.role === 'telaio').forEach(i => add(i, i.x, 1)); N.TF.items.forEach(i => add(i, i.x, 0)); G(N.TF.glass, N.TF.glass.x, N.TF.glass.x + 80, 'F', { edit: 'TF', brk: 'R' }); }
    if (id === 'MA') { N.MA.items.forEach(i => add(i, i.x, 0)); anta(P.AM, false, { grp: 'AM', sgn: 1 }); anta(-P.AM, true, { grp: 'AM', sgn: -1 }); }
    if (id === 'MF') {
      N.MA.items.forEach(i => add(i, i.x, 1));
      N.MF.items.forEach(i => { add(i, i.x, 0); add(i, -i.x - dims(i).w, 1); });
      G(N.MF.glass, N.MF.glass.x, N.MF.glass.x + 80, 'F', { edit: 'MF', brk: 'R' }); G(N.MF.glass, -N.MF.glass.x - 80, -N.MF.glass.x, 'F', { brk: 'L' });
    }
    if (id === 'AA') { anta(P.gCen / 2, false); anta(-P.gCen / 2, true); N.AA.items.forEach(i => add(i, i.x, 0)); }
    return o;
  }
  function contacts(rs, tolMax) {
    const out = [], E = .05, M = +tolMax || 12;
    for (let i = 0; i < rs.length; i++) for (let j = i + 1; j < rs.length; j++) {
      const a = rs[i], b = rs[j];
      const ox = Math.min(a.x2, b.x2) - Math.max(a.x1, b.x1), oy = Math.min(a.y2, b.y2) - Math.max(a.y1, b.y1);
      if (ox > E && oy > E) { out.push({ t: 'int', a, b, x1: Math.max(a.x1, b.x1), y1: Math.max(a.y1, b.y1), x2: Math.min(a.x2, b.x2), y2: Math.min(a.y2, b.y2) }); continue; }
      if (oy > E) {
        let l, r; if (a.x2 <= b.x1 + E) { l = a; r = b; } else if (b.x2 <= a.x1 + E) { l = b; r = a; }
        if (l) { const g = r.x1 - l.x2, ya = Math.max(a.y1, b.y1), yb = Math.min(a.y2, b.y2); if (Math.abs(g) <= E) out.push({ t: 'con', v: 1, x: l.x2, y1: ya, y2: yb, a, b, len: oy }); else if (g <= M) out.push({ t: 'gap', v: 1, x1: l.x2, x2: r.x1, y1: ya, y2: yb, g, a: l, b: r }); }
      }
      if (ox > E) {
        let u, d; if (a.y2 <= b.y1 + E) { u = a; d = b; } else if (b.y2 <= a.y1 + E) { u = b; d = a; }
        if (u) { const g = d.y1 - u.y2, xa = Math.max(a.x1, b.x1), xb = Math.min(a.x2, b.x2); if (Math.abs(g) <= E) out.push({ t: 'con', v: 0, y: u.y2, x1: xa, x2: xb, a, b, len: ox }); else if (g <= M) out.push({ t: 'gap', v: 0, y1: u.y2, y2: d.y1, x1: xa, x2: xb, g, a: u, b: d }); }
      }
    }
    return out;
  }
  // guarnizioni sopra/sotto il vetro modificabile del nodo
  function gasket(p, id) {
    const rs = nodeRects(p, id), gl = rs.find(r => r.edit) || rs.find(r => r.glass && r.brk === 'R');
    if (!gl) return { up: null, dn: null };
    const cs = contacts(rs, p.view.tolMax).filter(c => c.t === 'gap' && !c.v && (c.a === gl || c.b === gl));
    const up = cs.filter(c => c.b === gl).map(c => c.g), dn = cs.filter(c => c.a === gl).map(c => c.g);
    return { up: up.length ? Math.min(...up) : null, dn: dn.length ? Math.min(...dn) : null };
  }
  const glassObj = (p, id) => id === 'TF' ? p.nodes.TF.glass : id === 'MF' ? p.nodes.MF.glass : p.nodes.TA.glass;
  function centerGlass(p, id) { const g = gasket(p, id); if (g.up == null || g.dn == null) return false; const o = glassObj(p, id); o.y = r2(o.y - g.up + (g.up + g.dn) / 2); return true; }

  /* ---------------- distinta di taglio ---------------- */
  function pieces(p) {
    const Lay = layout(p), P = Lay.P, F = p.frame, N = p.nodes, out = [];
    const add = (i, el, part, len, ang, q, ref) => { if (q > 0 && len > 0) out.push({ k: i.k, f: i.fin, el, part, len: r1(len), ang, q, ref: ref || '' }); };
    const allS = F.cols.every(c => c.soglia), cs = Lay.cols, nc = F.cols.length;
    const tel = N.TA.items.filter(i => i.role === 'telaio');
    // telaio perimetrale
    for (const i of tel) {
      const d = i.x - P.tR, w = dims(i).w, rr = rect(i);
      if (i.cut === '45') {
        add(i, 'Telaio', 'traverso superiore', F.L - 2 * d, '45/45', 1);
        add(i, 'Telaio', 'montante', allS ? F.H - 2 * d : F.H - d, allS ? '45/45' : '45/90', 2);
        if (allS) add(i, 'Telaio', 'traverso inferiore', F.L - 2 * d, '45/45', 1);
      } else {
        add(i, 'Telaio', 'traverso superiore', F.L - 2 * (d + w), '90/90', 1);
        add(i, 'Telaio', 'montante', allS ? F.H - 2 * d : F.H - d, '90/90', 2);
        if (allS) add(i, 'Telaio', 'traverso inferiore', F.L - 2 * (d + w), '90/90', 1);
      }
      if (!allS) F.cols.forEach((col, j) => {
        if (!col.soglia) return;
        const fl = j === 0 ? d + w : P.mHalf(rr.y1, rr.y2), fr = j === nc - 1 ? d + w : P.mHalf(rr.y1, rr.y2);
        add(i, 'Telaio', `traverso inferiore col. ${j + 1}`, cs[j].size - fl - fr, '90/90', 1, 'C' + (j + 1));
      });
    }
    // montanti e traversi intermedi (sezione del nodo MA)
    const mon = N.MA.items.filter(i => i.role === 'montante');
    Lay.mullions.forEach((m, n) => { for (const i of mon) { const rr = rect(i); add(i, 'Montante intermedio', 'verticale', F.H - P.tFace(rr.y1, rr.y2) - (m.botOpen ? 0 : P.tFace(rr.y1, rr.y2)), '90/90', 1, 'M' + (n + 1)); } });
    Lay.transoms.forEach((t, n) => { for (const i of mon) { const rr = rect(i); const fl = t.L ? P.tFace(rr.y1, rr.y2) : P.mHalf(rr.y1, rr.y2), fr = t.R ? P.tFace(rr.y1, rr.y2) : P.mHalf(rr.y1, rr.y2); add(i, 'Traverso intermedio', 'orizzontale col. ' + (t.j + 1), (t.x1 - t.x0) - fl - fr, '90/90', 1, 'T' + (n + 1)); } });
    // ante
    const antI = N.TA.items.filter(i => i.role !== 'telaio');
    Lay.cells.forEach(c => c.leaves.forEach((l, li) => {
      const ref = `C${c.j + 1}.${c.k + 1}${c.leaves.length > 1 ? (li ? 'DX' : 'SX') : ''}`;
      for (const i of antI) {
        const d = i.x - P.aR, w = dims(i).w, el = i.role === 'anta' ? 'Anta' : 'Fermavetro anta';
        if (i.cut === '45') { add(i, el, 'montante', l.h - 2 * d, '45/45', 2, ref); add(i, el, 'traverso', l.w - 2 * d, '45/45', 2, ref); }
        else { add(i, el, 'montante', l.h - 2 * d, '90/90', 2, ref); add(i, el, 'traverso', l.w - 2 * (d + w), '90/90', 2, ref); }
      }
      if (c.type === 'AA' && li === 0) for (const i of N.AA.items) add(i, 'Riporto centrale', 'su anta ' + (i.side || 'SX'), (i.side === 'DX' ? c.leaves[1].h : l.h) - 2 * (+i.ded || 0), '90/90', 1, `C${c.j + 1}.${c.k + 1}`);
    }));
    // fermavetri dei fissi: per ogni lato si usa il nodo del supporto (telaio = TF, montante/traverso = MF)
    const srt = a => [...a].sort((x, y) => x.y - y.y || x.x - y.x);
    const fvT = srt(N.TF.items), fvM = srt(N.MF.items), nfv = Math.max(fvT.length, fvM.length);
    Lay.cells.filter(c => c.type === 'F').forEach(c => {
      const W = c.box.x1 - c.box.x0, H = c.box.y1 - c.box.y0, ref = `C${c.j + 1}.${c.k + 1}`;
      for (let k = 0; k < nfv; k++) {
        const S = {};
        for (const s of ['L', 'R', 'T', 'B']) { const useM = c.sides[s] === 'M'; const i = useM ? fvM[k] : fvT[k]; S[s] = i ? { i, d: useM ? i.x : i.x - P.tR, w: dims(i).w } : null; }
        const dd = s => S[s] ? S[s].d : 0, ww = s => S[s] ? S[s].w : 0;
        for (const s of ['L', 'R']) if (S[s]) add(S[s].i, 'Fermavetro fisso', 'verticale', H - dd('T') - dd('B'), S[s].i.cut === '45' ? '45/45' : '90/90', 1, ref);
        for (const s of ['T', 'B']) if (S[s]) add(S[s].i, 'Fermavetro fisso', 'orizzontale', S[s].i.cut === '45' ? W - dd('L') - dd('R') : W - dd('L') - ww('L') - dd('R') - ww('R'), S[s].i.cut === '45' ? '45/45' : '90/90', 1, ref);
      }
    });
    // raggruppa pezzi identici
    const m = new Map();
    for (const x of out) { const key = [x.k, x.f, x.el, x.part, x.len, x.ang].join('|'); if (m.has(key)) { const y = m.get(key); y.q += x.q; if (x.ref && !y.refs.includes(x.ref)) y.refs.push(x.ref); } else m.set(key, { ...x, refs: x.ref ? [x.ref] : [] }); }
    return [...m.values()].map((x, n) => ({ mark: 'P' + (n + 1), k: x.k, f: x.f, el: x.el, part: x.part, len: x.len, ang: x.ang, q: x.q, refs: x.refs }));
  }

  /* ---------------- ottimizzazione barre ---------------- */
  // best-fit decreasing per ogni profilo+finitura. trim = intestatura a inizio barra, kerf = lama tra i pezzi
  function optimize(p, P) {
    const G = {}, cut = p.cut, usable = cut.bar - cut.trim;
    for (const x of P) { const key = x.k + '|' + x.f; (G[key] = G[key] || []); for (let j = 0; j < x.q; j++) G[key].push({ len: x.len, mark: x.mark }); }
    return Object.keys(G).map(key => {
      const its = G[key].sort((a, b) => b.len - a.len), bars = [], over = [];
      for (const x of its) {
        if (x.len > usable) { over.push(x); continue; }
        let best = null, bs = 1e9;
        for (const b of bars) { const rem = b.free - x.len - (b.cuts.length ? cut.kerf : 0); if (rem >= 0 && rem < bs) { bs = rem; best = b; } }
        if (!best) { best = { cuts: [], free: usable }; bars.push(best); }
        best.free -= x.len + (best.cuts.length ? cut.kerf : 0); best.cuts.push(x);
      }
      const [k, f] = key.split('|');
      return { key, k, f, bars, over, used: its.reduce((a, x) => a + x.len, 0), n: its.length };
    });
  }

  /* ---------------- calcolo completo ---------------- */
  function calc(p) {
    const Lay = layout(p), P = pieces(p), O = optimize(p, P), F = p.frame, cut = p.cut;
    const prof = O.map(o => { const pr = pm(p, o.k, o.f), m = cut.full == 1 ? o.bars.length * cut.bar / 1000 : o.used / 1000; return { ...o, p: pr, m, cost: m * pr, kg: (CAT[o.k]?.kg || 0) * m, scrap: o.bars.reduce((a, b) => a + b.free, 0) }; });
    const leaves = Lay.cells.flatMap(c => c.leaves), fixes = Lay.cells.filter(c => c.type === 'F');
    const glassList = [
      ...leaves.map(l => ({ kind: 'A', w: l.glass.x1 - l.glass.x0, h: l.glass.y1 - l.glass.y0 })),
      ...fixes.map(c => ({ kind: 'F', w: c.glass.x1 - c.glass.x0, h: c.glass.y1 - c.glass.y0 }))].map(g => {
        const G = p.glass[g.kind], a = Math.max(0, g.w) * Math.max(0, g.h) / 1e6;
        return { ...g, type: G.type, t: G.t, a, kg: a * G.t * 2.5, cost: a * G.p };
      });
    // raggruppa vetri uguali
    const gm = new Map(); for (const g of glassList) { const key = [g.kind, g.type, r1(g.w), r1(g.h)].join('|'); if (gm.has(key)) { const y = gm.get(key); y.q++; y.cost += g.cost; } else gm.set(key, { ...g, q: 1 }); }
    const glass = { list: [...gm.values()], area: glassList.reduce((a, g) => a + g.a, 0), cost: glassList.reduce((a, g) => a + g.cost, 0) };
    const gaskM = glassList.reduce((a, g) => a + 2 * 2 * (g.w + g.h) / 1000, 0);
    const gask = { m: gaskM, cost: gaskM * (+p.prices.gasket || 0) };
    const cnt = { v: 1, a: leaves.length, p: Lay.cells.filter(c => c.type !== 'F').length, d: Lay.cells.filter(c => c.type === 'AA').length, f: fixes.length };
    const acc = p.acc.map(a => { const qt = (+a.q || 0) * (cnt[a.m] ?? 1); return { ...a, qt, tot: qt * (+a.p || 0) }; });
    // manodopera
    const L = p.lab, pcs = P.reduce((a, x) => a + x.q, 0), N = p.nodes;
    const nT = N.TA.items.filter(i => i.role === 'telaio').length, nA = N.TA.items.filter(i => i.role === 'anta').length, nM = N.MA.items.filter(i => i.role === 'montante').length;
    const allS = F.cols.every(c => c.soglia), nS = F.cols.filter(c => c.soglia).length;
    const corners = nT * (2 + (allS ? 2 : 2 * nS)) + nM * (Lay.mullions.reduce((a, m) => a + (m.botOpen ? 1 : 2), 0) + 2 * Lay.transoms.length) + 4 * leaves.length * nA;
    const inner = (id, r1, r2) => contacts(nodeRects(p, id).filter(r => !r.gen && !r.glass), p.view.tolMax).filter(c => c.t === 'con' && c.len > 3 && c.a.role === r1 && c.b.role === r2).length;
    const sT = inner('TA', 'telaio', 'telaio'), sA = inner('TA', 'anta', 'anta'), sM = inner('MA', 'montante', 'montante');
    const mLen = (Lay.mullions.length * F.H + Lay.transoms.reduce((a, t) => a + t.x1 - t.x0, 0)) / 1000;
    const seamM = sT * (2 * F.H + F.L * (allS ? 2 : 1)) / 1000 + sA * leaves.reduce((a, l) => a + 2 * (l.w + l.h), 0) / 1000 + sM * mLen;
    const lab = [
      ['Taglio pezzi', `${pcs} pezzi × ${L.tCut} min`, pcs * L.tCut / 60],
      ['Saldatura giunti', `${corners} giunti × ${L.tWeld} min`, corners * L.tWeld / 60],
      ['Cordoni accoppiamento profili', `${f1(seamM)} m × ${L.tSeam} min/m`, seamM * L.tSeam / 60],
      ['Molatura e satinatura giunti', `${corners} giunti × ${L.tSat} min`, corners * L.tSat / 60],
      ['Montaggio vetri e accessori ante', `${leaves.length} ante × ${L.hGl} h`, leaves.length * L.hGl],
      ['Montaggio vetri fissi', `${fixes.length} fissi × ${L.hFix} h`, fixes.length * (+L.hFix || 0)],
      ['Posa in opera', '', +L.hPosa || 0], ['Ore extra', '', +L.hExtra || 0]];
    const hours = lab.reduce((a, x) => a + x[2], 0), labC = hours * L.rate;
    const mProf = prof.reduce((a, x) => a + x.cost, 0), mAcc = acc.reduce((a, x) => a + x.tot, 0), mat = mProf + glass.cost + gask.cost + mAcc;
    const Q = p.quote, cost = mat + labC, sell = cost * (1 + Q.ric / 100), net = sell * (1 - Q.sc / 100), iva = net * Q.iva / 100;
    const kgProf = P.reduce((a, x) => a + (CAT[x.k]?.kg || 0) * x.len / 1000 * x.q, 0);
    const warn = [...Lay.warn];
    for (const id of Object.keys(NODES)) if (contacts(nodeRects(p, id), p.view.tolMax).some(c => c.t === 'int')) warn.push(`Interferenza tra profili nel nodo ${NODES[id].name}`);
    O.forEach(o => { if (o.over.length) warn.push(`${kname(o.k)}: ${o.over.length} pezzi più lunghi della barra`); });
    return { layout: Lay, P, O, prof, glass, gask, acc, cnt, lab, hours, labC, mProf, mAcc, mat, cost, sell, net, iva, tot: net + iva, pcs, kgProf, warn,
      bars: O.reduce((a, o) => a + o.bars.length, 0), used: O.reduce((a, o) => a + o.used, 0),
      // Aggiunta WinStudio: dati di aiuto per stimare i minuti di manodopera (non entrano nel prezzo).
      stima: { pezzi: pcs, giunti: corners, cordoneM: seamM } };
  }
  // quali nodi servono al disegno attuale
  function usedNodes(p) {
    const Lay = layout(p), u = { TA: false, TF: false, MA: false, MF: false, AA: false };
    for (const c of Lay.cells) for (const s of ['L', 'R', 'T', 'B']) { const t = c.sides[s]; if (t === 'F') continue; if (c.type === 'F') u[t === 'T' ? 'TF' : 'MF'] = true; else u[t === 'T' ? 'TA' : 'MA'] = true; }
    if (Lay.cells.some(c => c.type === 'AA')) u.AA = true; u.TA = true; return u;
  }

  /* ---------------- SVG ---------------- */
  const THEME = { tel: 'var(--tel)', ant: 'var(--ant)', fv: 'var(--fv)', mon: 'var(--mon)', rip: 'var(--rip)', gl: 'var(--gl)', ink: 'var(--ink)', hole: 'var(--card)', bg: 'none' };
  const PRINT = { tel: '#6d7f8d', ant: '#a9b5bf', fv: '#d7dee3', mon: '#8794a0', rip: '#e0a526', gl: '#bfe3ef', ink: '#111', hole: '#fff', bg: '#fff' };
  const RF = { telaio: 'tel', anta: 'ant', fermavetro: 'fv', montante: 'mon', riporto: 'rip' };
  const DEFS = `<defs><pattern id="ix" width="2" height="2" patternUnits="userSpaceOnUse" patternTransform="rotate(45)"><rect width="1" height="2" fill="#e8251a"/></pattern><pattern id="gk" width="1.5" height="1.5" patternUnits="userSpaceOnUse" patternTransform="rotate(45)"><rect width="1.5" height="1.5" fill="#1a1a1a"/><rect width=".5" height="1.5" fill="#777"/></pattern></defs>`;
  function nodeBody(p, rs, o) {
    const T = o.print ? PRINT : THEME, sw = o.print ? .35 : 1, ns = o.print ? '' : ' vector-effect="non-scaling-stroke"'; let s = '';
    const cs = contacts(rs, p.view.tolMax);
    for (const c of cs) if (c.t === 'gap' && !c.v && (c.a.glass || c.b.glass)) { const g = c.a.glass ? c.a : c.b, x1 = Math.max(c.x1, g.x1); s += `<rect x="${x1}" y="${c.y1}" width="${Math.max(0, c.x2 - x1)}" height="${c.g}" fill="url(#gk)" stroke="${T.ink}" stroke-width="${sw * .6}"${ns} pointer-events="none"/>`; }
    for (const r of rs) {
      const w = r.x2 - r.x1, h = r.y2 - r.y1;
      if (r.glass) {
        s += `<rect x="${r.x1}" y="${r.y1}" width="${w}" height="${h}" fill="${T.gl}" fill-opacity=".8" stroke="${T.ink}" stroke-width="${sw}"${ns}${o.edit && r.edit ? ` data-g="${r.edit}" style="cursor:move"` : ' pointer-events="none"'}/>`;
        const ex = r.brk === 'L' ? r.x1 : r.x2, sg = r.brk === 'L' ? 1 : -1;
        s += `<path d="M${ex} ${r.y1 - 3} l${3 * sg} ${(h + 6) / 3} l${-3 * sg} ${(h + 6) / 3} l${3 * sg} ${(h + 6) / 3}" fill="none" stroke="${T.ink}" stroke-width="${sw}"${ns} pointer-events="none"/>`;
        continue;
      }
      const c = CAT[r.it.k], t = c ? c.s : 1.5, sel = o.sel != null && r.it.id === o.sel && !r.gen;
      let attrs = '';
      if (o.edit) attrs = !r.gen ? ` data-id="${r.it.id}" style="cursor:move"` : r.grp ? ` data-grp="${r.grp}" data-sgn="${r.sgn}" style="cursor:ew-resize"` : ` data-gen="1"`;
      s += `<g${attrs}><rect x="${r.x1}" y="${r.y1}" width="${w}" height="${h}" fill="${T[RF[r.role]]}" ${r.gen && !o.print ? 'fill-opacity=".55" ' : ''}stroke="${sel ? '#e8251a' : T.ink}" stroke-width="${sel ? 2.5 * sw : sw}"${ns}/>`;
      if (w > 2 * t && h > 2 * t) s += `<rect x="${r.x1 + t}" y="${r.y1 + t}" width="${w - 2 * t}" height="${h - 2 * t}" fill="${T.hole}" stroke="${T.ink}" stroke-width="${sw * .6}"${ns}/>`;
      const vert = h > w * 1.6 && w < 14, fs = vert ? Math.min(4.2, w * .45) : Math.min(4.2, Math.max(1.6, Math.min(w, h) * .42));
      s += `<text x="${r.x1 + w / 2}" y="${r.y1 + h / 2}" font-size="${fs}" text-anchor="middle" dominant-baseline="central" fill="${T.ink}" font-family="Inter,Arial,sans-serif"${vert ? ` transform="rotate(-90 ${r.x1 + w / 2} ${r.y1 + h / 2})"` : ''} pointer-events="none">${esc(r.lab)}</text></g>`;
    }
    const red = '#e8251a';
    for (const c of cs) {
      if (c.t === 'con') s += c.v ? `<line x1="${c.x}" y1="${c.y1}" x2="${c.x}" y2="${c.y2}" stroke="${red}" stroke-width="${o.print ? .9 : 3.5}"${ns} pointer-events="none"/>` : `<line x1="${c.x1}" y1="${c.y}" x2="${c.x2}" y2="${c.y}" stroke="${red}" stroke-width="${o.print ? .9 : 3.5}"${ns} pointer-events="none"/>`;
      else if (c.t === 'int') s += `<rect x="${c.x1}" y="${c.y1}" width="${c.x2 - c.x1}" height="${c.y2 - c.y1}" fill="url(#ix)" stroke="${red}" pointer-events="none"/>`;
      else if ((c.a.glass || c.b.glass) && !c.v) { const g = c.a.glass ? c.a : c.b, x1 = Math.max(c.x1, g.x1); s += `<text x="${(x1 + c.x2) / 2}" y="${(c.y1 + c.y2) / 2}" font-size="2.4" text-anchor="middle" dominant-baseline="central" fill="#fff" font-family="Inter,Arial,sans-serif" pointer-events="none">${f1(c.g)}</text>`; }
      else if (c.v) { const y = (c.y1 + c.y2) / 2; s += `<g pointer-events="none" fill="${red}" stroke="${red}"><line x1="${c.x1}" y1="${y}" x2="${c.x2}" y2="${y}" stroke-width="${o.print ? .3 : 1}"${ns}/><text x="${(c.x1 + c.x2) / 2}" y="${y - 1.2}" font-size="2.6" text-anchor="middle" stroke="none" font-family="Inter,Arial,sans-serif">${f1(c.g)}</text></g>`; }
      else { const x = (c.x1 + c.x2) / 2; s += `<g pointer-events="none" fill="${red}" stroke="${red}"><line x1="${x}" y1="${c.y1}" x2="${x}" y2="${c.y2}" stroke-width="${o.print ? .3 : 1}"${ns}/><text x="${x + 1}" y="${(c.y1 + c.y2) / 2}" font-size="2.6" dominant-baseline="central" stroke="none" font-family="Inter,Arial,sans-serif">${f1(c.g)}</text></g>`; }
    }
    return s;
  }
  function bounds(rs) { const a = rs.length ? rs : [{ x1: 0, y1: 0, x2: 100, y2: 80 }]; return { x1: Math.min(...a.map(r => r.x1)), y1: Math.min(...a.map(r => r.y1)), x2: Math.max(...a.map(r => r.x2)), y2: Math.max(...a.map(r => r.y2)) }; }
  function chainDims(rs) {
    const T = rs.filter(r => !r.glass); if (!T.length) return ''; const b = bounds(rs);
    const u = a => [...new Set(a.map(v => Math.round(v * 10) / 10))].sort((x, y) => x - y);
    const xs = u(T.flatMap(r => [r.x1, r.x2])), ys = u(T.flatMap(r => [r.y1, r.y2]));
    const yb = b.y2 + 8, xl = b.x1 - 8, st = 'stroke="#111" stroke-width=".25"', fs = 2.6, ff = 'font-family="Inter,Arial,sans-serif"';
    const tick = (x, y) => `<line x1="${x - 1.2}" y1="${y + 1.2}" x2="${x + 1.2}" y2="${y - 1.2}" ${st}/>`;
    let s = `<line x1="${xs[0]}" y1="${yb}" x2="${xs.at(-1)}" y2="${yb}" ${st}/>`;
    xs.forEach((x, i) => { s += `<line x1="${x}" y1="${b.y2 + 1.5}" x2="${x}" y2="${yb + 1.5}" stroke="#999" stroke-width=".18"/>` + tick(x, yb); if (i && x - xs[i - 1] >= 2.5) s += `<text x="${(x + xs[i - 1]) / 2}" y="${yb - 1}" font-size="${fs}" text-anchor="middle" ${ff}>${f1(x - xs[i - 1])}</text>`; });
    s += `<line x1="${xs[0]}" y1="${yb + 7}" x2="${xs.at(-1)}" y2="${yb + 7}" ${st}/>` + tick(xs[0], yb + 7) + tick(xs.at(-1), yb + 7) + `<text x="${(xs[0] + xs.at(-1)) / 2}" y="${yb + 6}" font-size="${fs}" text-anchor="middle" font-weight="600" ${ff}>${f1(xs.at(-1) - xs[0])}</text>`;
    s += `<line x1="${xl}" y1="${ys[0]}" x2="${xl}" y2="${ys.at(-1)}" ${st}/>`;
    ys.forEach((y, i) => { s += `<line x1="${b.x1 - 1.5}" y1="${y}" x2="${xl - 1.5}" y2="${y}" stroke="#999" stroke-width=".18"/>` + tick(xl, y); if (i && y - ys[i - 1] >= 2.5) s += `<text x="${xl - 1}" y="${(y + ys[i - 1]) / 2}" font-size="${fs}" text-anchor="end" dominant-baseline="central" ${ff}>${f1(y - ys[i - 1])}</text>`; });
    return s;
  }
  function nodeSVG(p, id, o = {}) {
    const rs = nodeRects(p, id);
    if (o.print) {
      const b = bounds(rs), x0 = b.x1 - 26, y0 = b.y1 - 10, w = b.x2 - x0 + 6, h = b.y2 - y0 + 22;
      return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${x0} ${y0} ${w} ${h}">${DEFS}<rect x="${x0}" y="${y0}" width="${w}" height="${h}" fill="#fff"/>${nodeBody(p, rs, o)}${chainDims(rs)}<text x="${x0 + 2}" y="${y0 + 5}" font-size="3.4" font-weight="700" font-family="Inter,Arial,sans-serif">Nodo ${esc(NODES[id].name)} — quote in mm</text></svg>`;
    }
    return DEFS + nodeBody(p, rs, o);
  }
  // vista frontale (dall'interno). opts: {print, edit, sel}
  function frontSVG(p, o = {}) {
    const Lay = layout(p), P = Lay.P, F = p.frame, L = +F.L, H = +F.H, fs = Math.max(L, H) / 60, T = o.print ? PRINT : THEME, ink = T.ink, sw = o.print ? 2 : 1.5;
    const pad = o.mini ? fs * 1.5 : fs * 8; const ff = 'font-family="Inter,Arial,sans-serif"';
    let s = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${-pad} ${-pad} ${L + 2 * pad} ${H + 2 * pad}" ${ff} font-size="${fs}">`;
    if (o.print) s += `<rect x="${-pad}" y="${-pad}" width="${L + 2 * pad}" height="${H + 2 * pad}" fill="#fff"/>`;
    const tf = P.tFaceAll, mh = P.mHalfAll;
    // telaio
    const allS = F.cols.every(c => c.soglia);
    s += `<path d="M0 ${H} V0 H${L} V${H} H${L - tf} V${tf} H${tf} V${H} Z" fill="${T.tel}" stroke="${ink}" stroke-width="${sw}"/>`;
    Lay.cols.forEach((c, j) => { if (F.cols[j].soglia) { const x0 = j === 0 ? tf : c.a + mh, x1 = j === F.cols.length - 1 ? L - tf : c.b - mh; s += `<rect x="${x0}" y="${H - tf}" width="${x1 - x0}" height="${tf}" fill="${T.tel}" stroke="${ink}" stroke-width="${sw}"/>`; } });
    if (!allS) s += `<line x1="${-pad / 2}" y1="${H}" x2="${L + pad / 2}" y2="${H}" stroke="${ink}" stroke-width="${sw}" stroke-dasharray="${fs} ${fs / 2}"/>`;
    // campi
    const hingeQ = +((p.acc.find(a => /cernier/i.test(a.d) && a.m === 'a') || { q: 3 }).q) || 3;
    for (const c of Lay.cells) {
      const b = c.box, sel = o.sel === c.id;
      const cx0 = b.x0 + (c.sides.L === 'T' ? tf : mh), cx1 = b.x1 - (c.sides.R === 'T' ? tf : mh), cy0 = b.y0 + (c.sides.T === 'T' ? tf : mh), cy1 = b.y1 - (c.sides.B === 'T' ? tf : c.sides.B === 'M' ? mh : 0);
      if (c.type === 'F') {
        const g = c.glass;
        s += `<rect x="${cx0}" y="${cy0}" width="${cx1 - cx0}" height="${cy1 - cy0}" fill="${T.gl}" fill-opacity=".8" stroke="${ink}" stroke-width="${sw * .7}"/>`;
        s += `<rect x="${g.x0}" y="${g.y0}" width="${g.x1 - g.x0}" height="${g.y1 - g.y0}" fill="none" stroke="${ink}" stroke-dasharray="${fs * .6} ${fs * .4}" stroke-width="${sw * .5}"/>`;
        if (!o.mini) s += `<text x="${(b.x0 + b.x1) / 2}" y="${(b.y0 + b.y1) / 2 - fs * .6}" text-anchor="middle" fill="${ink}" font-weight="600">F</text><text x="${(b.x0 + b.x1) / 2}" y="${(b.y0 + b.y1) / 2 + fs * .9}" text-anchor="middle" fill="${ink}" font-size="${fs * .8}">${f0(g.x1 - g.x0)}×${f0(g.y1 - g.y0)}</text>`;
      } else {
        for (const l of c.leaves) {
          const f = Math.min(P.aFace, l.w / 3, l.h / 3);
          s += `<rect x="${l.x0}" y="${l.y0}" width="${l.w}" height="${l.h}" fill="${T.ant}" stroke="${ink}" stroke-width="${sw}"/>`;
          s += `<rect x="${l.x0 + f}" y="${l.y0 + f}" width="${l.w - 2 * f}" height="${l.h - 2 * f}" fill="${T.gl}" fill-opacity=".8" stroke="${ink}" stroke-width="${sw * .7}"/>`;
          const hx = l.hinge === 'SX' ? l.x0 : l.x1, ox = l.hinge === 'SX' ? l.x1 : l.x0;
          s += `<path d="M${ox} ${l.y0} L${hx} ${l.y0 + l.h / 2} L${ox} ${l.y1}" fill="none" stroke="${ink}" stroke-dasharray="${fs * .8} ${fs * .5}" stroke-width="${sw * .6}"/>`;
          for (let k = 0; k < hingeQ; k++) { const hy = l.y0 + 150 + k * (l.h - 300) / Math.max(1, hingeQ - 1); s += `<rect x="${hx - fs * .5}" y="${hy - fs}" width="${fs}" height="${fs * 2}" fill="${ink}"/>`; }
          if (l.active) { const mx = l.hinge === 'SX' ? l.x1 - f / 2 : l.x0 + f / 2; s += `<rect x="${mx - fs * .35}" y="${l.y0 + l.h / 2 - fs * 4}" width="${fs * .7}" height="${fs * 8}" rx="${fs * .35}" fill="${ink}"/>`; }
          if (!o.mini) s += `<text x="${(l.x0 + l.x1) / 2}" y="${l.y0 + l.h / 2 + fs * 3}" text-anchor="middle" fill="${ink}" font-size="${fs * .8}">${f0(l.glass.x1 - l.glass.x0)}×${f0(l.glass.y1 - l.glass.y0)}</text>`;
        }
        if (o.edit && c.type === 'AA') s += `<line x1="${c.split}" y1="${b.y0}" x2="${c.split}" y2="${b.y1}" stroke="transparent" stroke-width="${fs * 2.5}" data-split="${c.id}" style="cursor:ew-resize"/><circle cx="${c.split}" cy="${(b.y0 + b.y1) / 2 + fs * 7}" r="${fs * .9}" fill="#e8251a" data-split="${c.id}" style="cursor:ew-resize"/>`;
      }
      if (o.edit) s += `<rect x="${b.x0}" y="${b.y0}" width="${b.x1 - b.x0}" height="${b.y1 - b.y0}" fill="${sel ? 'rgba(232,37,26,.10)' : 'transparent'}" stroke="${sel ? '#e8251a' : 'none'}" stroke-width="${sw * 2}" data-cell="${c.id}"/>`;
    }
    // montanti e traversi
    for (const m of Lay.mullions) { s += `<rect x="${m.x - mh}" y="${tf}" width="${2 * mh}" height="${H - tf - (m.botOpen ? 0 : tf)}" fill="${T.mon}" stroke="${ink}" stroke-width="${sw}"${o.edit ? ` data-mul="${m.j}" style="cursor:ew-resize"` : ''}/>`; }
    for (const t of Lay.transoms) { const x0 = t.L ? tf : t.x0 + mh, x1 = t.R ? L - tf : t.x1 - mh; s += `<rect x="${x0}" y="${t.y - mh}" width="${x1 - x0}" height="${2 * mh}" fill="${T.mon}" stroke="${ink}" stroke-width="${sw}"${o.edit ? ` data-tra="${t.j},${t.k}" style="cursor:ns-resize"` : ''}/>`; }
    // quote
    const dim = (x1, y1, x2, y2, t, off, vert) => {
      const tk = fs * .5, g = `stroke="${ink}" stroke-width="${sw * .5}"`;
      if (!vert) { const y = y1 + off; return `<g ${g}><line x1="${x1}" y1="${y1}" x2="${x1}" y2="${y}"/><line x1="${x2}" y1="${y1}" x2="${x2}" y2="${y}"/><line x1="${x1}" y1="${y}" x2="${x2}" y2="${y}"/><line x1="${x1 - tk}" y1="${y + tk}" x2="${x1 + tk}" y2="${y - tk}"/><line x1="${x2 - tk}" y1="${y + tk}" x2="${x2 + tk}" y2="${y - tk}"/></g><text x="${(x1 + x2) / 2}" y="${y - fs * .4}" text-anchor="middle" fill="${ink}">${t}</text>`; }
      const x = x1 + off; return `<g ${g}><line x1="${x1}" y1="${y1}" x2="${x}" y2="${y1}"/><line x1="${x1}" y1="${y2}" x2="${x}" y2="${y2}"/><line x1="${x}" y1="${y1}" x2="${x}" y2="${y2}"/><line x1="${x - tk}" y1="${y1 + tk}" x2="${x + tk}" y2="${y1 - tk}"/><line x1="${x - tk}" y1="${y2 + tk}" x2="${x + tk}" y2="${y2 - tk}"/></g><text x="${x - fs * .4}" y="${(y1 + y2) / 2}" text-anchor="middle" fill="${ink}" transform="rotate(-90 ${x - fs * .4} ${(y1 + y2) / 2})">${t}</text>`;
    };
    if (o.mini) return s + '</svg>';
    s += dim(0, 0, L, 0, f0(L), -fs * 5.5);
    if (Lay.cols.length > 1) Lay.cols.forEach(c => { s += dim(c.a, 0, c.b, 0, f1(c.size), -fs * 2.5); });
    s += dim(L, 0, L, H, f0(H), fs * 5.5, 1);
    const lastC = Lay.cells.filter(c => c.j === F.cols.length - 1); if (lastC.length > 1) lastC.forEach(c => { s += dim(L, c.box.y0, L, c.box.y1, f1(c.box.y1 - c.box.y0), fs * 2.5, 1); });
    const firstC = Lay.cells.filter(c => c.j === 0); if (firstC.length > 1) firstC.forEach(c => { s += dim(0, c.box.y0, 0, c.box.y1, f1(c.box.y1 - c.box.y0), -fs * 2.5, 1); });
    Lay.cells.forEach(c => c.leaves.forEach(l => { s += dim(l.x0, H, l.x1, H, 'anta ' + f1(l.w), fs * 2.5); }));
    return s + '</svg>';
  }

  /* ---------------- documenti ---------------- */
  const today = () => new Date().toLocaleDateString('it-IT');
  const tb = (h, rows) => `<table><thead><tr>${h.map(x => `<th>${x}</th>`).join('')}</tr></thead><tbody>${rows.join('')}</tbody></table>`;
  function describe(p, Cc) {
    const C = Cc || calc(p), Lay = C.layout, nA = C.cnt.a, nF = C.cnt.f;
    return `Serramento in tubolare acciaio inox AISI 304, telaio ${f0(p.frame.L)} × ${f0(p.frame.H)} mm, ${Lay.cols.length} colonn${Lay.cols.length > 1 ? 'e' : 'a'}: ${nA} ant${nA === 1 ? 'a' : 'e'} a battente${nF ? `, ${nF} fiss${nF === 1 ? 'o' : 'i'}` : ''}`;
  }
  function sheetBody(p) {
    const C = calc(p), Lay = C.layout, used = usedNodes(p), cut = p.cut;
    const nodes = Object.keys(NODES).filter(id => used[id]).map(id => `<h2>Nodo ${esc(NODES[id].name)}</h2><div style="max-width:720px">${nodeSVG(p, id, { print: 1 })}</div>`).join('');
    return `<h1 style="font-size:26px">${esc(p.name)}</h1><p>Cliente: <b>${esc(p.cliente || '-')}</b> · Data ${today()} · ${esc(describe(p, C))} · gioco pavimento ${f1(p.frame.gPav)} · gioco centrale ${f1(p.frame.gCen)}</p>
${C.warn.length ? `<p style="color:#c00"><b>Attenzione:</b> ${C.warn.map(esc).join(' · ')}</p>` : ''}
<h2>Vista frontale (interno)</h2><div style="max-width:760px">${frontSVG(p, { print: 1 })}</div>${nodes}
<h2>Distinta di taglio</h2>${tb(['Pos.', 'Elemento', 'Parte', 'Profilo', 'Finitura', 'Lunghezza mm', 'Tagli', 'Q.tà', 'Rif.'], C.P.map(x => `<tr><td><b>${x.mark}</b></td><td>${esc(x.el)}</td><td>${esc(x.part)}</td><td>${ktag(x.k, x.f)}</td><td>${finName(x.f)}</td><td><b>${f1(x.len)}</b></td><td>${x.ang}</td><td>${x.q}</td><td>${esc(x.refs.join(' '))}</td></tr>`))}
<h2>Piano di taglio barre (${f0(cut.bar)} mm, lama ${cut.kerf} mm, intestatura ${cut.trim} mm)</h2>${C.O.map(o => `<h3>${ktag(o.k, o.f)} — ${o.bars.length} barre</h3>` + o.bars.map((b, i) => `<div style="display:flex;gap:8px;align-items:center;margin:4px 0;font-size:12px"><span style="width:60px">Barra ${i + 1}</span><div style="flex:1;display:flex;height:24px;border:1px solid #111;background:repeating-linear-gradient(45deg,#fff,#fff 4px,#ccc 4px,#ccc 6px)"><div style="width:${100 * cut.trim / cut.bar}%;background:#333"></div>${b.cuts.map(x => `<div style="width:${100 * x.len / cut.bar}%;background:#cfd6dc;border-right:2px solid #fff;display:flex;align-items:center;justify-content:center;overflow:hidden;white-space:nowrap">${x.mark} ${f1(x.len)}</div>`).join('')}</div><span style="width:90px">avanzo ${f0(b.free)}</span></div>`).join('')).join('')}
<h2>Vetri</h2>${tb(['Tipo', 'Composizione', 'Larghezza', 'Altezza', 'Q.tà', 'kg cad.'], C.glass.list.map(g => `<tr><td>${g.kind === 'A' ? 'Anta' : 'Fisso'}</td><td>${esc(g.type)}</td><td>${f1(g.w)}</td><td>${f1(g.h)}</td><td>${g.q}</td><td>${f0(g.kg)}</td></tr>`))}
<h2>Accessori</h2>${tb(['Codice', 'Descrizione', 'Q.tà'], C.acc.filter(a => a.qt > 0).map(a => `<tr><td>${esc(a.c)}</td><td>${esc(a.d)}</td><td>${a.qt}</td></tr>`))}
<p style="font-size:12px;color:#555">Guarnizione vetro: ${f1(C.gask.m)} m. Lunghezze al lato lungo (punta) per i tagli a 45°. Rif.: C colonna.riga, M montante, T traverso. Verificare le misure prima del taglio.</p>`;
  }
  const wrap = (title, body) => `<!DOCTYPE html><html lang="it"><head><meta charset="utf-8"><title>${esc(title)}</title><style>body{font:14px/1.45 Arial,sans-serif;color:#111;margin:24px;max-width:1000px}table{border-collapse:collapse;width:100%;margin:6px 0}th,td{border:1px solid #bbb;padding:4px 6px;text-align:left}th{background:#eee}h2{margin:22px 0 6px;font-size:18px}h3{font-size:14px;margin:12px 0 4px}svg{width:100%;height:auto}h2,svg,table{break-inside:avoid}@page{size:A4;margin:12mm}</style></head><body>${body}</body></html>`;
  function quoteBody(p) {
    const C = calc(p), Q = p.quote;
    return `<div style="display:flex;justify-content:space-between;align-items:flex-start"><h1 style="margin:0">${esc(p.ditta)}</h1><div style="text-align:right">PREVENTIVO<br>${today()}</div></div>
<p>Spett.le <b>${esc(p.cliente || 'Cliente')}</b></p><p>Oggetto: <b>${esc(p.name)}</b></p>
<div style="display:flex;gap:24px;align-items:flex-start;flex-wrap:wrap"><div style="flex:1;min-width:300px"><p>${esc(describe(p, C))}.</p>
<table><tr><th>Vetri</th><td>${C.glass.list.map(g => esc(`${g.q} × ${g.type} ${f0(g.w)}×${f0(g.h)} (${g.kind === 'A' ? 'anta' : 'fisso'})`)).join('<br>')}</td></tr><tr><th>Accessori</th><td>${C.acc.filter(a => a.qt > 0).map(a => esc(a.qt + ' × ' + a.d)).join('<br>')}</td></tr><tr><th>Lavorazioni</th><td>Taglio, saldatura TIG, satinatura giunti, montaggio${+p.lab.hPosa > 0 ? ', posa in opera' : ''}</td></tr></table></div>
<div style="width:300px">${frontSVG(p, { print: 1 })}</div></div>
<table style="margin-top:16px;width:50%;margin-left:auto"><tr><th>Imponibile</th><td style="text-align:right">${eur(C.net)}</td></tr><tr><th>IVA ${Q.iva}%</th><td style="text-align:right">${eur(C.iva)}</td></tr><tr><th>Totale</th><td style="text-align:right"><b>${eur(C.tot)}</b></td></tr></table>
<p>${esc(p.note)}</p><p style="margin-top:40px">Firma per accettazione ______________________</p>`;
  }
  function quoteText(p) {
    const C = calc(p), Q = p.quote;
    return `${p.ditta}\nPREVENTIVO - ${p.name}\nCliente: ${p.cliente || '-'}\nData: ${today()}\n\n${describe(p, C)}.\nVetri: ${C.glass.list.map(g => `${g.q} × ${g.type} ${f0(g.w)}×${f0(g.h)}`).join('; ')}.\nAccessori: ${C.acc.filter(a => a.qt > 0).map(a => a.qt + ' × ' + a.d).join('; ')}.\nCompresi taglio, saldatura, satinatura, montaggio${+p.lab.hPosa > 0 ? ' e posa in opera' : ''}.\n\nImponibile: ${eur(C.net)}\nIVA ${Q.iva}%: ${eur(C.iva)}\nTOTALE: ${eur(C.tot)}\n\n${p.note}`;
  }
  function cutCSV(p) { const P = pieces(p); return '﻿Pos;Elemento;Parte;Profilo;Finitura;Lunghezza mm;Tagli;Qta;Rif\n' + P.map(x => [x.mark, x.el, x.part, ktag(x.k, x.f), finName(x.f), String(x.len).replace('.', ','), x.ang, x.q, x.refs.join(' ')].join(';')).join('\n'); }

  /* ---------------- modifica della griglia (usate dall'interfaccia, utili anche lato server) ---------------- */
  const findCell = (p, id) => { for (const [j, c] of p.frame.cols.entries()) for (const [k, r] of c.rows.entries()) if (r.id === id) return { j, k, col: c, row: r }; return null; };
  const ops = {
    splitV(p, cellId) { const f = findCell(p, cellId); if (!f) return; const c = f.col; let w = null; if (+c.w > 0) { w = c.w / 2; c.w = w; } p.frame.cols.splice(f.j + 1, 0, { id: newId(p), w, soglia: c.soglia, rows: [{ id: newId(p), h: null, type: 'F' }] }); },
    splitH(p, cellId) { const f = findCell(p, cellId); if (!f) return; const r = f.row; let h = null; if (+r.h > 0) { h = r.h / 2; r.h = h; } f.col.rows.splice(f.k + 1, 0, { id: newId(p), h, type: 'F' }); },
    removeCol(p, cellId) { const f = findCell(p, cellId); if (!f || p.frame.cols.length < 2) return false; p.frame.cols.splice(f.j, 1); return true; },
    removeRow(p, cellId) { const f = findCell(p, cellId); if (!f || f.col.rows.length < 2) return false; f.col.rows.splice(f.k, 1); return true; },
    moveMullion(p, j, x) { const L = layout(p), a = L.cols[j - 1].a, b = L.cols[j].b, nx = Math.max(a + 150, Math.min(b - 150, x)); p.frame.cols[j - 1].w = r1(nx - a); p.frame.cols[j].w = r1(b - nx); },
    moveTransom(p, j, k, y) { const col = p.frame.cols[j], cells = layout(p).cells.filter(c => c.j === j), a = cells[k - 1].box.y0, b = cells[k].box.y1, ny = Math.max(a + 150, Math.min(b - 150, y)); col.rows[k - 1].h = r1(ny - a); col.rows[k].h = r1(b - ny); },
    moveSplit(p, cellId, x) { const c = layout(p).cells.find(c => c.id === cellId), f = findCell(p, cellId); if (!c || !f) return; const w = c.box.x1 - c.box.x0; f.row.split = r1(Math.max(200, Math.min(w - 200, x - c.box.x0))); }
  };
  const PRESETS = {
    porta2: { name: 'Porta 2 ante', cols: [{ soglia: false, rows: [{ type: 'AA' }] }] },
    porta1: { name: 'Porta 1 anta', cols: [{ soglia: false, rows: [{ type: 'A', hinge: 'SX' }] }] },
    fpf: { name: 'Fisso + porta 2 ante + fisso', cols: [{ soglia: true, rows: [{ type: 'F' }] }, { soglia: false, w: 1400, rows: [{ type: 'AA' }] }, { soglia: true, rows: [{ type: 'F' }] }] },
    pf: { name: 'Porta 1 anta + fisso laterale', cols: [{ soglia: false, w: 1000, rows: [{ type: 'A', hinge: 'SX' }] }, { soglia: true, rows: [{ type: 'F' }] }] },
    sopra: { name: 'Porta 2 ante con sopraluce', cols: [{ soglia: false, rows: [{ type: 'F', h: 500 }, { type: 'AA' }] }] },
    vetrina: { name: 'Vetrina fissa a 3 campi', cols: [{ soglia: true, rows: [{ type: 'F' }] }, { soglia: true, rows: [{ type: 'F' }] }, { soglia: true, rows: [{ type: 'F' }] }] }
  };
  function applyPreset(p, key) { const pr = PRESETS[key]; if (!pr) return; p.frame.cols = pr.cols.map(c => ({ id: newId(p), w: c.w ?? null, soglia: c.soglia, rows: c.rows.map(r => ({ id: newId(p), h: r.h ?? null, type: r.type, hinge: r.hinge || 'SX', split: null, active: 'SX' })) })); }

  return {
    VERSION, SCHEMA, CAT, SIZES, GLASS, ROLES, NODES, CELL_TYPES, ACC_MODES, PRESETS,
    defaultProject, migrate, params, layout, nodeRects, contacts, gasket, centerGlass, glassObj, pieces, optimize, calc, usedNodes,
    ops, applyPreset, findCell, newId, allItems,
    util: { dims, rect, pm, kname, ktag, finName, esc, f0, f1, eur, r1, r2, clone, bounds },
    svg: { front: frontSVG, node: nodeSVG },
    html: { sheet: p => wrap('Produzione ' + p.name, sheetBody(p)), sheetBody, quote: p => wrap('Preventivo ' + p.name, quoteBody(p)), quoteBody },
    text: { quote: quoteText }, csv: { cutList: cutCSV }
  };
})(catalogo);
export default InoxEngine;
