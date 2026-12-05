'use strict';

const assert = require('assert');
const Reagents = require('../js/reagents.js');
const Chem = require('../js/chemistry.js');

const byId = Object.fromEntries(Reagents.BUILTIN_REAGENTS.map(r => [r.id, r]));

let passed = 0;
let failed = 0;

function test(name, fn) {
  try {
    fn();
    console.log(`  ✓ ${name}`);
    passed++;
  } catch (err) {
    console.error(`  ✗ ${name}\n    ${err.message}`);
    failed++;
  }
}

function approx(actual, expected, tol, msg) {
  if (Math.abs(actual - expected) > tol) {
    throw new Error(`${msg || ''} expected ${expected} ± ${tol}, got ${actual}`);
  }
}

console.log('\n=== pH & Buffer Lab — Suite di Test Chimici ===\n');

// 1. Acqua pura & temperatura
test('Acqua pura a 25 °C -> pH ≈ 7.00', () => {
  const res = Chem.solvePH([]);
  approx(res.pH, 6.998, 0.005, 'Acqua pura 25°C');
});

test('Acqua pura a 37 °C -> pH ≈ 6.81 (pKw ≈ 13.62)', () => {
  const res = Chem.solvePH([], { tempC: 37 });
  approx(res.pKw, 13.62, 0.02, 'pKw 37°C');
  approx(res.pH, 6.81, 0.015, 'pH neutro 37°C');
});

// 2. Acidi e basi forti (incluse diluizioni estreme con Kw!)
test('HCl 0.1 M -> pH = 1.000', () => {
  const res = Chem.solvePH([{ reagent: byId.hcl, concM: 0.1 }]);
  approx(res.pH, 1.000, 0.001);
});

test('HCl 1e-8 M (diluizione estrema con Kw) -> pH ≈ 6.98', () => {
  const res = Chem.solvePH([{ reagent: byId.hcl, concM: 1e-8 }]);
  approx(res.pH, 6.977, 0.005);
});

test('NaOH 0.01 M -> pH ≈ 12.00', () => {
  const res = Chem.solvePH([{ reagent: byId.naoh, concM: 0.01 }]);
  approx(res.pH, 11.997, 0.005);
});

test('Ca(OH)2 0.005 M (2 eq OH-) -> pH ≈ 12.00', () => {
  const res = Chem.solvePH([{ reagent: byId.caoh2, concM: 0.005 }]);
  approx(res.pH, 11.997, 0.005);
});

test('H2SO4 0.01 M (1° forte + 2° pKa=1.99) -> pH ≈ 1.85', () => {
  // 0.01 M H2SO4: [H+] = 0.01 + x, x(0.01+x)/(0.01-x) = 0.01023 -> x ≈ 0.00419 -> [H+] ≈ 0.01419 -> pH ≈ 1.848
  const res = Chem.solvePH([{ reagent: byId.h2so4, concM: 0.01 }]);
  approx(res.pH, 1.848, 0.005);
});

// 3. Acidi deboli, basi deboli e idrolisi salina
test('CH3COOH 0.1 M (pKa 4.756) -> pH ≈ 2.88', () => {
  const res = Chem.solvePH([{ reagent: byId.ch3cooh, concM: 0.1 }]);
  approx(res.pH, 2.881, 0.005);
});

test('NH3 0.1 M (pKb 4.755) -> pH ≈ 11.12', () => {
  const res = Chem.solvePH([{ reagent: byId.nh3, concM: 0.1 }]);
  approx(res.pH, 11.119, 0.006);
});

test('Idrolisi acida NH4Cl 0.1 M -> pH ≈ 5.12', () => {
  const res = Chem.solvePH([{ reagent: byId.nh4cl, concM: 0.1 }]);
  approx(res.pH, 5.123, 0.005);
});

test('Idrolisi basica CH3COONa 0.1 M -> pH ≈ 8.88', () => {
  const res = Chem.solvePH([{ reagent: byId.ch3coona, concM: 0.1 }]);
  approx(res.pH, 8.875, 0.006);
});

