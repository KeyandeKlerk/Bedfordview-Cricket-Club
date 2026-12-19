export function ProductsStyles() {
  return (
    <style>{`
      .prod-hero {
        position: relative;
        padding: 36px 0 32px;
        border-bottom: 1px solid var(--border);
        background: linear-gradient(180deg, var(--deep) 0%, var(--black) 100%);
        overflow: hidden;
      }
      .prod-hero::before {
        content: '';
        position: absolute; inset: 0;
        background: radial-gradient(ellipse at 70% 50%, rgba(37,99,235,0.08) 0%, transparent 65%);
        pointer-events: none;
      }
      .prod-hero-inner {
        position: relative; z-index: 1;
        display: flex; align-items: flex-end; justify-content: space-between;
        gap: 16px; flex-wrap: wrap;
      }
      .prod-eyebrow {
        font-family: var(--font-display);
        font-size: 10px; font-weight: 700;
        letter-spacing: 0.25em; text-transform: uppercase;
        color: var(--accent-text); margin-bottom: 8px;
        display: flex; align-items: center; gap: 8px;
      }
      .prod-eyebrow::before {
        content: '';
        display: inline-block;
        width: 18px; height: 1px; background: var(--accent-text);
      }
      .prod-title {
        font-family: var(--font-display);
        font-size: clamp(28px, 5vw, 44px);
        font-weight: 800; line-height: 1.05;
        color: var(--text); letter-spacing: -0.02em;
      }
      .prod-section-head {
        display: flex; align-items: center; gap: 10px;
        margin: 28px 0 12px;
      }
      .prod-section-label {
        font-family: var(--font-display);
        font-size: 10px; font-weight: 700;
        letter-spacing: 0.2em; text-transform: uppercase;
        color: var(--muted); white-space: nowrap;
      }
      .prod-section-line { flex: 1; height: 1px; background: var(--border); }
      .prod-card {
        background: rgb(var(--c-veil) / 0.02);
        border: 1px solid var(--border);
        border-radius: 12px;
        padding: 16px 18px;
        margin-bottom: 8px;
        display: flex; align-items: center; gap: 14px;
        transition: border-color 0.18s;
      }
      .prod-card:hover { border-color: rgb(var(--c-blue-mid) / 0.3); }
      .prod-card.inactive { opacity: 0.55; }
      .prod-card-info { flex: 1; min-width: 0; }
      .prod-card-name {
        font-family: var(--font-display);
        font-size: 14px; font-weight: 700;
        color: var(--text); margin-bottom: 4px;
      }
      .prod-card-price {
        font-family: var(--font-display);
        font-size: 13px; font-weight: 600;
        color: rgb(var(--c-blue-bright));
      }
      .prod-card-meta {
        display: flex; align-items: center; gap: 8px;
        flex-wrap: wrap; margin-top: 6px;
      }
      .size-chip {
        padding: 2px 8px; border-radius: 4px;
        background: rgba(37,99,235,0.12);
        border: 1px solid rgb(var(--c-blue-mid) / 0.22);
        font-family: var(--font-display);
        font-size: 9px; font-weight: 700;
        letter-spacing: 0.08em; text-transform: uppercase;
        color: rgb(var(--c-blue-bright));
      }
      .prod-card-actions {
        display: flex; gap: 8px; flex-shrink: 0;
      }
      .prod-action-btn {
        display: inline-flex; align-items: center; gap: 4px;
        padding: 7px 12px; border-radius: 8px;
        border: 1px solid var(--border);
        background: rgb(var(--c-veil) / 0.02);
        color: var(--muted);
        font-family: var(--font-display);
        font-size: 11px; font-weight: 700;
        cursor: pointer; transition: all 0.15s;
        min-height: 36px;
        white-space: nowrap;
      }
      .prod-action-btn:hover {
        border-color: rgb(var(--c-blue-mid) / 0.3);
        background: rgba(37,99,235,0.08);
        color: var(--text);
      }
      .prod-action-btn.danger {
        color: rgb(var(--c-red-soft) / 0.7);
        border-color: rgb(var(--c-red) / 0.15);
      }
      .prod-action-btn.danger:hover {
        background: rgb(var(--c-red) / 0.1);
        border-color: rgb(var(--c-red) / 0.35);
        color: rgb(var(--c-red-soft));
      }
      .toggle-btn {
        width: 38px; height: 22px; border-radius: 11px;
        border: none; cursor: pointer;
        position: relative; flex-shrink: 0;
        transition: background 0.2s;
      }
      .toggle-btn .knob {
        position: absolute;
        top: 2px; width: 16px; height: 16px; border-radius: 50%;
        background: #fff;
        transition: left 0.2s;
        box-shadow: 0 1px 4px rgba(0,0,0,0.3);
      }
      .error-banner {
        background: rgb(var(--c-red) / 0.1);
        border: 1px solid rgb(var(--c-red) / 0.28);
        color: rgb(var(--c-red-soft));
        padding: 12px 16px; border-radius: 8px;
        font-size: 13px; margin-bottom: 16px;
        display: flex; align-items: center; gap: 8px;
      }
      @media (max-width: 640px) {
        .prod-card { flex-direction: column; align-items: flex-start; gap: 12px; }
        .prod-card-actions { width: 100%; }
        .prod-action-btn { flex: 1; justify-content: center; }
      }
    `}</style>
  )
}
