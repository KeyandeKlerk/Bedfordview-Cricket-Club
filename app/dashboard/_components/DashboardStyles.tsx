export function DashboardStyles() {
  return (
    <style>{`
      .db { min-height: 100vh; color: var(--text); }

      /* ── WELCOME ROW ── */
      .db-welcome {
        display: flex; align-items: center; justify-content: space-between;
        padding-top: calc(var(--nav-h) + 32px); padding-bottom: 20px;
        flex-wrap: wrap; gap: 16px;
      }
      .db-welcome-left { display: flex; align-items: center; gap: 16px; }
      .db-initials {
        width: 52px; height: 52px; border-radius: 14px;
        background: linear-gradient(135deg, #1d4ed8, #0ea5e9);
        display: flex; align-items: center; justify-content: center;
        font-family: var(--font-display); font-size: 19px; font-weight: 800; color: #fff;
        box-shadow: 0 0 0 1px rgb(var(--c-blue-mid) / 0.4), 0 6px 20px rgba(29,78,216,0.4);
        flex-shrink: 0;
      }
      .db-greeting {
        font-family: var(--font-display); font-size: clamp(20px, 3vw, 28px);
        font-weight: 800; color: rgb(var(--c-ink-strong)); letter-spacing: -0.02em; line-height: 1.1; margin: 0;
      }
      .db-date { font-size: 13px; color: rgb(var(--c-ink-soft) / calc(0.5 * var(--ink-k))); margin: 4px 0 0; }
      .db-role-badge {
        display: inline-flex; align-items: center; gap: 7px;
        padding: 5px 14px; border-radius: 7px;
        background: rgba(37,99,235,0.15); border: 1px solid rgb(var(--c-blue-mid) / 0.3);
        font-family: var(--font-display); font-size: 10px; font-weight: 700;
        letter-spacing: 0.2em; text-transform: uppercase; color: rgb(var(--c-ink-soft));
      }
      .db-role-dot { width: 5px; height: 5px; border-radius: 50%; background: rgb(var(--c-blue-mid)); box-shadow: 0 0 8px rgb(var(--c-blue-mid) / 0.8); }

      /* ── STATS STRIP ── */
      .db-stats-strip { padding-bottom: 24px; }
      .db-stats-grid { display: grid; grid-template-columns: repeat(3, 1fr); gap: 12px; }
      .db-stat-card {
        padding: 18px 20px; background: rgb(var(--c-veil) / 0.03);
        border: 1px solid rgb(var(--c-blue-mid) / 0.18); border-radius: 12px;
        text-align: center; position: relative; overflow: hidden;
        transition: border-color 0.2s;
      }
      .db-stat-card::before {
        content: ''; position: absolute; top: 0; left: 0; right: 0; height: 2px;
        background: linear-gradient(90deg, #1d4ed8, rgb(var(--c-sky)), transparent);
      }
      .db-stat-card:hover { border-color: rgb(var(--c-blue-mid) / 0.35); }
      .db-stat-num { font-family: var(--font-display); font-size: 28px; font-weight: 800; color: rgb(var(--c-ink-soft)); line-height: 1; margin-bottom: 4px; }
      .db-stat-num.live-num { color: rgb(var(--c-red-soft)); }
      .db-stat-label { font-size: 9px; font-weight: 700; letter-spacing: 0.18em; text-transform: uppercase; color: rgb(var(--c-ink-soft) / calc(0.45 * var(--ink-k))); }

      /* ── TWO-COLUMN GRID ── */
      .db-main-area { padding-bottom: 40px; }
      .db-grid {
        display: grid; grid-template-columns: 1fr; gap: 20px; align-items: start;
      }
      @media (min-width: 768px) {
        .db-grid { grid-template-columns: 3fr 2fr; }
      }
      .db-col-left, .db-col-right { display: flex; flex-direction: column; gap: 20px; }

      /* ── CARD SHELL ── */
      .db-card {
        background: rgb(var(--c-veil) / 0.025);
        border: 1px solid var(--border);
        border-radius: 14px; overflow: hidden;
      }
      .db-card-head {
        display: flex; align-items: center; justify-content: space-between;
        padding: 14px 18px; border-bottom: 1px solid var(--border);
      }
      .db-card-title {
        font-family: var(--font-display); font-size: 10px; font-weight: 700;
        letter-spacing: 0.18em; text-transform: uppercase; color: rgb(var(--c-ink-soft) / calc(0.5 * var(--ink-k)));
      }
      .db-card-body { padding: 16px 18px; }

      /* ── LIVE CARD ── */
      .live-card {
        position: relative;
        background: linear-gradient(135deg, rgba(37,99,235,0.1) 0%, rgba(14,165,233,0.07) 100%);
        border: 1px solid rgb(var(--c-blue-bright) / 0.35);
        border-radius: 14px; padding: 22px; overflow: hidden;
      }
      .live-card::before {
        content: ''; position: absolute; top: 0; left: 0; right: 0; height: 3px;
        background: linear-gradient(90deg, rgb(var(--c-red)), rgb(var(--c-orange)), transparent);
      }
      .live-pill {
        display: inline-flex; align-items: center; gap: 8px;
        padding: 4px 12px; border-radius: 6px;
        background: rgb(var(--c-red) / 0.12); border: 1px solid rgb(var(--c-red) / 0.28);
        font-family: var(--font-display); font-size: 9px; font-weight: 700;
        letter-spacing: 0.2em; text-transform: uppercase;
        color: rgb(var(--c-red-soft)); margin-bottom: 14px;
      }
      .live-dot {
        width: 6px; height: 6px; border-radius: 50%;
        background: rgb(var(--c-red)); box-shadow: 0 0 8px rgb(var(--c-red) / 0.8);
        animation: blink 1.2s ease-in-out infinite;
      }
      @keyframes blink { 0%,100%{ opacity:1; } 50%{ opacity:0.3; } }
      .live-teams {
        font-family: var(--font-display); font-size: clamp(18px, 2.5vw, 24px); font-weight: 700;
        color: rgb(var(--c-ink-strong)); letter-spacing: -0.02em; margin-bottom: 16px;
        display: flex; align-items: center; gap: 10px; flex-wrap: wrap;
      }
      .live-vs {
        font-size: 13px; font-weight: 500; color: var(--sky);
        padding: 2px 9px; border-radius: 4px;
        background: rgb(var(--c-sky) / 0.1); border: 1px solid rgb(var(--c-sky) / 0.2);
      }
      .live-actions { display: flex; gap: 10px; flex-wrap: wrap; }

      /* ── SECTION HEADERS (inside cards) ── */
      .db-section { margin-bottom: 20px; }
      .db-section:last-child { margin-bottom: 0; }
      .db-section-head {
        display: flex; align-items: center; gap: 10px; margin-bottom: 12px;
      }
      .db-section-title {
        font-family: var(--font-display); font-size: 13px; font-weight: 700;
        color: var(--text); letter-spacing: -0.01em; white-space: nowrap;
      }
      .db-section-line { flex: 1; height: 1px; background: var(--border); }
      .db-section-count {
        font-family: var(--font-display); font-size: 9px; font-weight: 700;
        letter-spacing: 0.15em; text-transform: uppercase;
        color: var(--muted); white-space: nowrap;
      }

      /* ── MATCH CARDS ── */
      .match-card {
        display: flex; align-items: stretch;
        background: rgb(var(--c-veil) / 0.02); border: 1px solid var(--border);
        border-radius: 10px; margin-bottom: 8px; text-decoration: none;
        overflow: hidden; transition: border-color 0.18s, background 0.18s, transform 0.15s;
        min-height: 60px;
      }
      .match-card:hover { border-color: rgb(var(--c-blue-mid) / 0.35); background: rgba(37,99,235,0.05); transform: translateX(2px); }
      .match-card-accent { width: 3px; background: linear-gradient(180deg, #2563eb, rgb(var(--c-sky))); flex-shrink: 0; }
      .match-card-body { flex: 1; padding: 11px 14px; display: flex; align-items: center; gap: 10px; flex-wrap: wrap; }
      .match-card-info { flex: 1; min-width: 0; }
      .match-vs {
        font-family: var(--font-display); font-size: 13px; font-weight: 700;
        color: var(--text); margin-bottom: 3px; letter-spacing: -0.01em;
        overflow: hidden; text-overflow: ellipsis; white-space: nowrap; max-width: 100%;
      }
      .match-meta { display: flex; align-items: center; gap: 6px; flex-wrap: wrap; font-size: 11px; color: var(--muted); }
      .match-meta-sep { width: 2px; height: 2px; border-radius: 50%; background: currentColor; opacity: 0.5; }
      .format-pill {
        padding: 1px 7px; border-radius: 4px;
        background: rgba(37,99,235,0.15); border: 1px solid rgb(var(--c-blue-mid) / 0.22);
        font-size: 9px; font-weight: 700; letter-spacing: 0.1em; text-transform: uppercase; color: rgb(var(--c-blue-bright));
      }
      .match-result {
        font-family: var(--font-display); font-size: 11px; font-weight: 600;
        color: var(--sky); padding: 3px 9px; border-radius: 5px;
        background: rgb(var(--c-sky) / 0.08); border: 1px solid rgb(var(--c-sky) / 0.18);
        flex-shrink: 1; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap;
      }
      .score-btn {
        display: inline-flex; align-items: center; gap: 5px;
        padding: 7px 12px; border-radius: 7px;
        background: rgba(37,99,235,0.15); border: 1px solid rgb(var(--c-blue-mid) / 0.28);
        font-family: var(--font-display); font-size: 10px; font-weight: 700;
        letter-spacing: 0.06em; text-transform: uppercase;
        color: rgb(var(--c-ink-soft)); white-space: nowrap; text-decoration: none;
        transition: background 0.15s, border-color 0.15s;
        min-height: 34px; flex-shrink: 0;
      }
      .score-btn:hover { background: rgba(37,99,235,0.28); border-color: rgb(var(--c-blue-bright) / 0.5); }

      .empty-state {
        text-align: center; padding: 24px 16px;
        color: rgb(var(--c-ink-soft) / calc(0.35 * var(--ink-k))); font-size: 13px;
        border: 1px dashed rgb(var(--c-blue-mid) / 0.15); border-radius: 10px; line-height: 1.7;
      }
      .all-link {
        display: inline-flex; align-items: center; gap: 5px; margin-top: 8px;
        font-family: var(--font-display); font-size: 10px; font-weight: 700;
        letter-spacing: 0.15em; text-transform: uppercase;
        color: var(--blue-mid); text-decoration: none;
        transition: color 0.15s, gap 0.15s;
      }
      .all-link:hover { color: rgb(var(--c-blue-bright)); gap: 9px; }

      /* ── PROFILE CARD ── */
      .profile-avatar {
        width: 44px; height: 44px; border-radius: 11px;
        background: linear-gradient(135deg, #1d4ed8 0%, #0ea5e9 100%);
        display: flex; align-items: center; justify-content: center;
        font-family: var(--font-display); font-size: 16px; font-weight: 800; color: #fff;
        margin-bottom: 12px; box-shadow: 0 4px 14px rgba(29,78,216,0.35);
      }
      .profile-name { font-family: var(--font-display); font-size: 14px; font-weight: 700; color: var(--text); margin-bottom: 2px; }
      .profile-email { font-size: 11px; color: var(--muted); margin-bottom: 12px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
      .profile-role-badge {
        display: inline-flex; align-items: center; gap: 5px;
        padding: 4px 11px; border-radius: 6px;
        background: rgba(37,99,235,0.14); border: 1px solid rgb(var(--c-blue-mid) / 0.28);
        font-family: var(--font-display); font-size: 9px; font-weight: 700;
        letter-spacing: 0.18em; text-transform: uppercase; color: rgb(var(--c-ink-soft));
      }
      .profile-role-dot { width: 4px; height: 4px; border-radius: 50%; background: var(--blue-mid); box-shadow: 0 0 6px rgb(var(--c-blue-mid) / 0.8); }

      /* ── BOTTOM ROLE PANELS ── */
      .db-bottom-section { padding-bottom: 60px; }
      .db-bottom-panel { margin-bottom: 28px; }
      .db-bottom-panel-head {
        display: flex; align-items: center; gap: 10px;
        padding-bottom: 14px; border-bottom: 1px solid var(--border); margin-bottom: 16px;
      }
      .db-bottom-panel-title {
        font-family: var(--font-display); font-size: 11px; font-weight: 700;
        letter-spacing: 0.15em; text-transform: uppercase; color: rgb(var(--c-ink-soft) / calc(0.4 * var(--ink-k)));
      }
      .db-tiles { display: grid; grid-template-columns: repeat(auto-fill, minmax(160px, 1fr)); gap: 10px; }
      .db-tile {
        display: flex; flex-direction: column; gap: 5px;
        padding: 16px 14px; border-radius: 12px;
        background: rgb(var(--c-veil) / 0.025); border: 1px solid var(--border);
        text-decoration: none; transition: border-color 0.15s, background 0.15s;
        position: relative; overflow: hidden;
      }
      .db-tile::after {
        content: ''; position: absolute; bottom: 0; left: 0; right: 0; height: 2px;
        background: linear-gradient(90deg, #1d4ed8, #0ea5e9);
        transform: scaleX(0); transform-origin: left; transition: transform 0.18s ease;
      }
      .db-tile:hover { border-color: rgb(var(--c-blue-bright) / 0.35); background: rgba(37,99,235,0.07); }
      .db-tile:hover::after { transform: scaleX(1); }
      .db-tile-icon { font-size: 20px; line-height: 1; margin-bottom: 6px; }
      .db-tile-label { font-family: var(--font-display); font-size: 12px; font-weight: 700; color: rgb(var(--c-ink)); }
      .db-tile-sub { font-size: 10px; color: rgb(var(--c-ink-soft) / calc(0.4 * var(--ink-k))); line-height: 1.3; }
      .db-tile-badge {
        position: absolute; top: 10px; right: 10px;
        background: rgb(var(--c-red)); color: #fff; border-radius: 999px;
        font-size: 9px; font-weight: 700; padding: 2px 7px;
      }
      .db-pending-badge {
        margin-left: auto;
        padding: '1px 7px'; border-radius: 10px;
        background: rgb(var(--c-gold) / 0.15); border: 1px solid rgb(var(--c-gold) / 0.3);
        font-family: var(--font-display); font-size: 9px; font-weight: 700; color: rgb(var(--c-amber));
        padding: 2px 8px;
      }

      /* ── RESPONSIVE ── */
      @media (max-width: 600px) {
        .db-welcome { padding-top: calc(var(--nav-h) + 20px); padding-bottom: 12px; }
        .db-greeting { font-size: 19px; }
        .db-stat-num { font-size: 22px; }
        .db-tiles { grid-template-columns: repeat(2, 1fr); }
        .db-tile-sub { display: none; }
      }
      @media (max-width: 360px) {
        .db-tiles { grid-template-columns: 1fr 1fr; gap: 8px; }
      }
    `}</style>
  )
}
