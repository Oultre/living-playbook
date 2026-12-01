/* Living Playbook: football data. Coordinates are yards.
   x: across the field, + is the offense's right. y: from the line of scrimmage, + is downfield.
   Every formation is written with strength RIGHT; the engine mirrors it for LEFT. */
window.PB = window.PB || {};
var PB = window.PB;

PB.POSITIONS = [
  ['Q', 'Quarterback'], ['H', 'Running back'], ['F', 'Fullback'], ['T', 'Tailback'],
  ['X', 'Split end (on the line, weak side)'], ['Z', 'Flanker (off the line, strong side)'],
  ['Y', 'Tight end / inside receiver'], ['S', 'Slot'], ['W', 'Second slot'], ['U', 'Second tight end']
];
PB.LINE = [['LT', -4, -1], ['LG', -2, -1], ['C', 0, -0.8], ['RG', 2, -1], ['RT', 4, -1]];

PB.FORMATIONS = {
  doubles: { name: 'Doubles', note: 'Gun 2x2, 10 personnel', p: { X: [-20, -1], S: [-10, -1.7], Y: [10, -1.7], Z: [20, -1], Q: [0, -5], H: [-2, -5] } },
  trey: { name: 'Trey', note: 'Gun 3x1 with an attached tight end', p: { X: [-20, -1], Y: [6, -1], S: [12, -1.7], Z: [19, -1.7], Q: [0, -5], H: [-2, -5] } },
  trips: { name: 'Trips Open', note: 'Gun 3x1, no tight end', p: { X: [-20, -1], Y: [8, -1.7], S: [13, -1.7], Z: [20, -1], Q: [0, -5], H: [-2, -5] } },
  bunch: { name: 'Bunch', note: 'Gun 3x1, receivers stacked tight', p: { X: [-20, -1], Z: [9, -1], Y: [7.5, -2.7], S: [10.5, -2.7], Q: [0, -5], H: [-2, -5] } },
  empty: { name: 'Empty', note: 'Five wide, back flexed out', p: { X: [-20, -1], S: [-11, -1.7], H: [-6, -1.7], Y: [8, -1.7], Z: [20, -1], Q: [0, -5] } },
  pistol: { name: 'Pistol', note: 'QB at 4 yards, back directly behind', p: { X: [-20, -1], S: [-10, -1.7], Y: [6, -1], Z: [18, -1.7], Q: [0, -4], H: [0, -7] } },
  singleback: { name: 'Singleback', note: 'Under center, 11 personnel', p: { X: [-19, -1], S: [-10, -1.7], Y: [6, -1], Z: [17, -1.7], Q: [0, -1.6], H: [0, -7] } },
  ace: { name: 'Ace', note: 'Under center, 12 personnel', p: { X: [-17, -1.7], U: [-6, -1], Y: [6, -1], Z: [17, -1.7], Q: [0, -1.6], H: [0, -7] } },
  wide: { name: 'Doubles Wide', note: 'Gun 2x2 with ultra-wide splits: receivers near the sideline, slots outside the numbers', p: { X: [-24, -1], S: [-18.5, -1.7], Y: [18.5, -1.7], Z: [24, -1], Q: [0, -5], H: [-2, -5] } },
  flexbone: { name: 'Flexbone', note: 'Under center, fullback at 5 yards, two slotbacks just off the tackles', p: { X: [-17, -1], W: [-6, -1.9], S: [6, -1.9], Z: [17, -1], Q: [0, -1.6], F: [0, -5.5] } }
};

/* Formation tags: small changes to a formation's alignment, written strength right.
   Each takes a copy of the formation's positions (key -> [x, y]) and returns it changed, or null if the tag does not fit. */
