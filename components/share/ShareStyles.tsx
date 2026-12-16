/** Shared styles for the share / calendar controls (scoped by class prefix `shr-`). */
export default function ShareStyles() {
  return (
    <style>{`
      .shr-row { display: flex; flex-wrap: wrap; gap: 8px; align-items: center; }
      .shr-btn {
        display: inline-flex; align-items: center; justify-content: center; gap: 6px;
        min-height: 40px; padding: 8px 14px; border-radius: 8px; text-decoration: none;
        border: 1px solid rgba(59,130,246,0.25); background: rgba(37,99,235,0.08);
        color: rgba(147,197,253,0.85); font-family: var(--font-body, 'Outfit', sans-serif);
        font-size: 13px; font-weight: 600; cursor: pointer; white-space: nowrap; touch-action: manipulation;
      }
      .shr-btn:hover { border-color: rgba(96,165,250,0.5); color: #bfdbfe; }
      .shr-btn:focus-visible, .shr-menu > summary:focus-visible { outline: 2px solid #38bdf8; outline-offset: 2px; }
      .shr-wa { border-color: rgba(34,197,94,0.35); background: rgba(34,197,94,0.1); color: #86efac; }
      .shr-wa:hover { border-color: rgba(34,197,94,0.6); color: #bbf7d0; }
      .shr-menu { margin-top: 10px; }
      .shr-menu > summary {
        list-style: none; display: inline-flex; align-items: center; gap: 6px; cursor: pointer; min-height: 40px;
        padding: 8px 14px; border-radius: 8px; border: 1px solid rgba(59,130,246,0.25); background: rgba(37,99,235,0.08);
        color: rgba(147,197,253,0.85); font-size: 13px; font-weight: 600; touch-action: manipulation;
      }
      .shr-menu > summary::-webkit-details-marker { display: none; }
      .shr-menu[open] > summary { border-color: rgba(96,165,250,0.5); }
      .shr-menu .shr-panel { margin-top: 8px; display: grid; gap: 10px; }
      .shr-group-label { font-size: 10px; font-weight: 700; letter-spacing: 0.18em; text-transform: uppercase; color: #38bdf8; margin-bottom: 6px; }
      .shr-status { font-size: 12px; color: #86efac; min-height: 1em; }
      .shr-sub { margin-bottom: 24px; padding: 14px 16px; border: 1px solid rgba(59,130,246,0.15); border-radius: 12px; background: rgba(5,18,42,0.5); }
      .shr-sub p { margin: 0 0 10px; font-size: 13px; color: rgba(147,197,253,0.6); }
      .shr-xi { margin: 0 0 20px; padding: 16px 18px; border: 1px solid rgba(59,130,246,0.15); border-radius: 12px; background: rgba(5,18,42,0.6); }
      .shr-xi h2 { font-family: 'Syne', sans-serif; font-size: 16px; margin: 0 0 10px; }
      .shr-xi ol { margin: 0 0 12px; padding-left: 22px; font-size: 14px; line-height: 1.7; color: #e2eeff; }
      .shr-xi p { margin: 0 0 8px; font-size: 13px; color: rgba(147,197,253,0.65); }
    `}</style>
  )
}
