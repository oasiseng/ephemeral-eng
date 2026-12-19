// Regression tests for examples/door-window-wind-calc.html.
// Run:  node examples/door-window-wind-calc.test.js            (tests the file next to this one)
//       node examples/door-window-wind-calc.test.js <file>     (tests another copy, for example an older revision)
//
// No dependencies. The page's own <script> runs in Node's vm against a small stand-in for the DOM, so the
// numbers and the report text checked here come from the tool's code, not from a copy of it.
//
// Expected values are an independent hand calculation to ASCE 7-22 (Table 26.10-1 Note 1, Eq. 26.10-1,
// Fig. 30.3-1, Eq. 30.3-1, Sec. 30.2.2, Sec. 2.4.1), worked in the comments. Synthetic data only.
'use strict';
const fs = require('fs'), path = require('path'), vm = require('vm');
const FILE = path.resolve(process.argv[2] || path.join(__dirname, 'door-window-wind-calc.html'));

// ---------------------------------------------------------------- minimal DOM stand-in
const html = fs.readFileSync(FILE, 'utf8');
const code = [...html.matchAll(/<script(?![^>]*\bsrc=)[^>]*>([\s\S]*?)<\/script>/g)].map(m => m[1]).pop();
const els = new Map();
const mk = id => ({ id, value: '', checked: false, innerHTML: '', textContent: '', className: '', style: {}, files: [],
  classList: { add() {}, remove() {}, toggle() {}, contains() { return false; } }, addEventListener() {}, click() {} });
const el = id => { if (!els.has(id)) els.set(id, mk(id)); return els.get(id); };
const document = { getElementById: el, querySelectorAll: () => [], createElement: () => mk(''), addEventListener() {} };
const ctx = vm.createContext({ document, window: {}, console, navigator: {}, location: { reload() {} }, URL: { createObjectURL: () => '', revokeObjectURL() {} }, Blob: function () {}, FileReader: function () {}, setTimeout });
vm.runInContext(code, ctx, { filename: path.basename(FILE) });
const strip = h => h.replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ');

// Fill the form and call the page's render(); return what the page would show and print.
function run(inputs) {
  const f = Object.assign({ f_V: 115, f_exp: 'B', f_Kzt: '1.00', f_elev: 0, f_encl: 'enclosed', f_L: 100, f_W: 50, f_h: 15, f_theta: 5, f_area: 20, f_project: 'SYNTHETIC', f_projNo: 'S-000' }, inputs);
  for (const [id, v] of Object.entries(f)) el(id).value = String(v);
  vm.runInContext('importNotice = ""; render();', ctx);
  const report = el('report').innerHTML;
  return { rendered: report !== '', report: strip(report), banner: strip(el('warnBanner').innerHTML), bannerOn: /active/.test(el('warnBanner').className), live: strip(el('liveResult').innerHTML) };
}
const wind = o => ctx.computeWind(Object.assign({ V: 115, exp: 'B', Kzt: 1, elev: 0, encl: 'enclosed', L: 100, W: 50, h: 15, theta: 5, area: 20 }, o));

let n = 0, fail = 0;
const ok = (name, cond, detail) => { n++; if (!cond) { fail++; console.log('FAIL  ' + name + (detail ? '   [' + detail + ']' : '')); } };
const near = (name, got, want, tol) => ok(name, typeof got === 'number' && Math.abs(got - want) <= (tol == null ? 0.006 : tol), 'got ' + got + ', want ' + want);

// ================================================================ 1. Base case and controls (must not change)
// 100 x 50 ft, h = 15 ft, Exposure B, theta = 5 deg, A = 20 sq ft, sea level, Kzt = 1, Kd = 0.85, V = 115 mph:
//   Kh = 2.41 (15/3280)^(2/7.5) = 0.5729;  qh = 0.00256 x 0.5729 x 115^2 = 19.396 psf;  a = min(5, 6) = 5 ft
//   GCp (x 0.9 for theta <= 10 deg) at A = 20: +0.8522 / -0.9422 / -1.1643
//   p = qh x 0.85 x (GCp -/+ 0.18) = +17.02 / -18.50 / -22.16 psf;  ASD 0.6 p = +10.21 / -11.10 / -13.30 psf
{ const r = wind({});
  near('Kh B h 15', r.Kh, 0.5729, 0.0005); near('qh', r.qh, 19.396, 0.01); near('a', r.a, 5, 1e-9);
  near('base +', r.ult.pos, 17.02); near('base Z4', r.ult.negZ4, -18.50); near('base Z5', r.ult.negZ5, -22.16);
  near('base ASD +', r.asd.pos, 10.21); near('base ASD Z4', r.asd.negZ4, -11.10); near('base ASD Z5', r.asd.negZ5, -13.30);
  const p = run({});
  ok('base report prints', p.rendered && /Zone 4 ±11\.1 psf/.test(p.report) && /±13\.3 psf \(ASD\)/.test(p.report), p.report.slice(-260, -150));
  // V = 90 mph: raw +10.42 / -11.33 / -13.57 psf, all under the 16 psf minimum of Sec. 30.2.2 -> 16 psf, 9.6 psf ASD
  const m = wind({ V: 90 }); near('V 90 +', m.ult.pos, 16, 1e-9); near('V 90 Z4', m.ult.negZ4, -16, 1e-9); near('V 90 Z5', m.ult.negZ5, -16, 1e-9); near('V 90 ASD', m.asd.negZ5, -9.6, 1e-9);
  ok('V 90 report flags the minimum', /16 psf min governs/.test(run({ f_V: 90 }).report));
  // the two cases documented at the top of the file
  const a = wind({ V: 160, exp: 'C', h: 30, area: 1 }); near('doc case 1 Kh', a.Kh, 0.9805, 0.0005); near('doc case 1 qh', a.qh, 64.26, 0.01);
  near('doc case 1 +', a.ult.pos, 58.99, 0.01); near('doc case 1 Z4', a.ult.negZ4, -63.90, 0.01); near('doc case 1 Z5', a.ult.negZ5, -78.65, 0.01);
  const b = wind({ exp: 'C', h: 30 }); near('doc case 2 qh', b.qh, 33.20, 0.01); near('doc case 2 +', b.ult.pos, 29.1, 0.05); near('doc case 2 Z4', b.ult.negZ4, -31.7, 0.05); near('doc case 2 Z5', b.ult.negZ5, -37.9, 0.05);
  // roof slope boundary: the 10% wall reduction applies at 10 deg and below
  ok('theta 9.99 reduced', wind({ theta: 9.99 }).thetaRed === true); ok('theta 10 reduced', wind({ theta: 10 }).thetaRed === true); ok('theta 10.01 not reduced', wind({ theta: 10.01 }).thetaRed === false);
  near('theta 10.01 Z5', wind({ theta: 10.01 }).ult.negZ5, -24.30);
}

