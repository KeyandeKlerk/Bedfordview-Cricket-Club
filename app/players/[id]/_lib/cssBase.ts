export const CSS_BASE = `
        .player-profile-page { padding-top: var(--nav-h); min-height: 100vh; }

        /* ── BACK LINK ── */
        .back-link {
          display: inline-flex; align-items: center; gap: 6px;
          font-family: 'Outfit', sans-serif; font-size: 13px; font-weight: 600;
          color: rgb(var(--c-ink-soft) / calc(0.5 * var(--ink-k))); text-decoration: none;
          margin-bottom: 18px; transition: color 0.15s;
        }
        .back-link:hover { color: rgb(var(--c-blue-bright)); }

        /* ── PLAYER HERO ── */
        .player-meta {
          display: flex; align-items: center; gap: 10px; flex-wrap: wrap;
          margin-top: 14px;
        }
        .player-nickname {
          font-family: 'Outfit', sans-serif; font-size: 16px;
          color: rgb(var(--c-ink-soft) / calc(0.55 * var(--ink-k))); margin-top: 4px;
        }
        .player-style-badge {
          display: inline-flex; align-items: center;
          padding: 4px 12px; border-radius: 20px;
          border: 1px solid rgb(var(--c-blue-mid) / 0.2);
          background: rgba(37,99,235,0.1);
          font-family: 'Outfit', sans-serif; font-size: 11px; font-weight: 600;
          color: rgb(var(--c-ink-soft) / calc(0.7 * var(--ink-k))); white-space: nowrap;
        }
        .active-badge {
          padding: 3px 10px; border-radius: 5px; font-size: 10px; font-weight: 700;
          font-family: 'Syne', sans-serif; letter-spacing: 0.1em; text-transform: uppercase;
          background: rgb(var(--c-green) / 0.12); color: rgb(var(--c-green-bright)); border: 1px solid rgb(var(--c-green) / 0.25);
        }
        .inactive-badge {
          padding: 3px 10px; border-radius: 5px; font-size: 10px; font-weight: 700;
          font-family: 'Syne', sans-serif; letter-spacing: 0.1em; text-transform: uppercase;
          background: rgb(var(--c-red) / 0.1); color: rgb(var(--c-red-soft)); border: 1px solid rgb(var(--c-red) / 0.2);
        }

        /* ── TABS ── */
        .profile-tabs {
          display: flex; gap: 0;
          border-bottom: 1px solid rgb(var(--c-blue-mid) / 0.12);
          margin: 32px 0 28px;
          overflow-x: auto; overflow-y: hidden;
          -webkit-overflow-scrolling: touch;
          scrollbar-width: none;
          mask-image: linear-gradient(to right, black calc(100% - 56px), transparent 100%);
          -webkit-mask-image: linear-gradient(to right, black calc(100% - 56px), transparent 100%);
        }
        .profile-tabs::-webkit-scrollbar { display: none; }
        .profile-tab {
          padding: 14px 28px;
          font-family: 'Syne', sans-serif; font-size: 15px; font-weight: 800;
          color: rgb(var(--c-ink-soft) / calc(0.4 * var(--ink-k)));
          border: none; background: none; cursor: pointer;
          border-bottom: 2px solid transparent; margin-bottom: -1px;
          transition: color 0.15s, border-color 0.15s;
          display: flex; align-items: center; gap: 8px;
          letter-spacing: -0.01em; touch-action: manipulation;
          flex-shrink: 0; white-space: nowrap;
        }
        .profile-tab:hover { color: rgb(var(--c-ink-soft) / calc(0.75 * var(--ink-k))); }
        .profile-tab.active { color: rgb(var(--c-blue-bright)); border-bottom-color: rgb(var(--c-blue-mid)); }
        .profile-tab-icon {
          width: 26px; height: 26px; border-radius: 7px;
          background: rgba(37,99,235,0.12); border: 1px solid rgb(var(--c-blue-mid) / 0.2);
          display: flex; align-items: center; justify-content: center; font-size: 13px;
        }
        .profile-tab.active .profile-tab-icon {
          background: rgba(37,99,235,0.25); border-color: rgb(var(--c-blue-mid) / 0.4);
        }

        /* ── CAREER CARDS ── */
        .career-cards {
          display: grid; grid-template-columns: repeat(2, 1fr);
          gap: 12px; margin-bottom: 14px;
        }
        .career-cards-secondary {
          display: grid; grid-template-columns: repeat(2, 1fr);
          gap: 12px; margin-bottom: 28px;
        }
        @media (min-width: 640px) {
          .career-cards, .career-cards-secondary { grid-template-columns: repeat(4, 1fr); }
        }
        .career-card {
          background: rgb(var(--c-card) / 0.6); border: 1px solid rgb(var(--c-blue-mid) / 0.1);
          border-radius: 10px; padding: 18px 14px; text-align: center; position: relative;
        }
        .career-card::before {
          content: ''; position: absolute; top: 0; left: 0; right: 0; height: 1px;
          background: linear-gradient(90deg, transparent, rgb(var(--c-blue-mid) / 0.25), transparent);
        }
        .career-card.highlight-card::before {
          background: linear-gradient(90deg, transparent, rgb(var(--c-sky) / 0.35), transparent);
        }
        .career-card-val {
          font-family: 'Syne', sans-serif; font-size: 30px; font-weight: 800;
          color: rgb(var(--c-blue-bright)); line-height: 1; margin-bottom: 7px;
        }
        .career-card-val.sky { color: rgb(var(--c-sky)); }
        .career-card-val.sm { font-size: 22px; }
        .career-card-lbl {
          font-family: 'Outfit', sans-serif; font-size: 9px; font-weight: 700;
          letter-spacing: 0.18em; text-transform: uppercase;
          color: rgb(var(--c-ink-soft) / calc(0.35 * var(--ink-k)));
        }

        /* ── PANELS ── */
        .profile-panel {
          background: rgb(var(--c-card) / 0.7); border: 1px solid rgb(var(--c-blue-mid) / 0.12);
          border-radius: 14px; overflow: hidden; position: relative; margin-bottom: 24px;
        }
        .profile-panel::before {
          content: ''; position: absolute; top: 0; left: 0; right: 0; height: 1px;
          background: linear-gradient(90deg, transparent, rgb(var(--c-blue-mid) / 0.4), transparent);
        }
        .panel-header {
          padding: 16px 22px; border-bottom: 1px solid rgb(var(--c-blue-mid) / 0.1);
        }
        .panel-title {
          font-family: 'Syne', sans-serif; font-size: 14px; font-weight: 800;
          color: rgb(var(--c-ink)); letter-spacing: -0.01em;
        }

        /* ── TABLES ── */
        .table-scroll { overflow-x: auto; -webkit-overflow-scrolling: touch; }
        .season-table {
          width: 100%; border-collapse: collapse; font-size: 13px;
        }
        .season-table th {
          font-family: 'Outfit', sans-serif; font-size: 9px; font-weight: 700;
          letter-spacing: 0.16em; text-transform: uppercase;
          color: rgb(var(--c-ink-soft) / calc(0.4 * var(--ink-k))); text-align: right;
          padding: 10px 14px; border-bottom: 1px solid rgb(var(--c-blue-mid) / 0.1);
          white-space: nowrap;
        }
        .season-table th:first-child { text-align: left; }
        .season-table td {
          padding: 10px 14px; border-bottom: 1px solid rgb(var(--c-blue-mid) / 0.06);
          font-family: 'Outfit', sans-serif; color: rgb(var(--c-ink-soft) / calc(0.65 * var(--ink-k)));
          text-align: right; white-space: nowrap; vertical-align: middle;
        }
        .season-table td:first-child {
          text-align: left; font-family: 'Syne', sans-serif; font-weight: 700;
          font-size: 12px; color: rgb(var(--c-ink));
        }
        .season-table tbody tr:last-child td { border-bottom: none; }
        .season-table tbody tr:hover { background: rgba(37,99,235,0.04); }
        .key-val {
          font-family: 'Syne', sans-serif; font-size: 14px; font-weight: 800; color: rgb(var(--c-blue-bright));
        }

        /* ── INNINGS TABLE ── */
        .innings-table th { font-size: 8px; padding: 8px 12px; }
        .innings-table td { padding: 8px 12px; font-size: 12px; }
        .innings-table td:first-child { font-size: 11px; }
        .dismissal-chip {
          display: inline-block; padding: 2px 7px; border-radius: 4px;
          font-size: 10px; font-weight: 700; font-family: 'Syne', sans-serif;
          background: rgba(37,99,235,0.1); color: rgb(var(--c-ink-soft) / calc(0.7 * var(--ink-k)));
          border: 1px solid rgb(var(--c-blue-mid) / 0.15); white-space: nowrap;
        }
        .dismissal-chip.not-out {
          background: rgb(var(--c-green) / 0.08); color: rgb(var(--c-green-bright));
          border-color: rgb(var(--c-green) / 0.2);
        }
        .show-all-btn {
          display: block; width: 100%; padding: 12px;
          font-family: 'Outfit', sans-serif; font-size: 12px; font-weight: 600;
          color: rgb(var(--c-ink-soft) / calc(0.5 * var(--ink-k))); background: none;
          border: none; border-top: 1px solid rgb(var(--c-blue-mid) / 0.08);
          cursor: pointer; transition: color 0.15s; text-align: center;
        }
        .show-all-btn:hover { color: rgb(var(--c-blue-bright)); background: rgba(37,99,235,0.04); }

        /* ── BAR CHART ── */
        .bar-chart { padding: 16px 22px; display: flex; flex-direction: column; gap: 12px; }
        .bar-row { display: flex; align-items: center; gap: 12px; }
        .bar-label {
          font-family: 'Outfit', sans-serif; font-size: 12px; font-weight: 600;
          color: rgb(var(--c-ink-soft) / calc(0.65 * var(--ink-k))); min-width: 110px; flex-shrink: 0;
        }
        .bar-track {
          flex: 1; height: 8px; background: rgba(37,99,235,0.1);
          border-radius: 4px; overflow: hidden; min-width: 60px;
        }
        .bar-fill {
          height: 100%;
          background: linear-gradient(90deg, #2563eb, rgb(var(--c-sky)));
          border-radius: 4px; transition: width 0.5s ease;
        }
        .bar-value {
          font-family: 'Syne', sans-serif; font-size: 12px; font-weight: 700;
          color: rgb(var(--c-ink-soft)); min-width: 54px; text-align: right; flex-shrink: 0;
        }

        /* ── SVG CHART ── */
        .chart-wrap { padding: 16px 22px 12px; }
        .chart-label-top {
          font-family: 'Outfit', sans-serif; font-size: 10px; font-weight: 700;
          letter-spacing: 0.15em; text-transform: uppercase;
          color: rgb(var(--c-ink-soft) / calc(0.35 * var(--ink-k))); margin-bottom: 12px;
        }

`
