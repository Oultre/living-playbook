/* Living Playbook: play engine. Builds offense, defense, assignments, and simulates the rep. */
(function () {
  const PB = window.PB;
  const sign = v => (v < 0 ? -1 : 1);
  const dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
  const SPEED = { WR: 7, TE: 6.4, RB: 6.6, OL: 3.2, QB: 4.2, DL: 3.8, LB: 5.6, DB: 6.5 };

  function buildOffense(fk, s, tag) {
    const pos = (tag && PB.tagged(fk, tag)) || PB.tagged(fk);
    const out = PB.LINE.map(([k, x, y]) => ({ id: k, key: k, x: x * s, y, ol: true, kind: 'OL' }));
    for (const [k, [x, y]] of Object.entries(pos)) {
      const kind = k === 'Q' ? 'QB' : (k === 'H' || k === 'F' || k === 'T') ? 'RB' : (k === 'Y' || k === 'U') ? 'TE' : 'WR';
      out.push({ id: k, key: k, x: x * s, y, ol: false, kind });
    }
    for (const p of out) { p.onLine = p.y > -1.35; p.attached = !p.ol && p.onLine && Math.abs(p.x) < 8; }
    return out;
  }

  function assignRoles(off, s) {
    const roles = {};
    const elig = off.filter(p => !p.ol && p.key !== 'Q');
    const backs = elig.filter(p => Math.abs(p.x) < 4 && p.y < -3);
    backs.forEach((b, i) => { b.role = i ? 'b2' : 'b'; roles[b.role] = b; });
    for (const side of [s, -s]) {
      const grp = elig.filter(p => !backs.includes(p) && sign(p.x) === side).sort((a, b) => Math.abs(b.x) - Math.abs(a.x));
      grp.forEach((p, i) => { p.role = (i + 1) + (side === s ? 's' : 'w'); roles[p.role] = p; });
    }
    return roles;
  }

  function buildDefense(frk, ck, off, roles, s) {
    const sx = v => v * s;
    const attachedOn = side => off.filter(p => p.attached && p.x * side > 4.5).sort((a, b) => b.x * side - a.x * side)[0];
    const edgeX = side => { const te = attachedOn(side); return te ? te.x + side * 1.3 : side * 7.2; };
    const apex = side => {
      const r2 = roles['2' + (side === s ? 's' : 'w')];
      if (!r2) return [side * 7, 5];
      if (r2.attached) return [r2.x + side * 0.4, 4.2];
      return [(r2.x + side * 4.5) / 2, 4.5];
    };
    const teS = attachedOn(s);
    const samOver = teS ? [teS.x + s * 0.3, 4.5] : apex(s);
    const F = {
      over: [['E', 'DL', sx(5.2), 1, 1], ['T', 'DL', sx(3), 1, 1], ['N', 'DL', sx(-1), 1, 1], ['E', 'DL', sx(-5.5), 1, 1], ['S', 'LB', samOver[0], samOver[1], 0], ['M', 'LB', sx(1), 5, 0], ['W', 'LB', sx(-3.5), 4.5, 0]],
      under: [['S', 'LB', edgeX(s), 1, 0], ['E', 'DL', sx(5), 1, 1], ['N', 'DL', sx(1), 1, 1], ['T', 'DL', sx(-3), 1, 1], ['E', 'DL', sx(-5.5), 1, 1], ['M', 'LB', sx(1.5), 5, 0], ['W', 'LB', sx(-3.5), 4.5, 0]],
      okie: [['E', 'DL', sx(5), 1, 1], ['N', 'DL', 0, 1, 1], ['E', 'DL', sx(-5), 1, 1], ['S', 'LB', edgeX(s), 1, 0], ['M', 'LB', sx(2.5), 4.5, 0], ['B', 'LB', sx(-2.5), 4.5, 0], ['W', 'LB', edgeX(-s), 1, 1]],
      bear: [['T', 'DL', sx(3), 1, 1], ['N', 'DL', 0, 1, 1], ['T', 'DL', sx(-3), 1, 1], ['E', 'DL', sx(-5.5), 1, 1], ['S', 'LB', edgeX(s), 1, 0], ['M', 'LB', sx(1), 5, 0], ['W', 'LB', sx(-4), 4.5, 0]],
      nickel: [['E', 'DL', sx(5.2), 1, 1], ['T', 'DL', sx(3), 1, 1], ['N', 'DL', sx(-1), 1, 1], ['E', 'DL', sx(-5.5), 1, 1], ['M', 'LB', sx(1.5), 5, 0], ['W', 'LB', sx(-2.5), 5, 0], ['NB', 'DB', ...apex(s), 0]],
      stack: [['E', 'DL', sx(4), 1, 1], ['N', 'DL', 0, 1, 1], ['E', 'DL', sx(-4), 1, 1], ['S', 'LB', sx(4), 4.5, 0], ['M', 'LB', 0, 4.5, 0], ['W', 'LB', sx(-4), 4.5, 0], ['$', 'DB', ...apex(-s), 0]],
      tite: [['E', 'DL', sx(3.5), 1, 1], ['N', 'DL', 0, 1, 1], ['E', 'DL', sx(-3.5), 1, 1], ['S', 'LB', edgeX(s), 1, 0], ['M', 'LB', sx(2), 4.5, 0], ['B', 'LB', sx(-2), 4.5, 0], ['W', 'LB', edgeX(-s), 1, 1]]
    }[frk];
    const def = F.map(([label, kind, x, y, rush], i) => ({ id: 'd' + i, label, kind, x, y, rush: !!rush }));
    const r1s = roles['1s'] || { x: sx(15) }, r1w = roles['1w'] || { x: sx(-15) }, r2s = roles['2s'];
    const nick = def.some(d => d.label === 'NB');
    const C = {
      c3: [[r1s.x + s * 1, 7], [r1w.x - s * 1, 7], [sx(1), 13], nick ? [sx(9), 9] : (r2s ? [(r2s.x + sx(5)) / 2, 7] : [sx(8), 7])],
      c1: [[r1s.x - s * 0.8, 1.8], [r1w.x + s * 0.8, 1.8], [0, 13], r2s ? [r2s.x + s * 0.3, r2s.attached ? 4 : 5] : [sx(6), 6]],
      c2: [[r1s.x + s * 1.2, 5], [r1w.x - s * 1.2, 5], [sx(-11), 12], [sx(11), 12]],
      c4: [[r1s.x + s * 1, 8], [r1w.x - s * 1, 8], [sx(-8), 10], [sx(8), 10]]
    }[ck];
    const lab = ['C', 'C', 'FS', 'SS'], tag = ['CS', 'CW', 'FS', 'SS'];
    if (ck === 'c2') { /* FS weak half, SS strong half */ }
    C.forEach(([x, y], i) => def.push({ id: tag[i], label: lab[i], kind: 'DB', x: Math.max(-26, Math.min(26, x)), y, rush: false, tag: tag[i] }));
    return def;
  }

  /* Route library. o = outside direction for the player; s = strength. */
  function route(name, p, o, s) {
    const { x, y } = p;
    const back = p.kind === 'RB';
    switch (name) {
      case 'go': return [[x + o * 0.3, y + 3], [x + o * 0.8, 20]];
      case 'fade': return [[x + o * 0.8, y + 3], [x + o * 2.2, 20]];
      case 'seam': return [[x, y + 4], [x - o * 0.8, 20]];
      case 'hitch': return [[x, 5.5], [x - o * 0.6, 4.6, 9]];
      case 'stick': return [[x, 5.8], [x + o * 0.9, 5.2, 9]];
      case 'slant': return [[x, 1.2], [x - o * 3, 4], [x - o * 9, 8]];
      case 'flat': return back ? [[x + s * 2, y + 1], [s * 9, 0.5], [s * 14, 1.5]] : [[x + o * 1.5, 1.5], [x + o * 6, 2.5], [x + o * 8, 2.5]];
      case 'swing': return [[x + o * 2, y - 0.8], [x + o * 6, y - 0.3], [x + o * 10, y + 2.5]];
      case 'check': return [[x + o * 1.2, y + 0.5], [x + o * 1.3, y + 0.6, 0.9], [x + o * 4, 0], [x + o * 6, 1.5]];
      case 'corner': return [[x, 10], [x + o * 6, 16]];
      case 'post': return [[x, 10], [x - o * 6, 18]];
      case 'dig': return [[x, 12], [x - o * 11, 12.5]];
      case 'sail': return [[x, 8], [x + o * 7, 12], [x + o * 8.5, 11.5]];
      case 'meshUnder': return [[x - o * 2, 2], [x - o * 6, 4], [-o * 15, 4.5]];
      case 'meshOver': return [[x - o * 2, 2.5], [x - o * 6, 5.5], [-o * 15, 6]];
      case 'shallow': return [[x - o * 2, 1.5], [x - o * 5, 2.2], [-o * 14, 2.5]];
      case 'sit': return [[x, 6], [x * 0.15, 9.5], [x * 0.1, 9, 9]];
      case 'deepCross': return [[x, 4], [x - o * 3, 9], [-o * 15, 15]];
      case 'drive': return [[x - o * 1.5, 3], [x - o * 5, 5.5], [-o * 14, 6]];
      case 'block': return [[x, y - 1.2, 9]];
      case 'vcCurl': return [[x + o * 0.3, 3], [x, 14], [x - o * 0.8, 12.5, 9]];
      case 'vcIn': return [[x + o * 0.3, 3], [x, 15], [x - o * 8, 15]];
      case 'fake': return [[s * 0.8, y + 0.3], [s * 1.1, -1.8, 9]];
      case 'seamRead': return [[x, y + 4], [x - o * 0.5, 20]];
      case 'seamPost': return [[x, y + 4], [x, 10], [x - o * 6, 19]];
      case 'streakRead': return [[x + o * 0.5, 3], [x + o * 0.8, 16], [x + o * 1.8, 13.5, 9]];
      case 'drag': return [[x - o * 1.5, 3], [x - o * 5, 5], [-o * 14, 5]];
      case 'choicePost': return [[x, 7], [x - o * 4, 16]];
      case 'choiceGo': return [[x + o * 0.8, 3], [x + o * 1.5, 20]];
      case 'choiceOut': return [[x, 10], [x + o * 6, 10]];
      case 'switchSeam': return [[x - o * 3, 4], [x - o * 3.5, 20]];
      case 'switchIn': return [[x - o * 3, 4], [x - o * 3, 12], [x - o * 10, 12, 9]];
      case 'wheel': return [[x + o * 2, 2], [x + o * 6, 6], [x + o * 7, 20]];
      case 'wheelCurl': return [[x + o * 2, 2], [x + o * 6, 6], [x + o * 6.5, 12], [x + o * 5.5, 11, 9]];
      default: return [[x, y + 10]];
    }
  }

  function plan(cfg) {
    const { play: pk, form: fk, strength, front, cov } = cfg;
    const s = strength === 'left' ? -1 : 1;
    const P = PB.PLAYS[pk];
    const off = buildOffense(fk, s, cfg.tag);
    const roles = assignRoles(off, s);
    const def = buildDefense(front, cov, off, roles, s);
    const Q = off.find(p => p.key === 'Q');
    const res = { cfg, s, off, def, roles, P, Q, error: null, primary: null, ballCarrier: null, throwAt: 2.3 };
    for (const p of off) { p.path = []; p.block = null; p.route = null; }
    for (const d of def) { d.blocker = null; d.job = null; }
    const gun = Q.y <= -3;
    if (P.cat === 'run') planRun(res, gun); else planPass(res, gun);
    return res;
  }

  function nearestFree(list, pt, taken) {
    let best = null, bd = 1e9;
    for (const d of list) { if (taken.has(d)) continue; const dd = Math.hypot(d.x - pt.x, d.y - pt.y); if (dd < bd) { bd = dd; best = d; } }
    return best;
  }

  function planRun(r, gun) {
    const { off, def, s, P, Q, roles } = r;
    const p = s, pk = r.cfg.play, opt = P.option || null;
    const H = roles.b;
    if (!H) { r.error = 'This run needs a back in the backfield. Pick a formation with one, like Doubles, Trey or Flexbone.'; return; }
    const sch = opt ? { zoneRead: 'iz', powerRead: 'power', speedOption: 'oz', triple: 'iz', midline: 'iz' }[opt] : pk;
    const line = off.filter(o => o.ol || o.attached).sort((a, b) => b.x * p - a.x * p); /* playside first */
    const taken = new Set();
    const DL = def.filter(d => d.y < 2.5), LB = def.filter(d => d.y >= 2.5 && Math.abs(d.x) < 10 && d.kind !== 'DB'), box = def.filter(d => Math.abs(d.x) < 11 && d.y < 6.5);
    const blk = (o, d, type, path) => { o.block = { d, type }; d.blocker = o; taken.add(d); if (path) o.path = path; };
    /* ----- Option keys: left unblocked on purpose ----- */
    const keys = {};
    const onLine = def.filter(d => d.y < 3 && Math.abs(d.x) < 11);
    const emolOf = side => onLine.filter(d => d.x * side > 0).sort((a, b) => b.x * side - a.x * side)[0];
    if (opt === 'zoneRead') keys.read = emolOf(-p);
    if (opt === 'powerRead' || opt === 'speedOption') keys.read = emolOf(p);
    if (opt === 'midline') keys.read = DL.filter(d => d.x * p >= 1.2 && d.x * p <= 4.2).sort((a, b) => a.x * p - b.x * p)[0] || emolOf(p);
    if (opt === 'triple') {
      keys.read = DL.filter(d => d.x * p >= 3.4).sort((a, b) => a.x * p - b.x * p)[0] || emolOf(p);
      if (keys.read) keys.pitch = def.filter(d => d !== keys.read && d.y < 6.5 && d.x * p >= keys.read.x * p - 0.2 && Math.abs(d.x) < 14).sort((a, b) => a.x * p - b.x * p)[0];
    }
    if (opt === 'speedOption') { keys.pitch = keys.read; keys.read = null; }
    for (const [k, d] of Object.entries(keys)) if (d) { d.key = k; taken.add(d); }
    r.keys = keys;
    if (sch === 'iz' || sch === 'oz') {
      const reach = sch === 'iz' ? 2.2 : 3.2;
      for (const o of line) {
        const cands = DL.filter(d => !taken.has(d) && (d.x - o.x) * p >= -0.6 && (d.x - o.x) * p <= reach);
        cands.sort((a, b) => Math.abs(a.x - o.x) - Math.abs(b.x - o.x));
        if (cands[0]) { blk(o, cands[0], sch === 'oz' ? 'reach' : 'zone', [[o.x + p * 1, o.y - 0.2]]); continue; }
        const lb = LB.filter(d => !taken.has(d) && Math.abs(d.x - (o.x + p * 1.5)) < 5).sort((a, b) => Math.abs(a.x - o.x - p * 1.5) - Math.abs(b.x - o.x - p * 1.5))[0];
        if (lb) blk(o, lb, 'climb', [[o.x + p * 1.2, o.y + 0.3], [o.x + p * 1.5, 1.5]]);
        else o.path = [[o.x + p * 1.2, o.y - 0.3]];
      }
    } else {
      const C = off.find(o => o.key === 'C');
      const ps = line.filter(o => o !== C && o.x * p > 0).sort((a, b) => a.x * p - b.x * p); /* inside-out */
      const bs = line.filter(o => o !== C && o.x * p < 0).sort((a, b) => b.x * p - a.x * p); /* inside-out backside */
      const bsg = bs.find(o => o.key === 'LG' || o.key === 'RG'), bst = bs.find(o => o.key === 'LT' || o.key === 'RT');
      const cb = DL.filter(d => !taken.has(d) && d.x * p >= -2.6 && d.x * p <= 0.6).sort((a, b) => Math.abs(a.x) - Math.abs(b.x))[0];
      if (cb) blk(C, cb, 'back', [[C.x - p * 0.8, C.y - 0.2]]); else C.path = [[C.x - p * 0.8, C.y - 0.3]];
      const wrapGuard = opt === 'powerRead';
      const reserve = (pk === 'counter' || wrapGuard) ? LB.filter(d => !taken.has(d) && d.x * p > -1).sort((a, b) => Math.abs(a.x - p * 3) - Math.abs(b.x - p * 3))[0] : null;
      if (reserve) taken.add(reserve);
      for (const o of ps) {
        const d = DL.filter(d => !taken.has(d) && (d.x - o.x) * p >= -2.3 && (d.x - o.x) * p <= 0.6).sort((a, b) => Math.abs(a.x - o.x) - Math.abs(b.x - o.x))[0];
        if (d) { blk(o, d, 'down', [[o.x - p * 0.8, o.y + 0.2]]); continue; }
        const lb = LB.filter(d => !taken.has(d) && d.x * p > -3).sort((a, b) => Math.abs(a.x - o.x) - Math.abs(b.x - o.x))[0];
        if (lb) blk(o, lb, 'climb', [[o.x - p * 0.5, o.y + 0.5], [o.x - p * 1, 2]]); else o.path = [[o.x - p * 0.8, o.y + 0.2]];
      }
      if (wrapGuard) {
        if (bsg && reserve) { taken.delete(reserve); blk(bsg, reserve, 'wrap', [[bsg.x - p * 0.3, -3], [p * 2.5, -3.1], [p * 3.5, -1], [p * 3.6, 1.5]]); }
      } else {
        const emol = box.filter(d => !taken.has(d) && d.x * p > 0).sort((a, b) => (a.y < 3 ? 0 : 1) - (b.y < 3 ? 0 : 1) || b.x * p - a.x * p)[0];
        if (bsg && emol) blk(bsg, emol, 'kick', [[bsg.x - p * 0.3, -3], [p * 2.5, -3.1], [emol.x - p * 1.8, -1.4]]);
      }
      if (pk === 'counter' && bst) {
        const pslb = reserve || LB.filter(d => !taken.has(d)).sort((a, b) => Math.abs(a.x - p * 4) - Math.abs(b.x - p * 4))[0];
        if (pslb) { taken.delete(pslb); blk(bst, pslb, 'wrap', [[bst.x - p * 0.3, -3.4], [p * 2.5, -3.5], [p * 4, -1], [p * 4.2, 1.5]]); }
      } else if (bst) {
        const h = DL.filter(d => !taken.has(d) && (d.x - bst.x) * p <= 1.5 && (d.x - bst.x) * p >= -3).sort((a, b) => Math.abs(a.x - bst.x) - Math.abs(b.x - bst.x))[0];
        if (h) blk(bst, h, 'hinge', [[bst.x + p * 0.5, bst.y - 0.8]]); else bst.path = [[bst.x + p * 0.5, bst.y - 0.8]];
      }
      for (const o of bs) if (o !== bsg && o !== bst && !o.block) {
        const h = DL.filter(d => !taken.has(d) && Math.abs(d.x - o.x) < 2.5)[0];
        if (h) blk(o, h, 'hinge', [[o.x + p * 0.5, o.y - 0.8]]); else o.path = [[o.x + p * 0.5, o.y - 0.8]];
      }
    }
    /* ----- Option ball handlers ----- */
    let pitchMan = null;
    if (opt === 'speedOption') pitchMan = H;
    if (opt === 'triple') pitchMan = roles['2w'] || null;
    if (pitchMan && pitchMan !== H) pitchMan.attached = false;
    /* Receivers stalk; the playside slot arcs to the alley in the triple */
    const DBs = def.filter(d => d.kind === 'DB');
    for (const o of off.filter(o => !o.ol && !o.attached && o !== H && o !== pitchMan && o.key !== 'Q')) {
      const d = DBs.filter(d => !taken.has(d) && Math.abs(d.x - o.x) < 9).sort((a, b) => dist(a, o) - dist(b, o))[0];
      if (d) blk(o, d, o.y < -1.5 && Math.abs(o.x) < 8 ? 'arc' : 'stalk', [[o.x + p * (Math.abs(o.x) < 8 ? 1.5 : 0), o.y + 2.5]]); else o.path = [[o.x, o.y + 4]];
    }
    const gy = Q.y, outcome = r.cfg.outcome;
    Q.spd = opt ? 6 : null;
    if (!opt) {
      r.ballCarrier = H;
      const meshPt = gun ? [Q.x + p * 0.8, Q.y + 0.25] : [p * 1.4, -4.2];
      const jab = pk === 'counter' ? [[H.x - p * 1.2, H.y + 0.1]] : [];
      const after = {
        iz: [[p * 1.1, -1.6], [p * 1.2, 0.8], [p * 0.7, 4.5], [p * 0.4, 18]],
        oz: [[p * 3.5, -2.6], [p * 6.4, -0.6], [p * 7.4, 3], [p * 8, 18]],
        power: [[p * 2.2, -2.6], [p * 4.4, -0.2], [p * 4.6, 4], [p * 4.2, 18]],
        counter: [[p * 2.2, -2.6], [p * 4.2, -0.2], [p * 4.4, 4], [p * 4, 18]]
      }[pk];
      H.path = [...jab, meshPt, ...after];
      H.route = 'carry';
      Q.path = gun ? [[Q.x, Q.y + 0.1, 0.5], [Q.x - p * 3, Q.y - 0.8]] : [[p * 1, -3.2, 0.4], [-p * 2.5, -5.5]];
      r.ballPlan = [{ t: 0, who: Q }, { t: 0.55 + (pk === 'counter' ? 0.25 : 0), who: H }];
    } else {
      r.option = opt;
      const ride = gun ? [Q.x + p * 0.6, gy + 0.3, 0.35] : [p * 1.2, -2.6, 0.35];
      if (opt === 'zoneRead') {
        H.path = [[Q.x + p * 0.8, gy + 0.25], [p * 1.1, -1.6], [p * 1.2, 0.8], [p * 0.7, 4.5], [p * 0.4, 18]];
        Q.path = [ride, [-p * 3, gy + 0.8], [-p * 6, -1], [-p * 6.5, 3], [-p * 6.5, 18]];
      } else if (opt === 'powerRead') {
        H.path = [[Q.x + p * 1.2, gy - 0.4], [p * 5, gy + 0.3], [p * 9, -3], [p * 11, 1], [p * 11.5, 18]];
        Q.path = [ride, [p * 2, -2.6], [p * 3.5, -0.3], [p * 3.6, 4], [p * 3.2, 18]];
      } else if (opt === 'midline') {
        H.path = gun ? [[Q.x + p * 0.6, gy + 0.6], [p * 0.8, -0.5], [p * 0.7, 4], [p * 0.5, 18]] : [[p * 0.6, -3.2], [p * 0.8, -0.5], [p * 0.7, 4], [p * 0.5, 18]];
        Q.path = [gun ? ride : [p * 0.4, -2.4, 0.35], [p * 2.2, -1.4], [p * 2.8, 1.5], [p * 2.8, 18]];
      } else if (opt === 'speedOption') {
        H.path = [[H.x + p * 2, H.y - 0.6], [p * 5, H.y - 0.5], [p * 9, -3], [p * 11.5, 0.5], [p * 12, 18]];
        Q.path = gun ? [[Q.x + p * 2.5, -4.2], [p * 5.5, -2.5], [p * 6.5, 0.5], [p * 6.8, 18]] : [[p * 2, -2.6], [p * 5, -1.5], [p * 6, 1.5], [p * 6.5, 18]];
      } else if (opt === 'triple') {
        H.path = gun ? [[Q.x + p * 1.3, gy + 0.5], [p * 3, -1.2], [p * 3.2, 4], [p * 3, 18]] : [[p * 1.5, -3.2], [p * 3, -1.2], [p * 3.2, 4], [p * 3, 18]];
        Q.path = [ride, [p * 4.5, gun ? gy + 1.8 : -2.2], [p * 6.5, -1.2], [p * 7, 2], [p * 7.2, 18]];
        if (pitchMan) {
          const m = [[-p * 2.5, -4.4]];
          pitchMan.path = [...m, [p * 2, -4.6], [p * 6.5, -4], [p * 10, -1.5], [p * 11, 2], [p * 11.5, 18]];
          pitchMan.motionN = 1; pitchMan.kind = 'RB';
        }
      }
      H.route = 'carry'; if (pitchMan) pitchMan.route = 'carry';
      r.pitchMan = pitchMan; r.diveBack = opt === 'speedOption' ? null : H;
      const canPitch = !!pitchMan && (opt === 'triple' || opt === 'speedOption');
      const opts = Object.keys(P.outcomes).filter(k => k !== 'pitch' || canPitch);
      const oc = opts.includes(outcome) ? outcome : opts[0];
      r.outcome = oc; r.outcomes = opts;
      const dive = opt === 'speedOption' ? null : H;
      if (oc === 'give') { r.ballCarrier = H; r.ballPlan = [{ t: 0, who: Q }, { t: 0.55, who: H }]; }
      else if (oc === 'keep') { r.ballCarrier = Q; r.ballPlan = [{ t: 0, who: Q }]; }
      else { r.ballCarrier = pitchMan; r.ballPlan = [{ t: 0, who: Q }, { t: opt === 'triple' ? 1.2 : 1.25, who: pitchMan, flight: 0.35 }]; }
      /* What each key does to produce this outcome */
      const k1 = keys.read, k2 = keys.pitch;
      if (opt === 'speedOption') { if (k2) k2.act = oc === 'keep' ? pitchMan : Q; }
      else if (opt === 'triple') {
        if (k1) k1.act = oc === 'give' ? Q : dive;
        if (k2) k2.act = oc === 'pitch' ? Q : pitchMan || Q;
      } else if (k1) k1.act = oc === 'give' ? Q : H;
    }
    for (const d of def) d.job = d.blocker ? 'engage' : d.act ? 'key' : 'pursue';
  }

  function planPass(r, gun) {
    const { off, def, s, P, Q, roles } = r;
    const has = k => !!roles[k];
    const spec = P.routes(has, r.cfg.cov);
    for (const [role, rn] of Object.entries(spec)) {
      const pl = role.startsWith('@') ? (off.find(o => o.key === role.slice(1)) || roles['2s']) : roles[role];
      if (!pl) continue;
      pl.route = rn;
    }
    for (const pl of off) {
      if (pl.ol || pl.key === 'Q') continue;
      if (!pl.route) pl.route = pl.kind === 'RB' ? 'check' : pl.attached && !roles[pl.role] ? 'block' : 'go';
      const o = pl.kind === 'RB' ? (Math.abs(pl.x) > 0.3 ? sign(pl.x) : s) : sign(pl.x);
      pl.path = route(pl.route, pl, o, s);
    }
    if (P.fake) Q.path = [[Q.x + s * 0.3, Q.y + 0.1, 0.45], [Q.x, Q.y - 1.2, 9]];
    else if (P.boot) Q.path = gun ? [[Q.x - s * 0.8, Q.y + 0.2, 0.3], [s * 4, Q.y - 1], [s * 8, Q.y - 0.5], [s * 9, Q.y, 9]] : [[-s * 1, -3.4, 0.3], [s * 2, -6], [s * 7, -6.5], [s * 9, -6, 9]];
    else Q.path = gun ? [[Q.x, Q.y - 1.6], [Q.x, Q.y - 1.3, 9]] : [[0, -4], [0, -6.6], [0, -6.3, 9]];
    r.throwAt = { stick: 1.6, slantflat: 1.5, smash: 1.8, mesh: 2.2, ystick: 1.6, go: 2.0, sail: 2.7, vchoice: 2.5 }[r.cfg.play] || 2.4;
    /* Protection: big on big */
    const rushers = def.filter(d => d.rush);
    const blockers = off.filter(o => o.ol || o.route === 'block');
    const free = new Set(blockers);
    for (const d of [...rushers].sort((a, b) => dist(a, Q) - dist(b, Q))) {
      let best = null, bd = 1e9;
      for (const o of free) { const dd = Math.abs(o.x - d.x); if (dd < bd) { bd = dd; best = o; } }
      if (best && bd < 5) { free.delete(best); best.block = { d, type: 'pro' }; d.blocker = best; }
    }
    for (const o of blockers) if (!o.path.length) o.path = [[o.x * 1.05, -2.3]];
    const back = off.find(o => o.kind === 'RB' && o.route === 'check');
    const loose = rushers.find(d => !d.blocker);
    if (back && loose) { back.block = { d: loose, type: 'pro' }; loose.blocker = back; back.route = 'block'; back.path = [[back.x + sign(loose.x - back.x) * 1.5, back.y + 0.8]]; }
    /* Coverage */
    const cov = r.cfg.cov, sx = v => v * s;
    const byTag = t => def.find(d => d.tag === t);
    const notRush = def.filter(d => !d.rush);
    const deep = new Set();
    const setZone = (d, x, y, job) => { if (!d) return; d.job = job || 'zone'; d.goal = { x, y }; deep.add(d); };
    if (cov === 'c1') {
      const order = ['1s', '1w', '2s', '2w', '3s', '3w', 'b'].map(k => roles[k]).filter(x => x && x.route !== 'block');
      const fs = byTag('FS'); setZone(fs, 0, 18, 'deep');
      const pairs = [[byTag('CS'), roles['1s']], [byTag('CW'), roles['1w']], [byTag('SS'), roles['2s']]];
      const used = new Set();
      for (const [d, rc] of pairs) if (d && rc && rc.route !== 'block') { d.job = 'man'; d.man = rc; used.add(rc); deep.add(d); }
      const rest = notRush.filter(d => !deep.has(d));
      for (const rc of order) {
        if (used.has(rc)) continue;
        const d = nearestFree(rest, rc, deep); if (!d) break;
        d.job = 'man'; d.man = rc; used.add(rc); deep.add(d);
      }
      for (const d of notRush) if (!deep.has(d)) { d.job = 'zone'; d.goal = { x: 0, y: 7 }; }
    } else {
      const Z = {
        c3: { deep: [['CS', sx(17), 16], ['CW', sx(-17), 16], ['FS', 0, 17]], under: [[sx(13), 6], [sx(-13), 6], [sx(5), 7], [sx(-5), 7], [0, 9]] },
        c2: { deep: [['SS', sx(12), 18], ['FS', sx(-12), 18], ['CS', sx(16), 4, 'zone'], ['CW', sx(-16), 4, 'zone']], under: [[sx(9), 7], [sx(-9), 7], [0, 8], [sx(4), 7], [sx(-4), 7]] },
        c4: { deep: [['CS', sx(17), 17], ['CW', sx(-17), 17], ['SS', sx(7), 15], ['FS', sx(-7), 15]], under: [[sx(12), 6], [sx(-12), 6], [0, 7], [sx(5), 7], [sx(-5), 7]] }
      }[cov];
      for (const [t, x, y, j] of Z.deep) setZone(byTag(t), x, y, j || 'deep');
      const pool = notRush.filter(d => !deep.has(d));
      for (const [x, y] of Z.under) { const d = nearestFree(pool, { x, y }, deep); if (d) setZone(d, x, y, 'zone'); }
      for (const d of notRush) if (!d.job) { d.job = 'zone'; d.goal = { x: 0, y: 10 }; }
    }
    for (const d of rushers) d.job = 'rush';
    /* Primary read */
    const rd = P.reads[cov];
    let pr = null;
    for (const k of rd.r.split('|')) {
      const c = roles[k] && roles[k].route !== 'block' ? roles[k] : off.find(o => o.route === k);
      if (c) { pr = c; break; }
    }
    r.primary = pr;
    r.readText = rd.t;
  }

  /* ---------- Simulation ---------- */
  function Sim(planObj) {
    this.plan = planObj; this.reset();
  }
  Sim.prototype.reset = function () {
    const r = this.plan; this.done = false;
    this.ents = [];
    let pre = 0;
    for (const o of r.off) {
      const pts = (o.path || []).map(p => ({ x: p[0], y: p[1], w: p[2] || 0 }));
      if (o.motionN) { let L = 0, px = o.x, py = o.y; for (let i = 0; i < o.motionN; i++) { L += Math.hypot(pts[i].x - px, pts[i].y - py); px = pts[i].x; py = pts[i].y; } pre = Math.max(pre, L / 6.6 + 0.05); }
      this.ents.push({ ref: o, side: 'o', x: o.x, y: o.y, i: 0, wait: 0, engaged: false, pts });
    }
    for (const d of r.def) this.ents.push({ ref: d, side: 'd', x: d.x, y: d.y, engaged: false, home: { x: d.x, y: d.y } });
    this.t = -pre;
    this.map = new Map(this.ents.map(e => [e.ref, e]));
    this.ball = { x: 0, y: 0.55, flight: null };
  };
  const spd = ref => ref.spd || SPEED[ref.kind] || 5;
  function moveTo(e, tx, ty, v, dt) {
    const dx = tx - e.x, dy = ty - e.y, d = Math.hypot(dx, dy);
    if (d < 1e-3) return true;
    const st = v * dt;
    if (st >= d) { e.x = tx; e.y = ty; return true; }
    e.x += dx / d * st; e.y += dy / d * st; return false;
  }
  /* Who has the ball at time t, and where it is */
  Sim.prototype.holder = function (t) {
    const plan = this.plan.ballPlan;
    if (!plan) return null;
    let cur = plan[0];
    for (const ev of plan) if (t >= ev.t) cur = ev;
    return this.map.get(cur.who);
  };
  Sim.prototype.step = function (dt) {
    const r = this.plan; this.t += dt; const t = this.t;
    const run = r.P.cat === 'run';
    if (t < 0) { /* pre-snap motion only */
      for (const e of this.ents) if (e.side === 'o' && e.ref.motionN && e.i < e.ref.motionN) { const p = e.pts[e.i]; if (moveTo(e, p.x, p.y, 6.6, dt)) e.i++; }
      return;
    }
    const bc = run ? this.holder(t) : null;
    /* offense */
    for (const e of this.ents) {
      if (e.side !== 'o') continue;
      const o = e.ref, v = spd(o);
      const tgt = o.block ? this.map.get(o.block.d) : null;
      if (e.engaged && tgt) { /* stay on the block */
        const dx = e.x - tgt.x, dy = e.y - tgt.y, d = Math.hypot(dx, dy) || 1;
        e.x = tgt.x + dx / d * 1.7; e.y = tgt.y + dy / d * 1.7; continue;
      }
      if (e.wait > 0) { e.wait -= dt; continue; }
      if (e.i < e.pts.length) {
        const p = e.pts[e.i];
        if (tgt && dist(e, tgt) < 1.8) { e.engaged = true; tgt.engaged = true; continue; }
        if (moveTo(e, p.x, p.y, v, dt)) { e.i++; if (p.w) e.wait = p.w; }
      } else if (tgt) {
        if (dist(e, tgt) < 1.8) { e.engaged = true; tgt.engaged = true; }
        else moveTo(e, tgt.x, tgt.y, v, dt);
      } else if (bc === e) {
        moveTo(e, e.x, e.y + 5, v, dt);
      }
    }
    /* defense */
    const Qe = this.map.get(r.Q);
    for (const e of this.ents) {
      if (e.side !== 'd') continue;
      const d = e.ref, v = spd(d);
      const blocker = d.blocker ? this.map.get(d.blocker) : null;
      if (e.engaged) {
        const goal = run && bc ? bc : Qe;
        moveTo(e, goal.x, goal.y, v * 0.12, dt); continue;
      }
      if (run) {
        if (d.act) { /* option key: plays the man the read says he plays */
          const tg = this.map.get(d.act);
          if (t > 0.15 && tg && dist(e, tg) > 1.2) moveTo(e, tg.x, tg.y + 0.6, v * 0.8, dt);
          continue;
        }
        const delay = d.kind === 'DL' ? 0 : d.kind === 'LB' ? 0.3 : 0.5;
        if (t < delay) { moveTo(e, e.x, e.y + 1, 2, dt); continue; }
        if (blocker && dist(e, blocker) < 1.8) { e.engaged = true; this.map.get(d.blocker).engaged = true; continue; }
        if (bc) { const lead = { x: bc.x, y: bc.y + 1.5 }; if (dist(e, bc) > 0.9) moveTo(e, lead.x, lead.y, v * 0.85, dt); }
        continue;
      }
      if (d.job === 'rush') {
        if (blocker && dist(e, blocker) < 1.8) { e.engaged = true; blocker.engaged = true; continue; }
        moveTo(e, Qe.x, Qe.y, v, dt);
      } else if (d.job === 'man' && d.man) {
        const m = this.map.get(d.man); const lag = d.kind === 'DB' ? 0.95 : 0.82;
        moveTo(e, m.x, m.y + 0.8, spd(d.man) * lag, dt);
      } else if (d.goal) {
        let gx = d.goal.x, gy = d.goal.y;
        if (d.job === 'zone' && t > 1.1) {
          let near = null, nd = 7;
          for (const o of this.ents) if (o.side === 'o' && !o.ref.ol && o.ref.key !== 'Q' && o.ref.route && o.ref.route !== 'block') { const dd = Math.hypot(o.x - gx, o.y - gy); if (dd < nd) { nd = dd; near = o; } }
          if (near) { gx = (gx + near.x) / 2; gy = (gy + near.y) / 2 + 0.8; }
        }
        moveTo(e, gx, gy, v * (d.job === 'deep' ? 0.85 : 0.9), dt);
      }
    }
    /* ball */
    const b = this.ball;
    if (run && r.ballPlan) {
      let cur = r.ballPlan[0], prev = null;
      for (const ev of r.ballPlan) if (t >= ev.t) { prev = cur; cur = ev; }
      const h = this.map.get(cur.who);
      if (cur.flight && t < cur.t + cur.flight) {
        if (!b.flight || b.flight.ev !== cur) b.flight = { ev: cur, x0: b.x, y0: b.y };
        const k = (t - cur.t) / cur.flight;
        b.x = b.flight.x0 + (h.x + 1.3 - b.flight.x0) * k; b.y = b.flight.y0 + (h.y + 0.3 - b.flight.y0) * k;
      } else { b.x = h.x + 1.3; b.y = h.y + 0.3; }
    } else if (!run) {
      const pr = r.primary ? this.map.get(r.primary) : null;
      if (!pr || t < r.throwAt) { b.x = Qe.x + 1.3; b.y = Qe.y + 0.3; }
      else {
        if (!b.flight) b.flight = { t0: t, x0: b.x, y0: b.y };
        const k = Math.min(1, (t - b.flight.t0) / 0.6);
        b.x = b.flight.x0 + (pr.x - b.flight.x0) * k; b.y = b.flight.y0 + (pr.y + 0.3 - b.flight.y0) * k;
      }
    }
    if (t > 3.4) this.done = true;
  };

  /* ---------- SVG ---------- */
  const esc = v => String(v).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
  const VB = { x: -27, y: -21, w: 54, h: 31 };
  function fieldSVG() {
    let g = `<rect x="${VB.x}" y="${VB.y}" width="${VB.w}" height="${VB.h}" fill="#2f6b3c"/>`;
    for (let yd = -10; yd <= 20; yd += 5) {
      if (((yd + 10) / 5) % 2 === 0) g += `<rect x="${VB.x}" y="${-yd - 5}" width="${VB.w}" height="5" fill="#2c6538"/>`;
      g += `<line x1="${VB.x}" x2="${-VB.x}" y1="${-yd}" y2="${-yd}" stroke="#fff" stroke-opacity=".28" stroke-width=".14"/>`;
    }
    for (let yd = -10; yd <= 20; yd++) for (const hx of [-8.9, 8.9]) g += `<line x1="${hx - 0.5}" x2="${hx + 0.5}" y1="${-yd}" y2="${-yd}" stroke="#fff" stroke-opacity=".35" stroke-width=".12"/>`;
    g += `<line x1="${VB.x}" x2="${-VB.x}" y1="0" y2="0" stroke="#dfe9ff" stroke-opacity=".7" stroke-width=".22" stroke-dasharray=".8 .5"/>`;
    return g;
  }
  function pathD(start, pts) { return 'M' + [[start.x, start.y], ...pts].map(p => `${p[0].toFixed(2)} ${(-p[1]).toFixed(2)}`).join(' L'); }
  function arrowHead(a, b, col, w) {
    const dx = b[0] - a[0], dy = b[1] - a[1], d = Math.hypot(dx, dy) || 1, ux = dx / d, uy = dy / d;
    const L = 0.9, W = 0.5, tip = [b[0], -b[1]], bx = b[0] - ux * L, by = -(b[1] - uy * L);
    return `<path d="M${tip[0].toFixed(2)} ${tip[1].toFixed(2)} L${(bx - uy * W).toFixed(2)} ${(by - ux * W).toFixed(2)} L${(bx + uy * W).toFixed(2)} ${(by + ux * W).toFixed(2)} Z" fill="${col}"/>`;
  }
  function tBar(a, b, col, w) {
    const dx = b[0] - a[0], dy = b[1] - a[1], d = Math.hypot(dx, dy) || 1, ux = dx / d, uy = dy / d, W = 0.7;
    return `<line x1="${(b[0] - uy * W).toFixed(2)}" y1="${(-(b[1] + ux * W)).toFixed(2)}" x2="${(b[0] + uy * W).toFixed(2)}" y2="${(-(b[1] - ux * W)).toFixed(2)}" stroke="${col}" stroke-width="${w * 1.3}" stroke-linecap="round"/>`;
  }
  function assignmentsSVG(r, opa) {
    let g = '';
    const HL = '#ffd23f';
    for (const o of r.off) {
      const col = r.primary === o ? HL : '#ffffff', w = r.primary === o ? 0.42 : 0.26;
      if (o.block) {
        const d = o.block.d;
        const pts = (o.path || []).map(p => [p[0], p[1]]);
        const dx = d.x - (pts.length ? pts[pts.length - 1][0] : o.x), dy = d.y - (pts.length ? pts[pts.length - 1][1] : o.y), L = Math.hypot(dx, dy) || 1;
        const end = [d.x - dx / L * 0.9, d.y - dy / L * 0.9];
        const all = [...pts, end];
        g += `<path d="${pathD(o, all)}" fill="none" stroke="#fff" stroke-opacity="${opa}" stroke-width=".24" stroke-linejoin="round"/>`;
        g += `<g opacity="${opa}">${tBar(all.length > 1 ? all[all.length - 2] : [o.x, o.y], end, '#fff', 0.24)}</g>`;
      } else if (o.path && o.path.length && o.route !== 'block' && (o.key !== 'Q' || r.option || r.P.boot)) {
        let pts = o.path.map(p => [p[0], p[1]]), st = o;
        if (o.motionN) { const m = pts.slice(0, o.motionN); g += `<path d="${pathD(o, m)}" fill="none" stroke="#fff" stroke-opacity="${opa}" stroke-width=".24" stroke-dasharray=".7 .45"/>`; st = { x: m[m.length - 1][0], y: m[m.length - 1][1] }; pts = pts.slice(o.motionN); }
        const carrier = r.ballCarrier === o && r.option;
        g += `<path d="${pathD(st, pts)}" fill="none" stroke="${carrier ? HL : col}" stroke-opacity="${opa}" stroke-width="${carrier ? 0.42 : w}" stroke-linejoin="round"/>`;
        const a = pts.length > 1 ? pts[pts.length - 2] : [st.x, st.y];
        g += `<g opacity="${opa}">${arrowHead(a, pts[pts.length - 1], r.ballCarrier === o && r.option ? HL : col, w)}</g>`;
      }
    }
    return g;
  }
  function chip(o, label, x, y) {
    const fs = label.length > 2 ? 0.75 : label.length > 1 ? 0.95 : 1.15;
    const st = PB.engine.style, fill = st.fill, line = st.line, txt = st.ink;
    const shape = o.key === 'C' ? `<rect x="-1.05" y="-1.05" width="2.1" height="2.1" rx=".2" fill="${fill}" stroke="${line}" stroke-width=".16"/>` : `<circle r="1.1" fill="${fill}" stroke="${line}" stroke-width=".16"/>`;
    return `<g transform="translate(${x.toFixed(2)} ${(-y).toFixed(2)})">${shape}${o.ol ? '' : `<text y=".42" text-anchor="middle" font-size="${fs}" font-weight="700" font-family="Arial, Helvetica, sans-serif" fill="${txt}">${esc(label)}</text>`}</g>`;
  }
  function defChip(d, x, y) {
    const fs = d.label.length > 1 ? 1.15 : 1.5;
    return `<g transform="translate(${x.toFixed(2)} ${(-y).toFixed(2)})">${d.key ? '<circle r="1.35" fill="none" stroke="#ffd23f" stroke-width=".25" stroke-dasharray=".5 .3"/>' : ''}<text y=".5" text-anchor="middle" font-size="${fs}" font-weight="800" font-family="Arial, Helvetica, sans-serif" fill="#ffe9a8" stroke="#183a22" stroke-width=".35" paint-order="stroke">${esc(d.label)}</text></g>`;
  }
  function staticSVG(r, lab, opts = {}) {
    const showDef = opts.defense !== false;
    let s = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${VB.x} ${VB.y} ${VB.w} ${VB.h}" ${opts.size ? `width="${opts.size[0]}" height="${opts.size[1]}"` : ''} role="img" aria-label="${esc(opts.aria || 'Play diagram')}">`;
    s += fieldSVG();
    if (opts.motion) s += opts.motion;
    if (!opts.noAssign) s += assignmentsSVG(r, 1);
    if (showDef) for (const d of r.def) s += defChip(d, d.x, d.y);
    for (const o of r.off) s += chip(o, lab(o.key), o.x, o.y);
    s += `<ellipse cx="0" cy="-0.55" rx=".55" ry=".35" fill="#8a4b22" stroke="#fff" stroke-width=".08"/>`;
    return s + '</svg>';
  }

  PB.engine = { style: { fill: '#ffffff', line: '#14301c', ink: '#14301c' }, plan, Sim, staticSVG, fieldSVG, assignmentsSVG, chip, defChip, VB, esc, buildOffense, assignRoles };
})();