test('Acetato di ammonio (sale acido debole + base debole) 0.1 M -> pH ≈ 7.00', () => {
  const res = Chem.solvePH([{ reagent: byId.nh4_acetate, concM: 0.1 }]);
  approx(res.pH, 7.00, 0.005);
});

// 4. Poliprotici e standard primari
test('NaHCO3 0.1 M (anfolita) -> pH ≈ 8.33', () => {
  const res = Chem.solvePH([{ reagent: byId.nahco3, concM: 0.1 }]);
  approx(res.pH, 8.33, 0.02);
});

test('KHP 0.05 M (standard primario) -> pH ≈ 4.18 (ideale) / ≈ 4.01 (Davies)', () => {
  const ideal = Chem.solvePH([{ reagent: byId.khp, concM: 0.05 }], { useDavies: false });
  const davies = Chem.solvePH([{ reagent: byId.khp, concM: 0.05 }], { useDavies: true });
  approx(ideal.pH, 4.18, 0.03, 'KHP ideale');
  approx(davies.pH, 4.01, 0.05, 'KHP con Davies');
});

test('Borace 0.01 M (Na2B4O7·10H2O -> 2 H3BO3 + 2 B(OH)4-) -> pH ≈ 9.24 (ideale) / ≈ 9.18 (Davies)', () => {
  const ideal = Chem.solvePH([{ reagent: byId.borax, concM: 0.01 }], { useDavies: false });
  const davies = Chem.solvePH([{ reagent: byId.borax, concM: 0.01 }], { useDavies: true });
  approx(ideal.pH, 9.237, 0.01, 'Borace ideale');
  approx(davies.pH, 9.18, 0.03, 'Borace Davies');
});

test('Tampone equimolare Acetato 0.1 M + 0.1 M -> pH = pKa (4.756), beta ≈ 0.115', () => {
  const res = Chem.solvePH([
    { reagent: byId.ch3cooh, concM: 0.1 },
    { reagent: byId.ch3coona, concM: 0.1 }
  ]);
  approx(res.pH, 4.756, 0.002);
  // Van Slyke max: beta = 0.5756 * C_tot = 0.5756 * 0.2 = 0.1151
  approx(res.bufferCapacity, 0.1151, 0.002);
});

test('Tampone Fosfato 0.05 M NaH2PO4 + 0.05 M Na2HPO4 -> Davies abbassa pH da 7.20 a ~6.86', () => {
  const ideal = Chem.solvePH([
    { reagent: byId.nah2po4, concM: 0.05 },
    { reagent: byId.na2hpo4, concM: 0.05 }
  ], { useDavies: false });
  const davies = Chem.solvePH([
    { reagent: byId.nah2po4, concM: 0.05 },
    { reagent: byId.na2hpo4, concM: 0.05 }
  ], { useDavies: true });
  approx(ideal.pH, 7.198, 0.003, 'Fosfato ideale');
  approx(davies.pH, 6.84, 0.06, 'Fosfato Davies');
  assert(davies.pH < ideal.pH - 0.25, 'Davies deve ridurre sensibilmente pKa2 del fosfato');
});

// 5. Effetto temperatura su Tris
test('Tampone Tris equimolare: pH a 4 °C è circa +0.59 più alto che a 25 °C', () => {
  const p25 = Chem.solvePH([
    { reagent: byId.tris_base, concM: 0.05 },
    { reagent: byId.tris_hcl, concM: 0.05 }
  ], { tempC: 25 });
  const p4 = Chem.solvePH([
    { reagent: byId.tris_base, concM: 0.05 },
    { reagent: byId.tris_hcl, concM: 0.05 }
  ], { tempC: 4 });
  approx(p4.pH - p25.pH, 0.588, 0.015);
});