// ================================================================ 2. Above 60 ft the tool must not print Part 1 pressures
// At h = 60.01 ft Part 2 governs (Fig. 30.4-1, GCp Zone 5 = -1.8 at A <= 20 sq ft, no slope reduction):
//   Kh = 0.8292, qh = 28.07 psf, Zone 5 = 28.07 x 0.85 x (-1.8 - 0.18) = -47.25 psf (ASD -28.35),
// against -32.08 psf (ASD -19.25) from the Part 1 figure. This tool is Part 1 only, so it must refuse.
{ let p = run({ f_h: 60.01 });
  ok('h 60.01: no report', !p.rendered, p.report.slice(0, 80));
  ok('h 60.01: no live pressures', !/Z5/.test(p.live), p.live);
  ok('h 60.01: message points to Part 2, Sec. 30.4', p.bannerOn && /Part 2/.test(p.banner) && /30\.4/.test(p.banner) && !/Part 3\/4/.test(p.banner), p.banner);
  ok('h 100: no report', !run({ f_h: 100 }).rendered);
  p = run({ f_h: 60 });
  ok('h 60: report prints (control)', p.rendered && /±19\.2 psf \(ASD\)/.test(p.report));
  near('h 60 Z5 (control)', wind({ h: 60 }).ult.negZ5, -32.08);
  ok('h 59.99: report prints (control)', run({ f_h: 59.99 }).rendered);
}

// ================================================================ 3. A blank roof slope is not a flat roof
{ let p = run({ f_theta: '' });
  ok('blank slope: no report', !p.rendered && /roof slope/i.test(p.banner), p.banner);
  p = run({ f_theta: 0 }); ok('slope 0: report prints, reduction applies', p.rendered && /reduced 10%/.test(p.report));
  ok('slope 91: no report', !run({ f_theta: 91 }).rendered);
  ok('blank Kzt: no report (control)', !run({ f_Kzt: '' }).rendered);
  ok('Kzt 0.9: no report (control)', !run({ f_Kzt: 0.9 }).rendered);
}

// ================================================================ 4. Printed inputs reproduce the printed pressures
{ let p = run({ f_theta: 10.4 });
  ok('slope 10.4 prints as 10.4', /Roof slope θ = 10\.4 deg/.test(p.report), (p.report.match(/Roof slope.{0,20}/) || [''])[0]);
  ok('slope 10.4: no reduction, and the report does not claim one', !/reduced 10%/.test(p.report) && /Zone 5 — negative \(suction\) -1\.294/.test(p.report));
  p = run({ f_theta: 10 }); ok('slope 10 prints as 10, reduction stated', /Roof slope θ = 10 deg/.test(p.report) && /reduced 10%/.test(p.report));
  p = run({ f_h: 59.99, f_area: 20.5 });
  ok('h 59.99 and A 20.5 print as entered', /Mean roof height h = 59\.99 ft/.test(p.report) && /Effective wind area A = 20\.5 sf/.test(p.report) && /A = 20\.5 sf/.test(p.report), (p.report.match(/Mean roof height.{0,24}/) || [''])[0]);
  p = run({ f_Kzt: 2.5, f_V: 230 }); ok('non-blocking warnings still let the report print', p.rendered && p.bannerOn && /unusual/.test(p.banner) && /220 mph/.test(p.banner));
}

console.log(fail ? fail + ' of ' + n + ' checks FAILED  (' + path.basename(FILE) + ')' : 'all ' + n + ' checks passed  (' + path.basename(FILE) + ')');
process.exit(fail ? 1 : 0);
