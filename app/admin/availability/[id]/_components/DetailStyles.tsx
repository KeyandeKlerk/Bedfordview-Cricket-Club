export function DetailStyles() {
  return (
    <style>{`
      /* ── HERO ── */
      .avd-hero {
        position: relative;
        padding: 32px 0 28px;
        border-bottom: 1px solid var(--border);
        background: linear-gradient(180deg, var(--deep) 0%, var(--black) 100%);
        overflow: hidden;
      }
      .avd-hero::before {
        content: '';
        position: absolute; inset: 0;
        background: radial-gradient(ellipse at 70% 50%, rgba(37,99,235,0.08) 0%, transparent 65%);
        pointer-events: none;
      }
      .avd-hero-inner {
        position: relative; z-index: 1;
      }
      .avd-back {
        display: inline-flex; align-items: center; gap: 6px;
        font-family: var(--font-display);
        font-size: 11px; font-weight: 700;
        letter-spacing: 0.08em; text-transform: uppercase;
        color: var(--muted); text-decoration: none;
        margin-bottom: 16px;
        transition: color 0.15s;
      }
      .avd-back:hover { color: var(--accent-text); }
      .avd-eyebrow {
        font-family: var(--font-display);
        font-size: 10px; font-weight: 700;
        letter-spacing: 0.25em; text-transform: uppercase;
        color: var(--accent-text); margin-bottom: 6px;
        display: flex; align-items: center; gap: 8px;
      }
      .avd-eyebrow::before {
        content: ''; display: inline-block;
        width: 18px; height: 1px; background: var(--accent-text);
      }
      .avd-title {
        font-family: var(--font-display);
        font-size: clamp(22px, 4vw, 36px);
        font-weight: 800; line-height: 1.05;
        color: var(--text); letter-spacing: -0.02em;
        margin-bottom: 10px;
      }
      .avd-hero-meta {
        display: flex; align-items: center; gap: 12px;
        flex-wrap: wrap; font-size: 13px; color: var(--muted);
      }
      .avd-hero-meta-sep { width: 3px; height: 3px; border-radius: 50%; background: rgb(var(--c-ink-soft) / calc(0.3 * var(--ink-k))); }

      /* ── SUMMARY BAR ── */
      .avd-summary {
        display: flex; gap: 10px; flex-wrap: wrap;
        padding: 18px 0 20px;
        border-bottom: 1px solid var(--border);
        margin-bottom: 24px;
      }
      .avd-match-tabs { display: flex; gap: 8px; margin-bottom: 12px; overflow-x: auto; padding-bottom: 2px; }
      .avd-match-tab {
        flex: 1 0 auto; min-height: 44px; padding: 8px 14px; border-radius: 10px; cursor: pointer;
        border: 1px solid var(--border); background: rgb(var(--c-veil) / 0.02); color: var(--muted);
        font-size: 13px; font-weight: 700; display: flex; flex-direction: column; align-items: flex-start; gap: 2px;
      }
      .avd-match-tab.active { border-color: rgb(var(--c-blue-mid) / 0.5); background: rgb(var(--c-blue-mid) / 0.12); color: rgb(var(--c-ink-soft)); }
      .avd-match-tab-sub { font-size: 11px; font-weight: 500; opacity: 0.85; }
      .avd-chip {
        display: flex; align-items: center; gap: 8px;
        padding: 10px 16px;
        border-radius: 10px;
        border: 1px solid var(--border);
        background: rgb(var(--c-veil) / 0.02);
        font-family: var(--font-display);
        font-size: 12px; font-weight: 700;
        letter-spacing: 0.04em;
        white-space: nowrap;
        min-height: 44px;
      }
      .avd-chip-count {
        font-size: 18px; font-weight: 800; line-height: 1;
      }
      .avd-chip-label { color: var(--muted); font-size: 11px; }
      .avd-chip.available { border-color: rgb(var(--c-green) / 0.25); background: rgb(var(--c-green) / 0.05); }
      .avd-chip.available .avd-chip-count { color: rgb(var(--c-green-soft)); }
      .avd-chip.unavailable { border-color: rgb(var(--c-red) / 0.2); background: rgb(var(--c-red) / 0.04); }
      .avd-chip.unavailable .avd-chip-count { color: rgb(var(--c-red-soft)); }
      .avd-chip.tentative { border-color: rgb(var(--c-gold) / 0.2); background: rgb(var(--c-gold) / 0.04); }
      .avd-chip.tentative .avd-chip-count { color: rgb(var(--c-amber)); }
      .avd-chip.no_response .avd-chip-count { color: var(--muted); }

      /* ── SECTION HEADERS ── */
      .avd-section-header {
        display: flex; align-items: center; gap: 10px;
        margin-bottom: 16px;
      }
      .avd-section-label {
        font-family: var(--font-display);
        font-size: 10px; font-weight: 700;
        letter-spacing: 0.2em; text-transform: uppercase;
        color: var(--muted); white-space: nowrap;
      }
      .avd-section-line { flex: 1; height: 1px; background: var(--border); }

      /* ── PLAYER LIST ── */
      .avd-player-list {
        background: rgb(var(--c-veil) / 0.015);
        border: 1px solid var(--border);
        border-radius: 12px;
        overflow: hidden;
        margin-bottom: 36px;
      }
      .avd-player-row {
        display: flex; align-items: center; gap: 12px;
        padding: 12px 16px;
        border-bottom: 1px solid rgb(var(--c-blue-mid) / 0.07);
        transition: background 0.15s;
      }
      .avd-player-row:last-child { border-bottom: none; }
      .avd-player-row:hover { background: rgba(37,99,235,0.03); }
      .avd-avatar {
        width: 38px; height: 38px;
        border-radius: 10px;
        display: flex; align-items: center; justify-content: center;
        font-family: var(--font-display);
        font-size: 13px; font-weight: 800;
        color: rgb(var(--c-ink-soft));
        flex-shrink: 0;
        letter-spacing: 0.02em;
      }
      .avd-player-info { flex: 1; min-width: 0; }
      .avd-player-name {
        font-family: var(--font-display);
        font-size: 14px; font-weight: 700;
        color: var(--text); letter-spacing: -0.01em;
        white-space: nowrap; overflow: hidden; text-overflow: ellipsis;
      }
      .avd-player-sub {
        font-size: 11px; color: var(--muted);
        white-space: nowrap; overflow: hidden; text-overflow: ellipsis;
        margin-top: 2px;
      }
      .avd-player-right {
        display: flex; flex-direction: column; align-items: flex-end;
        gap: 4px; flex-shrink: 0;
      }
      .avd-player-time {
        font-size: 10px; color: rgb(var(--c-ink-soft) / calc(0.3 * var(--ink-k)));
        white-space: nowrap;
      }

      /* status badge green (reused from list page but scoped) */
      .badge-green {
        background: rgb(var(--c-green) / 0.12);
        color: rgb(var(--c-green-soft));
        border: 1px solid rgb(var(--c-green) / 0.3);
      }

      /* ── MATCH CARDS ── */
      .avd-match-card {
        background: rgb(var(--c-veil) / 0.02);
        border: 1px solid var(--border);
        border-radius: 12px;
        padding: 16px 18px 14px;
        margin-bottom: 10px;
        transition: border-color 0.18s, background 0.18s;
        position: relative;
      }
      .avd-match-card:hover {
        border-color: rgb(var(--c-blue-mid) / 0.3);
        background: rgba(37,99,235,0.03);
      }
      .avd-match-card-header {
        display: flex; align-items: flex-start; justify-content: space-between;
        gap: 10px; margin-bottom: 8px; flex-wrap: wrap;
      }
      .avd-match-vs {
        font-family: var(--font-display);
        font-size: 15px; font-weight: 700;
        color: var(--text); letter-spacing: -0.01em;
      }
      .avd-match-meta {
        font-size: 12px; color: var(--muted); margin-bottom: 12px;
        display: flex; align-items: center; gap: 6px; flex-wrap: wrap;
      }
      .avd-match-sel-status {
        display: flex; align-items: center; gap: 6px;
        font-size: 12px; margin-bottom: 12px;
      }
      .avd-match-sel-dot {
        width: 7px; height: 7px; border-radius: 50%; flex-shrink: 0;
      }
      .avd-match-actions { display: flex; gap: 8px; flex-wrap: wrap; }

      /* ── EMPTY STATES ── */
      .avd-empty {
        text-align: center; padding: 36px 24px;
        color: rgb(var(--c-ink-soft) / calc(0.35 * var(--ink-k))); font-size: 13px;
        border: 1px dashed rgb(var(--c-blue-mid) / 0.14);
        border-radius: 12px; line-height: 1.8;
      }

      /* ── MOBILE ── */
      @media (max-width: 480px) {
        .avd-summary { gap: 8px; }
        .avd-chip { padding: 8px 12px; flex: 1; min-width: calc(50% - 4px); }
        .avd-player-row { padding: 11px 12px; gap: 10px; }
        .avd-avatar { width: 34px; height: 34px; font-size: 12px; }
        .avd-player-name { font-size: 13px; }
        .avd-player-sub { display: none; }
        .avd-match-actions { flex-direction: column; }
        .avd-match-actions a { justify-content: center; }
      }
    `}</style>
  )
}
