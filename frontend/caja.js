// frontend/caja.js
// Gestión de Caja unificada - dashboard premium PRO
// - NO usa DOMContentLoaded
// - Se inicializa llamando window.initCaja() después de inyectar HTML

(function () {
  let __initedCaja = false;

  window.initCaja = async function initCaja() {
    if (__initedCaja) return;
    __initedCaja = true;

    const $ = (id) => document.getElementById(id);

    const API_TURNO_ABIERTO = '/api/caja/turno-abierto';
    const API_ABRIR_CAJA = '/api/caja/abrir';
    const API_RESUMEN = '/api/caja/resumen';
    const API_MOVS_ACTIVO = '/api/caja/movimientos/activo';
    const API_EGRESO = '/api/caja/egreso';
    const API_TURNOS = '/api/caja/turnos';
    const API_CERRAR = '/api/caja/cerrar';

    let tipoTurno = 'MAÑANA';
    let turnoAbierto = null;
    let resumenActual = null;
    let movimientosActuales = [];
    let historialTurnos = [];
    let chartState = {
      period: 7,
      metric: 'total'
    };

    function money(n) {
      const num = Number(n || 0);
      return num.toLocaleString('es-AR', {
        minimumFractionDigits: 2,
        maximumFractionDigits: 2
      });
    }

    function fmtDate(s) {
      if (!s) return '-';
      const d = new Date(String(s).replace(' ', 'T'));
      if (isNaN(d.getTime())) return String(s);
      return d.toLocaleString('es-AR');
    }

    function escapeHtml(s) {
      return String(s || '')
        .replaceAll('&', '&amp;')
        .replaceAll('<', '&lt;')
        .replaceAll('>', '&gt;')
        .replaceAll('"', '&quot;')
        .replaceAll("'", '&#039;');
    }

    function labelDiaCorto(dateObj) {
      const dias = ['Dom', 'Lun', 'Mar', 'Mié', 'Jue', 'Vie', 'Sáb'];
      return dias[dateObj.getDay()];
    }

    function labelDiaMes(dateObj) {
      const d = String(dateObj.getDate()).padStart(2, '0');
      const m = String(dateObj.getMonth() + 1).padStart(2, '0');
      return `${d}/${m}`;
    }

    function ymd(dateObj) {
      const y = dateObj.getFullYear();
      const m = String(dateObj.getMonth() + 1).padStart(2, '0');
      const d = String(dateObj.getDate()).padStart(2, '0');
      return `${y}-${m}-${d}`;
    }

    async function apiJSON(url, options = {}) {
      const res = await fetch(url, {
        headers: {
          Accept: 'application/json',
          ...(options.headers || {})
        },
        ...options
      });

      const ct = (res.headers.get('content-type') || '').toLowerCase();
      const isJson = ct.includes('application/json');
      const body = isJson
        ? await res.json().catch(() => ({}))
        : await res.text().catch(() => '');

      if (!res.ok) {
        const msg =
          body && typeof body === 'object' && (body.error || body.message)
            ? body.error || body.message
            : typeof body === 'string' && body.trim()
              ? body
              : `HTTP ${res.status}`;
        throw new Error(msg);
      }

      return body;
    }

    function setMainMsg(text = '', type = '') {
      const els = document.querySelectorAll('#msg');
      els.forEach((el) => {
        el.className = `notice ${type}`.trim();
        el.textContent = text || '';
        el.style.display = text ? 'block' : 'none';
      });
    }

    function setEgresoMsg(text = '', isError = false) {
      const el = $('egresoMsg');
      if (!el) return;
      el.textContent = text || '';
      el.style.color = isError
        ? 'rgba(248,113,113,0.95)'
        : 'rgba(255,255,255,0.72)';
    }

    function setEstadoGeneral(text) {
      const el = $('gcEstadoGeneral');
      if (el) el.textContent = text || '';
    }

    function normalizeTurno(turno) {
      if (!turno) return null;

      return {
        id: turno.id,
        tipo_turno: turno.tipo_turno || '-',
        fecha_apertura: turno.fecha_apertura || null,
        fecha_cierre: turno.fecha_cierre || null,
        monto_inicial: Number(turno.monto_inicial || 0),
        estado: turno.estado || (turno.fecha_cierre ? 'CERRADO' : 'ABIERTO'),
        usuario: turno.usuario || turno.abierto_por || turno.usuario_nombre || null,
        total_turno: Number(turno.total_turno || 0),
        cantidad_ventas: Number(turno.cantidad_ventas || 0),
        diferencia: Number(turno.diferencia || 0),
        ticket_promedio: Number(turno.ticket_promedio || 0),
        total_efectivo: Number(turno.total_efectivo || 0),
        total_debito: Number(turno.total_debito || 0),
        total_credito: Number(turno.total_credito || 0),
        total_transferencia: Number(turno.total_transferencia || 0),
        total_qr: Number(turno.total_qr || 0),
        medio_mas_usado: turno.medio_mas_usado || 'SIN DATOS'
      };
    }

    function turnoIcon(tipo) {
      const t = String(tipo || '').toUpperCase();
      if (t === 'MAÑANA') return '☀️';
      if (t === 'TARDE') return '🌙';
      return '👜';
    }

    function showCajaCerrada() {
      if ($('gcSeccionCerrada')) $('gcSeccionCerrada').style.display = '';
      if ($('gcSeccionAbierta')) $('gcSeccionAbierta').style.display = 'none';
      setEstadoGeneral('Apertura, cierre y control por turno');
    }

    function showCajaAbierta() {
      if ($('gcSeccionCerrada')) $('gcSeccionCerrada').style.display = 'none';
      if ($('gcSeccionAbierta')) $('gcSeccionAbierta').style.display = '';
      setEstadoGeneral('Turno activo en curso');
    }

    function calcularTotales(resumen, turno) {
      const ventas = Array.isArray(resumen?.ventas) ? resumen.ventas : [];
      const pagos = Array.isArray(resumen?.totales_por_medio)
        ? resumen.totales_por_medio
        : [];
      const totalEgresos = Number(resumen?.total_egresos || 0);

      let totalTurno = 0;
      let efectivoVentas = 0;

      for (const p of pagos) {
        const medio = String(p?.medio_pago || '').toUpperCase();
        const total = Number(p?.total || 0);
        totalTurno += total;
        if (medio === 'EFECTIVO') efectivoVentas += total;
      }

      const efectivoEsperado =
        Number(turno?.monto_inicial || 0) + efectivoVentas - totalEgresos;

      return {
        ventas,
        pagos,
        totalEgresos,
        totalTurno,
        efectivoVentas,
        efectivoEsperado
      };
    }

    function renderTurnoHeader(turno, resumen) {
      const t = normalizeTurno(turno);
      if (!t) return;

      const totals = calcularTotales(resumen, t);

      if ($('gcTurnoTitulo')) $('gcTurnoTitulo').textContent = `Turno ${t.tipo_turno}`;
      if ($('gcTurnoIcon')) $('gcTurnoIcon').textContent = turnoIcon(t.tipo_turno);
      if ($('turnoAperturaMeta')) {
        $('turnoAperturaMeta').textContent = `Apertura: ${fmtDate(t.fecha_apertura)}`;
      }
      if ($('turnoInicialMeta')) {
        $('turnoInicialMeta').textContent = `Fondo: $${money(t.monto_inicial)}`;
      }
      if ($('gcTurnoUsuario')) {
        $('gcTurnoUsuario').textContent = t.usuario
          ? `Abrió ${t.usuario}`
          : 'Turno activo';
      }
      if ($('gcCantidadVentas')) {
        $('gcCantidadVentas').textContent = String(totals.ventas.length);
      }
      if ($('gcTotalTurno')) {
        $('gcTotalTurno').textContent = `$${money(totals.totalTurno)}`;
      }
      if ($('gcExpInicial')) {
        $('gcExpInicial').textContent = `$${money(t.monto_inicial)}`;
      }
      if ($('gcExpVentasEfectivo')) {
        $('gcExpVentasEfectivo').textContent = `+$${money(totals.efectivoVentas)}`;
      }
      if ($('gcExpGastos')) {
        $('gcExpGastos').textContent = `-$${money(totals.totalEgresos)}`;
      }
      if ($('gcEfectivoEsperado')) {
        $('gcEfectivoEsperado').textContent = `$${money(totals.efectivoEsperado)}`;
      }
    }

    function renderTotalesPorMedio(totales, resumen) {
      const box = $('gcMediosGrid');
      if (!box) return;

      const pagos = Array.isArray(totales) ? totales : [];
      const ventas = Array.isArray(resumen?.ventas) ? resumen.ventas : [];

      const byMedio = {
        EFECTIVO: 0,
        DEBITO: 0,
        CREDITO: 0,
        TRANSFERENCIA: 0,
        QR: 0,
        MP: 0
      };

      for (const p of pagos) {
        const key = String(p?.medio_pago || '').toUpperCase();
        const total = Number(p?.total || 0);

        if (key === 'MP' || key === 'MERCADOPAGO' || key === 'MERCADO_PAGO' || key === 'MERCADO PAGO') {
          byMedio.MP += total;
        } else if (key === 'QR') {
          byMedio.QR += total;
        } else if (key in byMedio) {
          byMedio[key] += total;
        }
      }

      const cards = [
        { label: 'Efectivo', value: byMedio.EFECTIVO, cls: 'efectivo' },
        { label: 'Débito', value: byMedio.DEBITO, cls: 'debito' },
        { label: 'Crédito', value: byMedio.CREDITO, cls: 'credito' },
        { label: 'Transferencia', value: byMedio.TRANSFERENCIA, cls: 'transferencia' },
        { label: 'QR / MP', value: byMedio.QR + byMedio.MP, cls: 'mp' }
      ];

      box.innerHTML = cards.map((card) => `
        <div class="gcMetodoBox ${card.cls}">
          <div class="gcMetodoBoxLabel">${escapeHtml(card.label)}</div>
          <div class="gcMetodoBoxValue">$${money(card.value)}</div>
          <div class="small">${ventas.length} tickets</div>
        </div>
      `).join('');
    }

    function renderEgresos(movs) {
      const box = $('gcListaEgresos');
      if (!box) return;

      const egresos = (Array.isArray(movs) ? movs : []).filter((m) => {
        const tipo = String(m?.tipo || '').toUpperCase();
        return tipo === 'EGRESO';
      });

      if (egresos.length === 0) {
        box.innerHTML = `<div class="small">Sin gastos registrados</div>`;
        return;
      }

      box.innerHTML = egresos.map((e) => `
        <div class="gcSimpleItem">
          <div class="gcSimpleItemLeft">
            <div class="gcSimpleItemTitle">${escapeHtml(e.motivo || e.concepto || '-')}</div>
            <div class="small">${fmtDate(e.fecha)}</div>
          </div>
          <div class="gcSimpleItemRight gcNegativo">-$${money(e.monto)}</div>
        </div>
      `).join('');
    }

    function renderHistorial(turnos) {
      const box = $('gcHistorialList');
      const count = $('gcHistCount');

      if (!box) return;

      const list = Array.isArray(turnos) ? turnos : [];
      if (count) count.textContent = `${list.length} registros`;

      if (list.length === 0) {
        box.innerHTML = `<div class="small">No hay turnos registrados.</div>`;
        return;
      }

      box.innerHTML = list.map((t) => {
        const total = Number(t.total_turno || 0);
        const tickets = Number(t.cantidad_ventas || 0);
        const diff = Number(t.diferencia || 0);

        return `
          <div class="gcHistoryItem">
            <div class="gcHistoryItemLeft">
              <div class="gcHistoryIcon">${turnoIcon(t.tipo_turno)}</div>

              <div class="gcHistoryInfo">
                <div class="gcHistoryTitle">Turno ${escapeHtml(t.tipo_turno || '-')}</div>
                <div class="small">${fmtDate(t.fecha_apertura)} — ${fmtDate(t.fecha_cierre)}</div>
              </div>
            </div>

            <div class="gcHistoryItemRight">
              ${diff !== 0
                ? `<div class="gcDiffBadge ${diff < 0 ? 'neg' : 'pos'}">${diff < 0 ? '-' : '+'}$${money(Math.abs(diff))}</div>`
                : ''}
              <div class="gcHistoryTotal">$${money(total)}</div>
              <div class="small">${tickets} tickets</div>
            </div>
          </div>
        `;
      }).join('');
    }

    function buildSmoothPath(points) {
      if (!points.length) return '';
      if (points.length === 1) return `M ${points[0].x} ${points[0].y}`;

      let d = `M ${points[0].x} ${points[0].y}`;

      for (let i = 0; i < points.length - 1; i++) {
        const p0 = points[i === 0 ? i : i - 1];
        const p1 = points[i];
        const p2 = points[i + 1];
        const p3 = points[i + 2 < points.length ? i + 2 : i + 1];

        const cp1x = p1.x + (p2.x - p0.x) / 6;
        const cp1y = p1.y + (p2.y - p0.y) / 6;
        const cp2x = p2.x - (p3.x - p1.x) / 6;
        const cp2y = p2.y - (p3.y - p1.y) / 6;

        d += ` C ${cp1x} ${cp1y}, ${cp2x} ${cp2y}, ${p2.x} ${p2.y}`;
      }

      return d;
    }

    function getMetricValue(turno, metric) {
      if (metric === 'tickets') return Number(turno?.cantidad_ventas || 0);
      return Number(turno?.total_turno || 0);
    }

    function buildChartDataset(turnos, period, metric) {
      const today = new Date();
      today.setHours(0, 0, 0, 0);

      const days = [];
      for (let i = period - 1; i >= 0; i--) {
        const d = new Date(today);
        d.setDate(today.getDate() - i);
        days.push({
          key: ymd(d),
          date: new Date(d),
          label: period <= 7 ? labelDiaCorto(d) : labelDiaMes(d),
          manana: 0,
          tarde: 0
        });
      }

      const byKey = Object.fromEntries(days.map((d) => [d.key, d]));

      for (const raw of turnos) {
        const t = normalizeTurno(raw);
        if (!t?.fecha_apertura) continue;

        const dt = new Date(String(t.fecha_apertura).replace(' ', 'T'));
        if (isNaN(dt.getTime())) continue;

        dt.setHours(0, 0, 0, 0);
        const key = ymd(dt);
        if (!byKey[key]) continue;

        const tipo = String(t.tipo_turno || '').toUpperCase();
        const value = getMetricValue(t, metric);

        if (tipo === 'MAÑANA') byKey[key].manana += value;
        if (tipo === 'TARDE') byKey[key].tarde += value;
      }

      return days;
    }

    function ensureAnalyticsBlocks() {
      const chartWrap = $('gcWeeklyChartWrap');
      const legend = $('gcWeeklyChartLegend');
      if (!chartWrap || !legend) return;

      if (!$('gcChartKpis')) {
        const kpis = document.createElement('div');
        kpis.id = 'gcChartKpis';
        kpis.style.display = 'grid';
        kpis.style.gridTemplateColumns = 'repeat(4, minmax(0, 1fr))';
        kpis.style.gap = '12px';
        kpis.style.marginBottom = '16px';

        kpis.innerHTML = `
          <div class="card" style="padding:12px 14px; border-radius:16px; background:rgba(255,255,255,0.04);">
            <div class="small">Total período</div>
            <div id="gcKpiTotalPeriodo" style="margin-top:6px; font-size:22px; font-weight:900;">$0,00</div>
          </div>

          <div class="card" style="padding:12px 14px; border-radius:16px; background:rgba(255,255,255,0.04);">
            <div class="small">Promedio ticket</div>
            <div id="gcKpiPromedio" style="margin-top:6px; font-size:22px; font-weight:900;">$0,00</div>
          </div>

          <div class="card" style="padding:12px 14px; border-radius:16px; background:rgba(255,255,255,0.04);">
            <div class="small">Medio más usado</div>
            <div id="gcKpiMedio" style="margin-top:6px; font-size:22px; font-weight:900;">-</div>
          </div>

          <div class="card" style="padding:12px 14px; border-radius:16px; background:rgba(255,255,255,0.04);">
            <div class="small">Mejor día</div>
            <div id="gcKpiMejorDia" style="margin-top:6px; font-size:22px; font-weight:900;">-</div>
          </div>
        `;

        chartWrap.parentNode.insertBefore(kpis, chartWrap);
      }

      if (!$('gcMetodoBarsWrap')) {
        const bars = document.createElement('div');
        bars.id = 'gcMetodoBarsWrap';
        bars.style.marginTop = '18px';
        bars.style.paddingTop = '16px';
        bars.style.borderTop = '1px solid rgba(255,255,255,0.08)';
        bars.innerHTML = `
          <div style="display:flex; align-items:center; justify-content:space-between; gap:12px; margin-bottom:12px;">
            <div class="small" style="font-size:13px;">Medios de pago del período</div>
            <div class="small" id="gcMetodoBarsSub">Distribución</div>
          </div>
          <div id="gcMetodoBarsList" style="display:flex; flex-direction:column; gap:10px;"></div>
        `;
        legend.parentNode.insertBefore(bars, legend);
      }

      if (window.innerWidth <= 900) {
        const kpis = $('gcChartKpis');
        if (kpis) {
          kpis.style.gridTemplateColumns = '1fr';
        }
      }
    }

    function aggregatePeriodMetrics(turnos, period) {
      const today = new Date();
      today.setHours(0, 0, 0, 0);

      const start = new Date(today);
      start.setDate(today.getDate() - (period - 1));

      const filtered = (Array.isArray(turnos) ? turnos : [])
        .map(normalizeTurno)
        .filter((t) => {
          if (!t?.fecha_apertura) return false;
          const d = new Date(String(t.fecha_apertura).replace(' ', 'T'));
          if (isNaN(d.getTime())) return false;
          d.setHours(0, 0, 0, 0);
          return d >= start && d <= today;
        });

      const acc = {
        total_turno: 0,
        cantidad_ventas: 0,
        total_efectivo: 0,
        total_debito: 0,
        total_credito: 0,
        total_transferencia: 0,
        total_qr: 0,
        medio_mas_usado: 'SIN DATOS'
      };

      for (const t of filtered) {
        acc.total_turno += Number(t.total_turno || 0);
        acc.cantidad_ventas += Number(t.cantidad_ventas || 0);
        acc.total_efectivo += Number(t.total_efectivo || 0);
        acc.total_debito += Number(t.total_debito || 0);
        acc.total_credito += Number(t.total_credito || 0);
        acc.total_transferencia += Number(t.total_transferencia || 0);
        acc.total_qr += Number(t.total_qr || 0);
      }

      const medias = [
        ['EFECTIVO', acc.total_efectivo],
        ['DEBITO', acc.total_debito],
        ['CREDITO', acc.total_credito],
        ['TRANSFERENCIA', acc.total_transferencia],
        ['QR / MP', acc.total_qr]
      ].sort((a, b) => b[1] - a[1]);

      acc.medio_mas_usado = medias[0]?.[1] > 0 ? medias[0][0] : 'SIN DATOS';
      acc.ticket_promedio = acc.cantidad_ventas > 0 ? acc.total_turno / acc.cantidad_ventas : 0;

      return acc;
    }

    function renderKpisAndMetodoBars(turnos, chartDays) {
      ensureAnalyticsBlocks();

      const period = Number(chartState.period || 7);
      const aggr = aggregatePeriodMetrics(turnos, period);

      if ($('gcKpiTotalPeriodo')) {
        $('gcKpiTotalPeriodo').textContent =
          chartState.metric === 'tickets'
            ? `${aggr.cantidad_ventas}`
            : `$${money(aggr.total_turno)}`;
      }

      if ($('gcKpiPromedio')) {
        $('gcKpiPromedio').textContent = `$${money(aggr.ticket_promedio)}`;
      }

      if ($('gcKpiMedio')) {
        $('gcKpiMedio').textContent = aggr.medio_mas_usado;
      }

      let bestDay = null;
      for (const d of chartDays) {
        const total = Number(d.manana || 0) + Number(d.tarde || 0);
        const prev = bestDay ? (Number(bestDay.manana || 0) + Number(bestDay.tarde || 0)) : -1;
        if (total > prev) bestDay = d;
      }

      if ($('gcKpiMejorDia')) {
        $('gcKpiMejorDia').textContent = bestDay ? labelDiaMes(bestDay.date) : '-';
      }

      const barsList = $('gcMetodoBarsList');
      const barsSub = $('gcMetodoBarsSub');
      if (!barsList) return;

      const rows = [
        { label: 'Efectivo', value: aggr.total_efectivo, glow: 'rgba(34,197,94,0.95)' },
        { label: 'Débito', value: aggr.total_debito, glow: 'rgba(59,130,246,0.95)' },
        { label: 'Crédito', value: aggr.total_credito, glow: 'rgba(168,85,247,0.95)' },
        { label: 'Transferencia', value: aggr.total_transferencia, glow: 'rgba(34,211,238,0.95)' },
        { label: 'QR / MP', value: aggr.total_qr, glow: 'rgba(245,158,11,0.95)' }
      ];

      const maxVal = Math.max(1, ...rows.map((r) => r.value));
      if (barsSub) {
        barsSub.textContent = `${period} días`;
      }

      barsList.innerHTML = rows.map((row) => {
        const pct = Math.max(4, (row.value / maxVal) * 100);
        return `
          <div style="display:grid; grid-template-columns: 120px 1fr 110px; gap:12px; align-items:center;">
            <div style="font-size:13px; color:rgba(255,255,255,0.78);">${escapeHtml(row.label)}</div>

            <div style="height:10px; border-radius:999px; background:rgba(255,255,255,0.06); overflow:hidden; position:relative;">
              <div
                style="
                  width:${pct}%;
                  height:100%;
                  border-radius:999px;
                  background:${row.glow};
                  box-shadow:0 0 18px ${row.glow};
                "
              ></div>
            </div>

            <div style="text-align:right; font-size:13px; font-weight:800; color:rgba(255,255,255,0.92);">
              $${money(row.value)}
            </div>
          </div>
        `;
      }).join('');
    }

    function renderChartTooltip(day, metric) {
      const tooltip = $('gcChartTooltip');
      if (!tooltip || !day) return;

      const valueLabel = metric === 'tickets'
        ? (v) => `${Number(v || 0)} tickets`
        : (v) => `$${money(v || 0)}`;

      tooltip.innerHTML = `
        <div class="gcChartTooltipTitle">${escapeHtml(labelDiaMes(day.date))}</div>

        <div class="gcChartTooltipRow">
          <span class="gcChartTooltipLabel">
            <i class="gcChartTooltipDot green"></i>
            Turno mañana
          </span>
          <strong>${escapeHtml(valueLabel(day.manana))}</strong>
        </div>

        <div class="gcChartTooltipRow">
          <span class="gcChartTooltipLabel">
            <i class="gcChartTooltipDot blue"></i>
            Turno tarde
          </span>
          <strong>${escapeHtml(valueLabel(day.tarde))}</strong>
        </div>
      `;
    }

    function hideChartTooltip() {
      const tooltip = $('gcChartTooltip');
      if (!tooltip) return;
      tooltip.classList.remove('is-visible');
    }

    function showChartTooltipAt(x, y) {
      const tooltip = $('gcChartTooltip');
      const wrap = $('gcWeeklyChartWrap');
      if (!tooltip || !wrap) return;

      const pad = 14;
      const wrapRect = wrap.getBoundingClientRect();
      const tipRect = tooltip.getBoundingClientRect();

      let left = x + 16;
      let top = y + 12;

      if (left + tipRect.width > wrapRect.width - pad) {
        left = x - tipRect.width - 16;
      }
      if (left < pad) left = pad;

      if (top + tipRect.height > wrapRect.height - pad) {
        top = y - tipRect.height - 12;
      }
      if (top < pad) top = pad;

      tooltip.style.left = `${left}px`;
      tooltip.style.top = `${top}px`;
      tooltip.classList.add('is-visible');
    }

    function renderTrendChart(turnos) {
      const svg = $('gcWeeklyChart');
      const summary = $('gcChartSummary');
      const wrap = $('gcWeeklyChartWrap');
      const tooltip = $('gcChartTooltip');
      if (!svg || !wrap || !tooltip) return;

      const period = Number(chartState.period || 7);
      const metric = String(chartState.metric || 'total');

      const days = buildChartDataset(turnos, period, metric);
      const mananaVals = days.map((d) => d.manana);
      const tardeVals = days.map((d) => d.tarde);

      const maxVal = Math.max(1, ...mananaVals, ...tardeVals);
      const width = 1000;
      const height = 340;
      const padX = 32;
      const padTop = 18;
      const padBottom = 34;
      const chartHeight = height - padTop - padBottom;
      const baseY = height - padBottom;
      const stepX = days.length > 1 ? (width - padX * 2) / (days.length - 1) : 0;

      function getPoints(values) {
        return values.map((val, i) => {
          const ratio = val / maxVal;
          const x = padX + stepX * i;
          const y = baseY - ratio * (chartHeight - 18);
          return { x, y };
        });
      }

      const mananaPts = getPoints(mananaVals);
      const tardePts = getPoints(tardeVals);

      const mananaPath = buildSmoothPath(mananaPts);
      const tardePath = buildSmoothPath(tardePts);

      const mananaArea = `${mananaPath} L ${mananaPts[mananaPts.length - 1]?.x ?? padX} ${baseY} L ${mananaPts[0]?.x ?? padX} ${baseY} Z`;
      const tardeArea = `${tardePath} L ${tardePts[tardePts.length - 1]?.x ?? padX} ${baseY} L ${tardePts[0]?.x ?? padX} ${baseY} Z`;

      const gridLines = [];
      for (let i = 0; i <= 5; i++) {
        const y = padTop + (chartHeight / 5) * i;
        gridLines.push(`<line x1="${padX}" y1="${y}" x2="${width - padX}" y2="${y}" stroke="rgba(255,255,255,0.14)" stroke-width="1"/>`);
      }

      const xLabels = days.map((d, i) => {
        const x = padX + stepX * i;
        const showLabel = period <= 7 || i === 0 || i === days.length - 1 || i % 4 === 0;
        return showLabel
          ? `<text x="${x}" y="${height - 8}" fill="rgba(255,255,255,0.45)" font-size="12" text-anchor="middle">${escapeHtml(d.label)}</text>`
          : '';
      }).join('');

      const hoverZones = days.map((d, i) => {
        const x = padX + stepX * i;
        const zoneWidth = period <= 7 ? 90 : Math.max(18, stepX);
        const x0 = Math.max(0, x - zoneWidth / 2);
        return `<rect class="gcChartZone" data-index="${i}" x="${x0}" y="0" width="${zoneWidth}" height="${height}" fill="transparent"></rect>`;
      }).join('');

      const pointDotsMorning = mananaPts.map((p, i) => `
        <circle class="gcChartDotMorning" data-index="${i}" cx="${p.x}" cy="${p.y}" r="0" fill="rgba(74,222,128,0.95)"></circle>
      `).join('');

      const pointDotsAfternoon = tardePts.map((p, i) => `
        <circle class="gcChartDotAfternoon" data-index="${i}" cx="${p.x}" cy="${p.y}" r="0" fill="rgba(129,140,248,0.95)"></circle>
      `).join('');

      svg.innerHTML = `
        <defs>
          <linearGradient id="gcAreaMorning" x1="0" x2="0" y1="0" y2="1">
            <stop offset="0%" stop-color="rgba(74,222,128,0.46)"/>
            <stop offset="100%" stop-color="rgba(74,222,128,0.02)"/>
          </linearGradient>

          <linearGradient id="gcAreaAfternoon" x1="0" x2="0" y1="0" y2="1">
            <stop offset="0%" stop-color="rgba(129,140,248,0.40)"/>
            <stop offset="100%" stop-color="rgba(129,140,248,0.02)"/>
          </linearGradient>

          <filter id="gcGlowMorning">
            <feGaussianBlur stdDeviation="4" result="blur"/>
            <feMerge><feMergeNode in="blur"/><feMergeNode in="SourceGraphic"/></feMerge>
          </filter>

          <filter id="gcGlowAfternoon">
            <feGaussianBlur stdDeviation="4" result="blur"/>
            <feMerge><feMergeNode in="blur"/><feMergeNode in="SourceGraphic"/></feMerge>
          </filter>
        </defs>

        <g>${gridLines.join('')}</g>

        <path d="${mananaArea}" fill="url(#gcAreaMorning)" opacity="0.95"></path>
        <path d="${tardeArea}" fill="url(#gcAreaAfternoon)" opacity="0.90"></path>

        <path
          d="${mananaPath}"
          fill="none"
          stroke="rgba(74,222,128,0.95)"
          stroke-width="4"
          stroke-linecap="round"
          stroke-linejoin="round"
          filter="url(#gcGlowMorning)"
        ></path>

        <path
          d="${tardePath}"
          fill="none"
          stroke="rgba(129,140,248,0.95)"
          stroke-width="4"
          stroke-linecap="round"
          stroke-linejoin="round"
          filter="url(#gcGlowAfternoon)"
        ></path>

        <line
          id="gcChartHoverLine"
          x1="${padX}"
          y1="${padTop}"
          x2="${padX}"
          y2="${baseY}"
          stroke="rgba(255,255,255,0.18)"
          stroke-width="1.5"
          stroke-dasharray="4 6"
          opacity="0"
        ></line>

        <g class="gcChartDots">${pointDotsMorning}${pointDotsAfternoon}</g>
        <g class="gcChartHoverZones">${hoverZones}</g>
        ${xLabels}
      `;

      const totalMorning = mananaVals.reduce((a, b) => a + b, 0);
      const totalAfternoon = tardeVals.reduce((a, b) => a + b, 0);
      const totalGeneral = totalMorning + totalAfternoon;
      const avgDaily = totalGeneral / Math.max(days.length, 1);

      let bestDay = days[0] || null;
      for (const d of days) {
        const dTotal = d.manana + d.tarde;
        const bestTotal = (bestDay?.manana || 0) + (bestDay?.tarde || 0);
        if (dTotal > bestTotal) bestDay = d;
      }

      if (summary) {
        if (metric === 'tickets') {
          summary.textContent =
            `${period} días · Total ${totalGeneral} tickets · Promedio ${Math.round(avgDaily)} · Mejor día ${bestDay ? labelDiaMes(bestDay.date) : '-'}`;
        } else {
          summary.textContent =
            `${period} días · Total $${money(totalGeneral)} · Promedio $${money(avgDaily)} · Mejor día ${bestDay ? labelDiaMes(bestDay.date) : '-'}`;
        }
      }

      renderKpisAndMetodoBars(turnos, days);

      const hoverLine = svg.querySelector('#gcChartHoverLine');

      svg.querySelectorAll('.gcChartZone').forEach((zone) => {
        zone.addEventListener('mouseenter', () => {
          const idx = Number(zone.dataset.index || 0);
          const day = days[idx];
          renderChartTooltip(day, metric);

          svg.querySelectorAll('.gcChartDotMorning, .gcChartDotAfternoon').forEach((dot) => {
            dot.setAttribute('r', '0');
          });

          const dotM = svg.querySelector(`.gcChartDotMorning[data-index="${idx}"]`);
          const dotT = svg.querySelector(`.gcChartDotAfternoon[data-index="${idx}"]`);
          if (dotM) dotM.setAttribute('r', '5.5');
          if (dotT) dotT.setAttribute('r', '5.5');

          const x = padX + stepX * idx;
          if (hoverLine) {
            hoverLine.setAttribute('x1', String(x));
            hoverLine.setAttribute('x2', String(x));
            hoverLine.setAttribute('opacity', '1');
          }
        });

        zone.addEventListener('mousemove', (e) => {
          const idx = Number(zone.dataset.index || 0);
          const wrapRect = wrap.getBoundingClientRect();
          const rect = zone.getBoundingClientRect();
          const localX = rect.left - wrapRect.left + rect.width / 2;
          const localY = e.clientY - wrapRect.top - 8;

          const x = padX + stepX * idx;
          if (hoverLine) {
            hoverLine.setAttribute('x1', String(x));
            hoverLine.setAttribute('x2', String(x));
            hoverLine.setAttribute('opacity', '1');
          }

          showChartTooltipAt(localX, localY);
        });

        zone.addEventListener('mouseleave', () => {
          hideChartTooltip();
          if (hoverLine) hoverLine.setAttribute('opacity', '0');

          svg.querySelectorAll('.gcChartDotMorning, .gcChartDotAfternoon').forEach((dot) => {
            dot.setAttribute('r', '0');
          });
        });
      });
    }

    function bindChartControls() {
      $('gcChartPeriod')?.addEventListener('change', (e) => {
        chartState.period = Number(e.target.value || 7);
        renderTrendChart(historialTurnos);
      });

      $('gcChartMetric')?.addEventListener('change', (e) => {
        chartState.metric = String(e.target.value || 'total');
        renderTrendChart(historialTurnos);
      });
    }

    async function cargarTurnoAbierto() {
      try {
        const data = await apiJSON(API_TURNO_ABIERTO, { method: 'GET' });
        turnoAbierto = normalizeTurno(data);
      } catch (_) {
        turnoAbierto = null;
      }
      return turnoAbierto;
    }

    async function cargarResumen() {
      resumenActual = await apiJSON(API_RESUMEN, { method: 'GET' });
      return resumenActual;
    }

    async function cargarMovimientos() {
      const data = await apiJSON(API_MOVS_ACTIVO, { method: 'GET' });
      movimientosActuales = Array.isArray(data?.movimientos) ? data.movimientos : [];
      return movimientosActuales;
    }

    async function cargarHistorial() {
      const turnos = await apiJSON(API_TURNOS, { method: 'GET' });
      historialTurnos = Array.isArray(turnos) ? turnos : [];
      renderHistorial(historialTurnos);
      renderTrendChart(historialTurnos);
      return historialTurnos;
    }

    async function refreshAll() {
      setMainMsg('', '');
      setEgresoMsg('', false);

      const abierto = await cargarTurnoAbierto();

      if (!abierto) {
        showCajaCerrada();
        await cargarHistorial().catch(() => {});
        return;
      }

      showCajaAbierta();

      try {
        const [resumen, movimientos] = await Promise.all([
          cargarResumen(),
          cargarMovimientos()
        ]);

        renderTurnoHeader(abierto, resumen);
        renderTotalesPorMedio(resumen?.totales_por_medio || [], resumen);
        renderEgresos(movimientos || []);
      } catch (e) {
        setMainMsg(`Error cargando datos del turno: ${e.message}`, 'error');
      }

      await cargarHistorial().catch(() => {});
    }

    async function abrirCaja() {
      setMainMsg('', '');

      const monto = Number($('montoInicial')?.value || 0);
      const notasApertura = String($('notasApertura')?.value || '').trim();

      if (!isFinite(monto)) {
        setMainMsg('El monto inicial es inválido.', 'error');
        return;
      }

      if (monto < 0) {
        setMainMsg('El monto inicial no puede ser negativo.', 'error');
        return;
      }

      const btn = $('btnAbrirCaja');
      if (btn) btn.disabled = true;

      try {
        const payload = {
          tipo_turno: tipoTurno,
          monto_inicial: monto,
          notas_apertura: notasApertura || null
        };

        await apiJSON(API_ABRIR_CAJA, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(payload)
        });

        if ($('montoInicial')) $('montoInicial').value = '';
        if ($('notasApertura')) $('notasApertura').value = '';

        setMainMsg('Caja abierta correctamente.', 'ok');
        await refreshAll();
      } catch (e) {
        setMainMsg(e.message || 'No se pudo abrir la caja.', 'error');
      } finally {
        if (btn) btn.disabled = false;
      }
    }

    async function cerrarCaja() {
      const ok = confirm('¿Querés cerrar la caja actual?');
      if (!ok) return;

      const btn = $('btnCerrarCaja');
      if (btn) btn.disabled = true;

      try {
        await apiJSON(API_CERRAR, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({})
        });

        await refreshAll();
      } catch (e) {
        alert(e.message || 'No se pudo cerrar la caja.');
      } finally {
        if (btn) btn.disabled = false;
      }
    }

    async function registrarEgreso() {
      const monto = Number($('egresoMonto')?.value || 0);
      const motivo = String($('egresoMotivo')?.value || '').trim();

      if (!isFinite(monto) || monto <= 0) {
        setEgresoMsg('El monto debe ser mayor a 0.', true);
        return;
      }

      if (!motivo) {
        setEgresoMsg('El motivo es obligatorio.', true);
        return;
      }

      const btn = $('btnRegistrarEgreso');
      if (btn) btn.disabled = true;
      setEgresoMsg('Registrando egreso...', false);

      try {
        await apiJSON(API_EGRESO, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ monto, motivo })
        });

        if ($('egresoMonto')) $('egresoMonto').value = '';
        if ($('egresoMotivo')) $('egresoMotivo').value = '';

        setEgresoMsg('Egreso registrado.', false);
        await refreshAll();
      } catch (e) {
        setEgresoMsg(e.message || 'Error registrando egreso.', true);
      } finally {
        if (btn) btn.disabled = false;
      }
    }

    function bindTurnoPills() {
      const wrap = $('turnoPills');
      if (!wrap) return;

      tipoTurno = 'MAÑANA';

      wrap.addEventListener('click', (e) => {
        const btn = e.target?.closest?.('button[data-tipo]');
        if (!btn) return;

        wrap.querySelectorAll('button[data-tipo]').forEach((x) => {
          x.classList.remove('active');
        });

        btn.classList.add('active');
        tipoTurno = String(btn.dataset.tipo || 'MAÑANA').toUpperCase();
      });
    }

    function bindActions() {
      $('btnVolver')?.addEventListener('click', () => {
        window.location.href = './dashboard.html';
      });

      $('btnAbrirCaja')?.addEventListener('click', abrirCaja);
      $('btnCerrarCaja')?.addEventListener('click', cerrarCaja);
      $('btnRegistrarEgreso')?.addEventListener('click', registrarEgreso);
    }

    bindTurnoPills();
    bindActions();
    bindChartControls();
    await refreshAll();
  };
})();