// 6. Round-trip Progettatore Tampone -> Verifica nel Risolutore pH!
const roundTripCases = [
  { label: 'Acetato pH 4.50 (coppia coniugata, 0.1 M, 500 mL)', familyId: 'acetate', targetPH: 4.50, C: 0.1, V: 0.5, mode: 'conjugate', rA: 'ch3cooh', rB: 'ch3coona', davies: false },
  { label: 'Acetato pH 5.20 (acido + NaOH, 0.05 M, Davies ON)', familyId: 'acetate', targetPH: 5.20, C: 0.05, V: 0.25, mode: 'acid_strong_base', rA: 'ch3cooh', rB: 'naoh', davies: true },
  { label: 'Fosfato pH 7.40 (NaH2PO4 + Na2HPO4, 0.1 M, 1 L, ideale)', familyId: 'phosphate', targetPH: 7.40, C: 0.1, V: 1.0, mode: 'conjugate', rA: 'nah2po4', rB: 'na2hpo4', davies: false },
  { label: 'Fosfato pH 7.40 (KH2PO4 + K2HPO4, 0.1 M, 1 L, Davies ON)', familyId: 'phosphate', targetPH: 7.40, C: 0.1, V: 1.0, mode: 'conjugate', rA: 'kh2po4', rB: 'k2hpo4', davies: true },
  { label: 'Citrato pH 5.00 (Ac. citrico + Citrato trisodico, 0.1 M, triprotico)', familyId: 'citrate', targetPH: 5.00, C: 0.1, V: 0.5, mode: 'conjugate', rA: 'citric_acid', rB: 'na3_citrate_2h2o', davies: false },
  { label: 'Citrato pH 3.50 (Ac. citrico + NaOH, 0.02 M, diluito)', familyId: 'citrate', targetPH: 3.50, C: 0.02, V: 0.5, mode: 'acid_strong_base', rA: 'citric_acid', rB: 'naoh', davies: true },
  { label: 'Tris pH 8.00 (Tris base + HCl, 0.05 M, 20 °C)', familyId: 'tris', targetPH: 8.00, C: 0.05, V: 0.5, mode: 'base_strong_acid', rA: 'tris_base', rB: 'hcl', davies: false, tempC: 20 },
  { label: 'Ammoniaca pH 9.50 (NH4Cl + NH3, 0.2 M)', familyId: 'ammonia', targetPH: 9.50, C: 0.2, V: 0.25, mode: 'conjugate', rA: 'nh4cl', rB: 'nh3', davies: false },
  { label: 'Carbonato pH 10.00 (NaHCO3 + Na2CO3, 0.1 M, Davies ON)', familyId: 'carbonate', targetPH: 10.00, C: 0.1, V: 0.5, mode: 'conjugate', rA: 'nahco3', rB: 'na2co3', davies: true },
  { label: 'HEPES pH 7.40 (HEPES + NaOH, 0.025 M, 37 °C)', familyId: 'hepes', targetPH: 7.40, C: 0.025, V: 1.0, mode: 'acid_strong_base', rA: 'hepes_acid', rB: 'naoh', davies: true, tempC: 37 },
  { label: 'Glicina pH 2.50 (Glicina + HCl, 0.1 M, pH basso con [H+] non trascurabile)', familyId: 'glycine', targetPH: 2.50, C: 0.1, V: 0.5, mode: 'base_strong_acid', rA: 'glycine', rB: 'hcl', davies: false }
];

for (const tc of roundTripCases) {
  test(`Round-trip Progettatore: ${tc.label}`, () => {
    const plan = Chem.designBuffer({
      familyId: tc.familyId,
      targetPH: tc.targetPH,
      totalConcM: tc.C,
      volumeL: tc.V,
      mode: tc.mode,
      reagentA: byId[tc.rA],
      reagentB: byId[tc.rB],
      sourceA: { type: byId[tc.rA].state === 'liquid' ? 'liquid_pct' : 'solid' },
      sourceB: { type: byId[tc.rB].state === 'liquid' ? 'liquid_pct' : 'solid' },
      tempC: tc.tempC || 25,
      useDavies: tc.davies
    });
    assert(plan.ok, `designBuffer fallito: ${plan.error}`);
    approx(plan.verification.pH, tc.targetPH, 0.0015, 'pH verificato');
    assert(plan.amountA.moles >= 0 && plan.amountB.moles >= 0, 'moli non negative');
  });
}