(function () {
  const isBack = ([x, y]) => Math.abs(x) < 4 && y < -3;
  const recv = p => Object.entries(p).filter(([k, v]) => k !== 'Q' && !isBack(v));
  const attached = ([x, y]) => y > -1.35 && Math.abs(x) < 8;
  const strong = p => recv(p).filter(([, v]) => v[0] > 0).sort((a, b) => b[1][0] - a[1][0]);
  const loose = p => strong(p).filter(([, v]) => !attached(v));
  const te = p => strong(p).find(([, v]) => attached(v));
  PB.TAGS = {
    nasty: { name: 'Nasty', note: 'The outside receiver to the strength cuts his split to a few yards outside the next man in. Good for crack blocks and run support.',
      apply(p) { const l = loose(p), o = l[0]; if (!o || o[1][0] < 12) return null; const inner = l[1] ? l[1][1][0] : (te(p) ? te(p)[1][0] : 4); const x = Math.max(inner + 3.5, 9.5); if (x >= o[1][0] - 1) return null; p[o[0]] = [x, o[1][1]]; return p; } },
    tight: { name: 'Tight', note: 'Every receiver cuts his split about in half. Condensed sets for crack blocks, rubs, and room to break outside.',
      apply(p) { let moved = false; for (const [k, [x, y]] of recv(p)) if (Math.abs(x) > 11) { p[k] = [Math.sign(x) * (9 + (Math.abs(x) - 9) * 0.5), y]; moved = true; } return moved ? p : null; } },
    max: { name: 'Max', note: 'Every receiver widens his split toward the sideline. Spreads the defense and opens the box.',
      apply(p) { let moved = false; for (const [k, [x, y]] of recv(p)) if (Math.abs(x) > 8 && !attached([x, y]) && Math.abs(x) < 22) { p[k] = [Math.sign(x) * Math.min(25, 8 + (Math.abs(x) - 8) * 1.3), y]; moved = true; } return moved ? p : null; } },
    flex: { name: 'Flex', note: 'The attached tight end to the strength flexes out a few yards and steps off the ball, like a big slot.',
      apply(p) { const t = te(p); if (!t) return null; const l = loose(p), inner = l.length ? l[l.length - 1][1][0] : 20; p[t[0]] = [Math.max(t[1][0] + 2.5, Math.min(10, inner - 3.5)), -1.7]; return p; } },
    wing: { name: 'Wing', note: 'The inside receiver to the strength moves into a wing, a yard outside and a yard behind the end of the line. Extra blocker at the point of attack.',
      apply(p) { const l = loose(p); if (l.length < 1) return null; const w = l[l.length - 1]; if (l.length === 1 && !te(p)) return null; const edge = te(p) ? te(p)[1][0] : 4; p[w[0]] = [edge + 1.4, -2.4]; return p; } },
    stack: { name: 'Stack', note: 'The two outside receivers to the strength line up one behind the other. Hard to press and gives a free release to the back man.',
      apply(p) { const l = loose(p); if (l.length < 2) return null; const [o, i] = l; p[i[0]] = [o[1][0] - 0.6, -3.2]; return p; } }
  };
  PB.TAG_ORDER = ['nasty', 'tight', 'max', 'flex', 'wing', 'stack'];
  PB.tagged = (fk, tag) => {
    const f = PB.FORMATIONS[fk]; if (!f) return null; const p = JSON.parse(JSON.stringify(f.p)); if (!tag) return p;
    const t = PB.TAGS[tag]; const q = t ? t.apply(p) : null; if (!q) return null;
    /* A tag fits only if it moves someone at least a yard and leaves nobody on top of anybody else. */
    if (!Object.keys(q).some(k => Math.hypot(q[k][0] - f.p[k][0], q[k][1] - f.p[k][1]) >= 1)) return null;
    const pts = Object.values(q).concat(PB.LINE.map(([, x, y]) => [x, y]));
    for (let i = 0; i < pts.length; i++) for (let j = i + 1; j < pts.length; j++) if (Math.hypot(pts[i][0] - pts[j][0], pts[i][1] - pts[j][1]) < 1.3 && !(Math.abs(pts[i][0]) < 0.1 && Math.abs(pts[j][0]) < 0.1)) return null;
    return q;
  };
  PB.tagFits = (fk, tag) => !tag || !!PB.tagged(fk, tag);
})();

PB.MOTIONS = {
  jet: { name: 'Jet', note: 'Slot sprints across the formation in front of the back, timed to cross the ball at the snap.', who: 'S', path: [[-5, -1.9], [3, -2], [8, -2.2]], base: 'doubles' },
  orbit: { name: 'Orbit', note: 'Slot loops behind the quarterback to the far side. Sells the jet the other way.', who: 'Y', path: [[6, -4], [0, -7.5], [-6, -6], [-10, -4]], base: 'doubles' },
  ret: { name: 'Return', note: 'Receiver starts in motion, then plants and returns to his side. Tests whether the defense bumps.', who: 'S', path: [[-6, -1.9], [-4, -2], [-8, -1.9]], base: 'doubles' },
  across: { name: 'Across', note: 'Receiver motions all the way across and sets as a new slot. Changes the strength.', who: 'X', path: [[-12, -1.9], [0, -1.9], [7, -1.7]], base: 'trey' },
  trade: { name: 'Trade', note: 'Tight end shifts to the other side of the line before the snap. Flips the strength.', who: 'Y', path: [[6, -3], [0, -3], [-6, -1]], base: 'trey' }
};

PB.FRONTS = {
  over: { name: '4-3 Over', note: 'Four down, 3 technique to the strength.' },
  under: { name: '4-3 Under', note: 'Four down, 3 technique away, Sam on the line.' },
  okie: { name: '3-4 Okie', note: 'Five-oh-five with outside backers on the edge.' },
  bear: { name: 'Bear', note: 'Center and both guards covered.' },
  nickel: { name: 'Nickel 4-2-5', note: 'Nickel back apexed on the strong slot.' },
  stack: { name: '3-3-5 Stack', note: 'Linebackers stacked behind three down.' },
  tite: { name: 'Tite', note: '4i, 0, 4i with outside backers on the edge.' }
};

PB.COVERAGES = {
  c3: { name: 'Cover 3', note: 'Three deep, four under. One high safety.' },
  c1: { name: 'Cover 1', note: 'Man free. One high safety, man under.' },
  c2: { name: 'Cover 2', note: 'Two deep halves, five under. Corners squat.' },
  c4: { name: 'Cover 4', note: 'Quarters. Four deep, safeties key number 2.' }
};

