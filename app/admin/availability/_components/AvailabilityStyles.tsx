export function AvailabilityStyles() {
  return (
    <style>{`
      /* ── HERO ── */
      .av-hero {
        position: relative;
        padding: 36px 0 32px;
        border-bottom: 1px solid var(--border);
        background: linear-gradient(180deg, var(--deep) 0%, var(--black) 100%);
        overflow: hidden;
      }
      .av-hero::before {
        content: '';
        position: absolute; inset: 0;
        background: radial-gradient(ellipse at 70% 50%, rgba(37,99,235,0.08) 0%, transparent 65%);
        pointer-events: none;
      }
      .av-hero-inner {
        position: relative; z-index: 1;
        display: flex; align-items: flex-end; justify-content: space-between;
        gap: 16px; flex-wrap: wrap;
      }
      .av-eyebrow {
        font-family: var(--font-display);
        font-size: 10px; font-weight: 700;
        letter-spacing: 0.25em; text-transform: uppercase;
        color: var(--accent-text); margin-bottom: 8px;
        display: flex; align-items: center; gap: 8px;
      }
      .av-eyebrow::before {
        content: '';
        display: inline-block;
        width: 18px; height: 1px; background: var(--accent-text);
      }
      .av-title {
        font-family: var(--font-display);
        font-size: clamp(28px, 5vw, 44px);
        font-weight: 800; line-height: 1.05;
        color: var(--text); letter-spacing: -0.02em;
      }

      /* ── CREATE FORM PANEL ── */
      .av-form-panel {
        background: rgb(var(--c-bg-deep) / 0.95);
        border: 1px solid rgb(var(--c-blue-mid) / 0.22);
        border-radius: 14px;
        padding: 24px 20px;
        margin-bottom: 24px;
        position: relative;
        overflow: hidden;
      }
      .av-form-panel::before {
        content: '';
        position: absolute; top: 0; left: 0; right: 0; height: 2px;
        background: linear-gradient(90deg, var(--blue), var(--accent-text), transparent);
      }
      .av-form-title {
        font-family: var(--font-display);
        font-size: 14px; font-weight: 800;
        letter-spacing: 0.04em; text-transform: uppercase;
        color: var(--accent-text); margin-bottom: 18px;
      }
      .av-form-grid {
        display: grid;
        grid-template-columns: 1fr;
        gap: 14px;
        margin-bottom: 16px;
      }
      @media (min-width: 600px) {
        .av-form-grid { grid-template-columns: 1fr 1fr; }
        .av-form-title-field { grid-column: 1 / -1; }
      }
      .av-form-actions {
        display: flex; gap: 10px; flex-wrap: wrap;
      }
      .av-form-error {
        background: rgb(var(--c-red) / 0.1);
        border: 1px solid rgb(var(--c-red) / 0.28);
        color: rgb(var(--c-red-soft));
        padding: 10px 14px; border-radius: 8px;
        font-size: 13px; margin-bottom: 16px;
        display: flex; align-items: center; gap: 8px;
      }

      /* ── GROUP HEADER ── */
      .av-group-header {
        display: flex; align-items: center; gap: 10px;
        margin-bottom: 12px; margin-top: 24px;
      }
      .av-group-header:first-child { margin-top: 0; }
      .av-group-label {
        font-family: var(--font-display);
        font-size: 10px; font-weight: 700;
        letter-spacing: 0.2em; text-transform: uppercase;
        color: var(--muted); white-space: nowrap;
      }
      .av-group-line { flex: 1; height: 1px; background: var(--border); }

      /* ── WINDOW CARD ── */
      .av-card {
        background: rgb(var(--c-veil) / 0.02);
        border: 1px solid var(--border);
        border-radius: 12px;
        padding: 18px 18px 14px;
        margin-bottom: 10px;
        transition: border-color 0.18s, background 0.18s;
        position: relative;
      }
      .av-card.open {
        border-color: rgb(var(--c-green) / 0.2);
        background: rgb(var(--c-green) / 0.02);
      }
      .av-card.open::before {
        content: '';
        position: absolute; top: 0; left: 0; right: 0; height: 2px;
        background: linear-gradient(90deg, rgb(var(--c-green) / 0.5), rgb(var(--c-sky) / 0.3), transparent);
        border-radius: 12px 12px 0 0;
      }
      .av-card:hover {
        border-color: rgb(var(--c-blue-mid) / 0.3);
        background: rgba(37,99,235,0.03);
      }
      .av-card-header {
        display: flex; align-items: flex-start;
        justify-content: space-between; gap: 12px;
        margin-bottom: 10px; flex-wrap: wrap;
      }
      .av-card-title {
        font-family: var(--font-display);
        font-size: 16px; font-weight: 700;
        color: var(--text); letter-spacing: -0.01em;
        line-height: 1.2;
      }
      .av-card-badges {
        display: flex; align-items: center; gap: 6px; flex-wrap: wrap;
        flex-shrink: 0;
      }
      .av-card-meta {
        display: flex; flex-direction: column; gap: 5px;
        font-size: 13px; color: var(--muted); margin-bottom: 14px;
      }
      .av-card-meta-row {
        display: flex; align-items: center; gap: 8px;
      }
      .av-card-meta-icon {
        font-size: 12px; opacity: 0.6; flex-shrink: 0;
        width: 16px; text-align: center;
      }
      .av-card-actions {
        display: flex; gap: 8px; flex-wrap: wrap;
      }

      /* status badges */
      .badge-green {
        background: rgb(var(--c-green) / 0.12);
        color: rgb(var(--c-green-soft));
        border: 1px solid rgb(var(--c-green) / 0.3);
      }

      /* ── EMPTY STATE ── */
      .av-empty {
        text-align: center; padding: 48px 24px;
        color: rgb(var(--c-ink-soft) / calc(0.35 * var(--ink-k))); font-size: 14px;
        border: 1px dashed rgb(var(--c-blue-mid) / 0.14);
        border-radius: 12px; line-height: 1.8;
      }

      /* ── ERROR BANNER ── */
      .av-error {
        background: rgb(var(--c-red) / 0.1);
        border: 1px solid rgb(var(--c-red) / 0.28);
        color: rgb(var(--c-red-soft));
        padding: 12px 16px; border-radius: 8px;
        font-size: 13px; margin-bottom: 16px;
        display: flex; align-items: center; gap: 8px;
      }

      /* ── MATCH PICKER ── */
      .av-match-picker-label {
        font-family: var(--font-display); font-size: 10px; font-weight: 700;
        letter-spacing: 0.18em; text-transform: uppercase; color: var(--muted);
        margin-bottom: 8px; display: flex; align-items: center; gap: 8px;
      }
      .av-match-picker-label::after { content: ''; flex: 1; height: 1px; background: var(--border); }
      .av-match-row {
        display: flex; align-items: center; gap: 10px;
        padding: 9px 11px; border-radius: 8px; cursor: pointer;
        border: 1px solid var(--border);
        background: rgb(var(--c-veil) / 0.02);
        margin-bottom: 6px; transition: all 0.13s; user-select: none;
        width: 100%; text-align: left; color: inherit; font: inherit;
      }
      .av-match-row-info, .av-match-row-vs, .av-match-row-meta { display: block; }
      .av-match-row-meta { display: flex; }
      .av-match-row:focus-visible { outline: 2px solid var(--accent-text); outline-offset: 2px; }
      .av-match-row.selected {
        border-color: rgb(var(--c-blue-mid) / 0.55);
        background: rgba(37,99,235,0.08);
      }
      .av-match-row:hover { border-color: rgb(var(--c-blue-mid) / 0.35); }
      .av-match-check {
        width: 17px; height: 17px; border-radius: 4px; flex-shrink: 0;
        border: 2px solid var(--border);
        background: transparent;
        display: flex; align-items: center; justify-content: center;
        transition: all 0.13s;
      }
      .av-match-row.selected .av-match-check {
        border-color: var(--blue); background: var(--blue);
      }
      .av-match-row-info { flex: 1; min-width: 0; }
      .av-match-row-vs {
        font-size: 13px; font-weight: 600; color: var(--text);
        white-space: nowrap; overflow: hidden; text-overflow: ellipsis;
      }
      .av-match-row-meta {
        font-size: 11px; color: var(--muted); margin-top: 2px;
        display: flex; align-items: center; gap: 6px; flex-wrap: wrap;
      }

      /* ── MOBILE ── */
      @media (max-width: 480px) {
        .av-card-title { font-size: 15px; }
        .av-card-actions { flex-direction: column; }
        .av-card-actions a, .av-card-actions button { justify-content: center; }
        .av-form-actions { flex-direction: column; }
        .av-form-actions .btn { justify-content: center; }
      }
    `}</style>
  )
}