// 7. Suggeritore sistemi tampone
test('Suggeritore a pH 7.40 propone Fosfato / MOPS / HEPES / Imidazolo tra i primi', () => {
  const list = Chem.suggestBufferSystems(7.40);
  const top5 = list.slice(0, 5).map(x => x.familyId);
  assert(top5.includes('hepes'), 'HEPES deve essere nella top 5 per pH 7.4');
  assert(top5.includes('phosphate'), 'Fosfato deve essere nella top 5 per pH 7.4');
  assert(list[0].rating === 'optimal', 'Il miglior suggerimento deve essere ottimale');
});

// 8. Conversione liquido concentrato (% p/p -> M)
test('Molarità HCl 37% d=1.185 ≈ 12.02 M', () => {
  const M = Reagents.liquidStockMolarity(37, 1.185, 36.46);
  approx(M, 12.025, 0.02);
});

// 9. Curve di titolazione & speciazione
test('Curva di titolazione e diagramma alpha si generano senza NaN', () => {
  const tit = Chem.generateTitrationCurve([{ reagent: byId.ch3cooh, concM: 0.1 }]);
  assert(tit.points.length > 50);
  assert(tit.points.every(p => isFinite(p.pH) && isFinite(p.beta)));

  const spec = Chem.generateSpeciationCurve(Reagents.FAMILIES.citrate);
  assert(spec.series.length === 4);
  assert(spec.pHs.length > 100);
});

// 10. Nuove funzioni: Correzione pH, Forza Ionica Target e Analisi Stabilità
test('Correzione pH esatta (con diluizione): Acetato 100 mL pH 4.76 -> pH 5.20 con NaOH 1 M', () => {
  const entries = [
    { reagent: byId.ch3cooh, concM: 0.1 },
    { reagent: byId.ch3coona, concM: 0.1 }
  ];
  const adj = Chem.solvePHAdjustment(entries, 0.1, 5.20, byId.naoh, 1.0);
  assert(adj.ok, adj.error);
  assert(adj.addedVolumeML > 0 && adj.addedVolumeML < 20);
  approx(adj.finalResult.pH, 5.20, 0.001, 'pH finale dopo correzione NaOH');
});

test('Correzione pH esatta verso il basso: Tris 500 mL pH 8.50 -> pH 7.80 con HCl 2 M (Davies ON)', () => {
  const entries = [
    { reagent: byId.tris_base, concM: 0.075 },
    { reagent: byId.tris_hcl, concM: 0.025 }
  ];
  const adj = Chem.solvePHAdjustment(entries, 0.5, 7.80, byId.hcl, 2.0, { useDavies: true });
  assert(adj.ok, adj.error);
  approx(adj.finalResult.pH, 7.80, 0.002, 'pH finale dopo correzione HCl');
});

test('Progettatore con Forza Ionica Target I = 0.150 M (Fosfato pH 7.40 + NaCl, Davies ON)', () => {
  const plan = Chem.designBuffer({
    familyId: 'phosphate',
    targetPH: 7.40,
    totalConcM: 0.02,
    volumeL: 1.0,
    mode: 'conjugate',
    reagentA: byId.nah2po4,
    reagentB: byId.na2hpo4,
    sourceA: { type: 'solid' },
    sourceB: { type: 'solid' },
    targetIonicStrength: 0.15,
    inertSalt: byId.nacl,
    useDavies: true
  });
  assert(plan.ok, plan.error);
  assert(plan.saltAmount && plan.saltAmount.grams > 0, 'Deve calcolare grammi di NaCl');
  approx(plan.verification.pH, 7.40, 0.003, 'pH con NaCl + Davies');
  approx(plan.verification.ionicStrength, 0.15, 0.003, 'Forza ionica target I = 0.15 M');
});