/* Pass plays: routes(has) returns {role: routeName}. Roles: 1s 2s 3s 1w 2w 3w b (back).
   reads: per coverage, {r: role of the primary throw, t: coaching text}. */
PB.PLAYS = {
  iz: { name: 'Inside Zone', cat: 'run', fam: 'Zone', best: 'doubles',
    note: 'Whole line steps playside together. The back aims at the playside A gap and reads the first down lineman past the center.',
    rules: [['Covered Lineman', 'Step playside and block the man on you'], ['Uncovered Lineman', 'Help the covered man playside, then climb to the second level'], ['Back', 'Aim at the playside A gap. Press, then cut off the first down lineman past the center'], ['Receivers', 'Stalk block the man over you']],
    read: 'Bang (A gap), bend (backside A), or bounce. The back reads the first down lineman past the center.' },
  oz: { name: 'Outside Zone', cat: 'run', fam: 'Zone', best: 'trey',
    note: 'Reach blocks on the move. The back aims at the outside leg of the end man and takes the first crease.',
    rules: [['Covered Lineman', 'Reach the man on you. Lose him and run him past the play'], ['Uncovered Lineman', 'Bucket step and overtake the man reached by your playside buddy, or climb'], ['Back', 'Aim at the outside leg of the end man on the line. Bounce, bang, or bend'], ['Receivers', 'Crack or stalk depending on leverage']],
    read: 'Read the edge. If the end man is reached, bounce. If he widens, get vertical inside him.' },
  power: { name: 'Power', cat: 'run', fam: 'Gap', best: 'trey',
    note: 'Playside blocks down. The backside guard pulls and kicks out the end man. The back hits inside the kick.',
    rules: [['Playside Line', 'Block down on the man in your inside gap. Uncovered: climb to the linebacker'], ['Center', 'Block back on the man in the backside A gap'], ['Backside Guard', 'Pull flat and kick out the end man on the line'], ['Backside Tackle', 'Hinge. Protect the backside B gap'], ['Back', 'Square up, follow the puller, hit inside the kick']],
    read: 'Hit it downhill inside the kick-out. If the end man spills, bounce outside the puller.' },
  counter: { name: 'Counter', cat: 'run', fam: 'Gap', best: 'doubles',
    note: 'Back jabs away, then comes back behind two pullers. Guard kicks, tackle wraps for the linebacker.',
    rules: [['Playside Line', 'Block down. Uncovered: climb to the backside linebacker'], ['Center', 'Block back'], ['Backside Guard', 'Pull and kick out the end man on the line'], ['Backside Tackle', 'Pull, wrap inside the kick, block the playside linebacker'], ['Back', 'Jab step away, then follow the tackle through the hole']],
    read: 'Read the guard’s kick. Inside the kick unless the end man wrong-arms it, then bounce.' },
  mesh: { name: 'Mesh', cat: 'pass', fam: 'Cross', best: 'doubles',
    note: 'Two shallow crossers rub underneath, a corner route behind them, a sit over the ball and the back to the flat.',
    routes: h => h('3s') ? { '1s': 'corner', '2s': 'meshUnder', '1w': 'meshOver', '3s': 'sit', '2w': 'sit', b: 'swing' } : { '1s': 'corner', '2s': 'meshUnder', '1w': 'meshOver', '2w': 'sit', b: 'swing' },
    reads: { c3: { r: 'sit', t: 'Zone: the crossers settle between hook defenders. Find the sit over the ball first, then the crosser.' }, c1: { r: '2s', t: 'Man: the mesh rubs defenders off each other. Throw the crosser running away from his man.' }, c2: { r: '1s', t: 'Two high: the squat corner and half safety leave a hole for the corner route. Throw it on time.' }, c4: { r: 'sit', t: 'Quarters: safeties play the corner route. Sit route over the ball between the hooks.' } } },
  smash: { name: 'Smash', cat: 'pass', fam: 'Hi-Lo', best: 'doubles',
    note: 'Outside receivers run a hitch, inside receivers run a corner over the top. A high-low on the cornerback.',
    routes: h => ({ '1s': 'hitch', '2s': 'corner', '1w': 'hitch', '2w': 'corner', '3s': 'seam', b: 'check' }),
    reads: { c3: { r: '1s', t: 'Cover 3 corner sinks with the corner route. Throw the hitch.' }, c1: { r: '2s', t: 'Man: corner route against inside leverage. Hitch against off man.' }, c2: { r: '2s', t: 'Read the corner. He squats on the hitch, throw the corner route before the half safety gets there.' }, c4: { r: '1s', t: 'Quarters safety jumps the corner route. Take the hitch.' } } },
  flood: { name: 'Flood', cat: 'pass', fam: '3-Level', best: 'trips',
    note: 'Three levels to the strength: go route clears, sail at 12 yards, flat underneath. Dig backside.',
    routes: h => h('3s') ? { '1s': 'go', '2s': 'sail', '3s': 'flat', '1w': 'dig', b: 'check' } : { '1s': 'go', '2s': 'sail', b: 'flat', '1w': 'dig', '2w': 'go' },
    reads: { c3: { r: '2s', t: 'Three receivers on two defenders. Read the curl/flat player: he jumps the flat, throw the sail.' }, c1: { r: 'flat|sail', t: 'Man: the flat route outruns the linebacker chasing it.' }, c2: { r: '2s', t: 'Corner squats in the flat. The sail fits between him and the half safety.' }, c4: { r: 'flat|sail', t: 'Quarters corner carries the go and the safety takes the sail. The flat is open fast.' } } },
  stick: { name: 'Stick', cat: 'pass', fam: 'Quick', best: 'trips',
    note: 'Fade outside, a stick at 6 yards, and a flat. Quick game: ball out on the third step.',
    routes: h => h('3s') ? { '1s': 'fade', '3s': 'stick', '2s': 'flat', '1w': 'slant', b: 'check' } : { '1s': 'fade', '2s': 'stick', b: 'flat', '1w': 'slant', '2w': 'hitch' },
    reads: { c3: { r: 'stick', t: 'Read the curl/flat defender. He widens to the flat, throw the stick. He sits, throw the flat.' }, c1: { r: 'stick', t: 'Man: the stick breaks away from the defender’s leverage.' }, c2: { r: 'stick', t: 'Corner squats in the flat. The stick sits under the half safety.' }, c4: { r: 'flat|stick', t: 'Quarters corner bails with the fade. The flat is the throw.' } } },
  verts: { name: 'Four Verticals', cat: 'pass', fam: 'Vertical', best: 'doubles',
    note: 'Four vertical routes stretch the deep defenders. Outside go routes, inside seams, back checks down.',
    routes: h => ({ '1s': 'go', '2s': 'seam', '3s': 'seam', '1w': 'go', '2w': 'seam', b: 'check' }),
    reads: { c3: { r: '2s', t: 'Read the middle safety. Throw the seam he does not take.' }, c1: { r: '1s', t: 'Man: throw the best match-up go route. Back shoulder against press.' }, c2: { r: '2w|3s|2s', t: 'Seams hold the halves. Bend the inside seam into the middle hole.' }, c4: { r: 'check|2s', t: 'Quarters takes away four verticals. Check it down to the back.' } } },
  ycross: { name: 'Y-Cross', cat: 'pass', fam: 'Cross', best: 'trips',
    note: 'The inside receiver runs a deep cross at 15 yards. Backside post holds the safety, go route clears.',
    routes: h => h('3s') ? { '1s': 'go', '2s': 'seam', '3s': 'deepCross', '1w': 'post', b: 'check' } : { '1s': 'go', '2s': 'deepCross', '1w': 'post', '2w': 'sit', b: 'check' },
    reads: { c3: { r: 'deepCross', t: 'The cross runs under the deep third and behind the hook. The post holds the free safety.' }, c1: { r: 'deepCross', t: 'Man: the cross runs away from his defender. Lead him to grass.' }, c2: { r: 'deepCross', t: 'The cross settles in the middle hole under the halves.' }, c4: { r: '1w', t: 'Quarters brackets the cross. Backside post against a one-on-one corner.' } } },
  shallow: { name: 'Shallow Cross', cat: 'pass', fam: 'Cross', best: 'doubles',
    note: 'A shallow crosser at 2 yards with a dig at 12 behind it. High-low on the middle linebacker.',
    routes: h => h('2w') ? { '1s': 'go', '2s': 'shallow', '1w': 'post', '2w': 'dig', '3s': 'seam', b: 'swing' } : { '1s': 'go', '2s': 'dig', '3s': 'shallow', '1w': 'post', b: 'swing' },
    reads: { c3: { r: 'dig', t: 'Read the Mike. He jumps the shallow, throw the dig. He drops, throw the shallow.' }, c1: { r: '2s', t: 'Man: the shallow runs away from his defender. Catch and run.' }, c2: { r: 'dig', t: 'The dig sits in the middle hole between the halves.' }, c4: { r: '2s', t: 'Quarters hooks widen with the slots. The shallow is open underneath.' } } },
  slantflat: { name: 'Slant-Flat', cat: 'pass', fam: 'Quick', best: 'doubles',
    note: 'Outside slant, inside flat on both sides. Quick game high-low on the flat defender.',
    routes: h => ({ '1s': 'slant', '2s': 'flat', '1w': 'slant', '2w': 'flat', '3s': 'seam', b: 'check' }),
    reads: { c3: { r: '1s', t: 'Read the curl/flat defender. He widens with the flat, throw the slant.' }, c1: { r: '1s', t: 'Press man: win inside on the slant.' }, c2: { r: '1s', t: 'Squat corner takes the flat. Slant behind him, in front of the safety.' }, c4: { r: '2s', t: 'Quarters corner plays the slant from depth. Flat is open.' } } },
  drive: { name: 'Drive', cat: 'pass', fam: 'Cross', best: 'trey',
    note: 'A drive route at 6 yards and a dig at 12 from the same side, crossing the same way. High-low on the hook.',
    routes: h => ({ '2s': 'drive', '1s': 'dig', '1w': 'go', '2w': 'corner', '3s': 'flat', b: 'check' }),
    reads: { c3: { r: '1s', t: 'Read the hook defender. He takes the drive, throw the dig behind him.' }, c1: { r: '2s', t: 'Man: the drive route runs away from his defender.' }, c2: { r: '1s', t: 'Dig fits under the halves, over the hooks.' }, c4: { r: '2s', t: 'Quarters safeties sit on the dig. Throw the drive.' } } }
};

