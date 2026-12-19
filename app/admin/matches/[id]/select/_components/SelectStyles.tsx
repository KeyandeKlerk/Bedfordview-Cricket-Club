export function SelectStyles() {
  return (
    <style>{`
      .sx-hero {
        position: relative;
        padding: 28px 0 24px;
        border-bottom: 1px solid var(--border);
        background: linear-gradient(180deg, var(--deep) 0%, var(--black) 100%);
        overflow: hidden;
      }
      .sx-hero::before {
        content: '';
        position: absolute; inset: 0;
        background: radial-gradient(ellipse at 60% 50%, rgba(37,99,235,0.09) 0%, transparent 65%);
        pointer-events: none;
      }
      .sx-back {
        display: inline-flex; align-items: center; gap: 6px;
        font-family: var(--font-display); font-size: 11px; font-weight: 700;
        letter-spacing: 0.08em; text-transform: uppercase;
        color: var(--muted); text-decoration: none;
        margin-bottom: 14px;
        transition: color 0.15s;
      }
      .sx-back:hover { color: var(--text); }
      .sx-eyebrow {
        font-family: var(--font-display); font-size: 10px; font-weight: 700;
        letter-spacing: 0.25em; text-transform: uppercase;
        color: var(--sky); margin-bottom: 6px;
        display: flex; align-items: center; gap: 8px;
      }
      .sx-eyebrow::before {
        content: '';
        display: inline-block; width: 18px; height: 1px; background: var(--sky);
      }
      .sx-title {
        font-family: var(--font-display);
        font-size: clamp(24px, 5vw, 40px); font-weight: 800;
        line-height: 1.05; letter-spacing: -0.02em; color: var(--text);
      }
      .sx-subtitle {
        font-size: 14px; color: var(--muted); margin-top: 6px;
        display: flex; align-items: center; gap: 8px; flex-wrap: wrap;
      }

      /* ── PLAYER LIST ── */
      .sx-section-label {
        font-family: var(--font-display); font-size: 10px; font-weight: 700;
        letter-spacing: 0.2em; text-transform: uppercase;
        color: var(--muted); padding: 14px 16px 10px;
        border-bottom: 1px solid var(--border);
        display: flex; align-items: center; gap: 10px;
      }
      .sx-section-line { flex: 1; height: 1px; background: var(--border); }

      .sx-player-row {
        display: flex; align-items: center; gap: 12px;
        padding: 10px 16px; min-height: 56px;
        border-bottom: 1px solid rgb(var(--c-blue-mid) / 0.07);
        cursor: pointer; transition: background 0.12s;
        -webkit-tap-highlight-color: transparent;
        user-select: none;
        position: relative;
      }
      .sx-player-row:hover { background: rgba(37,99,235,0.05); }
      .sx-player-row:active { background: rgba(37,99,235,0.1); }
      .sx-player-row.selected { background: rgba(37,99,235,0.07); }
      .sx-player-row.unavailable { opacity: 0.75; }

      .sx-pos-badge {
        flex-shrink: 0;
        width: 32px; height: 32px; border-radius: 50%;
        display: flex; align-items: center; justify-content: center;
        font-family: var(--font-display); font-size: 13px; font-weight: 800;
        border: 2px solid rgb(var(--c-blue-mid) / 0.25);
        color: var(--muted); background: transparent;
        transition: all 0.15s;
      }
      .sx-pos-badge.filled {
        background: linear-gradient(135deg, #2563eb 0%, #0ea5e9 100%);
        border-color: transparent;
        color: #fff;
        box-shadow: 0 2px 8px rgba(37,99,235,0.4);
      }

      .sx-player-name {
        font-family: 'Outfit', sans-serif; font-size: 16px; font-weight: 600;
        color: var(--text); letter-spacing: -0.01em; line-height: 1.2;
      }
      .sx-player-meta {
        display: flex; flex-wrap: wrap; column-gap: 0; row-gap: 2px; margin-top: 3px;
        font-size: 13px; color: var(--muted); line-height: 1.35;
      }
      .sx-player-meta > span + span::before { content: '·'; margin: 0 6px; color: var(--muted); }
      .sx-meta-warn { color: rgb(var(--c-amber)); }
      .sx-meta-bad { color: rgb(var(--c-red-soft)); }
      .sx-meta-good { color: rgb(var(--c-green-soft)); }

      .sx-avail-pill {
        flex-shrink: 0;
        display: inline-flex; align-items: center; gap: 4px;
        padding: 3px 8px; border-radius: 6px;
        font-family: 'Outfit', sans-serif; font-size: 13px; font-weight: 700; white-space: nowrap;
      }
      .sx-avail-available {
        background: rgb(var(--c-green) / 0.1); color: rgb(var(--c-green-bright));
        border: 1px solid rgb(var(--c-green) / 0.25);
      }
      .sx-avail-tentative {
        background: rgb(var(--c-gold) / 0.1); color: rgb(var(--c-amber));
        border: 1px solid rgb(var(--c-gold) / 0.25);
      }
      .sx-avail-unavailable {
        background: rgb(var(--c-red) / 0.1); color: rgb(var(--c-red-bright));
        border: 1px solid rgb(var(--c-red) / 0.25);
      }
      .sx-avail-no_response {
        background: rgb(var(--c-blue-mid) / 0.06); color: rgb(var(--c-ink-soft) / calc(0.5 * var(--ink-k)));
        border: 1px solid rgb(var(--c-blue-mid) / 0.12);
      }
      .sx-avail-withdrawn {
        background: rgb(var(--c-slate) / 0.1); color: rgb(var(--c-ink-slate));
        border: 1px solid rgb(var(--c-slate) / 0.25);
      }

      /* ── REORDER SECTION ── */
      .sx-reorder-card {
        background: rgba(37,99,235,0.05);
        border: 1px solid rgb(var(--c-blue-mid) / 0.15);
        border-radius: 12px; margin: 0 0 16px;
        overflow: hidden;
      }
      .sx-reorder-header {
        padding: 12px 16px 10px;
        border-bottom: 1px solid rgb(var(--c-blue-mid) / 0.1);
        font-family: var(--font-display); font-size: 10px; font-weight: 700;
        letter-spacing: 0.2em; text-transform: uppercase; color: var(--sky);
      }
      .sx-reorder-row {
        display: flex; align-items: center; gap: 10px;
        padding: 10px 16px;
        border-bottom: 1px solid rgb(var(--c-blue-mid) / 0.06);
      }
      .sx-reorder-row:last-child { border-bottom: none; }
      .sx-reorder-pos {
        flex-shrink: 0; width: 24px;
        font-family: var(--font-display); font-size: 12px; font-weight: 800;
        color: var(--sky); text-align: center;
      }
      .sx-reorder-name {
        flex: 1; font-family: var(--font-display); font-size: 13px; font-weight: 700;
        color: var(--text);
      }
      .sx-reorder-btns { display: flex; gap: 4px; }
      .sx-reorder-btn {
        width: 32px; height: 32px; border-radius: 8px;
        background: rgb(var(--c-blue-mid) / 0.08);
        border: 1px solid rgb(var(--c-blue-mid) / 0.15);
        color: var(--muted); cursor: pointer;
        display: flex; align-items: center; justify-content: center;
        font-size: 14px; transition: all 0.12s;
        padding: 0;
      }
      .sx-reorder-btn:hover:not(:disabled) {
        background: rgb(var(--c-blue-mid) / 0.18);
        border-color: rgb(var(--c-blue-bright) / 0.35);
        color: var(--text);
      }
      .sx-reorder-btn:disabled { opacity: 0.25; cursor: default; }

      /* ── STICKY FOOTER ── */
      .sx-footer {
        position: fixed; bottom: 0; left: 0; right: 0; z-index: 50;
        background: rgb(var(--c-bg) / 0.95);
        border-top: 1px solid var(--border);
        backdrop-filter: blur(12px);
        padding: 12px 16px;
        display: flex; align-items: center; gap: 10px;
      }
      .sx-footer-count {
        font-family: var(--font-display); font-size: 13px; font-weight: 700;
        color: var(--muted); white-space: nowrap; flex-shrink: 0;
      }
      .sx-footer-count strong { color: var(--sky); }
      .sx-footer-actions { display: flex; gap: 8px; flex: 1; justify-content: flex-end; }
      .sx-save-btn {
        padding: 10px 18px; border-radius: 8px;
        background: rgba(37,99,235,0.12);
        border: 1px solid rgb(var(--c-blue-mid) / 0.3);
        color: rgb(var(--c-ink-soft)); cursor: pointer;
        font-family: var(--font-display); font-size: 12px; font-weight: 700;
        transition: all 0.15s; min-height: 44px; white-space: nowrap;
      }
      .sx-save-btn:hover:not(:disabled) {
        background: rgba(37,99,235,0.2);
        border-color: rgb(var(--c-blue-bright) / 0.45);
      }
      .sx-save-btn:disabled { opacity: 0.5; cursor: not-allowed; }
      .sx-announce-btn {
        padding: 10px 18px; border-radius: 8px;
        background: linear-gradient(135deg, #2563eb 0%, #0ea5e9 100%);
        border: none; color: #fff; cursor: pointer;
        font-family: var(--font-display); font-size: 12px; font-weight: 700;
        box-shadow: 0 4px 14px rgba(37,99,235,0.3);
        transition: all 0.15s; min-height: 44px; white-space: nowrap;
      }
      .sx-announce-btn:hover:not(:disabled) { opacity: 0.9; transform: translateY(-1px); }
      .sx-announce-btn:disabled { opacity: 0.45; cursor: not-allowed; transform: none; }

      /* ── OVERRIDE MODAL ── */
      .sx-modal-overlay {
        position: fixed; inset: 0; z-index: 200;
        background: rgb(var(--c-scrim) / calc(0.88 * var(--scrim-k)));
        display: flex; align-items: flex-end; justify-content: center;
        padding: 0;
        backdrop-filter: blur(4px);
      }
      @media (min-width: 480px) {
        .sx-modal-overlay { align-items: center; padding: 20px; }
      }
      .sx-modal {
        background: var(--panel);
        border: 1px solid rgb(var(--c-gold) / 0.25);
        border-radius: 20px 20px 0 0;
        padding: 28px 24px 32px;
        width: 100%; max-width: 440px;
        position: relative;
      }
      @media (min-width: 480px) {
        .sx-modal { border-radius: 16px; }
      }
      .sx-modal::before {
        content: '';
        position: absolute; top: 0; left: 0; right: 0; height: 3px;
        background: linear-gradient(90deg, rgb(var(--c-gold)), transparent);
        border-radius: 20px 20px 0 0;
      }
      @media (min-width: 480px) { .sx-modal::before { border-radius: 16px 16px 0 0; } }
      .sx-modal-title {
        font-family: var(--font-display); font-size: 17px; font-weight: 800;
        color: var(--text); margin-bottom: 6px; letter-spacing: -0.01em;
      }
      .sx-modal-body { font-size: 13px; color: var(--muted); line-height: 1.6; margin-bottom: 18px; }
      .sx-modal-warning {
        display: flex; align-items: flex-start; gap: 8px;
        background: rgb(var(--c-gold) / 0.08);
        border: 1px solid rgb(var(--c-gold) / 0.2);
        border-radius: 8px; padding: 10px 12px;
        font-size: 12px; color: rgb(var(--c-amber)); line-height: 1.5; margin-bottom: 18px;
      }
      .sx-modal-field { margin-bottom: 16px; }
      .sx-modal-err { font-size: 12px; color: rgb(var(--c-red-bright)); margin-top: 5px; }
      .sx-modal-actions { display: flex; gap: 10px; }
      .sx-modal-cancel {
        flex: 1; padding: 12px; border-radius: 9px;
        border: 1px solid var(--border); background: rgb(var(--c-veil) / 0.02);
        color: var(--muted); cursor: pointer;
        font-family: var(--font-display); font-size: 13px; font-weight: 700;
        min-height: 48px; transition: all 0.15s;
      }
      .sx-modal-cancel:hover { border-color: rgb(var(--c-blue-mid) / 0.3); color: var(--text); }
      .sx-modal-override {
        flex: 1; padding: 12px; border-radius: 9px;
        background: rgb(var(--c-gold) / 0.15);
        border: 1px solid rgb(var(--c-gold) / 0.35);
        color: rgb(var(--c-amber)); cursor: pointer;
        font-family: var(--font-display); font-size: 13px; font-weight: 700;
        min-height: 48px; transition: all 0.15s;
      }
      .sx-modal-override:hover { background: rgb(var(--c-gold) / 0.25); }

      /* ── ERROR BANNER ── */
      .sx-error {
        background: rgb(var(--c-red) / 0.09); border: 1px solid rgb(var(--c-red) / 0.25);
        color: rgb(var(--c-red-soft)); padding: 11px 14px; border-radius: 8px;
        font-size: 13px; margin-bottom: 14px;
        display: flex; align-items: center; gap: 8px;
      }

      /* ── TOAST ── */
      .sx-toast {
        position: fixed; bottom: 80px; left: 50%; transform: translateX(-50%);
        z-index: 300;
        background: rgb(var(--c-green) / 0.15); border: 1px solid rgb(var(--c-green) / 0.3);
        color: rgb(var(--c-green-bright)); padding: 10px 20px; border-radius: 24px;
        font-family: var(--font-display); font-size: 12px; font-weight: 700;
        letter-spacing: 0.06em; white-space: nowrap;
        box-shadow: 0 4px 24px rgba(0,0,0,0.4);
        animation: sx-toast-in 0.2s ease;
      }
      @keyframes sx-toast-in {
        from { opacity: 0; transform: translateX(-50%) translateY(8px); }
        to   { opacity: 1; transform: translateX(-50%) translateY(0); }
      }

      @media (min-width: 768px) {
        .sx-player-row { padding: 10px 20px; }
        .sx-footer { padding: 14px 24px; }
        .sx-footer-count { font-size: 14px; }
      }
    `}</style>
  )
}
