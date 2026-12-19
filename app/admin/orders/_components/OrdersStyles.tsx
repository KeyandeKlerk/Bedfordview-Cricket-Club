export function OrdersStyles() {
  return (
    <style>{`
      .ord-hero {
        position: relative;
        padding: 36px 0 32px;
        border-bottom: 1px solid var(--border);
        background: linear-gradient(180deg, var(--deep) 0%, var(--black) 100%);
        overflow: hidden;
      }
      .ord-hero::before {
        content: '';
        position: absolute; inset: 0;
        background: radial-gradient(ellipse at 70% 50%, rgba(37,99,235,0.08) 0%, transparent 65%);
        pointer-events: none;
      }
      .ord-hero-inner {
        position: relative; z-index: 1;
        display: flex; align-items: flex-end; justify-content: space-between;
        gap: 16px; flex-wrap: wrap;
      }
      .ord-eyebrow {
        font-family: var(--font-display);
        font-size: 10px; font-weight: 700;
        letter-spacing: 0.25em; text-transform: uppercase;
        color: var(--accent-text); margin-bottom: 8px;
        display: flex; align-items: center; gap: 8px;
      }
      .ord-eyebrow::before {
        content: '';
        display: inline-block;
        width: 18px; height: 1px; background: var(--accent-text);
      }
      .ord-title {
        font-family: var(--font-display);
        font-size: clamp(28px, 5vw, 44px);
        font-weight: 800; line-height: 1.05;
        color: var(--text); letter-spacing: -0.02em;
      }
      /* Stats row — 2x2 on mobile, 4 across on desktop */
      .stats-row {
        display: grid;
        grid-template-columns: 1fr 1fr;
        gap: 12px;
        margin: 20px 0;
      }
      @media (min-width: 768px) {
        .stats-row {
          grid-template-columns: repeat(4, 1fr);
          gap: 14px;
          margin: 24px 0;
        }
      }
      .stat-card {
        background: rgb(var(--c-card) / 0.7);
        border: 1px solid var(--border);
        border-radius: 12px;
        padding: 16px 18px;
        position: relative; overflow: hidden;
      }
      .stat-card::before {
        content: '';
        position: absolute; top: 0; left: 0; right: 0; height: 2px;
        background: linear-gradient(90deg, #2563eb, rgb(var(--c-sky)), transparent);
      }
      .stat-card-value {
        font-family: var(--font-display);
        font-size: clamp(16px, 3.5vw, 24px); font-weight: 800;
        color: rgb(var(--c-blue-bright)); line-height: 1;
        margin-bottom: 5px;
        word-break: break-all;
      }
      .stat-card-label {
        font-family: var(--font-display);
        font-size: 9px; font-weight: 700;
        letter-spacing: 0.15em; text-transform: uppercase;
        color: var(--muted);
      }
      .stat-card-sub {
        font-size: 11px; color: rgb(var(--c-ink-soft) / calc(0.5 * var(--ink-k)));
        margin-top: 3px;
      }
      /* Charts — hidden on mobile to avoid clutter */
      .charts-row {
        display: none;
      }
      @media (min-width: 768px) {
        .charts-row {
          display: grid;
          grid-template-columns: 1fr 1fr;
          gap: 16px;
          margin-bottom: 24px;
        }
      }
      .chart-card {
        background: rgb(var(--c-card) / 0.7);
        border: 1px solid var(--border);
        border-radius: 12px;
        padding: 18px 20px;
      }
      /* Filters — stacked on mobile, inline on desktop */
      .filters-bar {
        display: flex;
        flex-direction: column;
        gap: 10px;
        padding: 16px 0;
        border-bottom: 1px solid var(--border);
        margin-bottom: 16px;
      }
      @media (min-width: 900px) {
        .filters-bar {
          flex-direction: row;
          flex-wrap: wrap;
          align-items: center;
        }
      }
      .filter-tabs {
        display: flex; gap: 4px; flex-wrap: wrap;
      }
      .filter-tab {
        padding: 9px 14px; border-radius: 7px;
        border: 1px solid var(--border);
        background: rgb(var(--c-veil) / 0.02);
        color: var(--muted);
        font-family: var(--font-display);
        font-size: 12px; font-weight: 700;
        cursor: pointer; transition: all 0.15s;
        min-height: 40px;
        white-space: nowrap;
        touch-action: manipulation;
      }
      .filter-tab:hover { border-color: rgb(var(--c-blue-mid) / 0.3); color: var(--text); }
      .filter-tab.active {
        border-color: rgb(var(--c-blue-mid) / 0.5);
        background: rgba(37,99,235,0.14);
        color: rgb(var(--c-ink-soft));
      }
      .filter-sep {
        display: none;
      }
      @media (min-width: 900px) {
        .filter-sep {
          display: block;
          width: 1px; height: 28px;
          background: var(--border);
          align-self: center;
        }
      }
      .filters-row-2 {
        display: flex; gap: 8px; align-items: center; flex-wrap: wrap;
      }
      .search-input {
        flex: 1; min-width: 0;
        padding: 10px 14px;
        background: rgb(var(--c-surface) / 0.8);
        border: 1px solid rgb(var(--c-blue-mid) / 0.2);
        border-radius: 8px;
        color: var(--text);
        font-family: var(--font-body);
        font-size: 14px;
        outline: none;
        transition: border-color 0.15s;
        min-height: 44px;
      }
      .search-input:focus { border-color: rgb(var(--c-blue-bright) / 0.5); }
      .search-input::placeholder { color: rgb(var(--c-ink-soft) / calc(0.3 * var(--ink-k))); }
      .date-input {
        padding: 10px 10px;
        background: rgb(var(--c-surface) / 0.8);
        border: 1px solid rgb(var(--c-blue-mid) / 0.2);
        border-radius: 8px;
        color: var(--text);
        font-family: var(--font-body);
        font-size: 13px;
        outline: none;
        min-height: 44px;
        flex: 1;
      }
      @media (min-width: 640px) {
        .date-input { max-width: 145px; flex: none; }
        .search-input { max-width: 280px; }
      }
      .date-input:focus { border-color: rgb(var(--c-blue-bright) / 0.5); }
      /* Table — hidden on mobile, visible on desktop */
      .ord-table-wrap {
        display: none;
      }
      @media (min-width: 768px) {
        .ord-table-wrap {
          display: block;
          background: rgb(var(--c-card) / 0.7);
          border: 1px solid var(--border);
          border-radius: 12px;
          overflow: hidden;
          overflow-x: auto;
        }
      }
      .ord-table { width: 100%; border-collapse: collapse; font-size: 13px; min-width: 700px; }
      .ord-table th {
        font-family: var(--font-display);
        font-size: 9px; font-weight: 700;
        letter-spacing: 0.15em; text-transform: uppercase;
        color: rgb(var(--c-ink-soft) / calc(0.45 * var(--ink-k)));
        text-align: left;
        padding: 12px 14px;
        border-bottom: 1px solid var(--border);
        white-space: nowrap;
      }
      .ord-table td {
        padding: 12px 14px;
        border-bottom: 1px solid rgb(var(--c-blue-mid) / 0.06);
        color: var(--text);
        vertical-align: top;
      }
      .ord-table tbody tr:hover { background: rgba(37,99,235,0.03); }
      .ord-table tbody tr:last-child td { border-bottom: none; }
      .ord-ref {
        font-family: monospace;
        font-size: 12px; font-weight: 600;
        color: rgb(var(--c-ink-soft));
        cursor: pointer;
        text-decoration: underline;
        text-underline-offset: 2px;
      }
      .ord-ref:hover { color: rgb(var(--c-blue-bright)); }
      .action-btn {
        display: inline-flex; align-items: center;
        padding: 5px 10px; border-radius: 6px;
        border: 1px solid var(--border);
        background: rgb(var(--c-veil) / 0.02);
        color: var(--muted);
        font-family: var(--font-display);
        font-size: 10px; font-weight: 700;
        cursor: pointer; transition: all 0.15s;
        min-height: 28px;
        white-space: nowrap;
        margin-right: 4px; margin-bottom: 4px;
        touch-action: manipulation;
      }
      .action-btn:hover { border-color: rgb(var(--c-blue-mid) / 0.3); color: var(--text); }
      .action-btn.pay { background: rgba(37,99,235,0.12); border-color: rgb(var(--c-blue-mid) / 0.3); color: rgb(var(--c-ink-soft)); }
      .action-btn.pay:hover { background: rgba(37,99,235,0.22); }
      .action-btn.fulfill { background: rgb(var(--c-green) / 0.1); border-color: rgb(var(--c-green) / 0.3); color: rgb(var(--c-green-soft)); }
      .action-btn.fulfill:hover { background: rgb(var(--c-green) / 0.2); }
      .action-btn.cancel { color: rgb(var(--c-red-soft) / 0.6); border-color: rgb(var(--c-red) / 0.15); }
      .action-btn.cancel:hover { background: rgb(var(--c-red) / 0.1); border-color: rgb(var(--c-red) / 0.3); color: rgb(var(--c-red-soft)); }
      .action-btn:disabled { opacity: 0.5; cursor: not-allowed; }
      /* Expanded row */
      .ord-expand {
        background: rgba(37,99,235,0.04);
        border-top: none;
      }
      .ord-expand td {
        padding: 0;
        border-bottom: 1px solid rgb(var(--c-blue-mid) / 0.1);
      }
      .ord-expand-inner {
        padding: 14px 14px 16px;
        display: grid;
        grid-template-columns: 1fr 1fr;
        gap: 16px;
        font-size: 12px;
      }
      .expand-title {
        font-family: var(--font-display);
        font-size: 9px; font-weight: 700;
        letter-spacing: 0.15em; text-transform: uppercase;
        color: var(--muted); margin-bottom: 8px;
      }

      /* Mobile order cards — shown below 768px, hidden above */
      .ord-cards { display: flex; flex-direction: column; gap: 12px; }
      @media (min-width: 768px) { .ord-cards { display: none; } }
      .ord-card {
        background: rgb(var(--c-card) / 0.75);
        border: 1px solid var(--border);
        border-radius: 12px;
        overflow: hidden;
        position: relative;
      }
      .ord-card::before {
        content: '';
        position: absolute; top: 0; left: 0; right: 0; height: 1px;
        background: linear-gradient(90deg, transparent, rgb(var(--c-blue-mid) / 0.25), transparent);
      }
      .ord-card-head {
        padding: 12px 14px;
        display: flex; justify-content: space-between; align-items: flex-start; gap: 8px;
        border-bottom: 1px solid rgb(var(--c-blue-mid) / 0.08);
        cursor: pointer;
      }
      .ord-card-ref {
        font-family: monospace;
        font-size: 13px; font-weight: 700;
        color: rgb(var(--c-ink-soft)); flex: 1;
      }
      .ord-card-meta {
        padding: 10px 14px;
        display: grid;
        grid-template-columns: 1fr 1fr;
        gap: 8px 12px;
      }
      .ord-meta-item { }
      .ord-meta-label {
        font-family: var(--font-display);
        font-size: 9px; font-weight: 700;
        letter-spacing: 0.12em; text-transform: uppercase;
        color: var(--muted); margin-bottom: 3px;
      }
      .ord-meta-value {
        font-size: 13px; color: var(--text);
        line-height: 1.3;
      }
      .ord-card-actions {
        padding: 10px 14px 12px;
        border-top: 1px solid rgb(var(--c-blue-mid) / 0.08);
        display: flex; gap: 8px; flex-wrap: wrap;
      }
      .ord-card-action-btn {
        flex: 1;
        padding: 10px 12px; border-radius: 8px;
        border: 1px solid var(--border);
        background: rgb(var(--c-veil) / 0.02);
        color: var(--muted);
        font-family: var(--font-display);
        font-size: 12px; font-weight: 700;
        cursor: pointer; transition: all 0.15s;
        min-height: 44px;
        text-align: center;
        white-space: nowrap;
        touch-action: manipulation;
      }
      .ord-card-action-btn.pay { background: rgba(37,99,235,0.12); border-color: rgb(var(--c-blue-mid) / 0.3); color: rgb(var(--c-ink-soft)); }
      .ord-card-action-btn.fulfill { background: rgb(var(--c-green) / 0.1); border-color: rgb(var(--c-green) / 0.3); color: rgb(var(--c-green-soft)); }
      .ord-card-action-btn.cancel { color: rgb(var(--c-red-soft) / 0.7); border-color: rgb(var(--c-red) / 0.2); }
      .ord-card-action-btn:disabled { opacity: 0.5; cursor: not-allowed; }
      .markpaid { display: grid; grid-template-columns: repeat(auto-fit, minmax(130px, 1fr)); gap: 8px; min-width: 260px; align-items: end; }
      .markpaid label, .recon-label { display: flex; flex-direction: column; gap: 4px; font-family: var(--font-display); font-size: 10px; font-weight: 700; letter-spacing: 0.06em; text-transform: uppercase; color: var(--muted); }
      .markpaid .date-input { max-width: none; width: 100%; min-height: 36px; }
      .markpaid-wide { grid-column: 1 / -1; }
      .markpaid-hint { font-size: 11px; color: rgb(var(--c-red-soft)); }
      .recon-label { flex-direction: row; align-items: center; gap: 8px; }
      .recon-table .ord-table td { vertical-align: top; }
      .ord-card-expand {
        padding: 10px 14px 14px;
        border-top: 1px solid rgb(var(--c-blue-mid) / 0.06);
        background: rgba(37,99,235,0.03);
        font-size: 12px;
      }

      /* Pagination */
      .pagination {
        display: flex; align-items: center; justify-content: space-between;
        padding: 16px 0;
        font-size: 13px;
        color: var(--muted);
        flex-wrap: wrap; gap: 10px;
      }
      .page-btns { display: flex; gap: 6px; }
      .page-btn {
        width: 40px; height: 40px; border-radius: 8px;
        border: 1px solid var(--border);
        background: rgb(var(--c-veil) / 0.02);
        color: var(--muted);
        font-family: var(--font-display);
        font-size: 12px; font-weight: 700;
        cursor: pointer; transition: all 0.15s;
        display: flex; align-items: center; justify-content: center;
        touch-action: manipulation;
      }
      .page-btn:hover { border-color: rgb(var(--c-blue-mid) / 0.3); color: var(--text); }
      .page-btn.active { border-color: rgb(var(--c-blue-mid) / 0.5); background: rgba(37,99,235,0.14); color: rgb(var(--c-ink-soft)); }
      .page-btn:disabled { opacity: 0.35; cursor: not-allowed; }
      .error-banner {
        background: rgb(var(--c-red) / 0.1);
        border: 1px solid rgb(var(--c-red) / 0.28);
        color: rgb(var(--c-red-soft));
        padding: 12px 16px; border-radius: 8px;
        font-size: 13px; margin-bottom: 16px;
      }
    `}</style>
  )
}