/* Option runs. key: who the quarterback reads. outcomes: what the key does on each result. */
Object.assign(PB.PLAYS, {
  zoneRead: { name: 'Zone Read', cat: 'run', fam: 'Option', option: 'zoneRead', best: 'doubles',
    note: 'Inside zone for the back. The backside end is left unblocked and read. He sits or widens: give. He crashes: the quarterback pulls it and runs where he left.',
    rules: [['Line', 'Inside zone. Leave the backside end man on the line alone: he is the read'], ['Back', 'Inside zone path, aim at the playside A gap'], ['Quarterback', 'Ride the mesh, eyes on the read key. Crash: pull and run off his back hip'], ['Receivers', 'Stalk the man over you']],
    read: 'Read the backside end man on the line.', outcomes: { give: 'The read key sat on the quarterback, so the ball goes to the back.', keep: 'The read key crashed on the back, so the quarterback pulls it and runs.' } },
  powerRead: { name: 'Power Read', cat: 'run', fam: 'Option', option: 'powerRead', best: 'doubles',
    note: 'The back sweeps outside, the quarterback reads the playside end. He widens with the sweep: the quarterback keeps it inside behind the pulling guard.',
    rules: [['Playside Line', 'Block down. Leave the end man on the line: he is the read'], ['Backside Guard', 'Pull and wrap for the playside linebacker'], ['Back', 'Sweep path, stay wide'], ['Quarterback', 'Read the end man. He widens: keep and follow the puller inside. He squeezes: give the sweep']],
    read: 'Read the playside end man on the line.', outcomes: { give: 'The end man squeezed inside, so the sweep goes to the back.', keep: 'The end man widened with the sweep, so the quarterback keeps it inside.' } },
  speedOption: { name: 'Speed Option', cat: 'run', fam: 'Option', option: 'speedOption', best: 'doubles',
    note: 'The quarterback attacks the end man right away with the back in a pitch relationship. No dive. Pitch or keep off one defender.',
    rules: [['Line', 'Reach and run. Leave the playside end man: he is the pitch key'], ['Quarterback', 'Attack the outside shoulder of the pitch key. He takes you: pitch. He takes the pitch: turn it up'], ['Pitch Back', 'Five yards outside and one yard behind the quarterback'], ['Receivers', 'Block the force and the alley']],
    read: 'Read the playside end man on the line.', outcomes: { keep: 'The pitch key took the pitch man, so the quarterback turns it up.', pitch: 'The pitch key attacked the quarterback, so he pitches.' } },
  tripleOption: { name: 'Triple Option', cat: 'run', fam: 'Option', option: 'triple', best: 'flexbone',
    note: 'Inside veer. Read the first defender on or outside the playside tackle for the dive, then the next defender outside him for the pitch.',
    rules: [['Line', 'Veer release. Leave the dive key and the pitch key alone, block the rest inside-out'], ['Dive Back', 'Aim at the outside leg of the playside guard. Take the fake hard if you don’t get the ball'], ['Quarterback', 'Read the dive key. He takes the dive: pull and attack the pitch key'], ['Pitch Man', 'Orbit motion, then a pitch relationship with the quarterback'], ['Playside Slot', 'Arc release and block the alley defender']],
    read: 'First read: the dive key. Second read: the pitch key.', outcomes: { give: 'The dive key widened to the quarterback, so the ball goes to the dive.', keep: 'The dive key crashed on the dive and the pitch key took the pitch, so the quarterback keeps it.', pitch: 'The dive key crashed and the pitch key attacked the quarterback, so he pitches.' } },
  midline: { name: 'Midline', cat: 'run', fam: 'Option', option: 'midline', best: 'flexbone',
    note: 'Read the first down lineman on or outside the playside guard. The dive hits the A gap; the quarterback pulls it off a crash and runs the B gap.',
    rules: [['Line', 'Leave the midline read alone. Block the rest, climb to linebackers'], ['Dive Back', 'Playside A gap, tight to the center'], ['Quarterback', 'Read the defender on or outside the guard. He stays wide: give. He crashes: pull and run the gap he left']],
    read: 'Read the first down lineman on or outside the playside guard.', outcomes: { give: 'The read stayed put, so the ball goes to the dive.', keep: 'The read crashed on the dive, so the quarterback keeps it.' } }
});

