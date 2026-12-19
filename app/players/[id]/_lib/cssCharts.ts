export const CSS_CHARTS = `
        /* ── FORM GUIDE ── */
        .form-guide {
          padding: 20px 22px 14px; display: flex; flex-direction: column; gap: 10px;
        }
        .form-guide-bars {
          display: flex; gap: 8px; align-items: flex-end; overflow-x: auto;
          -webkit-overflow-scrolling: touch; padding-bottom: 4px;
        }
        .form-bar-wrap {
          display: flex; flex-direction: column; align-items: center;
          gap: 3px; flex-shrink: 0; min-width: 40px; cursor: default;
        }
        .form-bar-runs {
          font-family: 'Syne', sans-serif; font-size: 10px; font-weight: 700;
          color: rgb(var(--c-ink-soft)); white-space: nowrap;
        }
        .form-bar-body {
          width: 28px; border-radius: 3px 3px 0 0; min-height: 4px; transition: opacity 0.15s;
        }
        .form-bar-wrap:hover .form-bar-body { opacity: 0.75; }
        .form-bar-opp {
          font-family: 'Outfit', sans-serif; font-size: 8px;
          color: rgb(var(--c-ink-soft) / calc(0.35 * var(--ink-k))); white-space: nowrap; max-width: 42px;
          overflow: hidden; text-overflow: ellipsis; text-align: center;
        }
        .form-legend {
          font-family: 'Outfit', sans-serif; font-size: 10px;
          color: rgb(var(--c-ink-soft) / calc(0.35 * var(--ink-k))); display: flex; flex-wrap: wrap; gap: 6px;
        }

        /* ── STAT CHIPS ── */
        .stat-chips {
          display: flex; gap: 10px; flex-wrap: wrap; padding: 16px 22px 20px;
        }
        .stat-chip {
          display: flex; flex-direction: column; align-items: center; gap: 4px;
          padding: 12px 18px; border-radius: 10px;
          background: rgba(37,99,235,0.07); border: 1px solid rgb(var(--c-blue-mid) / 0.12);
          min-width: 88px;
        }
        .stat-chip-val {
          font-family: 'Syne', sans-serif; font-size: 22px; font-weight: 800; color: rgb(var(--c-blue-bright));
        }
        .stat-chip-val.sky { color: rgb(var(--c-sky)); }
        .stat-chip-val.green { color: rgb(var(--c-green-bright)); }
        .stat-chip-val.amber { color: rgb(var(--c-amber)); }
        .stat-chip-val.red { color: rgb(var(--c-red-bright)); }
        .stat-chip-lbl {
          font-family: 'Outfit', sans-serif; font-size: 9px; font-weight: 700;
          letter-spacing: 0.12em; text-transform: uppercase;
          color: rgb(var(--c-ink-soft) / calc(0.35 * var(--ink-k))); text-align: center; line-height: 1.4;
        }

        /* ── PHASE TABLE ── */
        .phase-wrap { padding: 0; }
        .phase-table { width: 100%; border-collapse: collapse; }
        .phase-table th {
          font-family: 'Outfit', sans-serif; font-size: 9px; font-weight: 700;
          letter-spacing: 0.14em; text-transform: uppercase; color: rgb(var(--c-ink-soft) / calc(0.4 * var(--ink-k)));
          text-align: right; padding: 10px 14px; border-bottom: 1px solid rgb(var(--c-blue-mid) / 0.1);
        }
        .phase-table th:first-child { text-align: left; }
        .phase-table td {
          padding: 11px 14px; font-family: 'Outfit', sans-serif;
          color: rgb(var(--c-ink-soft) / calc(0.65 * var(--ink-k))); text-align: right; font-size: 13px;
          border-bottom: 1px solid rgb(var(--c-blue-mid) / 0.06);
        }
        .phase-table td:first-child {
          text-align: left; font-family: 'Syne', sans-serif; font-weight: 700;
          color: rgb(var(--c-ink)); font-size: 12px;
        }
        .phase-table tr:last-child td { border-bottom: none; }

        /* ── OPP TABLE ── */
        .opp-scroll { max-height: 300px; overflow-y: auto; }

        /* ── EMPTY & LOADING ── */
        .empty-profile {
          padding: 48px 20px; text-align: center;
          font-family: 'Outfit', sans-serif; font-size: 14px;
          color: rgb(var(--c-ink-soft) / calc(0.35 * var(--ink-k))); line-height: 1.7;
        }
        .profile-loading {
          text-align: center; padding: 80px 0;
          font-family: 'Outfit', sans-serif; font-size: 14px;
          color: rgb(var(--c-ink-soft) / calc(0.35 * var(--ink-k)));
        }
        .not-found-box {
          text-align: center; padding: 80px 20px;
          font-family: 'Outfit', sans-serif;
        }
        .not-found-box h2 {
          font-family: 'Syne', sans-serif; font-size: 24px; font-weight: 800;
          color: rgb(var(--c-ink)); margin-bottom: 12px;
        }
        .not-found-box p {
          color: rgb(var(--c-ink-soft) / calc(0.45 * var(--ink-k))); font-size: 14px; margin-bottom: 24px;
        }

        /* ── INFO TOOLTIP ── */
        .info-tip-wrap {
          position: relative; display: inline-flex; align-items: center; margin-left: 5px;
          vertical-align: middle;
        }
        .info-tip-icon {
          font-size: 11px; color: rgb(var(--c-ink-soft) / calc(0.35 * var(--ink-k))); cursor: help; line-height: 1;
          transition: color 0.15s;
        }
        .info-tip-wrap:hover .info-tip-icon { color: rgb(var(--c-ink-soft) / calc(0.7 * var(--ink-k))); }
        .info-tip-box {
          display: none; position: absolute; bottom: calc(100% + 8px); left: 50%;
          transform: translateX(-50%); width: 210px; padding: 8px 12px;
          background: rgb(var(--c-card) / 0.97); border: 1px solid rgb(var(--c-blue-mid) / 0.3);
          border-radius: 8px; font-size: 11px; font-family: 'Outfit', sans-serif;
          color: rgb(var(--c-ink-soft) / calc(0.65 * var(--ink-k))); font-weight: 400; line-height: 1.5;
          white-space: normal; z-index: 300; pointer-events: none;
          box-shadow: 0 8px 24px rgba(0,0,0,0.4);
        }
        .info-tip-wrap:hover .info-tip-box { display: block; }

        /* ── INSIGHTS PANEL ── */
        .insights-panel {
          background: rgb(var(--c-card) / 0.7); border: 1px solid rgb(var(--c-blue-mid) / 0.15);
          border-radius: 14px; overflow: hidden; position: relative; margin-bottom: 28px;
        }
        .insights-panel::before {
          content: ''; position: absolute; top: 0; left: 0; right: 0; height: 1px;
          background: linear-gradient(90deg, transparent, rgb(var(--c-sky) / 0.4), transparent);
        }
        .insights-header {
          padding: 14px 22px 12px; border-bottom: 1px solid rgb(var(--c-blue-mid) / 0.1);
          display: flex; align-items: center; justify-content: space-between;
        }
        .insights-title {
          font-family: 'Syne', sans-serif; font-size: 13px; font-weight: 800;
          color: rgb(var(--c-sky)); letter-spacing: 0.05em; text-transform: uppercase;
        }
        .insights-metrics {
          display: grid; grid-template-columns: repeat(3, 1fr);
          gap: 0; padding: 0;
        }
        .insights-metric {
          padding: 18px 22px; border-right: 1px solid rgb(var(--c-blue-mid) / 0.08);
        }
        .insights-metric:last-child { border-right: none; }
        .insights-metric-label {
          font-family: 'Outfit', sans-serif; font-size: 9px; font-weight: 700;
          letter-spacing: 0.16em; text-transform: uppercase;
          color: rgb(var(--c-ink-soft) / calc(0.35 * var(--ink-k))); display: flex; align-items: center; gap: 4px;
          margin-bottom: 8px;
        }
        .insights-metric-val {
          font-family: 'Syne', sans-serif; font-size: 26px; font-weight: 800;
          color: rgb(var(--c-sky)); line-height: 1; margin-bottom: 6px;
        }
        .insights-metric-val.blue { color: rgb(var(--c-blue-bright)); }
        .insights-metric-val.green { color: rgb(var(--c-green-bright)); }
        .insights-sub-chips {
          display: flex; gap: 8px; flex-wrap: wrap; margin-top: 6px;
        }
        .insights-sub-chip {
          display: flex; align-items: center; gap: 5px;
          padding: 3px 9px; border-radius: 6px;
          background: rgba(37,99,235,0.1); border: 1px solid rgb(var(--c-blue-mid) / 0.15);
          font-family: 'Outfit', sans-serif; font-size: 10px; color: rgb(var(--c-ink-soft) / calc(0.55 * var(--ink-k)));
        }
        .insights-sub-chip-val { font-weight: 700; color: rgb(var(--c-ink-soft) / calc(0.8 * var(--ink-k))); }
        @media (max-width: 768px) {
          .insights-metrics { grid-template-columns: 1fr; }
          .insights-metric { border-right: none; border-bottom: 1px solid rgb(var(--c-blue-mid) / 0.08); }
          .insights-metric:last-child { border-bottom: none; }
        }

        /* ── CATEGORY PILLS ── */
        .category-pills {
          display: flex; flex-wrap: wrap; gap: 8px; margin: 0 0 24px;
        }
        .category-pill {
          padding: 6px 16px; border-radius: 20px; font-size: 12px; font-weight: 700;
          font-family: 'Syne', sans-serif; letter-spacing: 0.06em; text-transform: uppercase;
          border: 1px solid rgb(var(--c-blue-mid) / 0.2); background: rgba(37,99,235,0.08);
          color: rgb(var(--c-ink-soft) / calc(0.5 * var(--ink-k))); cursor: pointer; transition: all 0.15s;
        }
        .category-pill:hover { background: rgba(37,99,235,0.18); color: rgb(var(--c-ink-soft) / calc(0.8 * var(--ink-k))); }
        .category-pill.active {
          background: rgba(37,99,235,0.3); border-color: rgb(var(--c-blue-mid) / 0.5);
          color: rgb(var(--c-ink-soft));
        }

        /* ── RESPONSIVE ── */
        @media (max-width: 768px) {
          .profile-tab { padding: 12px 16px; font-size: 14px; }
          .career-card-val { font-size: 24px; }
          .career-card-val.sm { font-size: 18px; }
          .bar-label { min-width: 80px; font-size: 11px; }
          .stat-chips { gap: 8px; }
          .stat-chip { min-width: 72px; padding: 10px 12px; }
          .stat-chip-val { font-size: 18px; }
        }
        @media (max-width: 480px) {
          .career-cards,
          .career-cards-secondary { gap: 8px; }
          .career-card { padding: 14px 10px; }
          .career-card-val { font-size: 20px; }
          .career-card-val.sm { font-size: 16px; }
          .profile-tab { padding: 10px 12px; font-size: 13px; }
          .bar-label { min-width: 66px; }
        }
`
