/** Shared styles for the share / calendar controls (scoped by class prefix `shr-`). */
export default function ShareStyles() {
  return (
    <style>{`
      .shr-row { display: flex; flex-wrap: wrap; gap: 8px; align-items: center; }
      .shr-btn {
        display: inline-flex; align-items: center; justify-content: center; gap: 6px;
        min-height: 40px; padding: 8px 14px; border-radius: 8px; text-decoration: none;
        border: 1px solid rgb(var(--c-blue-mid) / 0.25); background: rgba(37,99,235,0.08);
        color: rgb(var(--c-ink-soft) / calc(0.85 * var(--ink-k))); font-family: var(--font-body, 'Outfit', sans-serif);
        font-size: 13px; font-weight: 600; cursor: pointer; white-space: nowrap; touch-action: manipulation;
      }
      .shr-btn:hover { border-color: rgb(var(--c-blue-bright) / 0.5); color: rgb(var(--c-ink-blue-2)); }
      .shr-btn:focus-visible, .shr-menu > summary:focus-visible { outline: 2px solid rgb(var(--c-sky)); outline-offset: 2px; }
      .shr-wa { border-color: rgb(var(--c-green) / 0.35); background: rgb(var(--c-green) / 0.1); color: rgb(var(--c-green-soft)); }
      .shr-wa:hover { border-color: rgb(var(--c-green) / 0.6); color: rgb(var(--c-green-pale)); }
      .shr-menu { margin-top: 10px; }
      .shr-menu > summary {
        list-style: none; display: inline-flex; align-items: center; gap: 6px; cursor: pointer; min-height: 40px;
        padding: 8px 14px; border-radius: 8px; border: 1px solid rgb(var(--c-blue-mid) / 0.25); background: rgba(37,99,235,0.08);
        color: rgb(var(--c-ink-soft) / calc(0.85 * var(--ink-k))); font-size: 13px; font-weight: 600; touch-action: manipulation;
      }
      .shr-menu > summary::-webkit-details-marker { display: none; }
      .shr-menu[open] > summary { border-color: rgb(var(--c-blue-bright) / 0.5); }
      .shr-menu .shr-panel { margin-top: 8px; display: grid; gap: 10px; }
      .shr-group-label { font-size: 10px; font-weight: 700; letter-spacing: 0.18em; text-transform: uppercase; color: rgb(var(--c-sky)); margin-bottom: 6px; }
      .shr-status { font-size: 12px; color: rgb(var(--c-green-soft)); min-height: 1em; }
      .shr-sub { margin-bottom: 24px; padding: 14px 16px; border: 1px solid rgb(var(--c-blue-mid) / 0.15); border-radius: 12px; background: rgb(var(--c-card) / 0.5); }
      .shr-sub p { margin: 0 0 10px; font-size: 13px; color: rgb(var(--c-ink-soft) / calc(0.6 * var(--ink-k))); }
      .shr-xi { margin: 0 0 20px; padding: 16px 18px; border: 1px solid rgb(var(--c-blue-mid) / 0.15); border-radius: 12px; background: rgb(var(--c-card) / 0.6); }
      .shr-xi h2 { font-family: 'Syne', sans-serif; font-size: 16px; margin: 0 0 10px; }
      .shr-xi ol { margin: 0 0 12px; padding-left: 22px; font-size: 14px; line-height: 1.7; color: rgb(var(--c-ink)); }
      .shr-xi p { margin: 0 0 8px; font-size: 13px; color: rgb(var(--c-ink-soft) / calc(0.65 * var(--ink-k))); }
    `}</style>
  )
}