/* Pass plays added for the nastyfootball system lists. routes(has, cov): some routes change with the coverage. */
const twoHigh = c => c === 'c2' || c === 'c4';
Object.assign(PB.PLAYS, {
  ycorner: { name: 'Y-Corner', cat: 'pass', fam: 'Hi-Lo', best: 'doubles',
    note: 'The Y runs a corner at 12 yards with the back in the flat under him. The outside post holds the safety. Simplified teaching version.',
    routes: h => ({ '1s': 'post', '@Y': 'corner', b: 'flat', '1w': 'go', '2w': 'sit' }),
    reads: { c3: { r: 'flat|corner', t: 'High-low the corner. He sinks with the Y, throw the flat. He squats, throw the corner.' }, c1: { r: 'corner', t: 'Man: the corner route breaks away from inside leverage.' }, c2: { r: 'corner', t: 'The squat corner and half safety leave the hole. Throw the corner.' }, c4: { r: 'flat|corner', t: 'Quarters safety plays the Y vertical. The flat is open underneath.' } } },
  ystick: { name: 'Y Stick', cat: 'pass', fam: 'Quick', best: 'trey',
    note: 'The Y runs a stick at 6 yards and works away from the defender. The outside receiver takes an outside release on a fade, the back runs the flat.',
    routes: h => ({ '1s': 'fade', '@Y': 'stick', b: 'flat', '1w': 'slant' }),
    reads: { c3: { r: 'stick', t: 'Read the curl/flat defender. He widens: stick. He sits: flat.' }, c1: { r: 'stick', t: 'Man: the Y breaks away from the defender’s leverage.' }, c2: { r: 'stick', t: 'The stick settles under the half safety, between the hooks.' }, c4: { r: 'flat|stick', t: 'Quarters corner bails with the fade. The flat is the throw.' } } },
  sail: { name: 'Sail', cat: 'pass', fam: '3-Level', best: 'singleback',
    note: 'Play-action bootleg. The outside receiver clears, the inside receiver runs a sail at 12, the back fakes and leaks to the flat.',
    routes: h => ({ '1s': 'go', '2s': 'sail', b: 'flat', '1w': 'dig' }), boot: true,
    reads: { c3: { r: '2s', t: 'High-low the curl/flat defender off the boot. He jumps the flat: sail.' }, c1: { r: 'flat|2s', t: 'Man: the back leaks out behind the fake. Flat first.' }, c2: { r: '2s', t: 'The corner squats on the flat. Sail between him and the half safety.' }, c4: { r: 'flat|2s', t: 'Quarters carries the vertical routes. The flat is open off the boot.' } } },
  go: { name: 'Go', cat: 'pass', fam: 'Run and Shoot', best: 'trips',
    note: 'Trips. #1 always runs the go. #2 runs the seam read, #3 runs the arrow. The backside receiver runs a go and comes back at 16 if covered.',
    routes: (h, c) => ({ '1s': 'go', '2s': twoHigh(c) ? 'seamPost' : 'seamRead', '3s': 'flat', '1w': 'streakRead', b: 'check' }),
    reads: { c3: { r: '2s', t: 'One high: the seam read stays on the seam, away from the middle safety. Read the flat defender: he stays flat, throw the seam. He drops, throw the arrow.' }, c1: { r: '2s', t: 'One high: seam read stays on the seam. Peek the go for a one-on-one.' }, c2: { r: '1s', t: 'Two high: seam read splits the safeties on a post. The corner is the flat defender. He squats: throw the go.' }, c4: { r: '2s', t: 'Two high: the seam read bends to a post between the safeties. Read the flat defender for seam or arrow.' } } },
  choice: { name: 'Choice', cat: 'pass', fam: 'Run and Shoot', best: 'trips',
    note: 'The counter to Go. Trips side: streak read, seam read, drag. The backside receiver has the choice: out, glance, or go, off the corner’s leverage.',
    routes: (h, c) => ({ '1s': 'streakRead', '2s': twoHigh(c) ? 'seamPost' : 'seamRead', '3s': 'drag', '1w': c === 'c1' || c === 'c2' ? 'choiceGo' : 'choicePost', b: 'check' }),
    reads: { c3: { r: '1w', t: 'Outside leverage from the corner: the choice is the glance. Then the drag, the seam read, and the back.' }, c1: { r: '1w', t: 'Press: the choice is the go. Then the drag away from his man.' }, c2: { r: '1w', t: 'The corner presses with outside leverage and passes him to the safety. The choice is the go; work the safety.' }, c4: { r: '1w', t: 'Outside leverage from the corner: the choice is the glance, inside him and under the safety.' } } },
  switch: { name: 'Switch', cat: 'pass', fam: 'Run and Shoot', best: 'doubles',
    note: 'The outside and inside receivers trade places. The outside man stems inside, the slot wheels up the sideline off his hip. Both routes change with the safeties.',
    routes: (h, c) => ({ '1s': twoHigh(c) ? 'switchIn' : 'switchSeam', '2s': c === 'c2' ? 'wheelCurl' : 'wheel', '1w': twoHigh(c) ? 'switchIn' : 'switchSeam', '2w': c === 'c2' ? 'wheelCurl' : 'wheel', b: 'check' }),
    reads: { c3: { r: '2s', t: 'Middle closed: the outside man runs the seam, the wheel stretches the sideline defender. Inside switcher first.' }, c1: { r: '2s', t: 'Man: the switch rubs the defenders. The wheel runs away from his man.' }, c2: { r: '2s', t: 'Middle open: the outside man settles in a square-in at 12. The corner stays shallow, so the wheel curls at 12.' }, c4: { r: '1s', t: 'Middle open: the square-in at 12 sits under the safeties. The wheel keeps running.' } } },
  streak: { name: 'Streak', cat: 'pass', fam: 'Run and Shoot', best: 'doubles',
    note: 'The Run and Shoot’s four verticals. Outside receivers take an outside release. The slots run seam reads that change with the safeties.',
    routes: (h, c) => ({ '1s': 'fade', '1w': 'fade', '2s': twoHigh(c) ? 'seamPost' : 'seamRead', '2w': twoHigh(c) ? 'seamPost' : 'seamRead', '3s': 'seamRead', b: 'check' }),
    reads: { c3: { r: '2s', t: 'One deep safety: the slots stay away from him on the seams. Throw the seam he doesn’t take.' }, c1: { r: '2s', t: 'One deep safety: seams stay on the seam. Hitch up and throw the outside go against press.' }, c2: { r: '2s|2w', t: 'Middle open: the slots split the safeties on posts.' }, c4: { r: 'b|2s', t: 'Four deep takes the verticals. Check it to the back.' } } }
});

