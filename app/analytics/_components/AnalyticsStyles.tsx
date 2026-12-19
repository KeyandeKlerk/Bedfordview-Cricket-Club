export function AnalyticsStyles() {
  return (
    <style>{`
      .analytics-page { padding-top: var(--nav-h); min-height: 100vh; }

      /* Season filter */
      .stats-filters { display: flex; flex-direction: column; gap: 14px; margin-bottom: 24px; }
      .stats-filter-row { display: flex; flex-wrap: wrap; gap: 8px; align-items: center; }
      .filter-label {
        font-family: 'Outfit', sans-serif; font-size: 10px; font-weight: 700;
        letter-spacing: 0.15em; text-transform: uppercase;
        color: rgb(var(--c-ink-soft) / calc(0.35 * var(--ink-k))); flex-shrink: 0; width: 80px;
      }
      .season-tab {
        padding: 6px 14px; border-radius: 20px;
        border: 1px solid rgb(var(--c-blue-mid) / 0.18);
        background: transparent; color: rgb(var(--c-ink-soft) / calc(0.5 * var(--ink-k)));
        font-family: 'Outfit', sans-serif; font-size: 12px; font-weight: 600;
        cursor: pointer; transition: all 0.15s; min-height: 32px;
        touch-action: manipulation; white-space: nowrap;
      }
      .season-tab:hover { border-color: rgb(var(--c-blue-mid) / 0.4); color: rgb(var(--c-ink-soft) / calc(0.8 * var(--ink-k))); }
      .season-tab.active { background: rgba(37,99,235,0.18); border-color: rgb(var(--c-blue-mid) / 0.5); color: rgb(var(--c-ink-soft)); }

      /* Analytics sections */
      .analytics-section { margin-bottom: 52px; }
      .section-header { margin-bottom: 18px; }
      .section-title {
        font-family: 'Syne', sans-serif; font-size: 22px; font-weight: 800;
        color: rgb(var(--c-ink)); letter-spacing: -0.02em;
      }
      .section-subtitle {
        font-family: 'Outfit', sans-serif; font-size: 13px;
        color: rgb(var(--c-ink-soft) / calc(0.4 * var(--ink-k))); margin-top: 5px;
      }

      /* Summary cards */
      .an-cards {
        display: grid; grid-template-columns: repeat(4, 1fr);
        gap: 12px; margin-bottom: 20px;
      }
      .an-cards-2 {
        display: grid; grid-template-columns: repeat(2, 1fr);
        gap: 16px; margin-bottom: 0;
      }
      .an-card {
        background: rgb(var(--c-card) / 0.6); border: 1px solid rgb(var(--c-blue-mid) / 0.1);
        border-radius: 10px; padding: 18px 14px; text-align: center; position: relative;
      }
      .an-card::before {
        content: ''; position: absolute; top: 0; left: 0; right: 0; height: 1px;
        background: linear-gradient(90deg, transparent, rgb(var(--c-blue-mid) / 0.25), transparent);
      }
      .an-val {
        font-family: 'Syne', sans-serif; font-size: 32px; font-weight: 800;
        color: rgb(var(--c-blue-bright)); line-height: 1; margin-bottom: 7px;
      }
      .an-val.sky { color: rgb(var(--c-sky)); }
      .an-val.green { color: rgb(var(--c-green-bright)); }
      .an-val.red { color: rgb(var(--c-red-bright)); }
      .an-lbl {
        font-family: 'Outfit', sans-serif; font-size: 9px; font-weight: 700;
        letter-spacing: 0.18em; text-transform: uppercase; color: rgb(var(--c-ink-soft) / calc(0.35 * var(--ink-k)));
      }

      /* Panels */
      .profile-panel {
        background: rgb(var(--c-card) / 0.7); border: 1px solid rgb(var(--c-blue-mid) / 0.12);
        border-radius: 14px; overflow: hidden; position: relative; margin-bottom: 16px;
      }
      .profile-panel::before {
        content: ''; position: absolute; top: 0; left: 0; right: 0; height: 1px;
        background: linear-gradient(90deg, transparent, rgb(var(--c-blue-mid) / 0.4), transparent);
      }
      .panel-header { padding: 16px 22px; border-bottom: 1px solid rgb(var(--c-blue-mid) / 0.1); }
      .panel-title {
        font-family: 'Syne', sans-serif; font-size: 14px; font-weight: 800;
        color: rgb(var(--c-ink)); letter-spacing: -0.01em;
      }

      /* Result strip */
      .result-strip {
        display: flex; gap: 8px; flex-wrap: wrap; padding: 16px 22px;
      }
      .result-chip {
        display: flex; flex-direction: column; align-items: center; gap: 2px;
        padding: 8px 10px; border-radius: 8px; cursor: default; min-width: 56px;
      }
      .result-chip.win { background: rgb(var(--c-green-bright) / 0.1); border: 1px solid rgb(var(--c-green-bright) / 0.2); }
      .result-chip.loss { background: rgb(var(--c-red-bright) / 0.08); border: 1px solid rgb(var(--c-red-bright) / 0.15); }
      .result-chip.tie { background: rgb(var(--c-amber) / 0.08); border: 1px solid rgb(var(--c-amber) / 0.15); }
      .result-chip-wl {
        font-family: 'Syne', sans-serif; font-size: 16px; font-weight: 800; line-height: 1;
      }
      .result-chip.win .result-chip-wl { color: rgb(var(--c-green-bright)); }
      .result-chip.loss .result-chip-wl { color: rgb(var(--c-red-bright)); }
      .result-chip.tie .result-chip-wl { color: rgb(var(--c-amber)); }
      .result-chip-opp {
        font-family: 'Outfit', sans-serif; font-size: 9px; font-weight: 600;
        color: rgb(var(--c-ink-soft) / calc(0.55 * var(--ink-k))); white-space: nowrap;
        max-width: 60px; overflow: hidden; text-overflow: ellipsis; text-align: center;
      }
      .result-chip-date {
        font-family: 'Outfit', sans-serif; font-size: 8px;
        color: rgb(var(--c-ink-soft) / calc(0.3 * var(--ink-k))); white-space: nowrap;
      }

      /* Bar chart */
      .bar-chart { padding: 16px 22px; display: flex; flex-direction: column; gap: 10px; }
      .bar-row { display: flex; align-items: center; gap: 12px; }
      .bar-label {
        font-family: 'Outfit', sans-serif; font-size: 12px; font-weight: 600;
        color: rgb(var(--c-ink-soft) / calc(0.65 * var(--ink-k))); min-width: 130px; flex-shrink: 0;
      }
      .bar-track {
        flex: 1; height: 8px; background: rgba(37,99,235,0.1);
        border-radius: 4px; overflow: hidden;
      }
      .bar-fill {
        height: 100%; background: linear-gradient(90deg, #2563eb, rgb(var(--c-sky)));
        border-radius: 4px; transition: width 0.4s ease;
      }
      .bar-value {
        font-family: 'Syne', sans-serif; font-size: 12px; font-weight: 700;
        color: rgb(var(--c-ink-soft)); min-width: 48px; text-align: right; flex-shrink: 0;
      }

      /* Chart */
      .chart-wrap { padding: 16px 22px 12px; }
      .chart-label-top {
        font-family: 'Outfit', sans-serif; font-size: 10px; font-weight: 700;
        letter-spacing: 0.15em; text-transform: uppercase;
        color: rgb(var(--c-ink-soft) / calc(0.35 * var(--ink-k))); margin-bottom: 12px;
      }

      /* Table */
      .table-scroll { overflow-x: auto; -webkit-overflow-scrolling: touch; }
      .season-table { width: 100%; border-collapse: collapse; font-size: 13px; }
      .season-table th {
        font-family: 'Outfit', sans-serif; font-size: 9px; font-weight: 700;
        letter-spacing: 0.16em; text-transform: uppercase;
        color: rgb(var(--c-ink-soft) / calc(0.4 * var(--ink-k))); text-align: right;
        padding: 10px 14px; border-bottom: 1px solid rgb(var(--c-blue-mid) / 0.1); white-space: nowrap;
      }
      .season-table th:first-child { text-align: left; }
      .season-table td {
        padding: 10px 14px; font-family: 'Outfit', sans-serif;
        color: rgb(var(--c-ink-soft) / calc(0.65 * var(--ink-k))); text-align: right; white-space: nowrap; vertical-align: middle;
      }
      .season-table td:first-child { text-align: left; font-family: 'Syne', sans-serif; font-weight: 700; font-size: 12px; color: rgb(var(--c-ink)); }
      .season-table tbody tr:last-child td { border-bottom: none; }
      .season-table tbody tr:hover { background: rgba(37,99,235,0.04); }
      .key-val { font-family: 'Syne', sans-serif; font-size: 14px; font-weight: 800; color: rgb(var(--c-blue-bright)); }

      /* Empty / loading */
      .empty-profile {
        padding: 56px 20px; text-align: center;
        font-family: 'Outfit', sans-serif; font-size: 14px;
        color: rgb(var(--c-ink-soft) / calc(0.35 * var(--ink-k))); line-height: 1.7;
      }
      .profile-loading {
        text-align: center; padding: 80px 0;
        font-family: 'Outfit', sans-serif; font-size: 14px; color: rgb(var(--c-ink-soft) / calc(0.35 * var(--ink-k)));
      }

      @media (max-width: 768px) {
        .an-cards { grid-template-columns: repeat(2, 1fr); }
        .an-cards-2 { grid-template-columns: 1fr; }
        .filter-label { display: none; }
        .bar-label { min-width: 90px; font-size: 11px; }
        .section-title { font-size: 18px; }
      }
      @media (max-width: 480px) {
        .an-cards { gap: 8px; grid-template-columns: 1fr 1fr; }
        .an-val { font-size: 26px; }
        .result-strip { gap: 6px; }
        .result-chip { min-width: 48px; padding: 6px 8px; }
      }
      @media (max-width: 360px) {
        .an-cards { grid-template-columns: 1fr; }
      }
    `}</style>
  )
}
