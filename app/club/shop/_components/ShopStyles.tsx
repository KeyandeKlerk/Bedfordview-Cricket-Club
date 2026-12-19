/** Membership and shop pages (redesign §5.7). Theme tokens only. */
export function ShopStyles() {
  return (
    <style>{`
      .shop-page { padding-bottom: 96px; }
      .shop-page label { display: block; font: 600 14px var(--font-body), sans-serif; color: var(--text); text-transform: none; letter-spacing: 0; margin-bottom: 6px; }
      .shop-page .input, .checkout-sheet .input, .checkout-sheet .select {
        width: 100%; min-height: 48px; padding: 0 14px; border-radius: 8px; border: 1px solid var(--border-strong);
        background: var(--bg); color: var(--text); font: 16px var(--font-body), sans-serif;
      }
      .shop-page .input:focus-visible, .checkout-sheet .input:focus-visible, .checkout-sheet .select:focus-visible { outline: 2px solid var(--accent); outline-offset: 1px; }
      .checkout-sheet label { display: block; font: 600 14px var(--font-body), sans-serif; color: var(--text); text-transform: none; letter-spacing: 0; margin-bottom: 6px; }
      .section-title { font: 700 21px var(--font-display), sans-serif; color: var(--text); margin: 0 0 6px; }
      .section-sub { font-size: 15px; color: var(--muted); margin: 0 0 20px; max-width: 640px; }
      .error-msg { background: var(--bad-bg); color: var(--bad); padding: 12px 14px; border-radius: 8px; font-size: 15px; margin-bottom: 14px; }
      .note { display: flex; gap: 12px; align-items: flex-start; padding: 14px 16px; border-radius: 12px; margin-bottom: 20px; font-size: 15px; }
      .note.good { background: var(--good-bg); color: var(--text); }
      .note.warn { background: var(--warn-bg); color: var(--text); }
      .note-title { font-weight: 700; margin-bottom: 2px; }
      .note-sub { color: var(--muted); font-size: 14px; }

      /* Membership */
      .tier-grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(280px, 1fr)); gap: 16px; }
      .tier-card { display: flex; flex-direction: column; gap: 6px; padding: 24px; background: var(--surface); border: 1px solid var(--border); border-radius: 12px; }
      .tier-skeleton { height: 220px; background: var(--surface); border: 1px solid var(--border); border-radius: 12px; }
      .tier-name { font: 700 17px var(--font-display), sans-serif; color: var(--text); }
      .tier-price { font: 800 30px var(--font-display), sans-serif; color: var(--text); letter-spacing: -0.02em; }
      .tier-price-sub { font-size: 14px; color: var(--muted); margin-bottom: 8px; }
      .tier-desc { font-size: 15px; color: var(--muted); margin-bottom: 12px; }
      .tier-benefits { list-style: none; padding: 0; margin: 0 0 16px; display: flex; flex-direction: column; gap: 6px; }
      .tier-benefit { font-size: 15px; color: var(--text); padding-left: 22px; position: relative; }
      .tier-benefit::before { content: ''; position: absolute; left: 4px; top: 6px; width: 8px; height: 5px; border-left: 2px solid var(--good); border-bottom: 2px solid var(--good); transform: rotate(-45deg); }
      .tier-card > .btn, .tier-card > a.btn { margin-top: auto; width: 100%; justify-content: center; min-height: 48px; }
      .tier-held { margin-top: auto; padding: 12px 0 0; font-size: 15px; color: var(--good); text-align: center; }
      .mem-join-form { display: flex; flex-direction: column; gap: 12px; margin-top: 8px; padding-top: 16px; border-top: 1px solid var(--border); }
      .form-actions { display: flex; gap: 8px; }
      .form-actions > * { min-height: 48px; justify-content: center; }
      .form-actions > :first-child { flex: 1; }
      .form-actions > :last-child { flex: 2; }

      /* Kit */
      .shop-layout { display: grid; grid-template-columns: 1fr; gap: 24px; align-items: start; }
      .product-grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(240px, 1fr)); gap: 16px; }
      .product-card { display: flex; flex-direction: column; background: var(--surface); border: 1px solid var(--border); border-radius: 12px; overflow: hidden; }
      .product-image { aspect-ratio: 4 / 3; display: flex; align-items: center; justify-content: center; background: var(--accent-dim); color: var(--muted); overflow: hidden; }
      .product-body { display: flex; flex-direction: column; gap: 8px; padding: 16px; flex: 1; }
      .product-name { font: 700 17px var(--font-display), sans-serif; color: var(--text); }
      .product-price { font: 700 17px var(--font-body), sans-serif; color: var(--text); }
      .product-desc { font-size: 15px; color: var(--muted); }
      .size-pills { display: flex; flex-wrap: wrap; gap: 8px; }
      .size-pill { min-width: 44px; min-height: 44px; padding: 0 12px; border-radius: 8px; border: 1px solid var(--border-strong); background: none; color: var(--text); font: 600 15px var(--font-body), sans-serif; cursor: pointer; }
      .size-pill.selected { background: var(--accent); border-color: var(--accent); color: #fff; }
      .size-pill:focus-visible { outline: 2px solid var(--accent); outline-offset: 2px; }
      .size-hint { font-size: 14px; color: var(--muted); }
      .add-to-cart-btn { margin-top: auto; min-height: 48px; border-radius: 8px; border: 1px solid var(--border-strong); background: none; color: var(--text); font: 600 16px var(--font-body), sans-serif; cursor: pointer; }
      .add-to-cart-btn:hover:not(:disabled) { background: var(--accent-dim); }
      .add-to-cart-btn:disabled { opacity: 0.5; cursor: not-allowed; }

      /* Cart */
      .cart-panel { background: var(--surface); border: 1px solid var(--border); border-radius: 12px; position: sticky; top: calc(var(--nav-h) + 16px); }
      .cart-head { display: flex; align-items: center; justify-content: space-between; padding: 16px; border-bottom: 1px solid var(--border); }
      .cart-title { font: 700 17px var(--font-display), sans-serif; color: var(--text); }
      .cart-count-badge { min-width: 24px; height: 24px; padding: 0 8px; border-radius: 12px; background: var(--accent); color: #fff; font-size: 13px; font-weight: 700; display: inline-flex; align-items: center; justify-content: center; }
      .cart-body { padding: 8px 16px; }
      .cart-item { display: grid; grid-template-columns: 1fr auto auto; gap: 10px; align-items: center; padding: 10px 0; border-bottom: 1px solid var(--border); }
      .cart-item:last-child { border-bottom: none; }
      .cart-item-name { font-size: 15px; font-weight: 600; color: var(--text); }
      .cart-item-size { font-size: 13px; color: var(--muted); }
      .cart-item-price { font-size: 15px; font-weight: 600; color: var(--text); }
      .qty-control { display: inline-flex; align-items: center; gap: 4px; }
      .qty-btn { width: 36px; height: 36px; border-radius: 8px; border: 1px solid var(--border-strong); background: none; color: var(--text); font-size: 18px; cursor: pointer; }
      .qty-num { min-width: 20px; text-align: center; font-weight: 600; }
      .cart-total-row { display: flex; justify-content: space-between; padding: 12px 16px; border-top: 1px solid var(--border); font-weight: 700; }
      .cart-total-label { color: var(--muted); }
      .cart-total-value { color: var(--text); font-size: 17px; }
      .cart-cta { padding: 0 16px 16px; }
      .cart-cta .btn { width: 100%; justify-content: center; min-height: 48px; }
      .cart-note { font-size: 13px; color: var(--muted); text-align: center; margin: 10px 0 0; }
      .cart-empty { padding: 24px 16px; text-align: center; color: var(--muted); font-size: 15px; }
      .cart-panel-desktop { display: none; }
      .cart-mobile-bar { position: fixed; left: 0; right: 0; bottom: 0; z-index: 30; display: flex; align-items: center; gap: 12px; padding: 12px 16px calc(12px + env(safe-area-inset-bottom));
        background: var(--surface); border-top: 1px solid var(--border); }
      .cart-mobile-count { font-size: 13px; color: var(--muted); }
      .cart-mobile-total { font: 800 18px var(--font-display), sans-serif; color: var(--text); }

      /* Checkout */
      .checkout-overlay { position: fixed; inset: 0; z-index: 50; background: rgb(var(--c-scrim) / calc(0.7 * var(--scrim-k))); display: flex; align-items: flex-end; justify-content: center; }
      .checkout-sheet { background: var(--surface); border: 1px solid var(--border); border-radius: 16px 16px 0 0; width: 100%; max-width: 600px; max-height: 92vh; overflow-y: auto; padding: 24px 20px 32px; }
      .checkout-title { font: 800 22px var(--font-display), sans-serif; color: var(--text); margin-bottom: 16px; }
      .form-section-label { font: 700 16px var(--font-display), sans-serif; color: var(--text); margin: 20px 0 10px; }
      .form-row { display: grid; grid-template-columns: 1fr 1fr; gap: 12px; }
      .checkout-summary { background: var(--bg); border: 1px solid var(--border); border-radius: 12px; padding: 14px 16px; margin-bottom: 8px; }
      .checkout-summary-title { font-weight: 700; color: var(--text); margin-bottom: 8px; }
      .checkout-summary-item { display: flex; justify-content: space-between; gap: 12px; font-size: 15px; color: var(--muted); padding: 4px 0; }
      .checkout-summary-total { display: flex; justify-content: space-between; font-weight: 700; color: var(--text); padding-top: 8px; margin-top: 6px; border-top: 1px solid var(--border); }
      .checkout-actions { display: flex; gap: 10px; margin-top: 8px; }
      .checkout-actions > * { min-height: 48px; justify-content: center; }
      .checkout-actions > :first-child { flex: 1; }
      .checkout-actions > :last-child { flex: 2; }

      @media (max-width: 480px) { .form-row { grid-template-columns: 1fr; } }
      @media (min-width: 640px) { .checkout-overlay { align-items: center; } .checkout-sheet { border-radius: 16px; } }
      @media (min-width: 900px) {
        .shop-layout { grid-template-columns: 1fr 320px; }
        .cart-panel-desktop { display: block; }
        .cart-mobile-bar { display: none; }
        .shop-page { padding-bottom: 80px; }
      }
    `}</style>
  )
}