Object.assign(PB.PLAYS, {
  vchoice: { name: 'Vertical Choice', cat: 'pass', fam: 'Veer and Shoot', best: 'wide', fake: true,
    note: 'Inside zone fake, then a shot. The X runs a vertical choice route off the corner: go against press, deep curl against an off corner, 15-yard in when the corner takes away the outside release.',
    routes: (h, c) => ({ '1w': c === 'c1' ? 'go' : c === 'c2' ? 'vcIn' : 'vcCurl', '1s': 'go', '2s': 'seamRead', '2w': 'hitch', b: 'fake' }),
    reads: { c1: { r: '1w', t: 'Press: the X runs by him on the go. Take the one-on-one shot.' }, c2: { r: '1w', t: 'The corner sits outside and takes away the release. The X breaks to the 15-yard in, under the half safety.' }, c3: { r: '1w', t: 'Off corner: the X stops on the deep curl in front of him.' }, c4: { r: '1w', t: 'Off corner: the X stops on the deep curl. The seam holds the safety.' } } }
});
PB.ROUTE_NAMES = {
  go: 'Go', fade: 'Fade', seam: 'Seam', hitch: 'Hitch', stick: 'Stick', slant: 'Slant', flat: 'Flat', swing: 'Swing',
  check: 'Check-Release', corner: 'Corner', post: 'Post', dig: 'Dig at 12', sail: 'Sail at 12', meshUnder: 'Shallow Cross (Under)',
  meshOver: 'Shallow Cross (Over)', shallow: 'Shallow Cross at 2', sit: 'Sit Over the Ball', deepCross: 'Deep Cross at 15', drive: 'Drive at 6', block: 'Block', seamRead: 'Seam Read: Stay on the Seam', seamPost: 'Seam Read: Post Between the Safeties', streakRead: 'Go, Come Back at 15 if Covered', drag: 'Drag at 5', choicePost: 'Choice: Glance', choiceGo: 'Choice: Go', choiceOut: 'Choice: Speed Out at 10', switchSeam: 'Inside Stem, Seam', switchIn: 'Inside Stem, Square-In at 12', wheel: 'Wheel, Keep Running', wheelCurl: 'Wheel, Curl at 12', vcCurl: 'Vertical Choice: Deep Curl', vcIn: 'Vertical Choice: 15-Yard In', fake: 'Inside Zone Fake, Then Protect'
};