test('Analisi Stabilità Tampone (diluizione 1:2, 1:10, T 4..37 °C e resistenza ±0.5 pH)', () => {
  const entries = [
    { reagent: byId.tris_base, concM: 0.05 },
    { reagent: byId.tris_hcl, concM: 0.05 }
  ];
  const stab = Chem.analyzeBufferStability(entries, 0.5);
  assert(stab.temperatures.length === 4);
  assert(stab.temperatures[0].pH > stab.temperatures[3].pH + 0.8, 'Tris deve diminuire pH da 4°C a 37°C');
  assert(stab.mLHCl1M_minus05 > 5 && stab.mLNaOH1M_plus05 > 5, 'Resistenza acido/base realistica');
});

test('EDTA disodico 0.05 M -> pH acido ~4.4', () => {
  const res = Chem.solvePH([{ reagent: byId.edta_na2_2h2o, concM: 0.05 }]);
  approx(res.pH, 4.42, 0.08, 'Na2H2EDTA 0.05 M');
});

test('Henderson-Hasselbalch: Acido Lattico / Lattato (pKa 3.86) a pH 3.86 -> 50% acida, 50% salificata, rapporto 1.00', () => {
  const hh = Chem.solveHendersonHasselbalch({
    family: Reagents.FAMILIES.lactate,
    mode: 'from_ph',
    pH: 3.86,
    totalConcM: 0.1,
    volumeL: 0.5
  });
  approx(hh.pctAcid, 50.0, 0.05);
  approx(hh.pctBase, 50.0, 0.05);
  approx(hh.acidConcM, 0.05, 0.0001);
  approx(hh.baseConcM, 0.05, 0.0001);
  approx(hh.ratioBaseToAcid, 1.0, 0.001);
});

test('Henderson-Hasselbalch: Acido Lattico / Lattato a pH 4.86 (pKa+1) -> 9.09% acida, 90.91% salificata, rapporto 10.0', () => {
  const hh = Chem.solveHendersonHasselbalch({
    family: Reagents.FAMILIES.lactate,
    mode: 'from_ph',
    pH: 4.86,
    totalConcM: 0.1
  });
  approx(hh.pctAcid, 9.091, 0.05);
  approx(hh.pctBase, 90.909, 0.05);
  approx(hh.ratioBaseToAcid, 10.0, 0.01);
  approx(hh.acidConcM + hh.baseConcM, 0.1, 1e-9);
});

test('Henderson-Hasselbalch inverso: da [HLac]=0.03 M e [Lac-]=0.07 M -> pH ≈ 4.228', () => {
  const hh = Chem.solveHendersonHasselbalch({
    family: Reagents.FAMILIES.lactate,
    mode: 'from_ratio',
    acidConcM: 0.03,
    baseConcM: 0.07
  });
  approx(hh.pH, 3.86 + Math.log10(0.07 / 0.03), 0.001);
  approx(hh.ratioBaseToAcid, 0.07 / 0.03, 0.001);
});

test('Molecole organiche: Ibuprofene (pKa 4.45) a pH gastrico 2.0 (>99.6% acida) vs intestinale 7.4 (>99.8% salificata)', () => {
  const stom = Chem.solveHendersonHasselbalch({ family: Reagents.FAMILIES.ibuprofen, mode: 'from_ph', pH: 2.0, totalConcM: 0.01 });
  const intes = Chem.solveHendersonHasselbalch({ family: Reagents.FAMILIES.ibuprofen, mode: 'from_ph', pH: 7.4, totalConcM: 0.01 });
  assert(stom.pctAcid > 99.5, `Atteso >99.5% acida a pH 2, ottenuto ${stom.pctAcid}`);
  assert(intes.pctBase > 99.8, `Atteso >99.8% salificata a pH 7.4, ottenuto ${intes.pctBase}`);
});

