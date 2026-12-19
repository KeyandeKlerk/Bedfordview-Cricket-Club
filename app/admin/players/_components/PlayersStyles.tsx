export function PlayersStyles() {
  return (
    <style>{`
      .ap-page { padding-top: var(--nav-h); min-height: 100vh; padding-bottom: 80px; }

      .ap-hero {
        position: relative; overflow: hidden;
        padding: 36px 0 32px;
        border-bottom: 1px solid var(--border);
        background: linear-gradient(180deg, var(--deep) 0%, var(--black) 100%);
      }
      .ap-hero::before {
        content: '';
        position: absolute; inset: 0;
        background: radial-gradient(ellipse at 70% 50%, rgba(37,99,235,0.08) 0%, transparent 65%);
        pointer-events: none;
      }
      .ap-hero-inner {
        position: relative; z-index: 1;
        display: flex; align-items: flex-end;
        justify-content: space-between; gap: 16px; flex-wrap: wrap;
      }
      .ap-eyebrow {
        font-family: var(--font-display); font-size: 10px; font-weight: 700;
        letter-spacing: 0.25em; text-transform: uppercase;
        color: var(--sky); margin-bottom: 8px;
        display: flex; align-items: center; gap: 8px;
      }
      .ap-eyebrow::before { content: ''; display: inline-block; width: 18px; height: 1px; background: var(--sky); }
      .ap-title {
        font-family: var(--font-display);
        font-size: clamp(28px, 5vw, 44px); font-weight: 800;
        color: var(--text); letter-spacing: -0.02em; line-height: 1.05;
      }

      .ap-controls {
        display: flex; align-items: center; gap: 10px; flex-wrap: wrap;
        margin-bottom: 20px; padding-bottom: 16px; border-bottom: 1px solid var(--border);
      }
      .ap-search-wrap { position: relative; flex: 1; min-width: 180px; }
      .ap-search-icon { position: absolute; left: 12px; top: 50%; transform: translateY(-50%); font-size: 14px; color: var(--muted); pointer-events: none; }
      .ap-search {
        width: 100%; background: rgb(var(--c-surface) / 0.8);
        border: 1px solid rgb(var(--c-blue-mid) / 0.18); border-radius: 9px;
        color: var(--text); font-family: var(--font-body); font-size: 14px;
        padding: 10px 14px 10px 36px; outline: none;
        transition: border-color 0.15s, box-shadow 0.15s; min-height: 44px;
      }
      .ap-search:focus { border-color: rgb(var(--c-blue-bright) / 0.45); box-shadow: 0 0 0 3px rgba(37,99,235,0.1); }
      .ap-search::placeholder { color: rgb(var(--c-ink-soft) / calc(0.28 * var(--ink-k))); }

      .ap-toggle {
        display: inline-flex; align-items: center; gap: 7px;
        padding: 10px 14px; border-radius: 9px; border: 1px solid var(--border);
        background: rgb(var(--c-veil) / 0.02); color: var(--muted);
        font-family: var(--font-display); font-size: 11px; font-weight: 700;
        cursor: pointer; transition: all 0.15s; min-height: 44px; white-space: nowrap;
      }
      .ap-toggle:hover { border-color: rgb(var(--c-blue-mid) / 0.3); color: var(--text); }
      .ap-toggle.active { border-color: rgb(var(--c-blue-mid) / 0.45); background: rgba(37,99,235,0.12); color: rgb(var(--c-ink-soft)); }

      .ap-stats { display: flex; gap: 8px; flex-wrap: wrap; margin-bottom: 20px; }
      .ap-stat-pill {
        display: inline-flex; align-items: center; gap: 6px;
        padding: 6px 12px; border-radius: 7px;
        font-family: var(--font-display); font-size: 10px; font-weight: 700;
        letter-spacing: 0.08em;
        background: rgba(37,99,235,0.08); border: 1px solid rgb(var(--c-blue-mid) / 0.16); color: var(--muted);
      }
      .ap-stat-pill strong { font-size: 14px; font-weight: 800; color: rgb(var(--c-blue-bright)); font-family: var(--font-display); }

      .ap-player-row {
        display: flex; align-items: flex-start; gap: 12px;
        padding: 14px 0; border-bottom: 1px solid var(--border);
        transition: background 0.12s; flex-wrap: wrap;
      }
      .ap-player-row:last-child { border-bottom: none; }
      .ap-player-row.inactive { opacity: 0.5; }
      .ap-avatar {
        width: 40px; height: 40px; border-radius: 10px;
        background: linear-gradient(135deg, rgba(29,78,216,0.6) 0%, rgba(14,165,233,0.6) 100%);
        border: 1px solid rgb(var(--c-blue-mid) / 0.25);
        display: flex; align-items: center; justify-content: center;
        font-family: var(--font-display); font-size: 13px; font-weight: 800;
        color: rgb(var(--c-ink-soft)); flex-shrink: 0; margin-top: 2px;
      }
      .ap-player-info { flex: 1; min-width: 0; }
      .ap-player-name {
        font-family: var(--font-display); font-size: 14px; font-weight: 700;
        color: var(--text); letter-spacing: -0.01em; margin-bottom: 3px;
      }
      .ap-player-nick { color: var(--muted); font-weight: 400; }
      .ap-player-meta {
        font-size: 11px; color: var(--muted);
        display: flex; align-items: center; gap: 6px; flex-wrap: wrap;
      }
      .ap-player-meta-sep { width: 2px; height: 2px; border-radius: 50%; background: currentColor; opacity: 0.4; }

      /* Account section */
      .ap-account {
        margin-top: 8px; padding-top: 8px;
        border-top: 1px solid rgb(var(--c-blue-mid) / 0.08);
        display: flex; flex-wrap: wrap; align-items: center; gap: 8px;
      }
      .ap-account-email { font-size: 12px; color: var(--muted); }
      .ap-role-list { display: flex; flex-wrap: wrap; gap: 4px; align-items: center; }
      .ap-role-chip {
        display: inline-flex; align-items: center; gap: 2px;
        padding: 1px 7px 1px 9px; border-radius: 10px; font-size: 11px; font-weight: 600;
        line-height: 1.7; white-space: nowrap;
      }
      .ap-role-chip button {
        background: none; border: none; cursor: pointer; padding: 0 0 0 1px;
        color: inherit; font-size: 13px; line-height: 1; opacity: 0.5;
        display: flex; align-items: center;
      }
      .ap-role-chip button:hover { opacity: 1; }
      .ap-role-chip button:disabled { opacity: 0.25; cursor: not-allowed; }
      .ap-add-role { display: flex; gap: 5px; align-items: center; }
      .ap-role-select {
        padding: 3px 7px; background: var(--surface); border: 1px solid var(--border);
        border-radius: 4px; color: var(--text); font-size: 11px; min-height: 26px;
      }
      .ap-no-account { font-size: 11px; color: rgb(var(--c-ink-soft) / calc(0.25 * var(--ink-k))); margin-top: 6px; }

      .ap-player-actions {
        display: flex; align-items: center; gap: 6px; flex-shrink: 0;
      }
      @media (max-width: 480px) {
        .ap-player-row { align-items: flex-start; }
        .ap-player-actions { width: 100%; padding-left: 52px; }
        .ap-row-btn { flex: 1; justify-content: center; min-height: 40px; }
      }
      .ap-row-btn {
        display: inline-flex; align-items: center;
        padding: 8px 12px; border-radius: 7px; border: 1px solid var(--border);
        background: rgb(var(--c-veil) / 0.02); color: var(--muted);
        font-family: var(--font-display); font-size: 11px; font-weight: 700;
        cursor: pointer; transition: all 0.15s; min-height: 36px; white-space: nowrap;
      }
      .ap-row-btn:hover { border-color: rgb(var(--c-blue-mid) / 0.3); background: rgba(37,99,235,0.07); color: var(--text); }
      .ap-row-btn.danger { color: rgb(var(--c-red-soft) / 0.6); border-color: rgb(var(--c-red) / 0.14); }
      .ap-row-btn.danger:hover { background: rgb(var(--c-red) / 0.09); border-color: rgb(var(--c-red) / 0.3); color: rgb(var(--c-red-soft)); }

      .ap-empty {
        text-align: center; padding: 40px 20px;
        color: rgb(var(--c-ink-soft) / calc(0.35 * var(--ink-k))); font-size: 14px;
        border: 1px dashed rgb(var(--c-blue-mid) / 0.14); border-radius: 12px; line-height: 1.8;
      }

      /* Modals */
      .ap-modal-overlay {
        position: fixed; inset: 0; z-index: 900;
        background: rgb(var(--c-scrim) / calc(0.88 * var(--scrim-k)));
        display: flex; align-items: flex-end; justify-content: center;
        backdrop-filter: blur(4px);
      }
      @media (min-width: 600px) {
        .ap-modal-overlay { align-items: center; }
        .ap-modal { border-radius: 16px !important; max-width: 460px !important; }
      }
      .ap-modal {
        background: var(--panel); border: 1px solid rgb(var(--c-blue-mid) / 0.2);
        border-radius: 20px 20px 0 0; width: 100%; max-width: 100%; padding: 0;
        position: relative; max-height: 92vh; overflow-y: auto;
      }
      .ap-modal::before {
        content: ''; position: absolute; top: 0; left: 0; right: 0; height: 2px;
        background: linear-gradient(90deg, transparent, rgb(var(--c-blue-mid) / 0.45), transparent);
        border-radius: 20px 20px 0 0;
      }
      .ap-modal-handle { width: 36px; height: 4px; border-radius: 2px; background: rgb(var(--c-blue-mid) / 0.2); margin: 14px auto 0; }
      .ap-modal-head {
        padding: 20px 24px 16px; border-bottom: 1px solid var(--border);
        display: flex; align-items: center; justify-content: space-between;
      }
      .ap-modal-title { font-family: var(--font-display); font-size: 18px; font-weight: 800; color: var(--text); letter-spacing: -0.01em; }
      .ap-modal-close {
        width: 36px; height: 36px; border-radius: 8px; background: rgb(var(--c-veil) / 0.04);
        border: 1px solid var(--border); color: var(--muted); cursor: pointer;
        display: flex; align-items: center; justify-content: center; font-size: 16px; transition: all 0.15s;
      }
      .ap-modal-close:hover { background: rgb(var(--c-veil) / 0.08); color: var(--text); }
      .ap-modal-body { padding: 20px 24px 24px; }

      .ap-form-row { display: grid; grid-template-columns: 1fr 1fr; gap: 14px; margin-bottom: 14px; }
      .ap-field { margin-bottom: 14px; }
      .ap-label {
        display: block; font-family: var(--font-display); font-size: 10px; font-weight: 700;
        letter-spacing: 0.15em; text-transform: uppercase; color: rgb(var(--c-ink-soft) / calc(0.45 * var(--ink-k))); margin-bottom: 6px;
      }
      .ap-input, .ap-select {
        width: 100%; background: rgb(var(--c-surface) / 0.8); border: 1px solid rgb(var(--c-blue-mid) / 0.18);
        border-radius: 9px; color: var(--text); font-family: var(--font-body); font-size: 15px;
        padding: 12px 14px; outline: none; transition: border-color 0.15s, box-shadow 0.15s;
        min-height: 48px; -webkit-appearance: none;
      }
      .ap-select { background-image: url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='12' height='8' viewBox='0 0 12 8'%3E%3Cpath d='M1 1l5 5 5-5' stroke='%2360a5fa' stroke-width='1.5' fill='none' stroke-linecap='round'/%3E%3C/svg%3E"); background-repeat: no-repeat; background-position: right 14px center; padding-right: 36px; }
      .ap-input:focus, .ap-select:focus { border-color: rgb(var(--c-blue-bright) / 0.45); box-shadow: 0 0 0 3px rgba(37,99,235,0.1); }
      .ap-input::placeholder { color: rgb(var(--c-ink-soft) / calc(0.25 * var(--ink-k))); }
      .ap-select option { background: var(--surface); }

      .ap-form-error { background: rgb(var(--c-red) / 0.09); border: 1px solid rgb(var(--c-red) / 0.25); color: rgb(var(--c-red-soft)); border-radius: 8px; padding: 10px 14px; font-size: 13px; margin-bottom: 16px; }
      .ap-form-actions { display: flex; gap: 10px; padding-top: 4px; }
      .ap-btn-cancel {
        flex: 1; padding: 13px; border-radius: 10px; border: 1px solid var(--border);
        background: rgb(var(--c-veil) / 0.03); color: var(--muted); cursor: pointer;
        font-family: var(--font-display); font-size: 14px; font-weight: 700;
        transition: all 0.15s; min-height: 48px;
      }
      .ap-btn-cancel:hover { border-color: rgb(var(--c-blue-mid) / 0.3); color: var(--text); }
      .ap-btn-save {
        flex: 2; padding: 13px; border-radius: 10px;
        background: linear-gradient(135deg, #2563eb 0%, #0ea5e9 100%);
        border: none; color: #fff; cursor: pointer;
        font-family: var(--font-display); font-size: 14px; font-weight: 700;
        transition: opacity 0.15s; min-height: 48px;
        box-shadow: 0 4px 16px rgba(37,99,235,0.3);
      }
      .ap-btn-save:hover:not(:disabled) { opacity: 0.9; }
      .ap-btn-save:disabled { opacity: 0.5; cursor: not-allowed; }

      .ap-conf-overlay {
        position: fixed; inset: 0; z-index: 999;
        background: rgb(var(--c-scrim) / calc(0.88 * var(--scrim-k)));
        display: flex; align-items: center; justify-content: center;
        padding: 20px; backdrop-filter: blur(4px);
      }
      .ap-conf-modal {
        background: var(--panel); border-radius: 16px; padding: 28px 24px;
        max-width: 380px; width: 100%; position: relative;
      }
      .ap-conf-modal.warn { border: 1px solid rgb(var(--c-gold) / 0.28); }
      .ap-conf-modal.warn::before { content: ''; position: absolute; top: 0; left: 0; right: 0; height: 3px; background: linear-gradient(90deg, rgb(var(--c-gold)), transparent); border-radius: 16px 16px 0 0; }
      .ap-conf-modal.danger { border: 1px solid rgb(var(--c-red) / 0.28); }
      .ap-conf-modal.danger::before { content: ''; position: absolute; top: 0; left: 0; right: 0; height: 3px; background: linear-gradient(90deg, rgb(var(--c-red)), transparent); border-radius: 16px 16px 0 0; }
      .ap-conf-title { font-family: var(--font-display); font-size: 17px; font-weight: 800; color: var(--text); margin-bottom: 8px; }
      .ap-conf-body { font-size: 13px; color: var(--muted); line-height: 1.6; margin-bottom: 20px; }
      .ap-conf-error { font-size: 12px; color: rgb(var(--c-red-soft)); margin-bottom: 12px; }
      .ap-conf-actions { display: flex; gap: 10px; }
      .ap-conf-cancel {
        flex: 1; padding: 12px; border-radius: 9px; border: 1px solid var(--border);
        background: rgb(var(--c-veil) / 0.03); color: var(--muted); cursor: pointer;
        font-family: var(--font-display); font-size: 13px; font-weight: 700;
        transition: all 0.15s; min-height: 44px;
      }
      .ap-conf-cancel:hover { color: var(--text); border-color: rgb(var(--c-blue-mid) / 0.3); }
      .ap-conf-btn-warn {
        flex: 1; padding: 12px; border-radius: 9px;
        background: rgb(var(--c-gold) / 0.15); border: 1px solid rgb(var(--c-gold) / 0.35); color: rgb(var(--c-amber));
        cursor: pointer; font-family: var(--font-display); font-size: 13px; font-weight: 700;
        transition: all 0.15s; min-height: 44px;
      }
      .ap-conf-btn-warn:hover:not(:disabled) { background: rgb(var(--c-gold) / 0.25); border-color: rgb(var(--c-gold) / 0.55); }
      .ap-conf-btn-danger {
        flex: 1; padding: 12px; border-radius: 9px;
        background: rgb(var(--c-red) / 0.15); border: 1px solid rgb(var(--c-red) / 0.35); color: rgb(var(--c-red-soft));
        cursor: pointer; font-family: var(--font-display); font-size: 13px; font-weight: 700;
        transition: all 0.15s; min-height: 44px;
      }
      .ap-conf-btn-danger:hover:not(:disabled) { background: rgb(var(--c-red) / 0.25); border-color: rgb(var(--c-red) / 0.55); }
      .ap-conf-btn-warn:disabled, .ap-conf-btn-danger:disabled { opacity: 0.5; cursor: not-allowed; }

      .ap-role-err { font-size: 12px; color: rgb(var(--c-red-soft)); margin-top: 4px; }

      /* Pending claims */
      .ap-claims-banner {
        background: rgb(var(--c-gold) / 0.07); border: 1px solid rgb(var(--c-gold) / 0.25);
        border-radius: 10px; padding: 16px 20px; margin-bottom: 24px;
      }
      .ap-claims-title {
        font-family: var(--font-display); font-size: 12px; font-weight: 700;
        letter-spacing: 0.1em; text-transform: uppercase; color: rgb(var(--c-amber));
        margin-bottom: 12px; display: flex; align-items: center; gap: 8px;
      }
      .ap-claim-row {
        display: flex; align-items: center; gap: 12px; flex-wrap: wrap;
        padding: 10px 0; border-top: 1px solid rgb(var(--c-gold) / 0.12);
      }
      .ap-claim-row:first-of-type { border-top: none; padding-top: 0; }
      .ap-claim-player { font-weight: 600; font-size: 14px; color: var(--text); }
      .ap-claim-email  { font-size: 12px; color: var(--muted); }
      .ap-claim-date   { font-size: 11px; color: rgb(var(--c-ink-soft) / calc(0.35 * var(--ink-k))); margin-left: auto; white-space: nowrap; }
      .ap-claim-actions { display: flex; gap: 6px; }

      @media (max-width: 480px) { .ap-form-row { grid-template-columns: 1fr; } }
    `}</style>
  )
}