PB.SYSTEMS = {
  spread: { name: 'Spread', who: 'Default', note: 'Common high school spread naming. A neutral starting point with zone and gap runs and the usual pass concepts.',
    plays: ['iz', 'oz', 'power', 'counter', 'mesh', 'smash', 'flood', 'stick', 'verts', 'ycross'], terms: {} },
  airraid: { name: 'Air Raid', who: 'Mumme / Leach', note: 'Shotgun, four wide, and a short list of pass concepts repped every day. Developed by Hal Mumme and Mike Leach; seen at Kentucky, Texas Tech and Washington State.',
    plays: ['mesh', 'ycross', 'stick', 'verts', 'shallow', 'ycorner', 'iz'], terms: { play: { ycross: 'Y-Cross', shallow: 'Shallow' } } },
  runshoot: { name: 'Run and Shoot', who: 'Mouse Davis / June Jones', note: 'One back, four receivers, and routes that change with the coverage after the snap. Popularized by Mouse Davis at Portland State; June Jones ran it at Hawaii.',
    plays: ['go', 'choice', 'switch', 'streak', 'slantflat', 'iz', 'oz'], terms: {} },
  westcoast: { name: 'West Coast', who: 'Walsh 49ers, 1980s', note: 'Pro sets and timed short passes that work like runs. Built by Bill Walsh with the San Francisco 49ers.',
    plays: ['slantflat', 'ystick', 'drive', 'sail', 'power', 'iz', 'counter'], terms: { play: { slantflat: 'Slant-Flat', ystick: 'Y Stick' } } },
  raidshoot: { name: 'Raid and Shoot', who: 'Hybrid', note: 'Air Raid core concepts with the Run and Shoot\u2019s coverage-reading routes on top. A blend, not one coach\u2019s system.',
    plays: ['mesh', 'ycross', 'shallow', 'go', 'choice', 'switch', 'iz', 'oz'], terms: {} },
  veershoot: { name: 'Veer and Shoot', who: 'Art Briles', note: 'Ultra-wide splits, tempo, downhill runs, and receivers on choice routes. Art Briles built it at Stephenville, Houston and Baylor.',
    plays: ['iz', 'power', 'counter', 'powerRead', 'vchoice', 'verts', 'slantflat'], terms: {} },
  option: { name: 'Option', who: 'Flexbone', note: 'Under center flexbone with the triple option at its core. The offense the service academies made famous and Paul Johnson ran at Georgia Southern, Navy and Georgia Tech.',
    plays: ['tripleOption', 'midline', 'speedOption', 'counter', 'verts'], terms: { pos: { F: 'B', S: 'A', W: 'A' } } },
  spreadoption: { name: 'Spread Option', who: 'Zone Read Era', note: 'Shotgun run game built on reading a defender instead of blocking him. Rich Rodriguez and Urban Meyer made it mainstream.',
    plays: ['zoneRead', 'powerRead', 'speedOption', 'tripleOption', 'iz', 'counter', 'stick', 'slantflat'], terms: {} }
};
PB.ALL_PLAYS = ['iz', 'oz', 'power', 'counter', 'zoneRead', 'powerRead', 'speedOption', 'tripleOption', 'midline', 'mesh', 'smash', 'flood', 'stick', 'verts', 'ycross', 'shallow', 'slantflat', 'drive', 'ycorner', 'ystick', 'sail', 'go', 'choice', 'switch', 'streak', 'vchoice'];