test('Molecole organiche: Acido salicilico, Ascorbico, Sorbico, Fenolo, TFA, Anilina, Istidina e MSG', () => {
  approx(Chem.solvePH([{ reagent: byId.salicylic_acid, concM: 0.01 }]).pH, 2.55, 0.05, 'Acido salicilico 0.01 M');
  approx(Chem.solvePH([{ reagent: byId.ascorbic_acid, concM: 0.1 }]).pH, 2.55, 0.05, 'Acido ascorbico 0.1 M');
  approx(Chem.solvePH([{ reagent: byId.phenol, concM: 0.1 }]).pH, 5.50, 0.05, 'Fenolo 0.1 M');
  approx(Chem.solvePH([{ reagent: byId.aniline, concM: 0.1 }]).pH, 8.80, 0.05, 'Anilina 0.1 M');
  approx(Chem.solvePH([{ reagent: byId.l_histidine, concM: 0.05 }]).pH, 7.58, 0.05, 'L-Istidina 0.05 M (pI ~ 7.59)');
  approx(Chem.solvePH([{ reagent: byId.msg, concM: 0.1 }]).pH, 6.96, 0.06, 'Glutammato monosodico MSG 0.1 M');
  assert(Reagents.isOrganicReagent(byId.salicylic_acid) === true);
  assert(Reagents.isOrganicReagent(byId.hcl) === false);
  assert(Reagents.isOrganicReagent(byId.na2co3) === false);
});

// 11. Integrità catalogo completo e ID DOM
test('Tutti i 110+ reagenti del database calcolano pH e costanti senza errori', () => {
  for (const r of Reagents.BUILTIN_REAGENTS) {
    const info = Reagents.getReagentConstants(r);
    assert(info && info.type, `Costanti mancanti per ${r.id}`);
    const res = Chem.solvePH([{ reagent: r, concM: 0.05 }]);
    assert(isFinite(res.pH) && res.pH >= -1 && res.pH <= 15, `pH anomalo per ${r.id}: ${res.pH}`);
  }
});

test('Tutti i sistemi tampone del database hanno almeno una via di preparazione valida al proprio pKa', () => {
  for (const fam of Object.values(Reagents.FAMILIES)) {
    if (!fam.bufferable) continue;
    const targetPH = fam.pKas[0];
    const cand = Chem.getPreparationCandidates(fam.id, targetPH, Reagents.BUILTIN_REAGENTS);
    const hasWay =
      (cand.conjugate.listA.length > 0 && cand.conjugate.listB.length > 0) ||
      (cand.acidStrongBase.listA.length > 0 && cand.acidStrongBase.listB.length > 0) ||
      (cand.baseStrongAcid.listA.length > 0 && cand.baseStrongAcid.listB.length > 0);
    assert(hasWay, `Nessuna via di preparazione per famiglia ${fam.id}`);
  }
});

test('Tutti gli ID DOM referenziati in js/app.js esistono in index.html', () => {
  const fs = require('fs');
  const path = require('path');
  const html = fs.readFileSync(path.join(__dirname, '..', 'index.html'), 'utf8');
  const js = fs.readFileSync(path.join(__dirname, '..', 'js', 'app.js'), 'utf8');
  const ids = new Set([...html.matchAll(/id="([^"]+)"/g)].map(m => m[1]));
  const refs = [...js.matchAll(/getElementById\('([^']+)'\)/g)].map(m => m[1]);
  const missing = [...new Set(refs.filter(id => !ids.has(id)))];
  assert.strictEqual(missing.length, 0, `ID mancanti in index.html: ${missing.join(', ')}`);
});

test('Ogni pulsante ? (data-help-area) in index.html ha una guida completa in js/help.js', () => {
  const fs = require('fs');
  const path = require('path');
  const html = fs.readFileSync(path.join(__dirname, '..', 'index.html'), 'utf8');
  const helpJs = fs.readFileSync(path.join(__dirname, '..', 'js', 'help.js'), 'utf8');
  const helpAreas = [...new Set([...html.matchAll(/data-help-area="([^"]+)"/g)].map(m => m[1]))];
  assert(helpAreas.length >= 5, `Attese almeno 5 aree con guida ?, trovate: ${helpAreas.length}`);
  for (const area of helpAreas) {
    assert(helpJs.includes(`id: '${area}'`), `Guida mancante in js/help.js per area: ${area}`);
  }
});

console.log(`\nRisultato: ${passed} superati, ${failed} falliti.\n`);
if (failed > 0) process.exit(1);
