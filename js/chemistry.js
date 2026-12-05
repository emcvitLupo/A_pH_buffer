/**
 * pH & Buffer Lab — Motore Chimico Rigoroso
 *
 * Funzionalità:
 *  1. Risolutore esatto di equilibrio acido-base tramite bilancio di carica e bisezione (precisione < 1e-10 pH)
 *     - Acidi e basi forti (mono- e diprotici, incluso H2SO4 con 1° forte + 2° pKa = 1.99)
 *     - Acidi/basi deboli monoprotici e poliprotici (fino a N protoni)
 *     - Idrolisi di sali, anfoliti, sali misti (es. acetato di ammonio, borace) e miscele arbitrarie
 *     - Autoionizzazione dell'acqua Kw(T) e coefficienti dpKa/dT
 *     - Correzione della forza ionica opzionale tramite equazione di Davies (iterazione autoconsistente)
 *  2. Capacità tamponante esatta (Van Slyke generalizzata) e verifica Henderson-Hasselbalch
 *  3. Progettatore Tampone inverso esatto: dato pH target, V, C_tot -> concentrazioni, masse (g) e volumi (mL)
 *     per 3 vie di sintesi: Coppia coniugata | Acido + Base forte | Base + Acido forte
 *  4. Generatore di curve di titolazione (pH & beta vs titolante) e diagrammi di speciazione alpha(pH)
 */
