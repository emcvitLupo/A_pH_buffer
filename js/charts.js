/**
 * pH & Buffer Lab — Grafici SVG Interattivi & Colore Indicatore Universale pH
 * 100% offline, zero dipendenze esterne.
 */
(function (root) {
  'use strict';

  const SPECIES_COLORS = [
    '#0D9488', // teal
    '#2563EB', // blue
    '#D97706', // amber
    '#7C3AED', // violet
    '#E11D48'  // rose
  ];

  /**
   * Restituisce un colore armonico stile indicatore universale per qualsiasi pH in [0, 14].
   */
  function getPHColor(pH) {
    const stops = [
      { p: 0,  r: 220, g: 38,  b: 38  }, // ruby red
      { p: 2,  r: 234, g: 88,  b: 12  }, // orange-red
      { p: 4,  r: 245, g: 158, b: 11  }, // amber
      { p: 6,  r: 101, g: 163, b: 13  }, // lime-green
      { p: 7,  r: 16,  g: 185, b: 129 }, // emerald neutral
      { p: 8.5,r: 13,  g: 148, b: 136 }, // teal
      { p: 10, r: 37,  g: 99,  b: 235 }, // cobalt blue
      { p: 12, r: 109, g: 40,  b: 217 }, // violet
      { p: 14, r: 88,  g: 28,  b: 135 }  // deep purple
    ];
    const v = Math.max(0, Math.min(14, isFinite(pH) ? pH : 7));
    for (let i = 0; i < stops.length - 1; i++) {
      const a = stops[i];
      const b = stops[i + 1];
      if (v >= a.p && v <= b.p) {
        const t = (v - a.p) / (b.p - a.p || 1);
        const r = Math.round(a.r + (b.r - a.r) * t);
        const g = Math.round(a.g + (b.g - a.g) * t);
        const bl = Math.round(a.b + (b.b - a.b) * t);
        return `rgb(${r}, ${g}, ${bl})`;
      }
    }
    return 'rgb(16, 185, 129)';
  }

  function createSvgEl(tag, attrs) {
    const el = document.createElementNS('http://www.w3.org/2000/svg', tag);
    if (attrs) {
      for (const k of Object.keys(attrs)) {
        el.setAttribute(k, String(attrs[k]));
      }
    }
    return el;
  }

  function downloadCSV(filename, rows) {
    const csv = rows.map(r => r.join(';')).join('\n');
    const blob = new Blob(['\uFEFF' + csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    a.click();
    URL.revokeObjectURL(url);
  }

  /**
   * Renderizza la curva di titolazione + capacità tamponante β con esportazione CSV.
   */
  function renderTitrationChart(container, data) {
    container.innerHTML = '';
    if (!data || !data.points || data.points.length < 2) {
      container.innerHTML = '<div class="chart-empty">Aggiungi almeno un reagente per visualizzare la curva di titolazione.</div>';
      return;
    }

    const W = 680;
    const H = 310;
    const pad = { top: 24, right: 60, bottom: 46, left: 48 };
    const plotW = W - pad.left - pad.right;
    const plotH = H - pad.top - pad.bottom;

    const pts = data.points;
    const minX = pts[0].deltaC;
    const maxX = pts[pts.length - 1].deltaC;
    const maxBeta = Math.max(1e-5, ...pts.map(p => p.beta)) * 1.18;

    const xToPx = x => pad.left + ((x - minX) / (maxX - minX || 1)) * plotW;
    const phToPx = ph => pad.top + (1 - Math.max(0, Math.min(14, ph)) / 14) * plotH;
    const betaToPx = b => pad.top + (1 - Math.min(b, maxBeta) / maxBeta) * plotH;

    const svg = createSvgEl('svg', {
      viewBox: `0 0 ${W} ${H}`,
      class: 'lab-svg-chart',
      role: 'img',
      'aria-label': 'Curva di titolazione e capacità tamponante'
    });

    const defs = createSvgEl('defs');
    const gradBeta = createSvgEl('linearGradient', { id: 'betaAreaGrad', x1: '0', y1: '0', x2: '0', y2: '1' });
    gradBeta.appendChild(createSvgEl('stop', { offset: '0%', 'stop-color': '#F59E0B', 'stop-opacity': '0.34' }));
    gradBeta.appendChild(createSvgEl('stop', { offset: '100%', 'stop-color': '#F59E0B', 'stop-opacity': '0.02' }));
    defs.appendChild(gradBeta);

    const gradPh = createSvgEl('linearGradient', { id: 'phLineGrad', x1: '0', y1: '1', x2: '0', y2: '0' });
    gradPh.appendChild(createSvgEl('stop', { offset: '0%', 'stop-color': '#E11D48' }));
    gradPh.appendChild(createSvgEl('stop', { offset: '35%', 'stop-color': '#D97706' }));
    gradPh.appendChild(createSvgEl('stop', { offset: '50%', 'stop-color': '#0D9488' }));
    gradPh.appendChild(createSvgEl('stop', { offset: '75%', 'stop-color': '#2563EB' }));
    gradPh.appendChild(createSvgEl('stop', { offset: '100%', 'stop-color': '#7C3AED' }));
    defs.appendChild(gradPh);
    svg.appendChild(defs);

    // Griglia pH
    const phTicks = [0, 2, 4, 6, 7, 8, 10, 12, 14];
    for (const t of phTicks) {
      const y = phToPx(t);
      svg.appendChild(createSvgEl('line', {
        x1: pad.left, x2: pad.left + plotW, y1: y, y2: y,
        class: t === 7 ? 'chart-grid-neutral' : 'chart-grid'
      }));
      if (t !== 7) {
        const lbl = createSvgEl('text', { x: pad.left - 8, y: y + 3.5, 'text-anchor': 'end', class: 'chart-axis-text' });
        lbl.textContent = String(t);
        svg.appendChild(lbl);
      }
    }

    // Griglia X
    const xTicks = [-1, -0.5, 0, 0.5, 1];
    for (const f of xTicks) {
      const xv = f * maxX;
      const x = xToPx(xv);
      svg.appendChild(createSvgEl('line', {
        x1: x, x2: x, y1: pad.top, y2: pad.top + plotH,
        class: f === 0 ? 'chart-zero-line' : 'chart-grid'
      }));
      const lbl = createSvgEl('text', { x, y: pad.top + plotH + 17, 'text-anchor': 'middle', class: 'chart-axis-text' });
      const valMmol = xv * 1000;
      lbl.textContent = f === 0 ? '0' : `${valMmol > 0 ? '+' : ''}${Math.abs(valMmol) >= 10 ? valMmol.toFixed(0) : valMmol.toFixed(1)}`;
      svg.appendChild(lbl);
    }

    // Asse destro β
    for (let i = 0; i <= 4; i++) {
      const bv = (maxBeta * i) / 4;
      const y = betaToPx(bv);
      const lbl = createSvgEl('text', { x: pad.left + plotW + 8, y: y + 3.5, 'text-anchor': 'start', class: 'chart-axis-text chart-axis-beta' });
      lbl.textContent = bv < 0.01 ? bv.toExponential(1) : bv.toFixed(3);
      svg.appendChild(lbl);
    }

    // Titoli assi
    const yLeftTitle = createSvgEl('text', {
      x: 14, y: pad.top + plotH / 2,
      transform: `rotate(-90 14 ${pad.top + plotH / 2})`,
      'text-anchor': 'middle', class: 'chart-axis-title'
    });
    yLeftTitle.textContent = 'pH';
    svg.appendChild(yLeftTitle);

    const yRightTitle = createSvgEl('text', {
      x: W - 10, y: pad.top + plotH / 2,
      transform: `rotate(90 ${W - 10} ${pad.top + plotH / 2})`,
      'text-anchor': 'middle', class: 'chart-axis-title chart-axis-beta'
    });
    yRightTitle.textContent = 'β (mol/L·pH)';
    svg.appendChild(yRightTitle);

    const xTitle = createSvgEl('text', {
      x: pad.left + plotW / 2, y: H - 6,
      'text-anchor': 'middle', class: 'chart-axis-title'
    });
    xTitle.textContent = '← HCl aggiunto (mmol/L)   |   Titolante   |   NaOH aggiunto (mmol/L) →';
    svg.appendChild(xTitle);

    // Area e linea β
    let betaAreaD = `M ${xToPx(pts[0].deltaC).toFixed(1)} ${(pad.top + plotH).toFixed(1)}`;
    let betaLineD = '';
    pts.forEach((p, idx) => {
      const x = xToPx(p.deltaC).toFixed(1);
      const y = betaToPx(p.beta).toFixed(1);
      betaAreaD += ` L ${x} ${y}`;
      betaLineD += (idx === 0 ? `M ${x} ${y}` : ` L ${x} ${y}`);
    });
    betaAreaD += ` L ${xToPx(pts[pts.length - 1].deltaC).toFixed(1)} ${(pad.top + plotH).toFixed(1)} Z`;

    svg.appendChild(createSvgEl('path', { d: betaAreaD, fill: 'url(#betaAreaGrad)' }));
    svg.appendChild(createSvgEl('path', { d: betaLineD, fill: 'none', stroke: '#D97706', 'stroke-width': '1.75', 'stroke-dasharray': '4 3', opacity: '0.88' }));

    // Curva pH cromatica
    let phD = '';
    pts.forEach((p, idx) => {
      const x = xToPx(p.deltaC).toFixed(1);
      const y = phToPx(p.pH).toFixed(1);
      phD += (idx === 0 ? `M ${x} ${y}` : ` L ${x} ${y}`);
    });
    svg.appendChild(createSvgEl('path', { d: phD, fill: 'none', stroke: 'url(#phLineGrad)', 'stroke-width': '2.8', 'stroke-linecap': 'round', 'stroke-linejoin': 'round' }));

    // Punto soluzione attuale
    const curCol = getPHColor(data.currentPH);
    const cx0 = xToPx(0);
    const cy0 = phToPx(data.currentPH);
    svg.appendChild(createSvgEl('circle', { cx: cx0, cy: cy0, r: 8.5, fill: curCol, opacity: '0.22' }));
    svg.appendChild(createSvgEl('circle', { cx: cx0, cy: cy0, r: 4.5, fill: curCol, stroke: '#FFFFFF', 'stroke-width': '2.2' }));

    // Crosshair interattivo
    const hoverLine = createSvgEl('line', { x1: cx0, x2: cx0, y1: pad.top, y2: pad.top + plotH, class: 'chart-hover-line', style: 'display:none' });
    const hoverDot = createSvgEl('circle', { cx: cx0, cy: cy0, r: 5, fill: curCol, stroke: '#fff', 'stroke-width': '2', style: 'display:none' });
    svg.appendChild(hoverLine);
    svg.appendChild(hoverDot);

    const tooltip = document.createElement('div');
    tooltip.className = 'chart-tooltip';
    tooltip.style.display = 'none';

    const hitRect = createSvgEl('rect', {
      x: pad.left, y: pad.top, width: plotW, height: plotH,
      fill: 'transparent', style: 'cursor:crosshair'
    });
    svg.appendChild(hitRect);

    hitRect.addEventListener('mousemove', ev => {
      const rect = svg.getBoundingClientRect();
      const relX = ((ev.clientX - rect.left) / rect.width) * W;
      const frac = Math.max(0, Math.min(1, (relX - pad.left) / plotW));
      const idx = Math.round(frac * (pts.length - 1));
      const pt = pts[idx];
      const px = xToPx(pt.deltaC);
      const py = phToPx(pt.pH);

      hoverLine.setAttribute('x1', px);
      hoverLine.setAttribute('x2', px);
      hoverLine.style.display = '';
      hoverDot.setAttribute('cx', px);
      hoverDot.setAttribute('cy', py);
      hoverDot.setAttribute('fill', getPHColor(pt.pH));
      hoverDot.style.display = '';

      const mmol = pt.deltaC * 1000;
      const titLabel = Math.abs(mmol) < 1e-4
        ? 'Soluzione attuale (0)'
        : mmol > 0
          ? `+${mmol.toFixed(2)} mmol/L NaOH`
          : `+${Math.abs(mmol).toFixed(2)} mmol/L HCl`;

      tooltip.innerHTML = `
        <div class="tt-title">${titLabel}</div>
        <div class="tt-row"><span>pH:</span><strong>${pt.pH.toFixed(2)}</strong></div>
        <div class="tt-row"><span>Capacità β:</span><strong>${pt.beta.toFixed(4)} M/pH</strong></div>
      `;
      tooltip.style.display = 'block';
      const tipX = Math.min(rect.width - 180, Math.max(8, ev.clientX - rect.left + 12));
      const tipY = Math.max(8, ev.clientY - rect.top - 54);
      tooltip.style.left = `${tipX}px`;
      tooltip.style.top = `${tipY}px`;
    });

    hitRect.addEventListener('mouseleave', () => {
      hoverLine.style.display = 'none';
      hoverDot.style.display = 'none';
      tooltip.style.display = 'none';
    });

    // Barra superiore legenda + Esporta CSV
    const topBar = document.createElement('div');
    topBar.className = 'chart-topbar';
    topBar.innerHTML = `
      <div class="chart-legend" style="margin-bottom:0;">
        <span class="legend-item"><i class="legend-swatch" style="background:linear-gradient(90deg,#E11D48,#0D9488,#2563EB)"></i>Curva pH</span>
        <span class="legend-item"><i class="legend-swatch" style="background:#D97706"></i>Capacità β</span>
        <span class="legend-item"><i class="legend-dot" style="background:${curCol}"></i>Attuale (${data.currentPH.toFixed(2)})</span>
      </div>
      <button type="button" class="btn btn-ghost btn-sm chart-csv-btn" title="Scarica i punti della curva in formato CSV apribile con Excel">
        <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2"><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><polyline points="7 10 12 15 17 10"/><line x1="12" y1="15" x2="12" y2="3"/></svg>
        Esporta CSV
      </button>
    `;

    topBar.querySelector('.chart-csv-btn').addEventListener('click', () => {
      const rows = [['Delta_Titolante_mmol_L', 'pH', 'Capacita_Tamponante_beta_M_pH']];
      pts.forEach(p => rows.push([(p.deltaC * 1000).toFixed(4), p.pH.toFixed(4), p.beta.toFixed(6)]));
      downloadCSV('curva_titolazione_pH.csv', rows);
    });

    const wrap = document.createElement('div');
    wrap.className = 'chart-wrap';
    wrap.appendChild(svg);
    wrap.appendChild(tooltip);
    container.appendChild(topBar);
    container.appendChild(wrap);
  }

  /**
   * Renderizza il diagramma di speciazione α_j(pH) con fasce ottimali pKa ± 1.
   */
  function renderSpeciationChart(container, specData, currentPH) {
    container.innerHTML = '';
    if (!specData || !specData.series || specData.series.length === 0) {
      container.innerHTML = '<div class="chart-empty">Aggiungi almeno un acido debole, una base debole o un sale idrolizzabile per visualizzare il diagramma α(pH).</div>';
      return;
    }

    const W = 680;
    const H = 295;
    const pad = { top: 26, right: 20, bottom: 42, left: 48 };
    const plotW = W - pad.left - pad.right;
    const plotH = H - pad.top - pad.bottom;

    const xToPx = ph => pad.left + (Math.max(0, Math.min(14, ph)) / 14) * plotW;
    const yToPx = a => pad.top + (1 - Math.max(0, Math.min(1, a))) * plotH;

    const svg = createSvgEl('svg', {
      viewBox: `0 0 ${W} ${H}`,
      class: 'lab-svg-chart',
      role: 'img',
      'aria-label': 'Diagramma di speciazione alpha in funzione del pH'
    });

    // Fasce tampone ottimali pKa ± 1 (sottili, eleganti)
    specData.pKasEff.forEach(pk => {
      if (pk < -1 || pk > 15) return;
      const x1 = xToPx(Math.max(0, pk - 1));
      const x2 = xToPx(Math.min(14, pk + 1));
      svg.appendChild(createSvgEl('rect', {
        x: x1, y: pad.top, width: Math.max(0, x2 - x1), height: plotH,
        fill: '#0D9488', opacity: '0.055'
      }));
    });

    // Griglia Y
    for (let i = 0; i <= 4; i++) {
      const a = i * 0.25;
      const y = yToPx(a);
      svg.appendChild(createSvgEl('line', { x1: pad.left, x2: pad.left + plotW, y1: y, y2: y, class: 'chart-grid' }));
      const lbl = createSvgEl('text', { x: pad.left - 8, y: y + 3.5, 'text-anchor': 'end', class: 'chart-axis-text' });
      lbl.textContent = `${Math.round(a * 100)}%`;
      svg.appendChild(lbl);
    }

    // Griglia X
    for (let ph = 0; ph <= 14; ph += 2) {
      const x = xToPx(ph);
      svg.appendChild(createSvgEl('line', { x1: x, x2: x, y1: pad.top, y2: pad.top + plotH, class: 'chart-grid' }));
      const lbl = createSvgEl('text', { x, y: pad.top + plotH + 16, 'text-anchor': 'middle', class: 'chart-axis-text' });
      lbl.textContent = String(ph);
      svg.appendChild(lbl);
    }

    // Marcatori verticali pKa
    specData.pKasEff.forEach((pk, idx) => {
      if (pk < 0 || pk > 14) return;
      const x = xToPx(pk);
      svg.appendChild(createSvgEl('line', { x1: x, x2: x, y1: pad.top, y2: pad.top + plotH, class: 'chart-pka-line' }));
      const lbl = createSvgEl('text', { x, y: pad.top - 8, 'text-anchor': 'middle', class: 'chart-pka-label' });
      lbl.textContent = `pKa${specData.pKasEff.length > 1 ? idx + 1 : ''} ${pk.toFixed(2)}`;
      svg.appendChild(lbl);
    });

    const yTitle = createSvgEl('text', {
      x: 13, y: pad.top + plotH / 2,
      transform: `rotate(-90 13 ${pad.top + plotH / 2})`,
      'text-anchor': 'middle', class: 'chart-axis-title'
    });
    yTitle.textContent = 'Frazione α (%)';
    svg.appendChild(yTitle);

    const xTitle = createSvgEl('text', {
      x: pad.left + plotW / 2, y: H - 6,
      'text-anchor': 'middle', class: 'chart-axis-title'
    });
    xTitle.textContent = 'pH della soluzione (zone ombreggiate = fascia tampone pKa ± 1)';
    svg.appendChild(xTitle);

    // Serie specie con leggero riempimento
    specData.series.forEach((s, sIdx) => {
      const color = SPECIES_COLORS[sIdx % SPECIES_COLORS.length];
      let d = '';
      let area = `M ${xToPx(specData.pHs[0]).toFixed(1)} ${(pad.top + plotH).toFixed(1)}`;
      specData.pHs.forEach((ph, i) => {
        const x = xToPx(ph).toFixed(1);
        const y = yToPx(s.values[i]).toFixed(1);
        d += (i === 0 ? `M ${x} ${y}` : ` L ${x} ${y}`);
        area += ` L ${x} ${y}`;
      });
      area += ` L ${xToPx(specData.pHs[specData.pHs.length - 1]).toFixed(1)} ${(pad.top + plotH).toFixed(1)} Z`;

      svg.appendChild(createSvgEl('path', { d: area, fill: color, opacity: '0.07' }));
      svg.appendChild(createSvgEl('path', { d, fill: 'none', stroke: color, 'stroke-width': '2.4', 'stroke-linecap': 'round' }));
    });

    // Linea verticale pH attuale
    if (typeof currentPH === 'number' && isFinite(currentPH)) {
      const cx = xToPx(currentPH);
      svg.appendChild(createSvgEl('line', {
        x1: cx, x2: cx, y1: pad.top, y2: pad.top + plotH,
        stroke: getPHColor(currentPH), 'stroke-width': '2.2'
      }));
    }

    // Hover interattivo
    const hoverLine = createSvgEl('line', { x1: 0, x2: 0, y1: pad.top, y2: pad.top + plotH, class: 'chart-hover-line', style: 'display:none' });
    svg.appendChild(hoverLine);

    const tooltip = document.createElement('div');
    tooltip.className = 'chart-tooltip';
    tooltip.style.display = 'none';

    const hitRect = createSvgEl('rect', {
      x: pad.left, y: pad.top, width: plotW, height: plotH,
      fill: 'transparent', style: 'cursor:crosshair'
    });
    svg.appendChild(hitRect);

    hitRect.addEventListener('mousemove', ev => {
      const rect = svg.getBoundingClientRect();
      const relX = ((ev.clientX - rect.left) / rect.width) * W;
      const frac = Math.max(0, Math.min(1, (relX - pad.left) / plotW));
      const idx = Math.round(frac * (specData.pHs.length - 1));
      const ph = specData.pHs[idx];
      const px = xToPx(ph);

      hoverLine.setAttribute('x1', px);
      hoverLine.setAttribute('x2', px);
      hoverLine.style.display = '';

      const rows = specData.series.map((s, sIdx) => {
        const col = SPECIES_COLORS[sIdx % SPECIES_COLORS.length];
        return `<div class="tt-row"><span><i class="legend-dot" style="background:${col}"></i> ${s.name}</span><strong>${(s.values[idx] * 100).toFixed(1)}%</strong></div>`;
      }).join('');

      tooltip.innerHTML = `<div class="tt-title">pH ${ph.toFixed(2)}</div>${rows}`;
      tooltip.style.display = 'block';
      const tipX = Math.min(rect.width - 175, Math.max(8, ev.clientX - rect.left + 12));
      const tipY = Math.max(8, ev.clientY - rect.top - 48);
      tooltip.style.left = `${tipX}px`;
      tooltip.style.top = `${tipY}px`;
    });

    hitRect.addEventListener('mouseleave', () => {
      hoverLine.style.display = 'none';
      tooltip.style.display = 'none';
    });

    const legend = document.createElement('div');
    legend.className = 'chart-legend';
    legend.innerHTML = specData.series.map((s, idx) => {
      const col = SPECIES_COLORS[idx % SPECIES_COLORS.length];
      return `<span class="legend-item"><i class="legend-swatch" style="background:${col}"></i>${s.name}</span>`;
    }).join('') + (typeof currentPH === 'number'
      ? `<span class="legend-item"><i class="legend-swatch" style="background:${getPHColor(currentPH)}"></i>pH attuale (${currentPH.toFixed(2)})</span>`
      : '');

    const wrap = document.createElement('div');
    wrap.className = 'chart-wrap';
    wrap.appendChild(svg);
    wrap.appendChild(tooltip);
    container.appendChild(legend);
    container.appendChild(wrap);
  }

  root.PHLabCharts = {
    SPECIES_COLORS,
    getPHColor,
    renderTitrationChart,
    renderSpeciationChart
  };
})(typeof window !== 'undefined' ? window : globalThis);
