/**
 * pH & Buffer Lab — Controller Principale UI
 * Gestisce stato globale, i 3 workspace, Correzione pH esatta, Forza Ionica Target,
 * Analisi Stabilità Tampone, Archivio "Le mie Ricette", Reagenti Personalizzati.
 */
(function () {
  'use strict';

  const R = window.PHLabReagents;
  const Chem = window.PHLabChemistry;
  const Charts = window.PHLabCharts;
  const Help = window.PHLabHelp;

  const STORAGE_KEY_CUSTOM = 'phlab_custom_v1';
  const STORAGE_KEY_RECIPES = 'phlab_recipes_v1';
  const STORAGE_KEY_THEME = 'phlab_theme_v1';

  // =========================================================================
  // STATO APPLICAZIONE
  // =========================================================================
  const state = {
    workspace: 'calculator',
    tempC: 25.0,
    useDavies: false,

    customFamilies: {},
    customReagents: [],
    savedRecipes: [], // { id, kind ('buffer'|'solution'), title, subtitle, savedAt, payload }

    // Workspace 1: Calcolatore pH
    calc: {
      volume: 100,
      volumeUnit: 'mL',
      additiveVol: false,
      activeSubTab: 'species', // 'species' | 'titration' | 'speciation' | 'adjust'
      speciationFamilyId: null,
      items: [],
      adjust: {
        targetPH: 5.20,
        titrant: 'auto', // 'auto' | 'naoh' | 'koh' | 'hcl' | 'hno3'
        concM: 1.0,
        lastResult: null
      }
    },

    // Workspace 2: Progettatore Tampone
    designer: {
      targetPH: 7.40,
      volume: 500,
      volumeUnit: 'mL',
      totalConc: 0.1,
      concUnit: 'M',
      useTargetIonic: false,
      targetIonicM: 0.15,
      inertSaltId: 'nacl',
      sysSearch: '',
      selectedFamilyId: 'phosphate',
      mode: 'conjugate',
      reagentAId: 'nah2po4',
      reagentBId: 'na2hpo4',
      sourceA: { type: 'solid', purityPct: 99.0, stockM: 1.0, density: 1.0 },
      sourceB: { type: 'solid', purityPct: 99.0, stockM: 1.0, density: 1.0 },
      lastPlan: null
    },

    // Workspace 3: Henderson-Hasselbalch (default: Acido Lattico / Lattato)
    hh: {
      mode: 'from_ph', // 'from_ph' | 'from_ratio'
      familySearch: '',
      familyId: 'lactate', // 'custom' oppure id famiglia
      pairIndex: -1, // -1 = automatico (pKa più vicino)
      customPKa: 3.86,
      customName: 'Acido HA / Sale A⁻',
      pH: 4.20,
      totalConc: 0.1,
      concUnit: 'M',
      volume: 500,
      volumeUnit: 'mL',
      acidConcM: 0.05,
      baseConcM: 0.05,
      lastResult: null
    },

    // Workspace 4: Database
    db: {
      search: '',
      category: 'all'
    }
  };

  let uidCounter = 1;

  // =========================================================================
  // HELPERS
  // =========================================================================
  function getAllFamilies() {
    return Object.assign({}, R.FAMILIES, state.customFamilies);
  }

  function getAllReagents() {
    return R.BUILTIN_REAGENTS.concat(state.customReagents);
  }

  function findReagent(id) {
    return getAllReagents().find(r => r.id === id) || null;
  }

  function escapeHtml(str) {
    return String(str == null ? '' : str)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  function fmtNum(val, decimals) {
    if (!isFinite(val)) return '—';
    return val.toFixed(decimals);
  }

  function fmtConc(c) {
    if (!isFinite(c) || c === 0) return '0 M';
    if (c >= 0.01) return `${c.toFixed(4)} M`;
    if (c >= 1e-4) return `${(c * 1000).toFixed(3)} mM`;
    return `${Chem.formatSci(c, 2)} M`;
  }

  function fmtMass(grams) {
    if (!isFinite(grams)) return '—';
    if (grams < 0.001) return `${(grams * 1e6).toFixed(1)} µg`;
    if (grams < 1) return `${(grams * 1000).toFixed(2)} mg`;
    if (grams < 100) return `${grams.toFixed(4)} g`;
    return `${grams.toFixed(2)} g`;
  }

  function fmtVol(mL) {
    if (!isFinite(mL)) return '—';
    if (mL < 0.1 && mL > 0) return `${(mL * 1000).toFixed(1)} µL`;
    if (mL < 10) return `${mL.toFixed(3)} mL`;
    if (mL < 1000) return `${mL.toFixed(2)} mL`;
    return `${(mL / 1000).toFixed(4)} L`;
  }

  function shortConstantSummary(reagent) {
    const fams = getAllFamilies();
    const info = R.getReagentConstants(reagent, fams);
    if (info.type === 'strong_acid') return 'Acido forte';
    if (info.type === 'strong_base') return 'Base forte';
    if (info.type === 'neutral') return 'Neutro';
    if (info.type === 'base') {
      const pkb = info.primaryPKb;
      return `pK_b ${pkb.toFixed(2)} (K_b ${Chem.formatSci(Math.pow(10, -pkb), 2)})`;
    }
    const pkasStr = info.pKas.map(v => v.toFixed(2)).join(', ');
    const ka1 = Chem.formatSci(Math.pow(10, -info.pKas[0]), 2);
    return info.pKas.length === 1
      ? `pK_a ${pkasStr} (K_a ${ka1})`
      : `pK_a ${pkasStr}`;
  }

  function formatSubscripts(text) {
    return escapeHtml(text)
      .replace(/pK_a/g, 'pK<sub>a</sub>')
      .replace(/K_a/g, 'K<sub>a</sub>')
      .replace(/pK_b/g, 'pK<sub>b</sub>')
      .replace(/K_b/g, 'K<sub>b</sub>');
  }

  let toastTimer = null;
  function showToast(msg) {
    const el = document.getElementById('toast');
    el.textContent = msg;
    el.classList.add('show');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => el.classList.remove('show'), 2600);
  }

  // =========================================================================
  // PERSISTENZA LOCALE
  // =========================================================================
  function loadLocalData() {
    try {
      const rawCustom = localStorage.getItem(STORAGE_KEY_CUSTOM);
      if (rawCustom) {
        const parsed = JSON.parse(rawCustom);
        if (parsed && typeof parsed === 'object') {
          state.customFamilies = parsed.families || {};
          state.customReagents = Array.isArray(parsed.reagents) ? parsed.reagents : [];
        }
      }
      const rawRec = localStorage.getItem(STORAGE_KEY_RECIPES);
      if (rawRec) {
        const parsed = JSON.parse(rawRec);
        if (Array.isArray(parsed)) state.savedRecipes = parsed;
      }
      const theme = localStorage.getItem(STORAGE_KEY_THEME);
      if (theme === 'dark') {
        document.documentElement.setAttribute('data-theme', 'dark');
        updateThemeIcons(true);
      }
    } catch (_) { /* ignore */ }
    updateSavedCounter();
  }

  function saveCustomData() {
    try {
      localStorage.setItem(STORAGE_KEY_CUSTOM, JSON.stringify({
        families: state.customFamilies,
        reagents: state.customReagents
      }));
    } catch (_) { /* ignore */ }
  }

  function saveRecipesStorage() {
    try {
      localStorage.setItem(STORAGE_KEY_RECIPES, JSON.stringify(state.savedRecipes));
    } catch (_) { /* ignore */ }
    updateSavedCounter();
  }

  function updateSavedCounter() {
    const pill = document.getElementById('saved-count-pill');
    if (pill) pill.textContent = String(state.savedRecipes.length);
  }

  function updateThemeIcons(isDark) {
    document.getElementById('icon-moon').style.display = isDark ? 'none' : '';
    document.getElementById('icon-sun').style.display = isDark ? '' : 'none';
  }

  // =========================================================================
  // NAVIGAZIONE & ARCHIVIO RICETTE (DRAWER)
  // =========================================================================
  function switchWorkspace(ws) {
    state.workspace = ws;
    document.querySelectorAll('.nav-tab').forEach(btn => {
      const active = btn.dataset.workspace === ws;
      btn.classList.toggle('active', active);
      btn.setAttribute('aria-selected', String(active));
    });
    document.querySelectorAll('.workspace').forEach(sec => {
      sec.classList.toggle('active', sec.id === `ws-${ws}`);
    });
    if (ws === 'calculator') renderCalculator();
    if (ws === 'designer') renderDesigner();
    if (ws === 'hh') renderHendersonHasselbalch();
    if (ws === 'database') renderDatabase();
  }

  function openRecipesDrawer() {
    renderRecipesDrawer();
    document.getElementById('drawer-backdrop').classList.add('open');
    document.getElementById('drawer-recipes').classList.add('open');
  }

  function closeRecipesDrawer() {
    document.getElementById('drawer-backdrop').classList.remove('open');
    document.getElementById('drawer-recipes').classList.remove('open');
  }

  // =========================================================================
  // GUIDA CONTESTUALE (?) PER OGNI AREA
  // =========================================================================
  let currentHelpAreaId = null;

  function openAreaHelp(areaId) {
    if (!Help || !Help.AREA_HELP || !Help.AREA_HELP[areaId]) return;
    const h = Help.AREA_HELP[areaId];
    currentHelpAreaId = areaId;

    const card = document.getElementById('help-modal-card');
    card.style.setProperty('--help-color', h.colorVar);
    card.style.setProperty('--help-soft', h.softVar);
    card.style.setProperty('--help-border', h.borderVar);

    const badge = document.getElementById('help-modal-badge');
    badge.textContent = h.badge;
    badge.style.background = h.colorVar;

    document.getElementById('help-modal-title').textContent = h.title;

    const sectionsHtml = h.sections.map(sec => `
      <div class="help-section">
        <h4 class="help-section-title">${escapeHtml(sec.heading)}</h4>
        <div class="help-item-list">
          ${sec.items.map(it => `
            <div class="help-item">
              <strong>${escapeHtml(it.term)}:</strong> ${escapeHtml(it.desc)}
            </div>
          `).join('')}
        </div>
      </div>
    `).join('');

    const globalTip = areaId !== 'flowchart'
      ? `<div class="help-global-tip"><strong>Suggerimento controlli globali (in alto a destra):</strong> <strong>T (°C)</strong> aggiorna pK<sub>w</sub> e i pK<sub>a</sub> termici; <strong>Davies (I)</strong> applica la correzione della forza ionica reale; <strong>Ricette</strong> apre l’archivio salvato sul PC.</div>`
      : '';

    document.getElementById('help-modal-body').innerHTML = `
      <div class="help-overview">${escapeHtml(h.overview)}</div>
      ${sectionsHtml}
      ${globalTip}
    `;

    const gotoBtn = document.getElementById('btn-help-goto');
    if (areaId !== state.workspace) {
      gotoBtn.style.display = '';
      gotoBtn.style.borderColor = h.borderVar;
      gotoBtn.style.color = h.colorVar;
      gotoBtn.style.background = h.softVar;
    } else {
      gotoBtn.style.display = 'none';
    }

    document.getElementById('modal-area-help').classList.add('open');
  }

  function closeAreaHelp() {
    document.getElementById('modal-area-help').classList.remove('open');
  }

  function saveCurrentCalcSolution() {
    const defaultName = state.calc.items.length > 0
      ? state.calc.items.map(i => (findReagent(i.reagentId) || {}).formula || '').filter(Boolean).join(' + ')
      : 'Acqua pura';
    const title = window.prompt('Nome per salvare questa soluzione:', defaultName);
    if (!title || !title.trim()) return;

    const finalVolL = getCalcFinalVolumeL();
    const entries = state.calc.items.map(item => {
      const r = findReagent(item.reagentId);
      return r ? { reagent: r, concM: computeItemConcM(item, r, finalVolL) } : null;
    }).filter(Boolean);
    const res = Chem.solvePH(entries, { tempC: state.tempC, useDavies: state.useDavies, familiesMap: getAllFamilies() });

    state.savedRecipes.unshift({
      id: 'rec_' + Date.now(),
      kind: 'solution',
      title: title.trim(),
      subtitle: `pH ${res.pH.toFixed(2)} · V = ${fmtVol(finalVolL * 1000)} · ${state.tempC.toFixed(1)} °C`,
      savedAt: new Date().toLocaleDateString('it-IT', { day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' }),
      payload: {
        tempC: state.tempC,
        useDavies: state.useDavies,
        volume: state.calc.volume,
        volumeUnit: state.calc.volumeUnit,
        additiveVol: state.calc.additiveVol,
        items: state.calc.items.map(i => Object.assign({}, i))
      }
    });
    saveRecipesStorage();
    showToast(`Soluzione "${title.trim()}" salvata in Ricette!`);
  }

  function saveCurrentBufferRecipe() {
    const plan = state.designer.lastPlan;
    if (!plan || !plan.ok) return;
    const defaultName = `Tampone ${plan.family.name} pH ${plan.targetPH.toFixed(2)} (${fmtConc(plan.totalConcM)})`;
    const title = window.prompt('Nome per salvare questa ricetta tampone:', defaultName);
    if (!title || !title.trim()) return;

    const d = state.designer;
    state.savedRecipes.unshift({
      id: 'rec_' + Date.now(),
      kind: 'buffer',
      title: title.trim(),
      subtitle: `${plan.family.name} · pH ${plan.targetPH.toFixed(2)} · ${fmtVol(plan.totalVolumeML)} · ${fmtConc(plan.totalConcM)}`,
      savedAt: new Date().toLocaleDateString('it-IT', { day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' }),
      payload: {
        tempC: state.tempC,
        useDavies: state.useDavies,
        designer: JSON.parse(JSON.stringify({
          targetPH: d.targetPH,
          volume: d.volume,
          volumeUnit: d.volumeUnit,
          totalConc: d.totalConc,
          concUnit: d.concUnit,
          useTargetIonic: d.useTargetIonic,
          targetIonicM: d.targetIonicM,
          inertSaltId: d.inertSaltId,
          selectedFamilyId: d.selectedFamilyId,
          mode: d.mode,
          reagentAId: d.reagentAId,
          reagentBId: d.reagentBId,
          sourceA: d.sourceA,
          sourceB: d.sourceB
        }))
      }
    });
    saveRecipesStorage();
    showToast(`Ricetta "${title.trim()}" salvata nell'archivio!`);
  }

  function loadSavedRecipe(id) {
    const rec = state.savedRecipes.find(r => r.id === id);
    if (!rec) return;

    if (typeof rec.payload.tempC === 'number') {
      state.tempC = rec.payload.tempC;
      document.getElementById('global-temp').value = state.tempC.toFixed(1);
    }
    if (typeof rec.payload.useDavies === 'boolean') {
      state.useDavies = rec.payload.useDavies;
      document.getElementById('global-davies').checked = state.useDavies;
    }

    if (rec.kind === 'solution') {
      state.calc.volume = rec.payload.volume;
      state.calc.volumeUnit = rec.payload.volumeUnit;
      state.calc.additiveVol = !!rec.payload.additiveVol;
      state.calc.items = (rec.payload.items || []).map(i => Object.assign({}, i, { uid: uidCounter++ }));
      syncCalcControlsFromState();
      closeRecipesDrawer();
      switchWorkspace('calculator');
      showToast(`Caricata: ${rec.title}`);
    } else if (rec.kind === 'buffer' && rec.payload.designer) {
      Object.assign(state.designer, rec.payload.designer);
      syncDesignerInputsFromState();
      closeRecipesDrawer();
      switchWorkspace('designer');
      showToast(`Caricata: ${rec.title}`);
    }
  }

  function renderRecipesDrawer() {
    const box = document.getElementById('drawer-recipes-list');
    if (state.savedRecipes.length === 0) {
      box.innerHTML = `
        <div class="empty-state" style="margin-top:24px;">
          <strong>Nessuna ricetta salvata</strong>
          Premi <em>Salva soluzione</em> nel Calcolatore pH o <em>Salva</em> nel Progettatore Tampone per archiviare le tue formule qui.
        </div>
      `;
      return;
    }

    box.innerHTML = state.savedRecipes.map(rec => `
      <div class="saved-card">
        <div class="saved-card-top">
          <div>
            <div class="saved-card-name">${escapeHtml(rec.title)}</div>
            <div class="saved-card-meta">${escapeHtml(rec.subtitle)}</div>
          </div>
          <span class="badge ${rec.kind === 'buffer' ? 'badge-accent' : 'badge-indigo'}">
            ${rec.kind === 'buffer' ? 'Tampone' : 'Soluzione'}
          </span>
        </div>
        <div class="saved-card-actions">
          <span style="font-size:11px; color:var(--text-muted);">${escapeHtml(rec.savedAt)}</span>
          <div style="display:flex; gap:6px;">
            <button type="button" class="btn btn-soft btn-sm" data-load-rec="${escapeHtml(rec.id)}">Apri</button>
            <button type="button" class="btn-danger-ghost" data-del-rec="${escapeHtml(rec.id)}" title="Elimina">✕</button>
          </div>
        </div>
      </div>
    `).join('');
  }

  // =========================================================================
  // WORKSPACE 1: CALCOLATORE pH
  // =========================================================================
  function getCalcFinalVolumeL() {
    const baseL = state.calc.volumeUnit === 'L'
      ? Math.max(1e-6, Number(state.calc.volume) || 0.1)
      : Math.max(1e-6, (Number(state.calc.volume) || 100) / 1000);

    if (!state.calc.additiveVol) return baseL;

    let liquidSumML = 0;
    let hasLiquid = false;
    for (const item of state.calc.items) {
      if (item.unit === 'mL_M' || item.unit === 'mL_pct') {
        liquidSumML += Math.max(0, Number(item.amount) || 0);
        hasLiquid = true;
      }
    }
    return hasLiquid && liquidSumML > 0 ? liquidSumML / 1000 : baseL;
  }

  function computeItemConcM(item, reagent, finalVolL) {
    const val = Math.max(0, Number(item.amount) || 0);
    if (val === 0) return 0;
    switch (item.unit) {
      case 'M': return val;
      case 'mM': return val / 1000;
      case 'g': {
        const purity = Math.max(0.1, Math.min(100, Number(item.purityPct) || reagent.purityDefault || 100)) / 100;
        return ((val * purity) / reagent.mw) / finalVolL;
      }
      case 'mL_M': {
        const stockM = Math.max(0, Number(item.stockM) || 0);
        return (stockM * (val / 1000)) / finalVolL;
      }
      case 'mL_pct': {
        const pct = Math.max(0.1, Math.min(100, Number(item.purityPct) || reagent.purityDefault || 100));
        const d = Math.max(0.1, Number(item.density) || reagent.density || 1.0);
        const stockM = R.liquidStockMolarity(pct, d, reagent.mw);
        return (stockM * (val / 1000)) / finalVolL;
      }
      default: return 0;
    }
  }

  function addCalcReagent(reagentId, opts) {
    const r = findReagent(reagentId);
    if (!r) return;
    const o = opts || {};
    state.calc.items.push({
      uid: uidCounter++,
      reagentId: r.id,
      amount: o.amount !== undefined ? o.amount : 0.1,
      unit: o.unit || 'M',
      stockM: o.stockM !== undefined ? o.stockM : 1.0,
      purityPct: o.purityPct !== undefined ? o.purityPct : (r.purityDefault || 99.5),
      density: o.density !== undefined ? o.density : (r.density || 1.0)
    });
    renderCalculator();
  }

  function loadCalcPreset(key) {
    state.calc.items = [];
    state.calc.additiveVol = false;
    state.calc.volume = 100;
    state.calc.volumeUnit = 'mL';
    if (key === 'acetate_buf') {
      addCalcReagent('ch3cooh', { amount: 0.1, unit: 'M' });
      addCalcReagent('ch3coona', { amount: 0.1, unit: 'M' });
    } else if (key === 'pbs_buf') {
      state.calc.volume = 1000;
      addCalcReagent('nah2po4', { amount: 0.0386, unit: 'M' });
      addCalcReagent('na2hpo4', { amount: 0.0614, unit: 'M' });
    } else if (key === 'ammonia_buf') {
      addCalcReagent('nh3', { amount: 0.1, unit: 'M' });
      addCalcReagent('nh4cl', { amount: 0.1, unit: 'M' });
    } else if (key === 'titration_mix') {
      state.calc.additiveVol = true;
      addCalcReagent('ch3cooh', { amount: 25, unit: 'mL_M', stockM: 0.2 });
      addCalcReagent('naoh', { amount: 15, unit: 'mL_M', stockM: 0.2 });
    } else if (key === 'citric_acid') {
      addCalcReagent('citric_acid', { amount: 0.05, unit: 'M' });
    } else if (key === 'nh4cl_hydrolysis') {
      addCalcReagent('nh4cl', { amount: 0.1, unit: 'M' });
    } else if (key === 'borax_std') {
      addCalcReagent('borax', { amount: 0.01, unit: 'M' });
    }
    syncCalcControlsFromState();
    renderCalculator();
  }

  function syncCalcControlsFromState() {
    document.getElementById('calc-volume').value = state.calc.volume;
    document.getElementById('calc-volume-unit').value = state.calc.volumeUnit;
    document.getElementById('calc-additive-vol').checked = state.calc.additiveVol;
  }

  function renderCalcDropdown(query) {
    const dd = document.getElementById('calc-reagent-dropdown');
    const q = (query || '').trim().toLowerCase();
    const list = getAllReagents().filter(r => {
      if (!q) return true;
      return r.name.toLowerCase().includes(q)
        || r.formula.toLowerCase().includes(q)
        || (r.notes || '').toLowerCase().includes(q)
        || (R.CATEGORY_LABELS[r.category] || '').toLowerCase().includes(q);
    }).slice(0, 24);

    if (list.length === 0) {
      dd.innerHTML = '<div style="padding:12px; color:var(--text-muted); font-size:12.5px;">Nessun reagente trovato. Puoi aggiungerne uno nuovo nella scheda <strong>Database K<sub>a</sub>/K<sub>b</sub></strong>.</div>';
      return;
    }

    dd.innerHTML = list.map(r => `
      <button type="button" class="picker-item" data-add-reagent="${escapeHtml(r.id)}">
        <div class="picker-item-main">
          <div class="picker-item-name">
            <span>${escapeHtml(r.name)}</span>
            <span class="picker-item-formula">${escapeHtml(r.formula)}</span>
          </div>
          <div class="picker-item-meta">${formatSubscripts(shortConstantSummary(r))} · PM ${r.mw} g/mol</div>
        </div>
        <span class="badge badge-muted">${escapeHtml(R.CATEGORY_LABELS[r.category] || r.category)}</span>
      </button>
    `).join('');
  }

  function renderCalculator() {
    const fams = getAllFamilies();
    const finalVolL = getCalcFinalVolumeL();
    const listEl = document.getElementById('calc-reagent-list');

    const volInput = document.getElementById('calc-volume');
    volInput.disabled = state.calc.additiveVol && state.calc.items.some(i => i.unit === 'mL_M' || i.unit === 'mL_pct');

    if (state.calc.items.length === 0) {
      listEl.innerHTML = `
        <div class="empty-state">
          <strong>Acqua pura (nessun reagente inserito)</strong>
          Cerca un acido, una base o un sale nella barra qui sopra oppure scegli un esempio rapido.
        </div>
      `;
    } else {
      listEl.innerHTML = state.calc.items.map(item => {
        const r = findReagent(item.reagentId);
        if (!r) return '';
        const concM = computeItemConcM(item, r, finalVolL);
        let extraHtml = '';
        if (item.unit === 'mL_M') {
          extraHtml = `<span class="inline-param">Stock: <input type="number" step="0.05" min="0.0001" value="${item.stockM}" data-uid="${item.uid}" data-field="stockM"> M</span>`;
        } else if (item.unit === 'mL_pct') {
          const eqM = R.liquidStockMolarity(item.purityPct, item.density, r.mw);
          extraHtml = `
            <span class="inline-param">Titolo: <input type="number" step="0.5" min="0.1" max="100" value="${item.purityPct}" data-uid="${item.uid}" data-field="purityPct">%</span>
            <span class="inline-param">d: <input type="number" step="0.01" min="0.2" value="${item.density}" data-uid="${item.uid}" data-field="density"> g/mL (${eqM.toFixed(1)} M)</span>
          `;
        } else if (item.unit === 'g') {
          extraHtml = `<span class="inline-param">Purezza: <input type="number" step="0.5" min="1" max="100" value="${item.purityPct}" data-uid="${item.uid}" data-field="purityPct">% · PM ${r.mw}</span>`;
        } else {
          extraHtml = `<span>PM ${r.mw} g/mol</span>`;
        }

        return `
          <div class="reagent-row-card" data-row-uid="${item.uid}">
            <div class="reagent-row-top">
              <div>
                <div class="reagent-row-title">
                  <span>${escapeHtml(r.name)}</span>
                  <span class="picker-item-formula">${escapeHtml(r.formula)}</span>
                </div>
                <div class="reagent-row-const">${formatSubscripts(shortConstantSummary(r))}</div>
              </div>
              <button type="button" class="btn-danger-ghost" data-remove-uid="${item.uid}" title="Rimuovi reagente">✕</button>
            </div>
            <div class="reagent-row-inputs">
              <input type="number" class="input mono" step="any" min="0" value="${item.amount}" data-uid="${item.uid}" data-field="amount" aria-label="Quantità">
              <select class="select" data-uid="${item.uid}" data-field="unit" style="width:auto;">
                <option value="M" ${item.unit === 'M' ? 'selected' : ''}>M (mol/L)</option>
                <option value="mM" ${item.unit === 'mM' ? 'selected' : ''}>mM</option>
                <option value="g" ${item.unit === 'g' ? 'selected' : ''}>g (in V fin.)</option>
                <option value="mL_M" ${item.unit === 'mL_M' ? 'selected' : ''}>mL madre (M)</option>
                <option value="mL_pct" ${item.unit === 'mL_pct' ? 'selected' : ''}>mL conc. (%)</option>
              </select>
            </div>
            <div class="reagent-row-extra">
              <div style="display:flex; gap:10px; flex-wrap:wrap;">${extraHtml}</div>
              <span class="mono" style="font-weight:700; color:var(--accent);">→ ${fmtConc(concM)}</span>
            </div>
          </div>
        `;
      }).join('');
    }

    renderCalcResults(finalVolL, fams);
  }

  function renderCalcResults(finalVolL, fams) {
    const entries = state.calc.items.map(item => {
      const r = findReagent(item.reagentId);
      return r ? { reagent: r, concM: computeItemConcM(item, r, finalVolL) } : null;
    }).filter(Boolean);

    const res = Chem.solvePH(entries, {
      tempC: state.tempC,
      useDavies: state.useDavies,
      familiesMap: fams
    });

    let liquidSumML = 0;
    for (const item of state.calc.items) {
      if (item.unit === 'mL_M' || item.unit === 'mL_pct') liquidSumML += Math.max(0, Number(item.amount) || 0);
    }
    const volOverflow = !state.calc.additiveVol && liquidSumML > finalVolL * 1000 + 1e-6;

    // Aggiorna colore dinamico live (beuta + numero pH + bordo hero + ago)
    const liveColor = Charts.getPHColor(res.pH);
    document.documentElement.style.setProperty('--ph-live', liveColor);
    document.getElementById('ph-flask-liquid').setAttribute('fill', liveColor);
    document.getElementById('ph-flask-meniscus').setAttribute('fill', liveColor);

    document.getElementById('res-ph').textContent = fmtNum(res.pH, 2);

    const neutralPH = res.pKw / 2;
    const badgeEl = document.getElementById('res-ph-badge');
    if (Math.abs(res.pH - neutralPH) < 0.08) {
      badgeEl.className = 'badge badge-ok';
      badgeEl.textContent = 'Neutro';
    } else if (res.pH < neutralPH) {
      badgeEl.className = res.pH < 3 ? 'badge badge-danger' : 'badge badge-warn';
      badgeEl.textContent = res.pH < 3 ? 'Fortemente acido' : 'Acido';
    } else {
      badgeEl.className = res.pH > 11 ? 'badge badge-indigo' : 'badge badge-accent';
      badgeEl.textContent = res.pH > 11 ? 'Fortemente basico' : 'Basico';
    }

    const needlePct = Math.max(0, Math.min(100, (res.pH / 14) * 100));
    document.getElementById('res-ph-needle').style.left = `${needlePct}%`;

    document.getElementById('res-env-meta').innerHTML =
      `${state.tempC.toFixed(1)} °C · ${state.useDavies ? 'Davies attivo' : 'Modello ideale'} · pK<sub>w</sub> = ${res.pKw.toFixed(2)}` +
      ` · V = ${fmtVol(finalVolL * 1000)}`;

    document.getElementById('res-poh').textContent = fmtNum(res.pOH, 2);
    document.getElementById('res-oh').textContent = `[OH⁻] ${Chem.formatSci(res.cOH, 2)} M`;
    document.getElementById('res-h').textContent = Chem.formatSci(res.cH, 2);
    document.getElementById('res-ah').innerHTML = state.useDavies
      ? `a<sub>H⁺</sub> ${Chem.formatSci(res.aH, 2)}`
      : 'mol/L';
    document.getElementById('res-beta').textContent = res.bufferCapacity < 0.001
      ? Chem.formatSci(res.bufferCapacity, 2)
      : res.bufferCapacity.toFixed(4);
    document.getElementById('res-ionic').textContent = res.ionicStrength.toFixed(4);
    document.getElementById('res-gamma').textContent = state.useDavies
      ? `γ₁ = ${res.gamma1.toFixed(3)}`
      : 'Attività ideale (γ = 1)';

    const banners = [];
    if (res.hhCheck && res.hhCheck.inBufferRange) {
      banners.push(`
        <div class="banner banner-ok">
          <strong>Soluzione tampone attiva:</strong> coppia ${escapeHtml(res.hhCheck.acidName)} / ${escapeHtml(res.hhCheck.baseName)}
          (pK<sub>a,eff</sub> = ${res.hhCheck.pKa.toFixed(2)}, rapporto [Base]/[Acido] = ${res.hhCheck.ratio.toFixed(2)}).
        </div>
      `);
    } else if (res.hhCheck && res.speciesBreakdown[0].totalConc >= 1e-4 && res.hhCheck.deltaPKa > 1.0 && res.hhCheck.deltaPKa <= 2.2) {
      banners.push(`
        <div class="banner banner-info">
          Coppia predominante ${escapeHtml(res.hhCheck.acidName)} / ${escapeHtml(res.hhCheck.baseName)}
          (pK<sub>a,eff</sub> = ${res.hhCheck.pKa.toFixed(2)}): pH fuori dalla fascia tampone ottimale (pK<sub>a</sub> ± 1).
        </div>
      `);
    }
    if (volOverflow) {
      banners.push(`
        <div class="banner banner-danger">
          La somma dei volumi aggiunti (${liquidSumML.toFixed(1)} mL) supera il volume finale impostato (${(finalVolL * 1000).toFixed(1)} mL). Aumenta il volume finale o attiva "Somma volumi mL".
        </div>
      `);
    }
    for (const w of res.warnings) {
      banners.push(`<div class="banner banner-warn">${escapeHtml(w)}</div>`);
    }
    document.getElementById('res-banners').innerHTML = banners.join('');

    renderCalcAnalyticalPanel(entries, res, finalVolL, fams);
  }

  function renderCalcAnalyticalPanel(entries, res, finalVolL, fams) {
    const tab = state.calc.activeSubTab;
    document.getElementById('calc-tab-species').style.display = tab === 'species' ? '' : 'none';
    document.getElementById('calc-tab-titration').style.display = tab === 'titration' ? '' : 'none';
    document.getElementById('calc-tab-speciation').style.display = tab === 'speciation' ? '' : 'none';
    document.getElementById('calc-tab-adjust').style.display = tab === 'adjust' ? '' : 'none';

    if (tab === 'species') {
      const box = document.getElementById('calc-tab-species');
      if (res.speciesBreakdown.length === 0) {
        box.innerHTML = `
          <div class="species-group">
            <div class="species-group-head">
              <strong>Equilibrio dell'acqua (H₂O)</strong>
              <span class="mono" style="font-size:12px; color:var(--text-muted);">pK<sub>w</sub> = ${res.pKw.toFixed(3)}</span>
            </div>
            <div class="species-row">
              <span class="mono" style="font-weight:700;">H₃O⁺</span>
              <div class="species-bar-bg"><div class="species-bar-fill" style="width:${Math.min(100, (res.cH / (res.cH + res.cOH)) * 100).toFixed(1)}%; background:#DC2626;"></div></div>
              <span class="mono" style="text-align:right; font-size:12px;">${Chem.formatSci(res.cH, 2)} M</span>
              <span class="mono" style="text-align:right; font-size:12px; color:var(--text-muted);">pH ${res.pH.toFixed(2)}</span>
            </div>
            <div class="species-row">
              <span class="mono" style="font-weight:700;">OH⁻</span>
              <div class="species-bar-bg"><div class="species-bar-fill" style="width:${Math.min(100, (res.cOH / (res.cH + res.cOH)) * 100).toFixed(1)}%; background:#2563EB;"></div></div>
              <span class="mono" style="text-align:right; font-size:12px;">${Chem.formatSci(res.cOH, 2)} M</span>
              <span class="mono" style="text-align:right; font-size:12px; color:var(--text-muted);">pOH ${res.pOH.toFixed(2)}</span>
            </div>
          </div>
        `;
      } else {
        box.innerHTML = res.speciesBreakdown.map(group => `
          <div class="species-group">
            <div class="species-group-head">
              <strong>${escapeHtml(group.familyName)}</strong>
              <span class="mono" style="font-size:12px; color:var(--text-muted);">
                C<sub>tot</sub> = ${fmtConc(group.totalConc)} · pK<sub>a,eff</sub>: ${group.effectivePKas.map(v => v.toFixed(2)).join(', ')}
              </span>
            </div>
            ${group.species.map((sp, idx) => {
              const col = Charts.SPECIES_COLORS[idx % Charts.SPECIES_COLORS.length];
              return `
                <div class="species-row">
                  <span class="mono" style="font-weight:700;">${escapeHtml(sp.name)}</span>
                  <div class="species-bar-bg"><div class="species-bar-fill" style="width:${(sp.alpha * 100).toFixed(1)}%; background:${col};"></div></div>
                  <span class="mono" style="text-align:right; font-size:12px;">${fmtConc(sp.conc)}</span>
                  <span class="mono" style="text-align:right; font-size:12px; font-weight:700;">${(sp.alpha * 100).toFixed(1)}%</span>
                </div>
              `;
            }).join('')}
          </div>
        `).join('');
      }
    } else if (tab === 'titration') {
      const box = document.getElementById('calc-tab-titration');
      if (entries.length === 0) {
        box.innerHTML = '<div class="chart-empty">Aggiungi almeno un reagente per tracciare la curva di titolazione e la capacità tamponante β.</div>';
      } else {
        const titData = Chem.generateTitrationCurve(entries, {
          tempC: state.tempC,
          useDavies: state.useDavies,
          familiesMap: fams
        });
        Charts.renderTitrationChart(box, titData);
      }
    } else if (tab === 'speciation') {
      const bar = document.getElementById('speciation-family-bar');
      const sel = document.getElementById('speciation-family-select');
      const box = document.getElementById('speciation-chart-box');

      if (res.speciesBreakdown.length === 0) {
        bar.style.display = 'none';
        Charts.renderSpeciationChart(box, null, res.pH);
      } else {
        if (!state.calc.speciationFamilyId || !res.speciesBreakdown.some(g => g.familyId === state.calc.speciationFamilyId)) {
          state.calc.speciationFamilyId = res.speciesBreakdown[0].familyId;
        }
        bar.style.display = res.speciesBreakdown.length > 1 ? 'flex' : 'none';
        sel.innerHTML = res.speciesBreakdown.map(g =>
          `<option value="${escapeHtml(g.familyId)}" ${g.familyId === state.calc.speciationFamilyId ? 'selected' : ''}>${escapeHtml(g.familyName)}</option>`
        ).join('');

        const fam = fams[state.calc.speciationFamilyId];
        const specData = Chem.generateSpeciationCurve(fam, {
          tempC: state.tempC,
          useDavies: state.useDavies,
          ionicStrength: res.ionicStrength
        });
        Charts.renderSpeciationChart(box, specData, res.pH);
      }
    } else if (tab === 'adjust') {
      renderPHAdjustmentPanel(entries, res, finalVolL, fams);
    }
  }

  function renderPHAdjustmentPanel(entries, currentRes, finalVolL, fams) {
    const area = document.getElementById('adj-result-area');
    const adj = state.calc.adjust;
    const targetPH = adj.targetPH;
    const concM = adj.concM;

    let titrantId = adj.titrant;
    if (titrantId === 'auto') {
      titrantId = targetPH >= currentRes.pH ? 'naoh' : 'hcl';
    }
    const titReagent = findReagent(titrantId);

    const out = Chem.solvePHAdjustment(entries, finalVolL, targetPH, titReagent, concM, {
      tempC: state.tempC,
      useDavies: state.useDavies,
      familiesMap: fams
    });
    adj.lastResult = out;

    if (!out.ok) {
      area.innerHTML = `<div class="banner banner-warn">${escapeHtml(out.error)}</div>`;
      return;
    }

    if (out.alreadyAtTarget) {
      area.innerHTML = `<div class="banner banner-ok">La soluzione è già al pH target (${currentRes.pH.toFixed(2)}): nessuna aggiunta necessaria.</div>`;
      return;
    }

    area.innerHTML = `
      <div class="adjust-result-card">
        <div>
          <div class="recipe-role">Aggiunta esatta richiesta (diluizione inclusa)</div>
          <div class="adjust-big-vol">+${fmtVol(out.addedVolumeML)} di ${escapeHtml(titReagent.formula)} ${concM} M</div>
          <div class="recipe-detail" style="margin-top:4px;">
            pH: <strong>${currentRes.pH.toFixed(2)} → ${out.finalResult.pH.toFixed(2)}</strong> ·
            Moli aggiunte: <strong>${(out.molesAdded * 1000).toFixed(3)} mmol</strong> ·
            Nuovo volume totale: <strong>${fmtVol(out.newVolumeML)}</strong>
          </div>
        </div>
        <button type="button" class="btn btn-primary btn-sm" id="btn-apply-adjust">Applica alla soluzione</button>
      </div>
    `;
  }

  function applyPHAdjustmentToSolution() {
    const out = state.calc.adjust.lastResult;
    if (!out || !out.ok || out.alreadyAtTarget) return;

    const currentVolL = getCalcFinalVolumeL();
    const newVolML = out.newVolumeML;
    const scale = currentVolL / (newVolML / 1000);

    // Aggiorna le voci in molarità (M / mM) per riflettere la diluizione nel nuovo volume finale
    state.calc.items.forEach(item => {
      if (item.unit === 'M' || item.unit === 'mM') {
        item.amount = Number((item.amount * scale).toFixed(5));
      }
    });

    state.calc.additiveVol = false;
    state.calc.volumeUnit = 'mL';
    state.calc.volume = Number(newVolML.toFixed(2));
    syncCalcControlsFromState();

    addCalcReagent(out.titrantReagent.id, {
      amount: Number(out.addedVolumeML.toFixed(4)),
      unit: 'mL_M',
      stockM: out.titrantM
    });
    showToast(`Aggiunti ${fmtVol(out.addedVolumeML)} di ${out.titrantReagent.formula} ${out.titrantM} M!`);
  }

  // =========================================================================
  // WORKSPACE 2: PROGETTATORE TAMPONE (INVERSO)
  // =========================================================================
  function defaultSourceForReagent(r) {
    if (!r) return { type: 'solid', purityPct: 99, stockM: 1.0, density: 1.0 };
    if (r.state === 'liquid') {
      return {
        type: 'liquid_pct',
        purityPct: r.purityDefault || 37,
        stockM: 1.0,
        density: r.density || 1.0
      };
    }
    return { type: 'solid', purityPct: r.purityDefault || 99.0, stockM: 1.0, density: 1.0 };
  }

  function syncDesignerInputsFromState() {
    const d = state.designer;
    document.getElementById('des-ph').value = d.targetPH.toFixed(2);
    document.getElementById('des-ph-slider').value = Math.max(1.0, Math.min(13.0, d.targetPH));
    document.getElementById('des-vol').value = d.volume;
    document.getElementById('des-vol-unit').value = d.volumeUnit;
    document.getElementById('des-conc').value = d.totalConc;
    document.getElementById('des-conc-unit').value = d.concUnit;
    document.getElementById('des-use-ionic').checked = d.useTargetIonic;
    document.getElementById('des-ionic-fields').style.display = d.useTargetIonic ? 'grid' : 'none';
    document.getElementById('des-ionic-val').value = d.targetIonicM;
    document.getElementById('des-ionic-salt').value = d.inertSaltId;
  }

  function ensureValidDesignerReagents(resetSources) {
    const fams = getAllFamilies();
    const allR = getAllReagents();
    const d = state.designer;

    if (!fams[d.selectedFamilyId]) {
      const suggested = Chem.suggestBufferSystems(d.targetPH, { tempC: state.tempC, familiesMap: fams });
      d.selectedFamilyId = suggested[0] ? suggested[0].familyId : 'phosphate';
    }

    const cand = Chem.getPreparationCandidates(d.selectedFamilyId, d.targetPH, allR, fams, state.tempC);
    const hasConj = cand.conjugate.listA.length > 0 && cand.conjugate.listB.length > 0;
    const hasAcidSB = cand.acidStrongBase.listA.length > 0 && cand.acidStrongBase.listB.length > 0;
    const hasBaseSA = cand.baseStrongAcid.listA.length > 0 && cand.baseStrongAcid.listB.length > 0;

    if (d.mode === 'conjugate' && !hasConj) {
      d.mode = hasAcidSB ? 'acid_strong_base' : (hasBaseSA ? 'base_strong_acid' : 'conjugate');
    } else if (d.mode === 'acid_strong_base' && !hasAcidSB) {
      d.mode = hasConj ? 'conjugate' : 'base_strong_acid';
    } else if (d.mode === 'base_strong_acid' && !hasBaseSA) {
      d.mode = hasConj ? 'conjugate' : 'acid_strong_base';
    }

    const activePair = d.mode === 'conjugate'
      ? cand.conjugate
      : (d.mode === 'acid_strong_base' ? cand.acidStrongBase : cand.baseStrongAcid);

    const prevA = d.reagentAId;
    const prevB = d.reagentBId;

    if (!activePair.listA.some(r => r.id === d.reagentAId)) {
      d.reagentAId = activePair.listA[0] ? activePair.listA[0].id : null;
    }
    if (!activePair.listB.some(r => r.id === d.reagentBId)) {
      d.reagentBId = activePair.listB[0] ? activePair.listB[0].id : null;
    }

    if (resetSources || d.reagentAId !== prevA) d.sourceA = defaultSourceForReagent(findReagent(d.reagentAId));
    if (resetSources || d.reagentBId !== prevB) d.sourceB = defaultSourceForReagent(findReagent(d.reagentBId));

    return { cand, activePair, hasConj, hasAcidSB, hasBaseSA };
  }

  function renderReagentConfigBox(containerId, slot, roleLabel, candidates, selectedId, src) {
    const box = document.getElementById(containerId);
    const selected = findReagent(selectedId);

    if (!candidates || candidates.length === 0 || !selected) {
      box.innerHTML = `<div class="reagent-config-head">${roleLabel}</div><div style="font-size:12px; color:var(--text-muted);">Nessun reagente compatibile in database.</div>`;
      return;
    }

    const showLiquidPct = selected.state === 'liquid';
    const srcType = (!showLiquidPct && src.type === 'liquid_pct') ? 'solid' : src.type;

    let paramHtml = '';
    if (srcType === 'solid') {
      paramHtml = `
        <div class="inline-param">
          <span>Purezza:</span>
          <input type="number" step="0.5" min="1" max="100" value="${src.purityPct}" data-slot="${slot}" data-srcfield="purityPct">
          <span>%</span>
        </div>
        <span class="mono" style="font-size:11.5px; color:var(--text-muted);">PM ${selected.mw} g/mol</span>
      `;
    } else if (srcType === 'stock_M') {
      paramHtml = `
        <div class="inline-param">
          <span>Soluzione madre:</span>
          <input type="number" step="0.1" min="0.001" value="${src.stockM}" data-slot="${slot}" data-srcfield="stockM">
          <span>M</span>
        </div>
      `;
    } else {
      const eqM = R.liquidStockMolarity(src.purityPct, src.density, selected.mw);
      paramHtml = `
        <div class="inline-param">
          <span>Titolo:</span>
          <input type="number" step="0.5" min="0.1" max="100" value="${src.purityPct}" data-slot="${slot}" data-srcfield="purityPct">%
        </div>
        <div class="inline-param">
          <span>d:</span>
          <input type="number" step="0.01" min="0.2" value="${src.density}" data-slot="${slot}" data-srcfield="density"> g/mL
        </div>
        <span class="mono" style="font-size:11.5px; color:var(--accent);">≈ ${eqM.toFixed(2)} M</span>
      `;
    }

    box.innerHTML = `
      <div class="reagent-config-head">
        <span>${roleLabel}</span>
        <div style="display:flex; gap:4px;">
          <button type="button" class="chip ${srcType === 'solid' ? 'active' : ''}" data-slot="${slot}" data-srctype="solid" ${selected.state === 'liquid' ? 'style="display:none"' : ''}>Solido (g)</button>
          <button type="button" class="chip ${srcType === 'liquid_pct' ? 'active' : ''}" data-slot="${slot}" data-srctype="liquid_pct" ${!showLiquidPct ? 'style="display:none"' : ''}>Conc. (%)</button>
          <button type="button" class="chip ${srcType === 'stock_M' ? 'active' : ''}" data-slot="${slot}" data-srctype="stock_M">Madre (M)</button>
        </div>
      </div>
      <select class="select" data-slot="${slot}" data-reagent-select="1" style="margin-bottom:8px;">
        ${candidates.map(r => `<option value="${escapeHtml(r.id)}" ${r.id === selectedId ? 'selected' : ''}>${escapeHtml(r.name)} (${escapeHtml(r.formula)}) — PM ${r.mw}</option>`).join('')}
      </select>
      <div style="display:flex; align-items:center; justify-content:space-between; gap:8px; flex-wrap:wrap; font-size:12px; color:var(--text-secondary);">
        ${paramHtml}
      </div>
    `;
  }

  function computeCurrentDesignerPlan() {
    const fams = getAllFamilies();
    const d = state.designer;
    const volumeL = d.volumeUnit === 'L' ? Number(d.volume) : Number(d.volume) / 1000;
    const totalConcM = d.concUnit === 'mM' ? Number(d.totalConc) / 1000 : Number(d.totalConc);

    return Chem.designBuffer({
      familyId: d.selectedFamilyId,
      targetPH: d.targetPH,
      totalConcM,
      volumeL,
      mode: d.mode,
      reagentA: findReagent(d.reagentAId),
      reagentB: findReagent(d.reagentBId),
      sourceA: d.sourceA,
      sourceB: d.sourceB,
      targetIonicStrength: d.useTargetIonic ? d.targetIonicM : 0,
      inertSalt: d.useTargetIonic ? findReagent(d.inertSaltId) : null,
      tempC: state.tempC,
      useDavies: state.useDavies,
      familiesMap: fams
    });
  }

  function renderDesigner() {
    const fams = getAllFamilies();
    const d = state.designer;

    document.querySelectorAll('#des-ph-chips .chip').forEach(ch => {
      ch.classList.toggle('active', Math.abs(Number(ch.dataset.ph) - d.targetPH) < 0.015);
    });

    const suggestions = Chem.suggestBufferSystems(d.targetPH, { tempC: state.tempC, familiesMap: fams });
    const q = (d.sysSearch || '').trim().toLowerCase();
    const filtered = suggestions.filter(s => !q || s.name.toLowerCase().includes(q) || s.family.speciesNames.join(' ').toLowerCase().includes(q));

    const sysListEl = document.getElementById('des-system-list');
    sysListEl.innerHTML = filtered.map(s => {
      const badgeClass = s.rating === 'optimal' ? 'badge-ok' : (s.rating === 'good' ? 'badge-warn' : 'badge-muted');
      const constInfo = s.family.isBaseSystem
        ? `pK<sub>b</sub> ${s.activePKb.toFixed(2)} (K<sub>b</sub> ${Chem.formatSci(s.activeKb, 2)}) · pK<sub>a</sub> ${s.activePKa.toFixed(2)}`
        : `pK<sub>a</sub> ${s.activePKa.toFixed(2)} (K<sub>a</sub> ${Chem.formatSci(s.activeKa, 2)})`;
      return `
        <button type="button" class="system-option ${s.familyId === d.selectedFamilyId ? 'selected' : ''}" data-select-fam="${escapeHtml(s.familyId)}">
          <div>
            <div class="system-option-name">${escapeHtml(s.name)}</div>
            <div class="system-option-meta">${constInfo} · Range ${s.rangeMin.toFixed(1)}–${s.rangeMax.toFixed(1)}</div>
          </div>
          <span class="badge ${badgeClass}">${s.ratingLabel}</span>
        </button>
      `;
    }).join('');

    const { activePair, hasConj, hasAcidSB, hasBaseSA } = ensureValidDesignerReagents(false);

    document.querySelectorAll('#des-mode-seg .seg-btn').forEach(btn => {
      const m = btn.dataset.mode;
      btn.classList.toggle('active', m === d.mode);
      if (m === 'conjugate') btn.disabled = !hasConj;
      if (m === 'acid_strong_base') btn.disabled = !hasAcidSB;
      if (m === 'base_strong_acid') btn.disabled = !hasBaseSA;
    });

    const roleA = d.mode === 'conjugate'
      ? 'Componente A (Forma Acida)'
      : (d.mode === 'acid_strong_base' ? 'Componente A (Acido / Sale acido)' : 'Componente A (Base / Sale basico)');
    const roleB = d.mode === 'conjugate'
      ? 'Componente B (Base Coniugata / Sale)'
      : (d.mode === 'acid_strong_base' ? 'Titolante B (Base Forte)' : 'Titolante B (Acido Forte)');

    renderReagentConfigBox('des-reagent-a-box', 'A', roleA, activePair.listA, d.reagentAId, d.sourceA);
    renderReagentConfigBox('des-reagent-b-box', 'B', roleB, activePair.listB, d.reagentBId, d.sourceB);

    const plan = computeCurrentDesignerPlan();
    d.lastPlan = plan;
    renderDesignerOutput(plan);
  }

  function formatAmountHeadline(amt) {
    if (amt.type === 'solid') return fmtMass(amt.grams);
    return fmtVol(amt.volumeML);
  }

  function formatAmountDetail(amt) {
    if (amt.type === 'solid') {
      const pureNote = amt.purityPct < 99.95 ? ` (purezza ${amt.purityPct}%)` : '';
      return `Conc. finale: <strong>${fmtConc(amt.concM)}</strong><br>Moli: ${(amt.moles * 1000).toFixed(3)} mmol${pureNote}`;
    }
    if (amt.type === 'liquid_pct') {
      return `Da ${amt.purityPct}% p/p (d=${amt.density}, ${amt.stockM.toFixed(2)} M)<br>Conc. finale: <strong>${fmtConc(amt.concM)}</strong> · ${(amt.moles * 1000).toFixed(3)} mmol`;
    }
    return `Da madre ${amt.stockM} M<br>Conc. finale: <strong>${fmtConc(amt.concM)}</strong> · ${(amt.moles * 1000).toFixed(3)} mmol`;
  }

  function renderDesignerOutput(plan) {
    const out = document.getElementById('des-output-area');

    if (!plan || !plan.ok) {
      out.innerHTML = `
        <div class="card">
          <div class="banner banner-danger" style="margin-top:0;">
            <div>
              <strong>Combinazione non realizzabile per il pH scelto</strong><br>
              ${escapeHtml(plan ? plan.error : 'Parametri non validi.')}
            </div>
          </div>
        </div>
      `;
      return;
    }

    const v = plan.verification;
    const fams = getAllFamilies();
    const simEntries = [
      { reagent: plan.reagentA, concM: plan.amountA.concM },
      { reagent: plan.reagentB, concM: plan.amountB.concM }
    ];
    if (plan.inertSalt && plan.saltAmount) {
      simEntries.push({ reagent: plan.inertSalt, concM: plan.saltAmount.concM });
    }
    const stability = Chem.analyzeBufferStability(simEntries, plan.volumeL, {
      tempC: state.tempC,
      useDavies: state.useDavies,
      familiesMap: fams
    });

    const isAcidLiquidB = plan.reagentB.category === 'strong_acid' && plan.amountB.type === 'liquid_pct';
    const isAcidLiquidA = (plan.reagentA.category === 'weak_acid' || plan.reagentA.category === 'strong_acid') && plan.amountA.type === 'liquid_pct';

    const steps = [];
    const preWater = Math.max(10, Math.round(plan.totalVolumeML * 0.7));
    steps.push(`Versare circa <strong>${fmtVol(preWater)}</strong> di acqua deionizzata / Milli-Q in un becher pulito con ancoretta magnetica.`);

    const stepFor = (reag, amt) => {
      if (amt.type === 'solid') {
        return `Pesare esattamente <strong>${fmtMass(amt.grams)}</strong> di <strong>${escapeHtml(reag.name)}</strong> (${escapeHtml(reag.formula)}) e sciogliere completamente sotto agitazione.`;
      }
      if (amt.type === 'liquid_pct') {
        return `Aggiungere lentamente con pipetta/buretta <strong>${fmtVol(amt.volumeML)}</strong> di <strong>${escapeHtml(reag.name)}</strong> ${amt.purityPct}% p/p (≈ ${amt.stockM.toFixed(2)} M) nell'acqua sotto agitazione.`;
      }
      return `Prelevare <strong>${fmtVol(amt.volumeML)}</strong> della soluzione madre ${amt.stockM} M di <strong>${escapeHtml(reag.name)}</strong> (${escapeHtml(reag.formula)}) e aggiungerli alla soluzione.`;
    };

    steps.push(stepFor(plan.reagentA, plan.amountA));
    steps.push(stepFor(plan.reagentB, plan.amountB));
    if (plan.inertSalt && plan.saltAmount) {
      steps.push(`Per raggiungere la forza ionica target <strong>I = ${plan.targetIonicStrength.toFixed(3)} M</strong>, pesare e sciogliere <strong>${fmtMass(plan.saltAmount.grams)}</strong> di <strong>${escapeHtml(plan.inertSalt.name)}</strong> (${escapeHtml(plan.inertSalt.formula)}).`);
    }
    steps.push(`Termostatare a <strong>${state.tempC.toFixed(1)} °C</strong> e verificare al pH-metro tarato (valore atteso: <strong>pH ${v.pH.toFixed(2)}</strong>).`);
    steps.push(`Trasferire in matraccio tarato da <strong>${fmtVol(plan.totalVolumeML)}</strong> e portare a segno con acqua deionizzata (acqua stimata: ~<strong>${fmtVol(plan.waterToAddML)}</strong>).`);

    const saltCardHtml = (plan.inertSalt && plan.saltAmount) ? `
      <div class="recipe-item-card salt-card">
        <div>
          <div class="recipe-role">Forza Ionica Target</div>
          <div class="recipe-reagent-name">${escapeHtml(plan.inertSalt.name)}</div>
          <div class="recipe-formula" style="color:var(--indigo);">${escapeHtml(plan.inertSalt.formula)}</div>
        </div>
        <div>
          <div class="recipe-amount">${fmtMass(plan.saltAmount.grams)}</div>
          <div class="recipe-detail">${formatAmountDetail(plan.saltAmount)}</div>
        </div>
      </div>
    ` : '';

    const warningsHtml = plan.warnings.map(w => `<div class="banner banner-warn">${escapeHtml(w)}</div>`).join('');
    const familyNotesHtml = plan.family.notes
      ? `<div class="banner banner-info"><strong>Nota tecnica (${escapeHtml(plan.family.name)}):</strong> ${escapeHtml(plan.family.notes)}</div>`
      : '';
    const safetyNote = (isAcidLiquidA || isAcidLiquidB)
      ? `<div class="banner banner-warn"><strong>Sicurezza:</strong> aggiungere sempre acidi/basi concentrati lentamente all'acqua (mai acqua sull'acido) operando sotto cappa con DPI.</div>`
      : '';

    const phCol = Charts.getPHColor(v.pH);
    const printDate = new Date().toLocaleString('it-IT');

    out.innerHTML = `
      <div class="print-only-header">
        <div><strong>pH &amp; Buffer Lab — Scheda Preparazione Tampone (SOP)</strong></div>
        <div>Data: ${escapeHtml(printDate)}</div>
      </div>

      <div class="card" style="border-top:3px solid ${phCol};">
        <div class="card-header" style="flex-wrap:wrap;">
          <div>
            <h2 class="card-title">
              Ricetta Tampone ${escapeHtml(plan.family.name)} · <span style="color:${phCol};">pH ${plan.targetPH.toFixed(2)}</span>
            </h2>
            <div class="card-subtitle">
              ${fmtVol(plan.totalVolumeML)} · ${fmtConc(plan.totalConcM)} · ${state.tempC.toFixed(1)} °C · ${state.useDavies ? 'Davies attivo' : 'Modello ideale'}
            </div>
          </div>
          <div class="no-print" style="display:flex; gap:6px; flex-wrap:wrap;">
            <button type="button" class="btn btn-soft btn-sm" id="btn-save-recipe">Salva</button>
            <button type="button" class="btn btn-soft btn-sm" id="btn-send-to-calc">Simula in Calcolatore →</button>
            <button type="button" class="btn btn-sm" id="btn-copy-recipe">Copia</button>
            <button type="button" class="btn btn-primary btn-sm" id="btn-print-recipe">Stampa / PDF</button>
          </div>
        </div>

        <div class="recipe-grid">
          <div class="recipe-item-card highlight">
            <div>
              <div class="recipe-role">Reagente A</div>
              <div class="recipe-reagent-name">${escapeHtml(plan.reagentA.name)}</div>
              <div class="recipe-formula">${escapeHtml(plan.reagentA.formula)}</div>
            </div>
            <div>
              <div class="recipe-amount">${formatAmountHeadline(plan.amountA)}</div>
              <div class="recipe-detail">${formatAmountDetail(plan.amountA)}</div>
            </div>
          </div>

          <div class="recipe-item-card highlight">
            <div>
              <div class="recipe-role">Reagente B</div>
              <div class="recipe-reagent-name">${escapeHtml(plan.reagentB.name)}</div>
              <div class="recipe-formula">${escapeHtml(plan.reagentB.formula)}</div>
            </div>
            <div>
              <div class="recipe-amount">${formatAmountHeadline(plan.amountB)}</div>
              <div class="recipe-detail">${formatAmountDetail(plan.amountB)}</div>
            </div>
          </div>

          ${saltCardHtml}

          <div class="recipe-item-card">
            <div>
              <div class="recipe-role">Solvente</div>
              <div class="recipe-reagent-name">Acqua deionizzata</div>
              <div class="recipe-formula">H₂O (Milli-Q)</div>
            </div>
            <div>
              <div class="recipe-amount">${plan.volumeOverflow ? 'Overflow!' : `q.b. ${fmtVol(plan.totalVolumeML)}`}</div>
              <div class="recipe-detail">
                ${plan.volumeOverflow
                  ? '<span style="color:var(--danger); font-weight:700;">Volumi madre > V finale</span>'
                  : `Acqua da aggiungere: <strong>~${fmtVol(plan.waterToAddML)}</strong><br>Portare a segno a ${fmtVol(plan.totalVolumeML)}`}
              </div>
            </div>
          </div>
        </div>

        <div class="kpi-grid" style="margin-top:14px;">
          <div class="kpi-box">
            <div class="kpi-label">pH Verificato</div>
            <div class="kpi-val" style="color:var(--ok);">${v.pH.toFixed(3)}</div>
            <div class="kpi-sub">Target ${plan.targetPH.toFixed(2)}</div>
          </div>
          <div class="kpi-box">
            <div class="kpi-label">pK<sub>a,eff</sub> attivo</div>
            <div class="kpi-val">${plan.nearestPKa.toFixed(2)}</div>
            <div class="kpi-sub mono">K<sub>a</sub> ${Chem.formatSci(Math.pow(10, -plan.nearestPKa), 2)}</div>
          </div>
          <div class="kpi-box">
            <div class="kpi-label">Capacità β</div>
            <div class="kpi-val">${v.bufferCapacity.toFixed(4)}</div>
            <div class="kpi-sub">mol / (L·pH)</div>
          </div>
          <div class="kpi-box">
            <div class="kpi-label">Forza Ionica I</div>
            <div class="kpi-val">${v.ionicStrength.toFixed(4)}</div>
            <div class="kpi-sub">M (rapporto B/A: ${plan.ratioBaseAcid > 99 ? '>99' : plan.ratioBaseAcid.toFixed(2)})</div>
          </div>
        </div>

        ${warningsHtml}
        ${safetyNote}
        ${familyNotesHtml}
      </div>

      <!-- Diagnostica & Stabilità del Tampone -->
      <div class="card">
        <div class="card-header">
          <div>
            <h3 class="card-title">
              <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2"><path d="M22 12h-4l-3 9L9 3l-3 9H2"/></svg>
              Stabilità &amp; Diagnostica Tampone
            </h3>
            <div class="card-subtitle">Simulazione automatica su diluizione, variazione di temperatura e carico acido/basico</div>
          </div>
        </div>
        <div class="stability-grid">
          <div class="stab-box">
            <div class="stab-title">Effetto Diluizione</div>
            <div class="stab-row">
              <span>Diluizione 1 : 2</span>
              <strong class="mono">pH ${stability.dil2PH.toFixed(2)} <span style="color:var(--text-muted); font-weight:500;">(${stability.dil2Delta >= 0 ? '+' : ''}${stability.dil2Delta.toFixed(2)})</span></strong>
            </div>
            <div class="stab-row">
              <span>Diluizione 1 : 10</span>
              <strong class="mono">pH ${stability.dil10PH.toFixed(2)} <span style="color:var(--text-muted); font-weight:500;">(${stability.dil10Delta >= 0 ? '+' : ''}${stability.dil10Delta.toFixed(2)})</span></strong>
            </div>
          </div>

          <div class="stab-box">
            <div class="stab-title">Sensibilità Termica</div>
            ${stability.temperatures.map(t => `
              <div class="stab-row">
                <span>${t.tempC} °C ${t.tempC === 4 ? '(frigo)' : (t.tempC === 37 ? '(fisiol.)' : '')}</span>
                <strong class="mono">pH ${t.pH.toFixed(2)}</strong>
              </div>
            `).join('')}
          </div>

          <div class="stab-box">
            <div class="stab-title">Resistenza (ΔpH = ±0.5)</div>
            <div class="stab-row">
              <span>HCl 1.0 M (−0.5 pH)</span>
              <strong class="mono">${stability.mLHCl1M_minus05 != null ? fmtVol(stability.mLHCl1M_minus05) : '—'}</strong>
            </div>
            <div class="stab-row">
              <span>NaOH 1.0 M (+0.5 pH)</span>
              <strong class="mono">${stability.mLNaOH1M_plus05 != null ? fmtVol(stability.mLNaOH1M_plus05) : '—'}</strong>
            </div>
            <div style="font-size:11px; color:var(--text-muted); margin-top:6px;">
              Riferito a ${fmtVol(plan.totalVolumeML)} di tampone.
            </div>
          </div>
        </div>
      </div>

      <!-- Protocollo Passo-Passo -->
      <div class="card">
        <div class="card-header">
          <h3 class="card-title">Protocollo Operativo di Laboratorio</h3>
        </div>
        <ol class="protocol-list">
          ${steps.map(s => `<li>${s}</li>`).join('')}
        </ol>

        <details class="math-details">
          <summary>Mostra verifica matematica (Bilancio di Carica &amp; Henderson-Hasselbalch)</summary>
          <div class="math-body mono">
            <div>pH target = ${plan.targetPH.toFixed(3)} · T = ${state.tempC.toFixed(1)} °C · pK_w = ${v.pKw.toFixed(3)}</div>
            <div>pK_a effettivi (${escapeHtml(plan.family.name)}): [${v.speciesBreakdown[0] ? v.speciesBreakdown[0].effectivePKas.map(x => x.toFixed(3)).join(', ') : '—'}]</div>
            <div>Rapporto 10^(pH − pK_a) = ${plan.ratioBaseAcid.toFixed(4)}</div>
            <div>Conc. analitica A (${escapeHtml(plan.reagentA.formula)}): ${plan.amountA.concM.toFixed(6)} M (${(plan.amountA.moles * 1000).toFixed(4)} mmol)</div>
            <div>Conc. analitica B (${escapeHtml(plan.reagentB.formula)}): ${plan.amountB.concM.toFixed(6)} M (${(plan.amountB.moles * 1000).toFixed(4)} mmol)</div>
            ${plan.inertSalt && plan.saltAmount ? `<div>Sale inerte (${escapeHtml(plan.inertSalt.formula)}): ${plan.saltAmount.concM.toFixed(6)} M (${fmtMass(plan.saltAmount.grams)})</div>` : ''}
            <div>Verifica indipendente bilancio di carica: pH = ${v.pH.toFixed(4)} (scarto ${Math.abs(v.pH - plan.targetPH).toExponential(1)})</div>
          </div>
        </details>
      </div>
    `;
  }

  function sendPlanToCalculator() {
    const plan = state.designer.lastPlan;
    if (!plan || !plan.ok) return;

    state.calc.items = [];
    state.calc.additiveVol = false;
    state.calc.volume = state.designer.volume;
    state.calc.volumeUnit = state.designer.volumeUnit;

    const pushFromAmount = (reag, amt) => {
      if (amt.type === 'solid') {
        addCalcReagent(reag.id, { amount: Number(amt.grams.toFixed(5)), unit: 'g', purityPct: amt.purityPct });
      } else if (amt.type === 'liquid_pct') {
        addCalcReagent(reag.id, { amount: Number(amt.volumeML.toFixed(4)), unit: 'mL_pct', purityPct: amt.purityPct, density: amt.density });
      } else {
        addCalcReagent(reag.id, { amount: Number(amt.volumeML.toFixed(4)), unit: 'mL_M', stockM: amt.stockM });
      }
    };

    pushFromAmount(plan.reagentA, plan.amountA);
    pushFromAmount(plan.reagentB, plan.amountB);
    if (plan.inertSalt && plan.saltAmount) {
      pushFromAmount(plan.inertSalt, plan.saltAmount);
    }
    syncCalcControlsFromState();
    switchWorkspace('calculator');
    showToast('Ricetta trasferita nel Calcolatore pH!');
  }

  function copyRecipeToClipboard() {
    const plan = state.designer.lastPlan;
    if (!plan || !plan.ok) return;
    const lines = [
      `RICETTA TAMPONE ${plan.family.name.toUpperCase()} — pH ${plan.targetPH.toFixed(2)}`,
      `Volume finale: ${fmtVol(plan.totalVolumeML)} | Concentrazione: ${fmtConc(plan.totalConcM)} | T: ${state.tempC.toFixed(1)} °C (${state.useDavies ? 'Davies attivo' : 'Ideale'})`,
      `------------------------------------------------------------`,
      `1) ${plan.reagentA.name} (${plan.reagentA.formula}): ${formatAmountHeadline(plan.amountA)} [${fmtConc(plan.amountA.concM)}]`,
      `2) ${plan.reagentB.name} (${plan.reagentB.formula}): ${formatAmountHeadline(plan.amountB)} [${fmtConc(plan.amountB.concM)}]`
    ];
    if (plan.inertSalt && plan.saltAmount) {
      lines.push(`3) ${plan.inertSalt.name} (${plan.inertSalt.formula}): ${fmtMass(plan.saltAmount.grams)} [per I = ${plan.targetIonicStrength.toFixed(3)} M]`);
    }
    lines.push(`• Acqua deionizzata: q.b. a ${fmtVol(plan.totalVolumeML)} (circa ${fmtVol(plan.waterToAddML)})`);
    lines.push(`------------------------------------------------------------`);
    lines.push(`Verifica: pH = ${plan.verification.pH.toFixed(3)} | pKa,eff = ${plan.nearestPKa.toFixed(2)} | beta = ${plan.verification.bufferCapacity.toFixed(4)} M/pH | I = ${plan.verification.ionicStrength.toFixed(4)} M`);

    const text = lines.join('\n');
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(text).then(() => showToast('Ricetta copiata negli appunti!'));
    } else {
      const ta = document.createElement('textarea');
      ta.value = text;
      document.body.appendChild(ta);
      ta.select();
      document.execCommand('copy');
      document.body.removeChild(ta);
      showToast('Ricetta copiata negli appunti!');
    }
  }

  // =========================================================================
  // WORKSPACE 3: HENDERSON-HASSELBALCH (FORMA ACIDA vs FORMA SALIFICATA)
  // =========================================================================
  function populateHHFamilySelect() {
    const sel = document.getElementById('hh-family-select');
    const fams = getAllFamilies();
    const q = (state.hh.familySearch || '').trim().toLowerCase();
    const allSorted = Object.values(fams).sort((a, b) => a.name.localeCompare(b.name, 'it'));
    const list = allSorted.filter(f => {
      if (!q) return true;
      return f.name.toLowerCase().includes(q)
        || (f.speciesNames || []).join(' ').toLowerCase().includes(q)
        || (f.notes || '').toLowerCase().includes(q);
    });

    if (q && list.length > 0 && state.hh.familyId !== 'custom' && !list.some(f => f.id === state.hh.familyId)) {
      state.hh.familyId = list[0].id;
      state.hh.pairIndex = -1;
    }

    const cur = state.hh.familyId;
    sel.innerHTML = list.map(f => {
      const pkas = f.pKas.map(v => v.toFixed(2)).join(', ');
      const pairStr = f.speciesNames ? `${f.speciesNames[0]} / ${f.speciesNames[f.speciesNames.length - 1]}` : '';
      return `<option value="${escapeHtml(f.id)}" ${f.id === cur ? 'selected' : ''}>${escapeHtml(f.name)} (${escapeHtml(pairStr)}) — pKa: ${pkas}</option>`;
    }).join('') + `<option value="custom" ${cur === 'custom' ? 'selected' : ''}>⚙ Molecola personalizzata (inserisci pKa libero)</option>`;
  }

  function formatRatioClean(r) {
    if (!isFinite(r)) return '∞';
    if (r >= 10000 || (r > 0 && r < 0.0001)) return Chem.formatSci(r, 2);
    if (r >= 100) return r.toFixed(1);
    if (r >= 10) return r.toFixed(2);
    return r.toFixed(3);
  }

  function renderHendersonHasselbalch() {
    const fams = getAllFamilies();
    const h = state.hh;
    populateHHFamilySelect();

    document.querySelectorAll('#hh-mode-seg .seg-btn').forEach(btn => {
      btn.classList.toggle('active', btn.dataset.hhmode === h.mode);
    });
    document.getElementById('hh-inputs-from-ph').style.display = h.mode === 'from_ph' ? '' : 'none';
    document.getElementById('hh-inputs-from-ratio').style.display = h.mode === 'from_ratio' ? '' : 'none';
    document.getElementById('hh-custom-pka-box').style.display = h.familyId === 'custom' ? 'grid' : 'none';

    const fam = h.familyId === 'custom' ? null : fams[h.familyId];

    // Selettore coppia pKa per sistemi poliprotici
    const polyBox = document.getElementById('hh-poly-pair-box');
    const pairSel = document.getElementById('hh-pair-select');
    if (fam && fam.pKas.length > 1) {
      polyBox.style.display = '';
      pairSel.innerHTML = `<option value="-1" ${h.pairIndex === -1 ? 'selected' : ''}>Automatico (pKa più vicino al pH)</option>` +
        fam.pKas.map((pk, idx) => {
          const spA = fam.speciesNames[idx] || `H${fam.pKas.length - idx}A`;
          const spB = fam.speciesNames[idx + 1] || `H${fam.pKas.length - idx - 1}A`;
          return `<option value="${idx}" ${h.pairIndex === idx ? 'selected' : ''}>pKa${idx + 1} = ${pk.toFixed(2)} (${escapeHtml(spA)} / ${escapeHtml(spB)})</option>`;
        }).join('');
    } else {
      polyBox.style.display = 'none';
      h.pairIndex = -1;
    }

    const totalConcM = h.concUnit === 'mM' ? (Number(h.totalConc) || 0) / 1000 : (Number(h.totalConc) || 0);
    const volumeL = h.volumeUnit === 'L' ? (Number(h.volume) || 0.5) : (Number(h.volume) || 500) / 1000;

    // Stima forza ionica per eventuale Davies
    const estI = state.useDavies ? Math.max(0, totalConcM * 0.6) : 0;

    const res = Chem.solveHendersonHasselbalch({
      family: fam,
      customPKa: h.customPKa,
      customName: h.customName,
      mode: h.mode,
      pH: h.pH,
      totalConcM,
      volumeL,
      pKaIndex: h.pairIndex,
      acidConcM: h.acidConcM,
      baseConcM: h.baseConcM,
      tempC: state.tempC,
      useDavies: state.useDavies,
      ionicStrength: estI
    });
    h.lastResult = res;

    // Aggiorna etichette input modalità inversa
    document.getElementById('hh-acid-c-label').textContent = `Forma Acida [${res.acidLabel}]`;
    document.getElementById('hh-base-c-label').textContent = `Forma Salificata [${res.baseLabel}]`;

    // Box info costanti Ka/Kb
    document.getElementById('hh-molecule-meta').innerHTML = `
      <div style="display:flex; justify-content:space-between; flex-wrap:wrap; gap:8px;">
        <span><strong>pK<sub>a</sub>${res.isPolyprotic ? (res.pairIndex + 1) : ''}</strong> = <strong class="mono">${res.pKaEff.toFixed(3)}</strong> (K<sub>a</sub> = <span class="mono">${Chem.formatSci(res.KaEff, 2)}</span>)</span>
        <span><strong>pK<sub>b</sub></strong> = <strong class="mono">${res.pKbEff.toFixed(3)}</strong> (K<sub>b</sub> = <span class="mono">${Chem.formatSci(res.KbEff, 2)}</span>)</span>
      </div>
      <div style="margin-top:4px; font-size:11.5px; color:var(--text-muted);">
        Coppia attiva: <strong style="color:var(--area-calc);">${escapeHtml(res.acidLabel)}</strong> (acida) ⇌ <strong style="color:var(--area-hh);">${escapeHtml(res.baseLabel)}</strong> (salificata / base coniugata) · Fascia tampone ottimale: pH ${(res.pKaEff - 1).toFixed(2)}–${(res.pKaEff + 1).toFixed(2)}
      </div>
    `;

    // Cerca eventuali reagenti corrispondenti in DB per mostrare anche grammi equivalenti
    const allR = getAllReagents();
    const matchAcidReag = fam ? allR.find(r => r.components && r.components.length === 1 && r.components[0].familyId === fam.id && r.speciesIndex === res.pairIndex && (r.components[0].stoich || 1) === 1) : null;
    const matchBaseReag = fam ? allR.find(r => r.components && r.components.length === 1 && r.components[0].familyId === fam.id && r.speciesIndex === res.pairIndex + 1 && (r.components[0].stoich || 1) === 1) : null;

    const acidGramsNote = matchAcidReag
      ? `≈ ${fmtMass(res.acidMoles * matchAcidReag.mw)} di ${escapeHtml(matchAcidReag.formula)} (in ${fmtVol(volumeL * 1000)})`
      : `In ${fmtVol(volumeL * 1000)}`;
    const baseGramsNote = matchBaseReag
      ? `≈ ${fmtMass(res.baseMoles * matchBaseReag.mw)} di ${escapeHtml(matchBaseReag.formula)} (in ${fmtVol(volumeL * 1000)})`
      : `In ${fmtVol(volumeL * 1000)}`;

    // Costruisci barra proporzionale (per monoprotici 2 segmenti, per poliprotici tutte le specie!)
    let splitBarHtml = '';
    let splitLegendHtml = '';
    if (!res.isPolyprotic) {
      const pctA = Math.max(0, Math.min(100, res.pctAcid));
      const pctB = Math.max(0, Math.min(100, res.pctBase));
      splitBarHtml = `
        <div class="hh-seg hh-seg-acid" style="width:${pctA.toFixed(2)}%;">${pctA >= 14 ? `${pctA.toFixed(1)}%` : ''}</div>
        <div class="hh-seg hh-seg-base" style="width:${pctB.toFixed(2)}%;">${pctB >= 14 ? `${pctB.toFixed(1)}%` : ''}</div>
      `;
      splitLegendHtml = `
        <span><i class="legend-dot" style="background:#0D9488"></i> Forma Acida <strong>${escapeHtml(res.acidLabel)}</strong>: <strong>${pctA.toFixed(2)}%</strong></span>
        <span><i class="legend-dot" style="background:#7C3AED"></i> Forma Salificata <strong>${escapeHtml(res.baseLabel)}</strong>: <strong>${pctB.toFixed(2)}%</strong></span>
      `;
    } else {
      splitBarHtml = res.allSpecies.map((sp, idx) => {
        const col = Charts.SPECIES_COLORS[idx % Charts.SPECIES_COLORS.length];
        const pct = sp.alpha * 100;
        return `<div class="hh-seg" style="width:${pct.toFixed(2)}%; background:${col};">${pct >= 12 ? `${pct.toFixed(1)}%` : ''}</div>`;
      }).join('');
      splitLegendHtml = res.allSpecies.map((sp, idx) => {
        const col = Charts.SPECIES_COLORS[idx % Charts.SPECIES_COLORS.length];
        return `<span><i class="legend-dot" style="background:${col}"></i> <strong>${escapeHtml(sp.name)}</strong>: ${(sp.alpha * 100).toFixed(2)}% (${fmtConc(sp.concM)})</span>`;
      }).join('');
    }

    const logSign = res.deltaPKa >= 0 ? `+${res.deltaPKa.toFixed(3)}` : res.deltaPKa.toFixed(3);
    const ratioHuman = res.ratioBaseToAcid >= 1
      ? `${formatRatioClean(res.ratioBaseToAcid)} : 1`
      : `1 : ${formatRatioClean(res.ratioAcidToBase)}`;

    const canSendToDesigner = !!(fam && fam.bufferable);
    const out = document.getElementById('hh-output-area');

    out.innerHTML = `
      <div class="card hh-equation-card">
        <div class="card-header" style="flex-wrap:wrap;">
          <div>
            <h2 class="card-title">Equazione di Henderson-Hasselbalch · ${escapeHtml(res.family.name)}</h2>
            <div class="card-subtitle">
              pH = <strong>${res.pH.toFixed(2)}</strong> · pK<sub>a</sub> = <strong>${res.pKaEff.toFixed(2)}</strong> · C<sub>tot</sub> = ${fmtConc(res.totalConcM)} · ${state.tempC.toFixed(1)} °C
            </div>
          </div>
          <div style="display:flex; gap:6px; align-items:center; flex-wrap:wrap;">
            <span class="badge ${res.inOptimalRange ? 'badge-ok' : 'badge-warn'}">
              ${res.inOptimalRange ? 'In zona tampone (pKa ± 1)' : 'Fuori zona tampone ottimale'}
            </span>
            ${canSendToDesigner ? `<button type="button" class="btn btn-primary btn-sm no-print" id="btn-hh-to-designer">Progetta Tampone con questi dati →</button>` : ''}
          </div>
        </div>

        <!-- Formula Matematica Esplicita -->
        <div class="hh-formula-hero">
          <div class="hh-math-main">
            <span>pH = pK<sub>a</sub> + log<sub>10</sub></span>
            <span class="hh-frac">
              <span class="hh-frac-num">[${escapeHtml(res.baseLabel)}]</span>
              <span class="hh-frac-den">[${escapeHtml(res.acidLabel)}]</span>
            </span>
          </div>
          <div class="hh-math-main" style="font-size:18px;">
            <span class="hh-frac">
              <span class="hh-frac-num">[${escapeHtml(res.baseLabel)}]</span>
              <span class="hh-frac-den">[${escapeHtml(res.acidLabel)}]</span>
            </span>
            <span>= 10<sup>pH − pK<sub>a</sub></sup> = <strong style="color:var(--area-hh);">${formatRatioClean(res.ratioBaseToAcid)}</strong></span>
          </div>
        </div>

        <!-- Svolgimento Numerico Live -->
        <div class="hh-live-steps mono">
          <div>1) Δ = pH − pK<sub>a</sub> = <strong>${res.pH.toFixed(3)} − ${res.pKaEff.toFixed(3)} = ${logSign}</strong></div>
          <div>2) Rapporto [<strong>${escapeHtml(res.baseLabel)}</strong>] / [<strong>${escapeHtml(res.acidLabel)}</strong>] = 10<sup>${logSign}</sup> = <strong>${formatRatioClean(res.ratioBaseToAcid)}</strong> (proporzione <strong>${ratioHuman}</strong>)</div>
          <div>3) Frazioni coppia: Acida = <strong>${res.pctAcid.toFixed(2)}%</strong> (${fmtConc(res.acidConcM)}) · Salificata = <strong>${res.pctBase.toFixed(2)}%</strong> (${fmtConc(res.baseConcM)})</div>
        </div>

        <!-- Barra Proporzionale 100% -->
        <div class="hh-split-bar-wrap">
          <div class="hh-split-bar">${splitBarHtml}</div>
          <div class="hh-split-legend">${splitLegendHtml}</div>
        </div>

        <!-- 3 Card Risultati: Forma Acida | Forma Salificata | Rapporti -->
        <div class="hh-forms-grid">
          <div class="hh-form-card acid-card">
            <div class="recipe-role">Forma Acida (Indissociata)</div>
            <div class="recipe-reagent-name">${escapeHtml(res.acidLabel)}</div>
            <div class="hh-big-pct" style="color:#0D9488;">${res.pctAcid.toFixed(2)}%</div>
            <div class="recipe-detail">
              Concentrazione: <strong class="mono">${fmtConc(res.acidConcM)}</strong><br>
              Moli: <strong class="mono">${(res.acidMoles * 1000).toFixed(3)} mmol</strong><br>
              <span style="color:var(--text-muted);">${acidGramsNote}</span>
            </div>
          </div>

          <div class="hh-form-card base-card">
            <div class="recipe-role">Forma Salificata (Base Coniugata)</div>
            <div class="recipe-reagent-name">${escapeHtml(res.baseLabel)}</div>
            <div class="hh-big-pct" style="color:#7C3AED;">${res.pctBase.toFixed(2)}%</div>
            <div class="recipe-detail">
              Concentrazione: <strong class="mono">${fmtConc(res.baseConcM)}</strong><br>
              Moli: <strong class="mono">${(res.baseMoles * 1000).toFixed(3)} mmol</strong><br>
              <span style="color:var(--text-muted);">${baseGramsNote}</span>
            </div>
          </div>

          <div class="hh-form-card ratio-card">
            <div class="recipe-role">Rapporti Molari &amp; Tampone</div>
            <div class="recipe-reagent-name">[${escapeHtml(res.baseLabel)}] / [${escapeHtml(res.acidLabel)}]</div>
            <div class="hh-big-pct" style="color:#2563EB;">${formatRatioClean(res.ratioBaseToAcid)}</div>
            <div class="recipe-detail">
              Proporzione: <strong class="mono">${ratioHuman}</strong><br>
              Inverso [Acida]/[Salif.]: <strong class="mono">${formatRatioClean(res.ratioAcidToBase)}</strong><br>
              Capacità β: <strong class="mono">${res.bufferCapacity.toFixed(4)} M/pH</strong>
            </div>
          </div>
        </div>

        ${res.isPolyprotic ? `
          <div class="banner banner-info">
            <strong>Sistema poliprotico (${res.effectivePKas.length} protoni):</strong> oltre alla coppia ${escapeHtml(res.acidLabel)}/${escapeHtml(res.baseLabel)}, la barra sopra mostra tutte le ${res.allSpecies.length} specie esatte all'equilibrio (somma esatta = ${fmtConc(res.totalConcM)}).
          </div>
        ` : ''}
      </div>
    `;

    // Renderizza il grafico di speciazione alpha(pH) dedicato
    const specData = Chem.generateSpeciationCurve(res.family, {
      tempC: state.tempC,
      useDavies: state.useDavies,
      ionicStrength: estI
    });
    Charts.renderSpeciationChart(document.getElementById('hh-speciation-chart'), specData, res.pH);
  }

  function sendHHToDesigner() {
    const res = state.hh.lastResult;
    if (!res || !res.family || !res.family.bufferable) return;
    state.designer.targetPH = Number(res.pH.toFixed(2));
    state.designer.selectedFamilyId = res.family.id;
    state.designer.reagentAId = null;
    state.designer.reagentBId = null;
    state.designer.totalConc = state.hh.mode === 'from_ph' ? state.hh.totalConc : Number(res.totalConcM.toFixed(4));
    state.designer.concUnit = state.hh.mode === 'from_ph' ? state.hh.concUnit : 'M';
    state.designer.volume = state.hh.volume;
    state.designer.volumeUnit = state.hh.volumeUnit;
    syncDesignerInputsFromState();
    switchWorkspace('designer');
    showToast(`Dati di ${res.family.name} (pH ${res.pH.toFixed(2)}) trasferiti nel Progettatore Tampone!`);
  }

  // =========================================================================
  // WORKSPACE 4: DATABASE REAGENTI & CUSTOM REAGENTS
  // =========================================================================
  function renderDatabase() {
    const fams = getAllFamilies();
    const q = (state.db.search || '').trim().toLowerCase();
    const cat = state.db.category;

    const list = getAllReagents().filter(r => {
      if (cat === 'organic_only') {
        if (!R.isOrganicReagent(r)) return false;
      } else if (cat !== 'all' && r.category !== cat) {
        return false;
      }
      if (!q) return true;
      const famName = (r.components && r.components[0] && fams[r.components[0].familyId])
        ? fams[r.components[0].familyId].name.toLowerCase()
        : '';
      return r.name.toLowerCase().includes(q)
        || r.formula.toLowerCase().includes(q)
        || (r.notes || '').toLowerCase().includes(q)
        || famName.includes(q);
    });

    document.getElementById('db-count').textContent = `${list.length} reagenti`;
    const tbody = document.getElementById('db-table-body');

    tbody.innerHTML = list.map(r => {
      const info = R.getReagentConstants(r, fams);
      let pkaCell = '—';
      let pkbCell = '—';
      if (info.type === 'strong_acid') {
        pkaCell = '<span class="badge badge-danger">Forte (100%)</span>';
      } else if (info.type === 'strong_base') {
        pkbCell = '<span class="badge badge-indigo">Forte (100%)</span>';
      } else if (info.type === 'neutral') {
        pkaCell = '<span style="color:var(--text-muted)">Neutro</span>';
      } else if (info.pKas && info.pKas.length > 0) {
        pkaCell = info.pKas.map(pk =>
          `<div><strong>${pk.toFixed(2)}</strong> <span style="color:var(--text-muted); font-size:11.5px;">(${Chem.formatSci(Math.pow(10, -pk), 2)})</span></div>`
        ).join('');
        pkbCell = info.pKbs.map(pkb =>
          `<div><strong>${pkb.toFixed(2)}</strong> <span style="color:var(--text-muted); font-size:11.5px;">(${Chem.formatSci(Math.pow(10, -pkb), 2)})</span></div>`
        ).join('');
      }

      const stateText = r.state === 'liquid'
        ? `Liquido ${r.purityDefault || 100}% (d=${r.density || 1})`
        : `Solido (${r.purityDefault || 99}%)`;

      const isCustom = state.customReagents.some(cr => cr.id === r.id);

      return `
        <tr>
          <td>
            <div style="font-weight:700;">
              ${escapeHtml(r.name)}
              ${isCustom ? '<span class="badge badge-accent" style="margin-left:5px;">Personale</span>' : ''}
            </div>
            <div class="mono" style="font-size:12px; color:var(--accent);">${escapeHtml(r.formula)}</div>
          </td>
          <td><span class="badge badge-muted">${escapeHtml(R.CATEGORY_LABELS[r.category] || r.category)}</span></td>
          <td class="mono">${r.mw}</td>
          <td class="mono">${pkaCell}</td>
          <td class="mono">${pkbCell}</td>
          <td style="font-size:12px; color:var(--text-secondary);">${stateText}</td>
          <td style="text-align:right; white-space:nowrap;">
            <button type="button" class="btn btn-soft btn-sm" data-db-use="${escapeHtml(r.id)}">+ Calcolatore</button>
            ${isCustom ? `<button type="button" class="btn btn-danger-ghost btn-sm" data-db-del="${escapeHtml(r.id)}" title="Elimina">✕</button>` : ''}
          </td>
        </tr>
      `;
    }).join('');
  }

  function openNewReagentModal() {
    document.getElementById('form-new-reagent').reset();
    document.getElementById('nr-liquid-fields').style.display = 'none';
    document.getElementById('nr-const-section').style.display = '';
    document.getElementById('modal-new-reagent').classList.add('open');
  }

  function closeNewReagentModal() {
    document.getElementById('modal-new-reagent').classList.remove('open');
  }

  function syncConstantInputs(source) {
    const pkaEl = document.getElementById('nr-pka1');
    const kaEl = document.getElementById('nr-ka1');
    const pkbEl = document.getElementById('nr-pkb1');
    const kbEl = document.getElementById('nr-kb1');

    let pka = NaN;
    if (source === 'pka') pka = parseFloat(pkaEl.value);
    else if (source === 'ka') { const v = parseFloat(kaEl.value); if (v > 0) pka = -Math.log10(v); }
    else if (source === 'pkb') { const v = parseFloat(pkbEl.value); if (isFinite(v)) pka = 14 - v; }
    else if (source === 'kb') { const v = parseFloat(kbEl.value); if (v > 0) pka = 14 + Math.log10(v); }

    if (!isFinite(pka)) return;
    const ka = Math.pow(10, -pka);
    const pkb = 14 - pka;
    const kb = Math.pow(10, -pkb);

    if (source !== 'pka') pkaEl.value = pka.toFixed(3);
    if (source !== 'ka') kaEl.value = ka.toExponential(2);
    if (source !== 'pkb') pkbEl.value = pkb.toFixed(3);
    if (source !== 'kb') kbEl.value = kb.toExponential(2);
  }

  function handleSaveNewReagent(ev) {
    ev.preventDefault();
    const name = document.getElementById('nr-name').value.trim();
    const formula = document.getElementById('nr-formula').value.trim();
    const type = document.getElementById('nr-type').value;
    const mw = parseFloat(document.getElementById('nr-mw').value);
    const physState = document.getElementById('nr-state').value;
    const pct = parseFloat(document.getElementById('nr-pct').value) || 99.0;
    const density = parseFloat(document.getElementById('nr-density').value) || 1.0;

    if (!name || !formula || !(mw > 0)) return;

    const idBase = 'custom_' + Date.now();
    const isStrong = type === 'strong_acid' || type === 'strong_base';

    if (isStrong) {
      state.customReagents.push({
        id: idBase, name, formula, category: type, mw, state: physState,
        purityDefault: physState === 'liquid' ? pct : 99.0,
        density: physState === 'liquid' ? density : undefined,
        components: [],
        counterCharge: type === 'strong_base' ? 1 : -1,
        spectatorIons: [{ z: type === 'strong_base' ? 1 : -1, stoich: 1 }],
        strongBaseEq: type === 'strong_base' ? 1 : 0,
        strongAcidEq: type === 'strong_acid' ? 1 : 0,
        notes: 'Reagente personalizzato.'
      });
    } else {
      const pka1 = parseFloat(document.getElementById('nr-pka1').value);
      if (!isFinite(pka1)) { showToast('Inserisci un valore valido per pKa, Ka, pKb o Kb.'); return; }
      const pkas = [pka1];
      const pka2 = parseFloat(document.getElementById('nr-pka2').value);
      const pka3 = parseFloat(document.getElementById('nr-pka3').value);
      if (isFinite(pka2)) pkas.push(pka2);
      if (isFinite(pka3)) pkas.push(pka3);
      pkas.sort((a, b) => a - b);

      const isBase = type === 'weak_base';
      const famId = 'fam_' + idBase;
      const speciesNames = isBase
        ? [`${formula}H⁺`, formula]
        : (pkas.length === 1
          ? [formula, `${formula.replace(/^H/, '')}⁻`]
          : pkas.map((_, idx) => `H${pkas.length - idx}A${idx > 0 ? idx + '⁻' : ''}`).concat([`A${pkas.length}⁻`]));

      state.customFamilies[famId] = {
        id: famId, name, z0: isBase ? 1 : 0, pKas: pkas, dpKa_dT: pkas.map(() => 0),
        speciesNames, isBaseSystem: isBase, bufferable: true, notes: 'Sistema tampone personalizzato.'
      };

      state.customReagents.push({
        id: idBase, name, formula, category: type, mw, state: physState,
        purityDefault: physState === 'liquid' ? pct : 99.0,
        density: physState === 'liquid' ? density : undefined,
        components: [{ familyId: famId, stoich: 1 }],
        speciesIndex: isBase ? pkas.length : 0,
        counterCharge: 0, spectatorIons: [], notes: 'Reagente personalizzato.'
      });

      if (document.getElementById('nr-create-salt').checked) {
        const saltMw = isBase ? +(mw + 36.46).toFixed(2) : +(mw + 21.99).toFixed(2);
        state.customReagents.push({
          id: idBase + '_salt',
          name: isBase ? `${name} cloridrato` : `${name} (sale sodico)`,
          formula: isBase ? `${formula}·HCl` : `Na(${formula}−H)`,
          category: 'salt', mw: saltMw, state: 'solid', purityDefault: 99.0,
          components: [{ familyId: famId, stoich: 1 }],
          speciesIndex: isBase ? 0 : 1,
          counterCharge: isBase ? -1 : 1,
          spectatorIons: [{ z: isBase ? -1 : 1, stoich: 1 }],
          notes: 'Sale coniugato generato automaticamente.'
        });
      }
    }

    saveCustomData();
    closeNewReagentModal();
    renderDatabase();
    showToast(`Reagente "${name}" salvato nel database locale!`);
  }

  function exportCustomJSON() {
    const payload = JSON.stringify({
      app: 'pH & Buffer Lab', version: 2,
      families: state.customFamilies,
      reagents: state.customReagents,
      savedRecipes: state.savedRecipes
    }, null, 2);
    const blob = new Blob([payload], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'ph_buffer_lab_backup.json';
    a.click();
    URL.revokeObjectURL(url);
    showToast('Backup JSON (reagenti + ricette) esportato!');
  }

  function importCustomJSON(file) {
    const reader = new FileReader();
    reader.onload = () => {
      try {
        const data = JSON.parse(String(reader.result));
        if (data.families) Object.assign(state.customFamilies, data.families);
        if (Array.isArray(data.reagents)) {
          for (const r of data.reagents) {
            if (r && r.id && !state.customReagents.some(x => x.id === r.id)) state.customReagents.push(r);
          }
        }
        if (Array.isArray(data.savedRecipes)) {
          for (const rec of data.savedRecipes) {
            if (rec && rec.id && !state.savedRecipes.some(x => x.id === rec.id)) state.savedRecipes.push(rec);
          }
          saveRecipesStorage();
        }
        saveCustomData();
        renderDatabase();
        showToast('Backup importato correttamente!');
      } catch (_) {
        showToast('File JSON non valido.');
      }
    };
    reader.readAsText(file);
  }

  // =========================================================================
  // BINDING EVENTI DOM
  // =========================================================================
  function bindEvents() {
    document.querySelectorAll('.nav-tab').forEach(btn => {
      btn.addEventListener('click', () => switchWorkspace(btn.dataset.workspace));
    });

    document.getElementById('global-temp').addEventListener('input', ev => {
      const t = parseFloat(ev.target.value);
      if (isFinite(t) && t >= 0 && t <= 60) {
        state.tempC = t;
        if (state.workspace === 'calculator') renderCalculator();
        if (state.workspace === 'designer') renderDesigner();
        if (state.workspace === 'hh') renderHendersonHasselbalch();
      }
    });

    document.getElementById('global-davies').addEventListener('change', ev => {
      state.useDavies = ev.target.checked;
      if (state.workspace === 'calculator') renderCalculator();
      if (state.workspace === 'designer') renderDesigner();
      if (state.workspace === 'hh') renderHendersonHasselbalch();
    });

    // Click sui pulsanti "?" (Guida area), sui blocchi del Diagramma di Flusso e sui link "← Diagramma Guida"
    document.addEventListener('click', ev => {
      const helpBtn = ev.target.closest('[data-help-area]');
      if (helpBtn) {
        ev.stopPropagation();
        openAreaHelp(helpBtn.dataset.helpArea);
        return;
      }
      const jumper = ev.target.closest('[data-jump-ws]');
      if (jumper) {
        switchWorkspace(jumper.dataset.jumpWs);
      }
    });
    document.getElementById('btn-print-flowchart').addEventListener('click', () => window.print());
    document.getElementById('btn-help-close').addEventListener('click', closeAreaHelp);
    document.getElementById('btn-help-ok').addEventListener('click', closeAreaHelp);
    document.getElementById('btn-help-goto').addEventListener('click', () => {
      if (currentHelpAreaId) switchWorkspace(currentHelpAreaId);
      closeAreaHelp();
    });
    document.getElementById('modal-area-help').addEventListener('click', ev => {
      if (ev.target.id === 'modal-area-help') closeAreaHelp();
    });

    document.getElementById('btn-theme').addEventListener('click', () => {
      const isDark = document.documentElement.getAttribute('data-theme') === 'dark';
      if (isDark) {
        document.documentElement.removeAttribute('data-theme');
        localStorage.setItem(STORAGE_KEY_THEME, 'light');
      } else {
        document.documentElement.setAttribute('data-theme', 'dark');
        localStorage.setItem(STORAGE_KEY_THEME, 'dark');
      }
      updateThemeIcons(!isDark);
    });

    // Drawer Ricette
    document.getElementById('btn-open-drawer').addEventListener('click', openRecipesDrawer);
    document.getElementById('btn-close-drawer').addEventListener('click', closeRecipesDrawer);
    document.getElementById('drawer-backdrop').addEventListener('click', closeRecipesDrawer);
    document.getElementById('drawer-recipes-list').addEventListener('click', ev => {
      const loadBtn = ev.target.closest('[data-load-rec]');
      if (loadBtn) { loadSavedRecipe(loadBtn.dataset.loadRec); return; }
      const delBtn = ev.target.closest('[data-del-rec]');
      if (delBtn) {
        state.savedRecipes = state.savedRecipes.filter(r => r.id !== delBtn.dataset.delRec);
        saveRecipesStorage();
        renderRecipesDrawer();
        showToast('Ricetta eliminata.');
      }
    });

    // --- Eventi Calcolatore pH ---
    document.getElementById('btn-save-calc').addEventListener('click', saveCurrentCalcSolution);

    const searchInput = document.getElementById('calc-reagent-search');
    const dropdown = document.getElementById('calc-reagent-dropdown');

    searchInput.addEventListener('focus', () => { renderCalcDropdown(searchInput.value); dropdown.classList.add('open'); });
    searchInput.addEventListener('input', () => { renderCalcDropdown(searchInput.value); dropdown.classList.add('open'); });
    document.addEventListener('click', ev => { if (!ev.target.closest('.picker-wrap')) dropdown.classList.remove('open'); });
    dropdown.addEventListener('click', ev => {
      const btn = ev.target.closest('[data-add-reagent]');
      if (!btn) return;
      addCalcReagent(btn.dataset.addReagent);
      searchInput.value = '';
      dropdown.classList.remove('open');
    });

    document.getElementById('calc-presets').addEventListener('change', ev => {
      if (ev.target.value) { loadCalcPreset(ev.target.value); ev.target.value = ''; }
    });

    document.getElementById('btn-calc-clear').addEventListener('click', () => { state.calc.items = []; renderCalculator(); });
    document.getElementById('calc-volume').addEventListener('input', ev => { state.calc.volume = parseFloat(ev.target.value) || 100; renderCalculator(); });
    document.getElementById('calc-volume-unit').addEventListener('change', ev => { state.calc.volumeUnit = ev.target.value; renderCalculator(); });
    document.getElementById('calc-additive-vol').addEventListener('change', ev => { state.calc.additiveVol = ev.target.checked; renderCalculator(); });

    const calcList = document.getElementById('calc-reagent-list');
    calcList.addEventListener('click', ev => {
      const rem = ev.target.closest('[data-remove-uid]');
      if (rem) {
        state.calc.items = state.calc.items.filter(x => x.uid !== Number(rem.dataset.removeUid));
        renderCalculator();
      }
    });
    calcList.addEventListener('input', ev => {
      const el = ev.target;
      if (!el.dataset.uid || !el.dataset.field || el.dataset.field === 'unit') return;
      const item = state.calc.items.find(x => x.uid === Number(el.dataset.uid));
      if (!item) return;
      item[el.dataset.field] = parseFloat(el.value) || 0;
      updateCalcRowAndResultsOnly();
    });
    calcList.addEventListener('change', ev => {
      const el = ev.target;
      if (el.dataset.uid && el.dataset.field === 'unit') {
        const item = state.calc.items.find(x => x.uid === Number(el.dataset.uid));
        if (!item) return;
        item.unit = el.value;
        if (el.value === 'mM' && item.amount < 1) item.amount = +(item.amount * 1000).toFixed(2);
        else if (el.value === 'M' && item.amount >= 5) item.amount = +(item.amount / 1000).toFixed(4);
        else if (el.value === 'g' && item.amount < 0.05) item.amount = 1.0;
        else if ((el.value === 'mL_M' || el.value === 'mL_pct') && item.amount < 0.5) item.amount = 10;
        renderCalculator();
      }
    });

    document.querySelectorAll('.sub-tab').forEach(btn => {
      btn.addEventListener('click', () => {
        state.calc.activeSubTab = btn.dataset.calctab;
        document.querySelectorAll('.sub-tab').forEach(b => b.classList.toggle('active', b === btn));
        renderCalculator();
      });
    });

    document.getElementById('speciation-family-select').addEventListener('change', ev => {
      state.calc.speciationFamilyId = ev.target.value;
      renderCalculator();
    });

    // Eventi tab Correzione pH
    document.getElementById('adj-target-ph').addEventListener('input', ev => {
      const v = parseFloat(ev.target.value);
      if (isFinite(v)) { state.calc.adjust.targetPH = v; renderCalcResults(getCalcFinalVolumeL(), getAllFamilies()); }
    });
    document.getElementById('adj-titrant').addEventListener('change', ev => {
      state.calc.adjust.titrant = ev.target.value;
      renderCalcResults(getCalcFinalVolumeL(), getAllFamilies());
    });
    document.getElementById('adj-conc').addEventListener('input', ev => {
      const v = parseFloat(ev.target.value);
      if (v > 0) { state.calc.adjust.concM = v; renderCalcResults(getCalcFinalVolumeL(), getAllFamilies()); }
    });
    document.getElementById('adj-result-area').addEventListener('click', ev => {
      if (ev.target.closest('#btn-apply-adjust')) applyPHAdjustmentToSolution();
    });

    // --- Eventi Progettatore Tampone ---
    const phSlider = document.getElementById('des-ph-slider');
    const phInput = document.getElementById('des-ph');

    function setTargetPH(val, autoPickBest) {
      if (!isFinite(val)) return;
      const clamped = Math.max(0.5, Math.min(13.5, val));
      state.designer.targetPH = clamped;
      phSlider.value = Math.max(1.0, Math.min(13.0, clamped));
      if (document.activeElement !== phInput) phInput.value = clamped.toFixed(2);
      if (autoPickBest) {
        const best = Chem.suggestBufferSystems(clamped, { tempC: state.tempC, familiesMap: getAllFamilies() })[0];
        if (best) {
          state.designer.selectedFamilyId = best.familyId;
          state.designer.reagentAId = null;
          state.designer.reagentBId = null;
        }
      }
      renderDesigner();
    }

    phSlider.addEventListener('input', ev => setTargetPH(parseFloat(ev.target.value), false));
    phInput.addEventListener('input', ev => {
      const v = parseFloat(ev.target.value);
      if (isFinite(v) && v >= 0.5 && v <= 13.5) setTargetPH(v, false);
    });
    document.getElementById('des-ph-chips').addEventListener('click', ev => {
      const ch = ev.target.closest('.chip');
      if (!ch) return;
      const ph = parseFloat(ch.dataset.ph);
      phInput.value = ph.toFixed(2);
      setTargetPH(ph, true);
    });

    document.getElementById('des-vol').addEventListener('input', ev => { state.designer.volume = parseFloat(ev.target.value) || 500; renderDesigner(); });
    document.getElementById('des-vol-unit').addEventListener('change', ev => { state.designer.volumeUnit = ev.target.value; renderDesigner(); });
    document.getElementById('des-conc').addEventListener('input', ev => { state.designer.totalConc = parseFloat(ev.target.value) || 0.1; renderDesigner(); });
    document.getElementById('des-conc-unit').addEventListener('change', ev => { state.designer.concUnit = ev.target.value; renderDesigner(); });

    // Forza Ionica Target
    document.getElementById('des-use-ionic').addEventListener('change', ev => {
      state.designer.useTargetIonic = ev.target.checked;
      document.getElementById('des-ionic-fields').style.display = ev.target.checked ? 'grid' : 'none';
      renderDesigner();
    });
    document.getElementById('des-ionic-val').addEventListener('input', ev => {
      const v = parseFloat(ev.target.value);
      if (v > 0) { state.designer.targetIonicM = v; recomputeDesignerOutputOnly(); }
    });
    document.getElementById('des-ionic-salt').addEventListener('change', ev => {
      state.designer.inertSaltId = ev.target.value;
      renderDesigner();
    });

    document.getElementById('des-sys-search').addEventListener('input', ev => { state.designer.sysSearch = ev.target.value; renderDesigner(); });
    document.getElementById('des-system-list').addEventListener('click', ev => {
      const btn = ev.target.closest('[data-select-fam]');
      if (!btn) return;
      state.designer.selectedFamilyId = btn.dataset.selectFam;
      state.designer.reagentAId = null;
      state.designer.reagentBId = null;
      renderDesigner();
    });

    document.getElementById('des-mode-seg').addEventListener('click', ev => {
      const btn = ev.target.closest('.seg-btn');
      if (!btn || btn.disabled) return;
      state.designer.mode = btn.dataset.mode;
      state.designer.reagentAId = null;
      state.designer.reagentBId = null;
      renderDesigner();
    });

    ['des-reagent-a-box', 'des-reagent-b-box'].forEach(boxId => {
      const box = document.getElementById(boxId);
      box.addEventListener('click', ev => {
        const chip = ev.target.closest('[data-srctype]');
        if (!chip) return;
        const src = chip.dataset.slot === 'A' ? state.designer.sourceA : state.designer.sourceB;
        src.type = chip.dataset.srctype;
        renderDesigner();
      });
      box.addEventListener('change', ev => {
        const sel = ev.target.closest('[data-reagent-select]');
        if (!sel) return;
        if (sel.dataset.slot === 'A') {
          state.designer.reagentAId = sel.value;
          state.designer.sourceA = defaultSourceForReagent(findReagent(sel.value));
        } else {
          state.designer.reagentBId = sel.value;
          state.designer.sourceB = defaultSourceForReagent(findReagent(sel.value));
        }
        renderDesigner();
      });
      box.addEventListener('input', ev => {
        const inp = ev.target;
        if (!inp.dataset.srcfield) return;
        const src = inp.dataset.slot === 'A' ? state.designer.sourceA : state.designer.sourceB;
        src[inp.dataset.srcfield] = parseFloat(inp.value) || 0;
        recomputeDesignerOutputOnly();
      });
    });

    document.getElementById('des-output-area').addEventListener('click', ev => {
      if (ev.target.closest('#btn-save-recipe')) saveCurrentBufferRecipe();
      else if (ev.target.closest('#btn-send-to-calc')) sendPlanToCalculator();
      else if (ev.target.closest('#btn-copy-recipe')) copyRecipeToClipboard();
      else if (ev.target.closest('#btn-print-recipe')) window.print();
    });

    // --- Eventi Workspace 3: Henderson-Hasselbalch ---
    document.getElementById('hh-mode-seg').addEventListener('click', ev => {
      const btn = ev.target.closest('.seg-btn');
      if (!btn) return;
      state.hh.mode = btn.dataset.hhmode;
      renderHendersonHasselbalch();
    });

    document.getElementById('hh-family-search').addEventListener('input', ev => {
      state.hh.familySearch = ev.target.value;
      renderHendersonHasselbalch();
    });

    document.getElementById('hh-family-select').addEventListener('change', ev => {
      state.hh.familyId = ev.target.value;
      state.hh.pairIndex = -1;
      // Posiziona il pH di partenza in modo sensato vicino al pKa della nuova molecola se era molto lontano
      const fam = getAllFamilies()[state.hh.familyId];
      if (fam && fam.pKas && fam.pKas.length > 0 && state.hh.mode === 'from_ph') {
        const minD = Math.min(...fam.pKas.map(pk => Math.abs(state.hh.pH - pk)));
        if (minD > 2.5) {
          state.hh.pH = +(fam.pKas[0] + 0.30).toFixed(2);
          document.getElementById('hh-ph').value = state.hh.pH.toFixed(2);
          document.getElementById('hh-ph-slider').value = Math.max(0.5, Math.min(13.5, state.hh.pH));
        }
      }
      renderHendersonHasselbalch();
    });

    document.getElementById('hh-pair-select').addEventListener('change', ev => {
      state.hh.pairIndex = parseInt(ev.target.value, 10);
      renderHendersonHasselbalch();
    });

    document.getElementById('hh-custom-pka').addEventListener('input', ev => {
      const v = parseFloat(ev.target.value);
      if (isFinite(v)) { state.hh.customPKa = v; renderHendersonHasselbalch(); }
    });
    document.getElementById('hh-custom-name').addEventListener('input', ev => {
      state.hh.customName = ev.target.value || 'Acido HA / Sale A⁻';
      renderHendersonHasselbalch();
    });

    const hhSlider = document.getElementById('hh-ph-slider');
    const hhPhInput = document.getElementById('hh-ph');
    hhSlider.addEventListener('input', ev => {
      state.hh.pH = parseFloat(ev.target.value);
      hhPhInput.value = state.hh.pH.toFixed(2);
      renderHendersonHasselbalch();
    });
    hhPhInput.addEventListener('input', ev => {
      const v = parseFloat(ev.target.value);
      if (isFinite(v) && v >= 0 && v <= 14) {
        state.hh.pH = v;
        hhSlider.value = Math.max(0.5, Math.min(13.5, v));
        renderHendersonHasselbalch();
      }
    });

    document.getElementById('hh-rel-chips').addEventListener('click', ev => {
      const ch = ev.target.closest('[data-hhdelta]');
      if (!ch || !state.hh.lastResult) return;
      const target = Math.max(0.2, Math.min(13.8, state.hh.lastResult.pKaEff + parseFloat(ch.dataset.hhdelta)));
      state.hh.pH = +target.toFixed(2);
      hhPhInput.value = state.hh.pH.toFixed(2);
      hhSlider.value = Math.max(0.5, Math.min(13.5, state.hh.pH));
      renderHendersonHasselbalch();
    });

    document.getElementById('hh-ctot').addEventListener('input', ev => {
      const v = parseFloat(ev.target.value);
      if (v >= 0) { state.hh.totalConc = v; renderHendersonHasselbalch(); }
    });
    document.getElementById('hh-ctot-unit').addEventListener('change', ev => {
      state.hh.concUnit = ev.target.value;
      renderHendersonHasselbalch();
    });
    document.getElementById('hh-vol').addEventListener('input', ev => {
      const v = parseFloat(ev.target.value);
      if (v > 0) { state.hh.volume = v; renderHendersonHasselbalch(); }
    });
    document.getElementById('hh-vol-unit').addEventListener('change', ev => {
      state.hh.volumeUnit = ev.target.value;
      renderHendersonHasselbalch();
    });

    document.getElementById('hh-acid-c').addEventListener('input', ev => {
      const v = parseFloat(ev.target.value);
      if (v > 0) { state.hh.acidConcM = v; renderHendersonHasselbalch(); }
    });
    document.getElementById('hh-base-c').addEventListener('input', ev => {
      const v = parseFloat(ev.target.value);
      if (v > 0) { state.hh.baseConcM = v; renderHendersonHasselbalch(); }
    });

    document.getElementById('hh-output-area').addEventListener('click', ev => {
      if (ev.target.closest('#btn-hh-to-designer')) sendHHToDesigner();
    });

    // --- Eventi Workspace 4: Database ---
    document.getElementById('db-search').addEventListener('input', ev => { state.db.search = ev.target.value; renderDatabase(); });
    document.getElementById('db-cat-filter').addEventListener('change', ev => { state.db.category = ev.target.value; renderDatabase(); });
    document.getElementById('db-table-body').addEventListener('click', ev => {
      const useBtn = ev.target.closest('[data-db-use]');
      if (useBtn) {
        addCalcReagent(useBtn.dataset.dbUse);
        switchWorkspace('calculator');
        showToast('Reagente aggiunto al Calcolatore pH!');
        return;
      }
      const delBtn = ev.target.closest('[data-db-del]');
      if (delBtn) {
        state.customReagents = state.customReagents.filter(r => r.id !== delBtn.dataset.dbDel);
        saveCustomData();
        renderDatabase();
        showToast('Reagente rimosso.');
      }
    });

    document.getElementById('btn-new-reagent').addEventListener('click', openNewReagentModal);
    document.getElementById('btn-modal-close').addEventListener('click', closeNewReagentModal);
    document.getElementById('btn-modal-cancel').addEventListener('click', closeNewReagentModal);
    document.getElementById('modal-new-reagent').addEventListener('click', ev => { if (ev.target.id === 'modal-new-reagent') closeNewReagentModal(); });
    document.getElementById('nr-state').addEventListener('change', ev => { document.getElementById('nr-liquid-fields').style.display = ev.target.value === 'liquid' ? '' : 'none'; });
    document.getElementById('nr-type').addEventListener('change', ev => {
      const isStrong = ev.target.value === 'strong_acid' || ev.target.value === 'strong_base';
      document.getElementById('nr-const-section').style.display = isStrong ? 'none' : '';
    });

    document.getElementById('nr-pka1').addEventListener('input', () => syncConstantInputs('pka'));
    document.getElementById('nr-ka1').addEventListener('input', () => syncConstantInputs('ka'));
    document.getElementById('nr-pkb1').addEventListener('input', () => syncConstantInputs('pkb'));
    document.getElementById('nr-kb1').addEventListener('input', () => syncConstantInputs('kb'));
    document.getElementById('form-new-reagent').addEventListener('submit', handleSaveNewReagent);

    document.getElementById('btn-db-export').addEventListener('click', exportCustomJSON);
    document.getElementById('btn-db-import').addEventListener('click', () => document.getElementById('db-import-file').click());
    document.getElementById('db-import-file').addEventListener('change', ev => {
      if (ev.target.files && ev.target.files[0]) { importCustomJSON(ev.target.files[0]); ev.target.value = ''; }
    });

    // Chiusura modale/drawer con tasto Esc
    document.addEventListener('keydown', ev => {
      if (ev.key === 'Escape') {
        closeNewReagentModal();
        closeRecipesDrawer();
        closeAreaHelp();
      }
    });
  }

  function updateCalcRowAndResultsOnly() {
    const fams = getAllFamilies();
    const finalVolL = getCalcFinalVolumeL();

    state.calc.items.forEach(item => {
      const r = findReagent(item.reagentId);
      if (!r) return;
      const row = document.querySelector(`[data-row-uid="${item.uid}"]`);
      if (row) {
        const concSpan = row.querySelector('.reagent-row-extra .mono');
        if (concSpan) concSpan.textContent = `→ ${fmtConc(computeItemConcM(item, r, finalVolL))}`;
      }
    });

    renderCalcResults(finalVolL, fams);
  }

  function recomputeDesignerOutputOnly() {
    const plan = computeCurrentDesignerPlan();
    state.designer.lastPlan = plan;
    renderDesignerOutput(plan);
  }

  function init() {
    loadLocalData();
    bindEvents();
    loadCalcPreset('acetate_buf');
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})();