/* Front of the book. {X} style tokens are replaced with the team's position names. */
PB.PAGES = {
  philosophy: { name: 'Philosophy', blocks: [
    ['Who We Are', 'We win with fundamentals and effort. We would rather run a few plays perfectly than many plays poorly.'],
    ['What We Want', 'Play fast, take care of the football, and stay on schedule. Win the turnover battle and the line of scrimmage.'],
    ['How We Practice', 'Every rep has a purpose. Install on the board, walk it, rep it against the looks we will see on Friday.']] },
  call: { name: 'Play Call and Cadence', blocks: [
    ['How a Play Is Called', 'Formation, strength, motion, play, snap count. Example: Trey Right, Jet, Inside Zone, on one.'],
    ['Huddle', 'The {Q} gives the call twice, then the snap count. Break on "ready, break." Linemen sprint to the ball.'],
    ['No Huddle', 'Signals and wristband numbers. Look to the sideline as soon as the ball is spotted.'],
    ['Cadence', '"Set, hut." First sound is "set." On one: first "hut." On two: second "hut." Freeze: no snap, check the sideline.']] },
  formations: { name: 'Formations', blocks: [
    ['Strength', 'Strength is called right or left and goes to the side of the passing strength or the tight end.'],
    ['Splits', 'Wide receivers split on the numbers unless the play says otherwise. Slots split halfway between the wide receiver and the tackle.'],
    ['Backfield', 'In the gun, the {Q} is at 5 yards and the {H} is next to him, heels at the quarterback’s toes.']] },
  tags: { name: 'Formation Tags', blocks: [
    ['What a Tag Is', 'A tag is one word added to the formation call that changes a split or an alignment without learning a new formation. Example: Trey Right Nasty.'],
    ['Who Listens', 'Only the players the tag moves change anything. Everyone else lines up in the base formation.']] },
  motions: { name: 'Motions and Shifts', blocks: [
    ['Rules', 'Only one player in motion at the snap, moving parallel to the line or away from it. Shifts must be set for a full second before the snap.'],
    ['When to Use Them', 'Motion to find out man or zone, to change the strength, or to get a blocker to a better angle.']] },
  runblock: { name: 'Run Blocking Rules', blocks: [
    ['Covered and Uncovered', 'Covered: a defender is in your playside gap or head up on you. Uncovered: nobody is, so you help and climb.'],
    ['Zone', 'Step playside together. Covered: block the man on you. Uncovered: help your playside buddy, then climb to the linebacker.'],
    ['Gap', 'Playside blocks down. The puller kicks out or wraps. Backside hinges to keep penetration out.'],
    ['Receivers', 'Stalk: break down at 5 yards, mirror, and stay on the block until the whistle. Crack only when called.']] },
  protect: { name: 'Pass Protection Rules', blocks: [
    ['Big on Big', 'Five linemen take the five most dangerous rushers. The {H} takes the first linebacker who comes.'],
    ['Hot', 'Six or more rushers: the {Q} throws hot to the receiver who sees it. Receivers sight adjust against the blitz.'],
    ['Back', 'Check, then release. Block the linebacker if he comes. If he drops, release to your route.']] },
  receivers: { name: 'Receiver Rules', blocks: [
    ['Release', 'Win the release first. Against press, use your hands and get back on your stem.'],
    ['Depth', 'Routes are run to the depth on the card. Breaks are sharp, eyes back to the {Q} out of the break.'],
    ['Scramble', 'Short goes deep, deep comes back, and everyone works to the side the {Q} is rolling to.'],
    ['Blocking', 'Every run play, every receiver has a block. Big plays happen downfield.']] }
};
PB.FRONT_ORDER = ['team', 'terms', 'philosophy', 'call', 'formations', 'tags', 'motions', 'runblock', 'protect', 'receivers'];