(function (root) {
  'use strict';

  const ReagentsMod = (typeof module !== 'undefined' && module.exports)
    ? require('./reagents.js')
    : root.PHLabReagents;

  const LN10 = Math.LN10;

  /**
   * pKw(T) per acqua pura tra 0 °C e 60 °C (interpolazione accurata su dati IAPWS/Bandura-Lvov).
   * Valori di controllo: 0°C -> 14.944, 20°C -> 14.167, 25°C -> 13.997, 37°C -> 13.620, 50°C -> 13.262.
   */
  function getPKw(tempC) {
    const T = (typeof tempC === 'number' && !isNaN(tempC)) ? tempC : 25;
    const TK = T + 273.15;
    // Harned & Robinson / Marshall-Franck empirical fit valid 0..100 °C
    return 4470.99 / TK - 6.0875 + 0.01706 * TK;
  }

  /**
   * Costante A di Debye-Hückel dipendente dalla temperatura (0..60 °C).
   * A(25 °C) ≈ 0.5092.
   */
  function getDebyeA(tempC) {
    const T = (typeof tempC === 'number' && !isNaN(tempC)) ? tempC : 25;
    return 0.4918 + 0.0006614 * T + 4.975e-6 * T * T;
  }

  /**
   * log10(gamma_z) secondo l'equazione di Davies a temperatura T e forza ionica I (M).
   */
  function daviesLogGamma(z, I, tempC) {
    if (!z || I <= 1e-12) return 0;
    const A = getDebyeA(tempC);
    const sqrtI = Math.sqrt(Math.max(0, I));
    return -A * z * z * (sqrtI / (1 + sqrtI) - 0.3 * I);
  }

  /**
   * pKa corretti per temperatura (e opzionalmente per forza ionica via Davies).
   * Restituisce array di pKa apparenti misti: pKa_app_j = pKa_T_j + log10(gamma_{z_j}) - log10(gamma_{z_{j-1}})
   * tali che [H_{n-j}A] / [H_{n-j+1}A] = 10^(pH - pKa_app_j), con pH = -log10(a_H+).
   */
  function getEffectivePKas(family, tempC, useDavies, ionicStrength) {
    const T = (typeof tempC === 'number' && !isNaN(tempC)) ? tempC : 25;
    const dT = T - 25;
    const I = useDavies ? Math.max(0, ionicStrength || 0) : 0;

    return family.pKas.map((pk25, idx) => {
      const slope = (family.dpKa_dT && family.dpKa_dT[idx]) ? family.dpKa_dT[idx] : 0;
      let pk = pk25 + slope * dT;
      if (useDavies && I > 1e-12) {
        const zAcid = family.z0 - idx;
        const zBase = family.z0 - (idx + 1);
        pk += daviesLogGamma(zBase, I, T) - daviesLogGamma(zAcid, I, T);
      }
      return pk;
    });
  }

  /**
   * Calcola le frazioni molari alpha_0 .. alpha_n per una famiglia a un dato pH,
   * in modo numericamente stabile (evitando overflow/underflow con log-sum-exp).
   */
  function computeAlphas(pH, effectivePKas) {
    const n = effectivePKas.length;
    if (n === 0) return [1];

    // log10(r_j) dove r_0 = 1 e r_j = prod_{k=1..j} 10^(pH - pKa_k)
    const logR = new Array(n + 1);
    logR[0] = 0;
    let maxLog = 0;
    for (let j = 1; j <= n; j++) {
      logR[j] = logR[j - 1] + (pH - effectivePKas[j - 1]);
      if (logR[j] > maxLog) maxLog = logR[j];
    }

    const weights = new Array(n + 1);
    let sum = 0;
    for (let j = 0; j <= n; j++) {
      const diff = logR[j] - maxLog;
      const w = diff < -300 ? 0 : Math.pow(10, diff);
      weights[j] = w;
      sum += w;
    }

    return weights.map(w => w / sum);
  }

  /**
   * Calcola carica media z_bar, varianza di carica varZ e contributo alla forza ionica 0.5*sum(alpha_j * z_j^2)
   * per una famiglia a un dato pH.
   */
  function familyMoments(family, pH, effectivePKas) {
    const alphas = computeAlphas(pH, effectivePKas);
    let meanZ = 0;
    let meanZ2 = 0;
    for (let j = 0; j < alphas.length; j++) {
      const z = family.z0 - j;
      meanZ += alphas[j] * z;
      meanZ2 += alphas[j] * z * z;
    }
    const varZ = Math.max(0, meanZ2 - meanZ * meanZ);
    return { alphas, meanZ, meanZ2, varZ };
  }

  /**
   * Aggrega una lista di voci { reagent, concM } in:
   *  - familyConcs: Map(familyId -> C_tot)
   *  - qSpec: somma cariche spettatrici (mol/L)
   *  - iSpec: contributo ioni spettatori alla forza ionica (mol/L)
   */
  function aggregateSolution(entries, familiesMap) {
    const fams = familiesMap || ReagentsMod.FAMILIES;
    const familyConcs = {};
    let qSpec = 0;
    let iSpec = 0;

    for (const entry of entries) {
      const c = Number(entry.concM) || 0;
      if (c <= 0) continue;
      const r = entry.reagent;
      if (!r) continue;

      qSpec += c * (r.counterCharge || 0);

      if (r.spectatorIons && r.spectatorIons.length > 0) {
        for (const ion of r.spectatorIons) {
          iSpec += 0.5 * c * (ion.stoich || 1) * ion.z * ion.z;
        }
      } else if (r.counterCharge) {
        // Fallback: assumi controione monovalente
        iSpec += 0.5 * c * Math.abs(r.counterCharge);
      }

      if (r.components && r.components.length > 0) {
        for (const comp of r.components) {
          if (!fams[comp.familyId]) continue;
          familyConcs[comp.familyId] = (familyConcs[comp.familyId] || 0) + c * (comp.stoich || 1);
        }
      }
    }

    return { familyConcs, qSpec, iSpec };
  }

  /**
   * Risolve il pH a forza ionica fissata I tramite bisezione sul bilancio di carica.
   * Bilancio di carica: [H+] - [OH-] + Q_spec + sum_f C_f * z_bar_f(pH) = 0
   */
  function solvePHAtFixedI(agg, familiesMap, tempC, useDavies, ionicStrength) {
    const pKw = getPKw(tempC);
    const gamma1 = useDavies ? Math.pow(10, daviesLogGamma(1, ionicStrength, tempC)) : 1;

    const famIds = Object.keys(agg.familyConcs);
    const famList = famIds.map(id => {
      const fam = familiesMap[id];
      return {
        fam,
        C: agg.familyConcs[id],
        pKas: getEffectivePKas(fam, tempC, useDavies, ionicStrength)
      };
    });

    function chargeBalance(pH) {
      const cH = Math.pow(10, -pH) / gamma1;
      const cOH = Math.pow(10, pH - pKw) / gamma1;
      let sum = cH - cOH + agg.qSpec;
      for (let i = 0; i < famList.length; i++) {
        const item = famList[i];
        const m = familyMoments(item.fam, pH, item.pKas);
        sum += item.C * m.meanZ;
      }
      return sum;
    }

    // Intervallo garantito: f(lo) > 0, f(hi) < 0
    let lo = -2.0;
    let hi = 16.5;
    if (chargeBalance(lo) < 0) lo = -5.0;
    if (chargeBalance(hi) > 0) hi = 19.0;

    for (let iter = 0; iter < 85; iter++) {
      const mid = 0.5 * (lo + hi);
      const val = chargeBalance(mid);
      if (val > 0) {
        lo = mid;
      } else {
        hi = mid;
      }
      if (hi - lo < 1e-12) break;
    }

    const pH = 0.5 * (lo + hi);
    const cH = Math.pow(10, -pH) / gamma1;
    const cOH = Math.pow(10, pH - pKw) / gamma1;

    // Calcola nuova forza ionica I, capacità tamponante beta e distribuzione specie
    let I = agg.iSpec + 0.5 * (cH + cOH);
    let betaTerm = cH + cOH;
    const speciesBreakdown = [];

    for (const item of famList) {
      const m = familyMoments(item.fam, pH, item.pKas);
      I += 0.5 * item.C * m.meanZ2;
      betaTerm += item.C * m.varZ;
      speciesBreakdown.push({
        familyId: item.fam.id,
        familyName: item.fam.name,
        totalConc: item.C,
        effectivePKas: item.pKas,
        alphas: m.alphas,
        species: m.alphas.map((a, j) => ({
          name: (item.fam.speciesNames && item.fam.speciesNames[j]) ? item.fam.speciesNames[j] : `H${item.fam.pKas.length - j}A`,
          charge: item.fam.z0 - j,
          alpha: a,
          conc: item.C * a
        }))
      });
    }

    const beta = LN10 * betaTerm;

    return {
      pH,
      pOH: pKw - pH,
      pKw,
      cH,
      cOH,
      aH: Math.pow(10, -pH),
      gamma1,
      ionicStrength: I,
      bufferCapacity: beta,
      speciesBreakdown
    };
  }

  /**
   * Funzione principale: calcola pH e tutte le proprietà chimico-fisiche di una soluzione.
   *
   * @param {Array<{reagent: Object, concM: number}>} entries
   * @param {Object} options { tempC=25, useDavies=false, familiesMap }
   */
  function solvePH(entries, options) {
    const opts = options || {};
    const tempC = (typeof opts.tempC === 'number' && !isNaN(opts.tempC)) ? opts.tempC : 25;
    const useDavies = !!opts.useDavies;
    const fams = opts.familiesMap || ReagentsMod.FAMILIES;

    const agg = aggregateSolution(entries || [], fams);

    let result;
    if (!useDavies) {
      result = solvePHAtFixedI(agg, fams, tempC, false, 0);
    } else {
      let I = Math.max(0, agg.iSpec);
      for (let k = 0; k < 25; k++) {
        result = solvePHAtFixedI(agg, fams, tempC, true, I);
        const nextI = Math.min(result.ionicStrength, 2.0); // evita esplosione Davies a I estreme
        if (Math.abs(nextI - I) < 1e-8) {
          I = nextI;
          break;
        }
        // smorzamento 0.6 per convergenza dolce anche a forza ionica elevata
        I = 0.6 * nextI + 0.4 * I;
      }
      result = solvePHAtFixedI(agg, fams, tempC, true, I);
    }

    // Analisi Henderson-Hasselbalch (se c'è una famiglia tampone predominante con 2 specie significative)
    let hhCheck = null;
    if (result.speciesBreakdown.length === 1) {
      const sb = result.speciesBreakdown[0];
      // Trova la coppia adiacente (j-1, j) con maggiore peso combinato
      let bestIdx = -1;
      let bestSum = 0;
      for (let j = 1; j < sb.species.length; j++) {
        const pairSum = sb.alphas[j - 1] + sb.alphas[j];
        if (pairSum > bestSum) {
          bestSum = pairSum;
          bestIdx = j;
        }
      }
      if (bestIdx >= 1) {
        const acidSp = sb.species[bestIdx - 1];
        const baseSp = sb.species[bestIdx];
        const pKaEff = sb.effectivePKas[bestIdx - 1];
        const ratio = acidSp.conc > 1e-18 ? baseSp.conc / acidSp.conc : Infinity;
        const deltaPKa = Math.abs(result.pH - pKaEff);
        hhCheck = {
          acidName: acidSp.name,
          baseName: baseSp.name,
          pKa: pKaEff,
          ratio,
          inBufferRange: deltaPKa <= 1.0 && sb.totalConc >= 1e-4 && acidSp.alpha >= 0.05 && baseSp.alpha >= 0.05,
          deltaPKa
        };
      }
    }

    const warnings = [];
    if (useDavies && result.ionicStrength > 0.5) {
      warnings.push('Forza ionica superiore a 0.5 M: l’equazione di Davies è un’approssimazione oltre 0.5 M.');
    }

    return Object.assign(result, {
      tempC,
      useDavies,
      qSpec: agg.qSpec,
      hhCheck,
      warnings
    });
  }

  /**
   * Classifica tutti i sistemi tampone in base alla vicinanza al pH target.
   */
  function suggestBufferSystems(targetPH, options) {
    const opts = options || {};
    const tempC = (typeof opts.tempC === 'number' && !isNaN(opts.tempC)) ? opts.tempC : 25;
    const fams = opts.familiesMap || ReagentsMod.FAMILIES;

    const results = [];
    for (const famId of Object.keys(fams)) {
      const fam = fams[famId];
      if (!fam.bufferable) continue;
      const pKasT = getEffectivePKas(fam, tempC, false, 0);

      // Trova il pKa più vicino al pH target
      let bestIdx = 0;
      let minDist = Infinity;
      for (let i = 0; i < pKasT.length; i++) {
        const d = Math.abs(targetPH - pKasT[i]);
        if (d < minDist) {
          minDist = d;
          bestIdx = i;
        }
      }

      const activePKa = pKasT[bestIdx];
      const activeKa = Math.pow(10, -activePKa);
      const pKw = getPKw(tempC);
      const activePKb = pKw - activePKa;
      const activeKb = Math.pow(10, -activePKb);

      let rating = 'out';
      let ratingLabel = 'Fuori range';
      if (minDist <= 0.5) {
        rating = 'optimal';
        ratingLabel = 'Ottimale';
      } else if (minDist <= 1.0) {
        rating = 'good';
        ratingLabel = 'Valido';
      }

      results.push({
        familyId: fam.id,
        name: fam.name,
        family: fam,
        pKasT,
        activePKaIndex: bestIdx,
        activePKa,
        activeKa,
        activePKb,
        activeKb,
        distance: minDist,
        rating,
        ratingLabel,
        rangeMin: Math.max(0, +(activePKa - 1).toFixed(2)),
        rangeMax: Math.min(14, +(activePKa + 1).toFixed(2))
      });
    }

    results.sort((a, b) => a.distance - b.distance);
    return results;
  }

  /**
   * Restituisce i reagenti candidati per una famiglia e una via di preparazione:
   *  - mode 'conjugate': coppia (reagentA, reagentB) che abbraccia il pH target (counterCharge diversi, preferibilmente j e j+1)
   *  - mode 'acid_strong_base': forma più acida disponibile della famiglia + base forte (NaOH, KOH, ...)
   *  - mode 'base_strong_acid': forma più basica disponibile della famiglia + acido forte monoprotico (HCl, HNO3, ...)
   */
  function getPreparationCandidates(familyId, targetPH, allReagents, familiesMap, tempC) {
    const fams = familiesMap || ReagentsMod.FAMILIES;
    const fam = fams[familyId];
    if (!fam) return { conjugate: { listA: [], listB: [] }, acidStrongBase: { listA: [], listB: [] }, baseStrongAcid: { listA: [], listB: [] } };

    const pKasT = getEffectivePKas(fam, tempC || 25, false, 0);
    // Trova l'indice k del pKa più vicino al targetPH -> specie ideali j = k (acida) e j = k + 1 (basica)
    let k = 0;
    let bestD = Infinity;
    for (let i = 0; i < pKasT.length; i++) {
      const d = Math.abs(targetPH - pKasT[i]);
      if (d < bestD) { bestD = d; k = i; }
    }

    // Reagenti mono-famiglia appartenenti a familyId (escludiamo sali doppi con altre famiglie)
    const famReagents = allReagents.filter(r =>
      r.components && r.components.length === 1 && r.components[0].familyId === familyId
    );

    // Calcola carica spettatrice effettiva per mole di famiglia (q_per_fam = counterCharge / stoich)
    const withQ = famReagents.map(r => ({
      reagent: r,
      stoich: r.components[0].stoich || 1,
      qPerFam: (r.counterCharge || 0) / (r.components[0].stoich || 1),
      speciesIndex: typeof r.speciesIndex === 'number' ? r.speciesIndex : 0
    }));

    // 1. Coppia coniugata: cerca acidi con qPerFam <= target e basi con qPerFam > target
    // Idealmente speciesIndex <= k per A e speciesIndex >= k+1 per B (preferendo adiacenti k e k+1)
    const exactA = withQ.filter(x => x.speciesIndex === k && x.stoich === 1).map(x => x.reagent);
    const exactB = withQ.filter(x => x.speciesIndex === k + 1 && x.stoich === 1).map(x => x.reagent);

    let listA = exactA;
    let listB = exactB;

    // Fallback generale: qualsiasi coppia con qPerFam_A < qPerFam_B che possa generare la carica richiesta
    if (listA.length === 0 || listB.length === 0) {
      const sorted = withQ.slice().sort((a, b) => a.qPerFam - b.qPerFam);
      if (sorted.length >= 2) {
        const minQ = sorted[0].qPerFam;
        const maxQ = sorted[sorted.length - 1].qPerFam;
        if (maxQ > minQ + 1e-9) {
          // Dividi attorno al punto medio o rispetto a k
          listA = sorted.filter(x => x.qPerFam < maxQ - 1e-9).map(x => x.reagent);
          listB = sorted.filter(x => x.qPerFam > minQ + 1e-9).map(x => x.reagent);
        }
      }
    }

    // 2. Forma acida + Base forte: qualsiasi forma con qPerFam minore della carica richiesta (in pratica speciesIndex <= k, ordinate dalla più vicina a k)
    const acidForms = withQ
      .filter(x => x.speciesIndex <= k)
      .sort((a, b) => Math.abs(k - a.speciesIndex) - Math.abs(k - b.speciesIndex))
      .map(x => x.reagent);
    const strongBases = allReagents.filter(r => r.category === 'strong_base' && r.strongBaseEq > 0);

    // 3. Forma basica + Acido forte: qualsiasi forma con speciesIndex >= k+1 (ordinate dalla più vicina a k+1)
    const baseForms = withQ
      .filter(x => x.speciesIndex >= k + 1)
      .sort((a, b) => Math.abs((k + 1) - a.speciesIndex) - Math.abs((k + 1) - b.speciesIndex))
      .map(x => x.reagent);
    const strongAcids = allReagents.filter(r => r.category === 'strong_acid' && r.strongAcidEq > 0);

    return {
      activePKaIndex: k,
      conjugate: { listA, listB },
      acidStrongBase: {
        listA: acidForms.length > 0 ? acidForms : withQ.slice().sort((a, b) => a.qPerFam - b.qPerFam).map(x => x.reagent),
        listB: strongBases
      },
      baseStrongAcid: {
        listA: baseForms.length > 0 ? baseForms : withQ.slice().sort((a, b) => b.qPerFam - a.qPerFam).map(x => x.reagent),
        listB: strongAcids
      }
    };
  }

  /**
   * Calcola la quantità fisica (massa in g oppure volume in mL) necessaria per una concentrazione c (mol/L)
   * in un volume finale V_L (litri), secondo la sorgente specificata.
   *
   * source: { type: 'solid'|'stock_M'|'liquid_pct', purityPct, stockM, density }
   */
  function computeReagentAmount(reagent, concM, volumeL, source) {
    const moles = concM * volumeL;
    const src = source || { type: reagent.state === 'liquid' ? 'liquid_pct' : 'solid' };

    if (src.type === 'solid') {
      const purity = Math.max(0.1, Math.min(100, Number(src.purityPct) || reagent.purityDefault || 100));
      const pureGrams = moles * reagent.mw;
      const actualGrams = pureGrams / (purity / 100);
      return {
        type: 'solid',
        moles,
        concM,
        pureGrams,
        grams: actualGrams,
        mg: actualGrams * 1000,
        purityPct: purity,
        volumeML: 0
      };
    }

    if (src.type === 'liquid_pct') {
      const pct = Math.max(0.1, Math.min(100, Number(src.purityPct) || reagent.purityDefault || 100));
      const density = Math.max(0.1, Number(src.density) || reagent.density || 1.0);
      const eqM = ReagentsMod.liquidStockMolarity(pct, density, reagent.mw);
      const volumeML = eqM > 0 ? (moles / eqM) * 1000 : 0;
      const gramsLiquid = volumeML * density;
      return {
        type: 'liquid_pct',
        moles,
        concM,
        purityPct: pct,
        density,
        stockM: eqM,
        volumeML,
        gramsLiquid
      };
    }

    // stock_M
    const stockM = Math.max(1e-9, Number(src.stockM) || 1.0);
    const volumeML = (moles / stockM) * 1000;
    return {
      type: 'stock_M',
      moles,
      concM,
      stockM,
      volumeML
    };
  }

  /**
   * PROGETTATORE TAMPONE ESATTO (Inverso)
   * Calcola le concentrazioni esatte cA e cB dei due reagenti per ottenere targetPH
   * al volume finale volumeL e concentrazione totale del sistema tampone totalConcM.
   *
   * @param {Object} params
   *   - familyId: string
   *   - targetPH: number
   *   - totalConcM: number (mol/L di sistema tampone totale)
   *   - volumeL: number (litri)
   *   - mode: 'conjugate' | 'acid_strong_base' | 'base_strong_acid'
   *   - reagentA: Object (forma acida, o base nel caso base_strong_acid)
   *   - reagentB: Object (forma basica, o base forte / acido forte)
   *   - sourceA, sourceB: configurazione solido / stock_M / liquid_pct
   *   - tempC: number (default 25)
   *   - useDavies: boolean (default false)
   *   - familiesMap: Object (opzionale)
   */
  function designBuffer(params) {
    const fams = params.familiesMap || ReagentsMod.FAMILIES;
    const fam = fams[params.familyId];
    const tempC = (typeof params.tempC === 'number' && !isNaN(params.tempC)) ? params.tempC : 25;
    const useDavies = !!params.useDavies;
    const pH = Number(params.targetPH);
    const Ctot = Number(params.totalConcM);
    const volumeL = Number(params.volumeL);
    const mode = params.mode || 'conjugate';
    const rA = params.reagentA;
    const rB = params.reagentB;

    if (!fam || !rA || !rB || !(Ctot > 0) || !(volumeL > 0) || isNaN(pH)) {
      return { ok: false, error: 'Parametri incompleti o non validi.' };
    }

    const pKw = getPKw(tempC);

    function solveConcentrationsAtI(I) {
      const gamma1 = useDavies ? Math.pow(10, daviesLogGamma(1, I, tempC)) : 1;
      const pKasEff = getEffectivePKas(fam, tempC, useDavies, I);
      const m = familyMoments(fam, pH, pKasEff);

      const cH = Math.pow(10, -pH) / gamma1;
      const cOH = Math.pow(10, pH - pKw) / gamma1;

      // Carica spettatrice netta richiesta dal bilancio di carica esatto:
      const qSpecReq = -(cH - cOH + Ctot * m.meanZ);

      let cA = 0;
      let cB = 0;

      const stoichA = (rA.components && rA.components[0]) ? (rA.components[0].stoich || 1) : 1;
      const qA = rA.counterCharge || 0;

      if (mode === 'conjugate') {
        const stoichB = (rB.components && rB.components[0]) ? (rB.components[0].stoich || 1) : 1;
        const qB = rB.counterCharge || 0;
        // Sistema lineare 2x2:
        //   stoichA * cA + stoichB * cB = Ctot
        //   qA * cA + qB * cB = qSpecReq
        const det = stoichA * qB - stoichB * qA;
        if (Math.abs(det) < 1e-12) {
          return { infeasible: true, reason: 'I due reagenti selezionati hanno la stessa carica effettiva: scegli una coppia coniugata distinta.' };
        }
        cA = (Ctot * qB - stoichB * qSpecReq) / det;
        cB = (stoichA * qSpecReq - qA * Ctot) / det;
      } else if (mode === 'acid_strong_base') {
        const qB = rB.counterCharge || (rB.strongBaseEq || 1);
        cA = Ctot / stoichA;
        cB = (qSpecReq - cA * qA) / qB;
      } else if (mode === 'base_strong_acid') {
        const qB = rB.counterCharge || -(rB.strongAcidEq || 1);
        cA = Ctot / stoichA;
        cB = (qSpecReq - cA * qA) / qB;
      }

      return { cA, cB, qSpecReq, pKasEff, moments: m, cH, cOH };
    }

    // Iterazione fissa su I se Davies è attivo
    let I = 0;
    let sol = null;
    const maxIter = useDavies ? 25 : 1;
    for (let iter = 0; iter < maxIter; iter++) {
      sol = solveConcentrationsAtI(I);
      if (sol.infeasible) {
        return { ok: false, error: sol.reason };
      }
      if (!useDavies) break;

      // Se momentaneamente negativo durante iterazione, clamp per stimare I
      const cApos = Math.max(0, sol.cA);
      const cBpos = Math.max(0, sol.cB);
      const agg = aggregateSolution([
        { reagent: rA, concM: cApos },
        { reagent: rB, concM: cBpos }
      ], fams);
      const nextI = Math.min(2.0, agg.iSpec + 0.5 * (sol.cH + sol.cOH + Ctot * sol.moments.meanZ2));
      if (Math.abs(nextI - I) < 1e-8) {
        I = nextI;
        break;
      }
      I = 0.6 * nextI + 0.4 * I;
    }

    sol = solveConcentrationsAtI(I);
    if (sol.infeasible) return { ok: false, error: sol.reason };

    const tol = -1e-9;
    if (sol.cA < tol || sol.cB < tol) {
      let hint = '';
      if (mode === 'conjugate') {
        hint = sol.cB < 0
          ? `Il pH target (${pH.toFixed(2)}) è troppo acido per questa coppia: prova ad abbassare la specie acida o usa "${rA.formula} + Acido forte".`
          : `Il pH target (${pH.toFixed(2)}) è troppo basico per questa coppia: prova a usare "${rB.formula} + Base forte" o una coppia con pKa superiore.`;
      } else if (mode === 'acid_strong_base') {
        hint = `La soluzione di solo ${rA.formula} (${Ctot} M) è già più basica del pH ${pH.toFixed(2)}. Passa alla modalità "Base + Acido forte" oppure scegli una forma più protonata.`;
      } else {
        hint = `La soluzione di solo ${rA.formula} (${Ctot} M) è già più acida del pH ${pH.toFixed(2)}. Passa alla modalità "Acido + Base forte" oppure scegli una forma più basica.`;
      }
      return { ok: false, error: hint };
    }

    const cA = Math.max(0, sol.cA);
    const cB = Math.max(0, sol.cB);

    // Gestione opzionale Forza Ionica Target con sale inerte (NaCl / KCl)
    let saltConcM = 0;
    let saltAmount = null;
    let ionicShortfall = false;
    const targetI = Number(params.targetIonicStrength) || 0;
    const inertSalt = params.inertSalt || null;

    if (targetI > 0 && inertSalt) {
      // Se Davies è attivo, ricalcola cA, cB con I fissato a targetI (autoconsistente!)
      if (useDavies) {
        const solAtTargetI = solveConcentrationsAtI(targetI);
        if (!solAtTargetI.infeasible && solAtTargetI.cA >= tol && solAtTargetI.cB >= tol) {
          sol = solAtTargetI;
        }
      }
      const cA_eff = Math.max(0, sol.cA);
      const cB_eff = Math.max(0, sol.cB);
      const baseRes = solvePH(
        [
          { reagent: rA, concM: cA_eff },
          { reagent: rB, concM: cB_eff }
        ],
        { tempC, useDavies, familiesMap: fams }
      );
      const baseI = baseRes.ionicStrength;
      if (targetI > baseI + 1e-6) {
        // Per elettrolita 1:1 (NaCl, KCl) 1 M aggiunge I = 1 M
        saltConcM = targetI - baseI;
        saltAmount = computeReagentAmount(inertSalt, saltConcM, volumeL, { type: 'solid', purityPct: inertSalt.purityDefault || 99.5 });
      } else if (baseI > targetI + 1e-4) {
        ionicShortfall = true;
      }
    }

    const finalCA = Math.max(0, sol.cA);
    const finalCB = Math.max(0, sol.cB);

    const amountA = computeReagentAmount(rA, finalCA, volumeL, params.sourceA);
    const amountB = computeReagentAmount(rB, finalCB, volumeL, params.sourceB);

    const totalVolumeML = volumeL * 1000;
    const liquidAddedML = (amountA.volumeML || 0) + (amountB.volumeML || 0);
    const waterToAddML = totalVolumeML - liquidAddedML;

    const warnings = [];
    if (waterToAddML < -1e-6) {
      warnings.push(
        `Attenzione: la somma dei volumi delle soluzioni madre (${liquidAddedML.toFixed(2)} mL) supera il volume finale desiderato (${totalVolumeML.toFixed(1)} mL)! Aumenta la concentrazione delle soluzioni madre o usa reagenti solidi.`
      );
    }
    if (ionicShortfall) {
      warnings.push(
        `La forza ionica intrinseca del tampone supera già il target richiesto (${targetI.toFixed(3)} M): non è stato aggiunto ${inertSalt.formula}. Riduci la concentrazione del tampone se vuoi una forza ionica inferiore.`
      );
    }

    // Verifica round-trip tramite risolutore esatto in avanti!
    const verifyEntries = [
      { reagent: rA, concM: finalCA },
      { reagent: rB, concM: finalCB }
    ];
    if (saltConcM > 0 && inertSalt) {
      verifyEntries.push({ reagent: inertSalt, concM: saltConcM });
    }
    const verification = solvePH(verifyEntries, { tempC, useDavies, familiesMap: fams });

    // Controllo distanza dal pKa effettivo più vicino
    let nearestPKa = sol.pKasEff[0];
    let minD = Math.abs(pH - nearestPKa);
    let nearestIdx = 0;
    for (let i = 1; i < sol.pKasEff.length; i++) {
      const d = Math.abs(pH - sol.pKasEff[i]);
      if (d < minD) { minD = d; nearestPKa = sol.pKasEff[i]; nearestIdx = i; }
    }

    if (minD > 1.0) {
      warnings.push(
        `Il pH target (${pH.toFixed(2)}) dista ${minD.toFixed(2)} unità dal pKa più vicino (${nearestPKa.toFixed(2)}): la capacità tamponante sarà ridotta.`
      );
    }
    if (useDavies && verification.ionicStrength > 0.5) {
      warnings.push('Forza ionica superiore a 0.5 M: verifica il pH finale al pH-metro dopo la preparazione.');
    }

    const ratioBaseAcid = Math.pow(10, pH - nearestPKa);

    return {
      ok: true,
      family: fam,
      mode,
      targetPH: pH,
      totalConcM: Ctot,
      volumeL,
      totalVolumeML,
      reagentA: rA,
      reagentB: rB,
      amountA,
      amountB,
      inertSalt: saltAmount ? inertSalt : null,
      saltAmount,
      targetIonicStrength: targetI,
      liquidAddedML,
      waterToAddML: Math.max(0, waterToAddML),
      volumeOverflow: waterToAddML < -1e-6,
      nearestPKa,
      nearestPKaIndex: nearestIdx,
      ratioBaseAcid,
      verification,
      warnings
    };
  }

  /**
   * CORREZIONE pH ESATTA (inclusa diluizione!):
   * Calcola il volume esatto V_tit (in mL) di un titolante forte (NaOH, KOH, HCl, HNO3...)
   * a molarità titrantM da aggiungere a volumeL (litri) della soluzione corrente `entries`
   * per raggiungere `targetPH`.
   */
  function solvePHAdjustment(entries, volumeL, targetPH, titrantReagent, titrantM, options) {
    const opts = options || {};
    const tempC = (typeof opts.tempC === 'number' && !isNaN(opts.tempC)) ? opts.tempC : 25;
    const useDavies = !!opts.useDavies;
    const fams = opts.familiesMap || ReagentsMod.FAMILIES;

    if (!titrantReagent || !(titrantM > 0) || !(volumeL > 0) || !isFinite(targetPH)) {
      return { ok: false, error: 'Parametri di correzione non validi.' };
    }

    const current = solvePH(entries, { tempC, useDavies, familiesMap: fams });
    const diff = targetPH - current.pH;
    if (Math.abs(diff) < 1e-4) {
      return {
        ok: true,
        alreadyAtTarget: true,
        currentPH: current.pH,
        targetPH,
        addedVolumeML: 0,
        newVolumeML: volumeL * 1000,
        molesAdded: 0,
        finalResult: current
      };
    }

    const isBaseTitrant = (titrantReagent.counterCharge || 0) > 0;
    if (diff > 0 && !isBaseTitrant) {
      return { ok: false, error: `Per alzare il pH da ${current.pH.toFixed(2)} a ${targetPH.toFixed(2)} occorre aggiungere una base forte (es. NaOH o KOH).` };
    }
    if (diff < 0 && isBaseTitrant) {
      return { ok: false, error: `Per abbassare il pH da ${current.pH.toFixed(2)} a ${targetPH.toFixed(2)} occorre aggiungere un acido forte (es. HCl o HNO₃).` };
    }

    function evalAtVolumeL(vAddL) {
      const vNew = volumeL + vAddL;
      const scale = volumeL / vNew;
      const sim = entries.map(e => ({ reagent: e.reagent, concM: e.concM * scale }));
      sim.push({ reagent: titrantReagent, concM: (titrantM * vAddL) / vNew });
      return solvePH(sim, { tempC, useDavies, familiesMap: fams });
    }

    // Trova estremo superiore tramite raddoppio
    let lo = 0;
    let hi = Math.max(volumeL * 0.01, 1e-6);
    const maxV = volumeL * 50; // max 50x il volume iniziale
    let hiRes = evalAtVolumeL(hi);
    while ((isBaseTitrant ? hiRes.pH < targetPH : hiRes.pH > targetPH) && hi < maxV) {
      hi *= 2;
      hiRes = evalAtVolumeL(hi);
    }

    if (isBaseTitrant ? hiRes.pH < targetPH : hiRes.pH > targetPH) {
      return {
        ok: false,
        error: `Impossibile raggiungere pH ${targetPH.toFixed(2)} con ${titrantReagent.formula} ${titrantM} M (concentrazione del titolante troppo bassa rispetto al pH desiderato).`
      };
    }

    for (let iter = 0; iter < 65; iter++) {
      const mid = 0.5 * (lo + hi);
      const r = evalAtVolumeL(mid);
      if (isBaseTitrant ? r.pH < targetPH : r.pH > targetPH) {
        lo = mid;
      } else {
        hi = mid;
      }
      if ((hi - lo) / Math.max(1e-9, hi) < 1e-8) break;
    }

    const vOptL = 0.5 * (lo + hi);
    const finalResult = evalAtVolumeL(vOptL);

    return {
      ok: true,
      alreadyAtTarget: false,
      currentPH: current.pH,
      targetPH,
      titrantReagent,
      titrantM,
      addedVolumeML: vOptL * 1000,
      newVolumeML: (volumeL + vOptL) * 1000,
      molesAdded: vOptL * titrantM,
      finalResult
    };
  }

  /**
   * ANALISI STABILITÀ TAMPONE:
   * Simula automaticamente:
   *  - Effetto diluizione (1:2 e 1:10)
   *  - Effetto temperatura (4 °C, 20 °C, 25 °C, 37 °C)
   *  - Resistenza pratica: mL di HCl 1 M o NaOH 1 M assorbibili prima che |ΔpH| = 0.5
   */
  function analyzeBufferStability(entries, volumeL, options) {
    const opts = options || {};
    const tempC = (typeof opts.tempC === 'number' && !isNaN(opts.tempC)) ? opts.tempC : 25;
    const useDavies = !!opts.useDavies;
    const fams = opts.familiesMap || ReagentsMod.FAMILIES;

    const base = solvePH(entries, { tempC, useDavies, familiesMap: fams });

    // Diluizioni 1:2 e 1:10
    const dil2 = solvePH(entries.map(e => ({ reagent: e.reagent, concM: e.concM / 2 })), { tempC, useDavies, familiesMap: fams });
    const dil10 = solvePH(entries.map(e => ({ reagent: e.reagent, concM: e.concM / 10 })), { tempC, useDavies, familiesMap: fams });

    // Sensibilità termica
    const temps = [4, 20, 25, 37].map(T => ({
      tempC: T,
      pH: solvePH(entries, { tempC: T, useDavies, familiesMap: fams }).pH
    }));

    // Resistenza a ±0.5 pH con HCl 1 M e NaOH 1 M
    const vHCl = { formula: 'HCl', counterCharge: -1, spectatorIons: [{ z: -1, stoich: 1 }], components: [] };
    const vNaOH = { formula: 'NaOH', counterCharge: 1, spectatorIons: [{ z: 1, stoich: 1 }], components: [] };

    const acidShift = solvePHAdjustment(entries, volumeL, Math.max(0.5, base.pH - 0.5), vHCl, 1.0, { tempC, useDavies, familiesMap: fams });
    const baseShift = solvePHAdjustment(entries, volumeL, Math.min(13.5, base.pH + 0.5), vNaOH, 1.0, { tempC, useDavies, familiesMap: fams });

    return {
      basePH: base.pH,
      dil2PH: dil2.pH,
      dil2Delta: dil2.pH - base.pH,
      dil10PH: dil10.pH,
      dil10Delta: dil10.pH - base.pH,
      temperatures: temps,
      mLHCl1M_minus05: acidShift.ok ? acidShift.addedVolumeML : null,
      mLNaOH1M_plus05: baseShift.ok ? baseShift.addedVolumeML : null
    };
  }

  /**
   * Genera la curva di titolazione (pH e capacità tamponante beta) aggiungendo
   * acido forte (valori negativi di deltaQ) o base forte (valori positivi di deltaQ)
   * alla soluzione corrente.
   */
  function generateTitrationCurve(entries, options) {
    const opts = options || {};
    const tempC = (typeof opts.tempC === 'number' && !isNaN(opts.tempC)) ? opts.tempC : 25;
    const useDavies = !!opts.useDavies;
    const fams = opts.familiesMap || ReagentsMod.FAMILIES;

    const baseResult = solvePH(entries, { tempC, useDavies, familiesMap: fams });
    const agg = aggregateSolution(entries, fams);

    // Determina una scala naturale di titolante (mol/L di acido/base forte aggiunti senza diluizione o con C_ref)
    let totalActiveC = 0;
    for (const k of Object.keys(agg.familyConcs)) {
      totalActiveC += agg.familyConcs[k] * (fams[k].pKas.length);
    }
    if (totalActiveC < 1e-6) {
      totalActiveC = Math.max(Math.abs(agg.qSpec), 0.01);
    }

    const span = Math.max(totalActiveC * 1.25, 0.005);
    const steps = opts.steps || 120;
    const points = [];

    // Reagente virtuale base forte (NaOH) e acido forte (HCl) per spostare Q_spec
    const virtualBase = { counterCharge: 1, spectatorIons: [{ z: 1, stoich: 1 }], components: [] };
    const virtualAcid = { counterCharge: -1, spectatorIons: [{ z: -1, stoich: 1 }], components: [] };

    for (let i = 0; i <= steps; i++) {
      const frac = -1 + (2 * i) / steps; // -1 .. +1
      const deltaC = frac * span; // mol/L: < 0 = HCl aggiunto, > 0 = NaOH aggiunto
      const simEntries = entries.slice();
      if (deltaC > 1e-12) {
        simEntries.push({ reagent: virtualBase, concM: deltaC });
      } else if (deltaC < -1e-12) {
        simEntries.push({ reagent: virtualAcid, concM: -deltaC });
      }
      const res = solvePH(simEntries, { tempC, useDavies, familiesMap: fams });
      points.push({
        deltaC,
        pH: res.pH,
        beta: res.bufferCapacity
      });
    }

    return {
      currentPH: baseResult.pH,
      currentBeta: baseResult.bufferCapacity,
      span,
      points
    };
  }

  /**
   * Genera il diagramma di speciazione alpha_j(pH) per una data famiglia da pH 0 a 14.
   */
  function generateSpeciationCurve(family, options) {
    const opts = options || {};
    const tempC = (typeof opts.tempC === 'number' && !isNaN(opts.tempC)) ? opts.tempC : 25;
    const useDavies = !!opts.useDavies;
    const ionicStrength = opts.ionicStrength || 0;
    const pKasEff = getEffectivePKas(family, tempC, useDavies, ionicStrength);

    const steps = opts.steps || 140;
    const pHs = [];
    const series = family.speciesNames.map((name, j) => ({
      name,
      charge: family.z0 - j,
      values: []
    }));

    for (let i = 0; i <= steps; i++) {
      const ph = (14 * i) / steps;
      pHs.push(ph);
      const alphas = computeAlphas(ph, pKasEff);
      for (let j = 0; j < series.length; j++) {
        series[j].values.push(alphas[j]);
      }
    }

    return { pHs, pKasEff, series };
  }

  /**
   * EQUAZIONE DI HENDERSON-HASSELBALCH (Bidirezionale + Speciazione completa):
   *  - mode 'from_ph': dati pH, famiglia (o pKa personalizzato), C_tot e V ->
   *      calcola % e concentrazione della forma acida e della forma salificata,
   *      rapporto [Base]/[Acido] e [Acido]/[Base], moli e tutte le specie alpha_j.
   *  - mode 'from_ratio': date [Forma Acida] e [Forma Salificata] ->
   *      calcola il pH tramite Henderson-Hasselbalch, rapporto, frazioni e confronto.
   */
  function solveHendersonHasselbalch(params) {
    const p = params || {};
    const tempC = (typeof p.tempC === 'number' && !isNaN(p.tempC)) ? p.tempC : 25;
    const useDavies = !!p.useDavies;
    const ionicStrength = Number(p.ionicStrength) || 0;
    const mode = p.mode || 'from_ph';
    const volumeL = Math.max(1e-6, Number(p.volumeL) || 1.0);
    const pKw = getPKw(tempC);

    let fam = p.family;
    if (!fam) {
      const customPKa = isFinite(Number(p.customPKa)) ? Number(p.customPKa) : 4.76;
      fam = {
        id: 'custom_hh',
        name: p.customName || 'Acido generico (HA / A⁻)',
        z0: 0,
        pKas: [customPKa],
        dpKa_dT: [0],
        speciesNames: ['HA (forma acida)', 'A⁻ (forma salificata)'],
        isBaseSystem: false
      };
    }

    const effectivePKas = getEffectivePKas(fam, tempC, useDavies, ionicStrength);

    // Determina l'indice della coppia pKa attiva
    let pairIdx = typeof p.pKaIndex === 'number' ? p.pKaIndex : -1;
    if (pairIdx < 0 || pairIdx >= effectivePKas.length) {
      if (mode === 'from_ph' && isFinite(Number(p.pH))) {
        const refPH = Number(p.pH);
        let best = 0;
        let bestDist = Infinity;
        for (let i = 0; i < effectivePKas.length; i++) {
          const d = Math.abs(refPH - effectivePKas[i]);
          if (d < bestDist) { bestDist = d; best = i; }
        }
        pairIdx = best;
      } else {
        pairIdx = 0;
      }
    }

    const pKaEff = effectivePKas[pairIdx];
    const KaEff = Math.pow(10, -pKaEff);
    const pKbEff = pKw - pKaEff;
    const KbEff = Math.pow(10, -pKbEff);

    const acidLabel = (fam.speciesNames && fam.speciesNames[pairIdx]) ? fam.speciesNames[pairIdx] : 'HA';
    const baseLabel = (fam.speciesNames && fam.speciesNames[pairIdx + 1]) ? fam.speciesNames[pairIdx + 1] : 'A⁻';

    let pH, totalConcM, ratioBaseToAcid, ratioAcidToBase, acidConcM, baseConcM, fracAcid, fracBase, allSpecies;

    if (mode === 'from_ratio') {
      const cA = Math.max(1e-15, Number(p.acidConcM) || 0.05);
      const cB = Math.max(1e-15, Number(p.baseConcM) || 0.05);
      ratioBaseToAcid = cB / cA;
      ratioAcidToBase = cA / cB;
      pH = pKaEff + Math.log10(ratioBaseToAcid);
      totalConcM = cA + cB;
      fracAcid = cA / totalConcM;
      fracBase = cB / totalConcM;
      acidConcM = cA;
      baseConcM = cB;

      const alphas = computeAlphas(pH, effectivePKas);
      allSpecies = alphas.map((a, j) => ({
        index: j,
        name: (fam.speciesNames && fam.speciesNames[j]) ? fam.speciesNames[j] : `H${fam.pKas.length - j}A`,
        charge: fam.z0 - j,
        alpha: a,
        concM: totalConcM * a,
        moles: totalConcM * a * volumeL,
        isAcidPair: j === pairIdx,
        isBasePair: j === pairIdx + 1
      }));
    } else {
      pH = isFinite(Number(p.pH)) ? Number(p.pH) : pKaEff;
      totalConcM = Math.max(0, Number(p.totalConcM) || 0.1);
      const delta = pH - pKaEff;
      ratioBaseToAcid = Math.pow(10, delta);
      ratioAcidToBase = Math.pow(10, -delta);

      const alphas = computeAlphas(pH, effectivePKas);
      allSpecies = alphas.map((a, j) => ({
        index: j,
        name: (fam.speciesNames && fam.speciesNames[j]) ? fam.speciesNames[j] : `H${fam.pKas.length - j}A`,
        charge: fam.z0 - j,
        alpha: a,
        concM: totalConcM * a,
        moles: totalConcM * a * volumeL,
        isAcidPair: j === pairIdx,
        isBasePair: j === pairIdx + 1
      }));

      fracAcid = alphas[pairIdx];
      fracBase = alphas[pairIdx + 1];
      acidConcM = totalConcM * fracAcid;
      baseConcM = totalConcM * fracBase;
    }

    // Calcolo capacità tamponante analitica al pH corrente
    const m = familyMoments(fam, pH, effectivePKas);
    const cH = Math.pow(10, -pH);
    const cOH = Math.pow(10, pH - pKw);
    const bufferCapacity = LN10 * (cH + cOH + totalConcM * m.varZ);

    // Somma totale forme protonate (<= pairIdx) vs deprotonate/salificate (>= pairIdx+1) per sistemi poliprotici
    let totalProtonatedFrac = 0;
    let totalSalifiedFrac = 0;
    for (let j = 0; j < allSpecies.length; j++) {
      if (j <= pairIdx) totalProtonatedFrac += allSpecies[j].alpha;
      else totalSalifiedFrac += allSpecies[j].alpha;
    }

    return {
      ok: true,
      mode,
      family: fam,
      isPolyprotic: effectivePKas.length > 1,
      pairIndex: pairIdx,
      effectivePKas,
      pKaEff,
      KaEff,
      pKbEff,
      KbEff,
      pKw,
      pH,
      pOH: pKw - pH,
      deltaPKa: pH - pKaEff,
      inOptimalRange: Math.abs(pH - pKaEff) <= 1.0,
      totalConcM,
      volumeL,
      acidLabel,
      baseLabel,
      fracAcid,
      fracBase,
      pctAcid: fracAcid * 100,
      pctBase: fracBase * 100,
      acidConcM,
      baseConcM,
      acidMoles: acidConcM * volumeL,
      baseMoles: baseConcM * volumeL,
      ratioBaseToAcid,
      ratioAcidToBase,
      totalProtonatedFrac,
      totalSalifiedFrac,
      bufferCapacity,
      allSpecies
    };
  }

  /**
   * Formatta una costante scientifica Ka o Kb in modo pulito (es. "1.75 × 10⁻⁵").
   */
  function formatSci(val, digits) {
    const d = typeof digits === 'number' ? digits : 2;
    if (!isFinite(val) || val === 0) return '0';
    const exp = Math.floor(Math.log10(Math.abs(val)));
    const mant = val / Math.pow(10, exp);
    const supMap = { '-': '⁻', '0': '⁰', '1': '¹', '2': '²', '3': '³', '4': '⁴', '5': '⁵', '6': '⁶', '7': '⁷', '8': '⁸', '9': '⁹' };
    const sup = String(exp).split('').map(ch => supMap[ch] || ch).join('');
    return `${mant.toFixed(d)} × 10${sup}`;
  }

  const exported = {
    getPKw,
    getDebyeA,
    daviesLogGamma,
    getEffectivePKas,
    computeAlphas,
    solvePH,
    suggestBufferSystems,
    getPreparationCandidates,
    computeReagentAmount,
    designBuffer,
    solvePHAdjustment,
    analyzeBufferStability,
    solveHendersonHasselbalch,
    generateTitrationCurve,
    generateSpeciationCurve,
    formatSci
  };

  if (typeof module !== 'undefined' && module.exports) {
    module.exports = exported;
  } else {
    root.PHLabChemistry = exported;
  }
})(typeof window !== 'undefined' ? window : globalThis);
