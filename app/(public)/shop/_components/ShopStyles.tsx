export function ShopStyles() {
  return (
    <style>{`
      .shop-page {
        padding-top: var(--nav-h);
        min-height: 100vh;
        padding-bottom: 90px;
      }
      .shop-hero {
        position: relative;
        padding: 56px 0 52px;
        border-bottom: 1px solid var(--border);
        background: linear-gradient(180deg, var(--deep) 0%, var(--black) 100%);
        overflow: hidden;
        text-align: center;
      }
      .shop-hero::before {
        content: '';
        position: absolute; inset: 0;
        background: radial-gradient(ellipse at 50% 60%, rgba(37,99,235,0.12) 0%, transparent 60%);
        pointer-events: none;
      }
      .shop-hero-eyebrow {
        font-family: var(--font-display);
        font-size: 10px; font-weight: 700;
        letter-spacing: 0.25em; text-transform: uppercase;
        color: var(--sky); margin-bottom: 12px;
      }
      .shop-hero-title {
        font-family: var(--font-display);
        font-size: clamp(32px, 6vw, 60px);
        font-weight: 800; line-height: 1.05;
        color: var(--text); letter-spacing: -0.02em;
        margin-bottom: 14px;
      }
      .shop-hero-sub {
        font-size: 15px; color: var(--muted); max-width: 480px; margin: 0 auto;
      }
      /* Membership section */
      .mem-section {
        padding: 40px 0 0;
        border-bottom: 1px solid rgb(var(--c-blue-mid) / 0.1);
        margin-bottom: 0;
      }
      .section-heading {
        font-family: var(--font-display);
        font-size: 11px; font-weight: 700;
        letter-spacing: 0.25em; text-transform: uppercase;
        color: var(--sky); margin-bottom: 6px;
      }
      .section-title {
        font-family: var(--font-display);
        font-size: clamp(22px, 4vw, 30px); font-weight: 800;
        color: var(--text); letter-spacing: -0.02em;
        margin-bottom: 8px;
      }
      .section-sub {
        font-size: 14px; color: var(--muted); margin-bottom: 28px;
      }
      .active-mem-banner {
        background: linear-gradient(135deg, rgb(var(--c-green) / 0.1) 0%, rgb(var(--c-emerald) / 0.06) 100%);
        border: 1px solid rgb(var(--c-green) / 0.3);
        border-radius: 12px;
        padding: 16px 20px;
        margin-bottom: 28px;
        display: flex; align-items: center; gap: 14px;
      }
      .tier-grid {
        display: grid;
        grid-template-columns: 1fr;
        gap: 20px;
        margin-bottom: 40px;
      }
      @media (min-width: 680px) {
        .tier-grid { grid-template-columns: repeat(auto-fill, minmax(280px, 1fr)); }
      }
      .tier-card {
        background: rgb(var(--c-card) / 0.7);
        border: 1px solid var(--border);
        border-radius: 18px; padding: 24px;
        display: flex; flex-direction: column;
        position: relative; overflow: hidden;
        transition: border-color 0.2s, transform 0.2s;
      }
      .tier-card::before {
        content: '';
        position: absolute; top: 0; left: 0; right: 0; height: 3px;
        background: linear-gradient(90deg, #2563eb, rgb(var(--c-sky)), transparent);
      }
      .tier-card:hover { border-color: rgb(var(--c-blue-bright) / 0.35); transform: translateY(-2px); }
      .tier-name {
        font-family: var(--font-display);
        font-size: 10px; font-weight: 700;
        letter-spacing: 0.2em; text-transform: uppercase;
        color: var(--sky); margin-bottom: 8px;
      }
      .tier-price {
        font-family: var(--font-display);
        font-size: clamp(28px, 4vw, 34px); font-weight: 800;
        color: var(--text); letter-spacing: -0.02em; margin-bottom: 2px;
      }
      .tier-price-sub { font-size: 12px; color: var(--muted); margin-bottom: 16px; }
      .tier-desc { font-size: 13px; color: var(--muted); margin-bottom: 16px; line-height: 1.6; }
      .tier-benefits { list-style: none; margin-bottom: 20px; flex: 1; }
      .tier-benefit {
        display: flex; align-items: flex-start; gap: 9px;
        font-size: 13px; color: var(--text);
        margin-bottom: 9px; line-height: 1.5;
      }
      .tier-benefit::before { content: '✓'; color: rgb(var(--c-green)); font-weight: 700; font-size: 11px; margin-top: 2px; flex-shrink: 0; }
      .mem-join-form {
        background: rgba(37,99,235,0.06);
        border: 1px solid rgb(var(--c-blue-mid) / 0.2);
        border-radius: 10px; padding: 16px; margin-top: 8px;
      }
      .kit-section { padding-top: 40px; }
      .shop-layout {
        display: grid;
        grid-template-columns: 1fr;
        gap: 28px;
        padding-top: 32px;
        align-items: start;
      }
      .product-grid {
        display: grid;
        grid-template-columns: repeat(auto-fill, minmax(260px, 1fr));
        gap: 20px;
      }
      .product-card {
        background: rgb(var(--c-card) / 0.7);
        border: 1px solid var(--border);
        border-radius: 16px;
        overflow: hidden;
        transition: border-color 0.2s, transform 0.2s;
        position: relative;
      }
      .product-card::before {
        content: '';
        position: absolute; top: 0; left: 0; right: 0; height: 1px;
        background: linear-gradient(90deg, transparent, rgb(var(--c-blue-mid) / 0.3), transparent);
      }
      .product-card:hover { border-color: rgb(var(--c-blue-bright) / 0.35); transform: translateY(-2px); }
      .product-image {
        height: 200px;
        background: linear-gradient(135deg, rgba(37,99,235,0.12) 0%, rgba(14,165,233,0.06) 100%);
        display: flex; align-items: center; justify-content: center;
        font-size: 56px;
        border-bottom: 1px solid var(--border);
      }
      .product-body { padding: 16px 18px 18px; }
      .product-name {
        font-family: var(--font-display);
        font-size: 15px; font-weight: 700;
        color: var(--text); margin-bottom: 4px;
        letter-spacing: -0.01em;
      }
      .product-price {
        font-family: var(--font-display);
        font-size: 18px; font-weight: 800;
        color: rgb(var(--c-blue-bright)); margin-bottom: 12px;
      }
      .product-desc {
        font-size: 13px; color: var(--muted);
        margin-bottom: 14px; line-height: 1.5;
      }
      .size-pills { display: flex; gap: 8px; flex-wrap: wrap; margin-bottom: 14px; }
      .size-pill {
        padding: 8px 16px; border-radius: 8px;
        border: 1px solid var(--border);
        background: rgb(var(--c-veil) / 0.02);
        color: var(--muted);
        font-family: var(--font-display);
        font-size: 13px; font-weight: 700;
        cursor: pointer; transition: all 0.15s;
        min-height: 44px; min-width: 44px;
        display: inline-flex; align-items: center; justify-content: center;
      }
      .size-pill:hover { border-color: rgb(var(--c-blue-mid) / 0.3); color: var(--text); }
      .size-pill.selected {
        border-color: rgb(var(--c-blue-bright) / 0.5);
        background: rgba(37,99,235,0.2);
        color: rgb(var(--c-ink-soft));
      }
      .add-to-cart-btn {
        width: 100%;
        padding: 11px;
        border-radius: 9px;
        border: none;
        background: linear-gradient(135deg, #2563eb 0%, #0ea5e9 100%);
        color: #fff;
        font-family: var(--font-display);
        font-size: 13px; font-weight: 700;
        cursor: pointer;
        transition: opacity 0.15s, transform 0.15s;
        min-height: 44px;
        box-shadow: 0 4px 14px rgba(37,99,235,0.25);
      }
      .add-to-cart-btn:hover:not(:disabled) { opacity: 0.9; transform: translateY(-1px); }
      .add-to-cart-btn:disabled { opacity: 0.45; cursor: not-allowed; transform: none; }
      .size-hint {
        font-size: 12px; color: rgb(var(--c-red-soft) / 0.7);
        margin-bottom: 8px;
      }
      /* Cart sidebar */
      .cart-panel {
        position: sticky; top: calc(var(--nav-h) + 16px);
        background: rgb(var(--c-card) / 0.85);
        border: 1px solid rgb(var(--c-blue-mid) / 0.18);
        border-radius: 16px;
        overflow: hidden;
      }
      .cart-panel::before {
        content: '';
        position: absolute; top: 0; left: 0; right: 0; height: 1px;
        background: linear-gradient(90deg, transparent, rgb(var(--c-blue-mid) / 0.35), transparent);
      }
      .cart-head {
        padding: 16px 20px;
        border-bottom: 1px solid rgb(var(--c-blue-mid) / 0.1);
        display: flex; align-items: center; justify-content: space-between;
      }
      .cart-title {
        font-family: var(--font-display);
        font-size: 12px; font-weight: 700;
        letter-spacing: 0.15em; text-transform: uppercase;
        color: var(--muted);
      }
      .cart-count-badge {
        padding: 2px 8px; border-radius: 10px;
        background: rgba(37,99,235,0.2);
        border: 1px solid rgb(var(--c-blue-mid) / 0.3);
        font-family: var(--font-display);
        font-size: 10px; font-weight: 700;
        color: rgb(var(--c-ink-soft));
      }
      .cart-body { padding: 14px 16px; }
      .cart-item {
        display: flex; align-items: center; gap: 10px;
        padding: 10px 0;
        border-bottom: 1px solid rgb(var(--c-blue-mid) / 0.08);
      }
      .cart-item:last-child { border-bottom: none; }
      .cart-item-info { flex: 1; min-width: 0; }
      .cart-item-name {
        font-family: var(--font-display);
        font-size: 12px; font-weight: 700;
        color: var(--text); margin-bottom: 2px;
      }
      .cart-item-size { font-size: 11px; color: var(--muted); }
      .cart-item-price {
        font-family: var(--font-display);
        font-size: 13px; font-weight: 700;
        color: rgb(var(--c-blue-bright)); flex-shrink: 0;
      }
      .qty-control {
        display: flex; align-items: center; gap: 6px; flex-shrink: 0;
      }
      .qty-btn {
        width: 36px; height: 36px; border-radius: 8px;
        border: 1px solid var(--border);
        background: rgb(var(--c-veil) / 0.03);
        color: var(--text);
        font-size: 16px; font-weight: 700;
        cursor: pointer;
        display: flex; align-items: center; justify-content: center;
        transition: border-color 0.15s;
        touch-action: manipulation;
      }
      .qty-btn:hover { border-color: rgb(var(--c-blue-mid) / 0.3); }
      .qty-num {
        font-family: var(--font-display);
        font-size: 13px; font-weight: 700;
        color: var(--text); min-width: 16px; text-align: center;
      }
      .cart-total-row {
        display: flex; justify-content: space-between; align-items: center;
        padding: 14px 16px;
        border-top: 1px solid rgb(var(--c-blue-mid) / 0.12);
      }
      .cart-total-label {
        font-family: var(--font-display);
        font-size: 11px; font-weight: 700;
        letter-spacing: 0.1em; text-transform: uppercase;
        color: var(--muted);
      }
      .cart-total-value {
        font-family: var(--font-display);
        font-size: 20px; font-weight: 800;
        color: rgb(var(--c-blue-bright));
      }
      .cart-cta { padding: 0 16px 16px; }
      .cart-empty {
        padding: 24px 16px; text-align: center;
        color: rgb(var(--c-ink-soft) / calc(0.35 * var(--ink-k))); font-size: 13px;
        line-height: 1.7;
      }
      /* Checkout panel */
      .checkout-overlay {
        position: fixed; inset: 0; z-index: 50;
        background: rgb(var(--c-scrim) / calc(0.9 * var(--scrim-k)));
        display: flex; align-items: flex-end; justify-content: center;
        padding: 0;
        backdrop-filter: blur(4px);
      }
      .checkout-sheet {
        background: var(--panel);
        border: 1px solid rgb(var(--c-blue-mid) / 0.25);
        border-radius: 20px 20px 0 0;
        width: 100%; max-width: 600px;
        max-height: 92vh;
        overflow-y: auto;
        padding: 28px 24px 40px;
        position: relative;
      }
      .checkout-sheet::before {
        content: '';
        display: block;
        width: 36px; height: 4px; border-radius: 2px;
        background: rgb(var(--c-blue-mid) / 0.3);
        margin: 0 auto 24px;
      }
      .checkout-title {
        font-family: var(--font-display);
        font-size: 20px; font-weight: 800;
        color: var(--text); margin-bottom: 20px;
        letter-spacing: -0.01em;
      }
      .form-section-label {
        font-family: var(--font-display);
        font-size: 10px; font-weight: 700;
        letter-spacing: 0.2em; text-transform: uppercase;
        color: var(--sky); margin: 20px 0 12px;
        display: flex; align-items: center; gap: 8px;
      }
      .form-section-label::before {
        content: '';
        display: inline-block;
        width: 14px; height: 1px; background: var(--sky);
      }
      .form-row {
        display: grid;
        grid-template-columns: 1fr 1fr;
        gap: 12px;
      }
      .checkout-summary {
        background: rgba(37,99,235,0.07);
        border: 1px solid rgb(var(--c-blue-mid) / 0.15);
        border-radius: 10px;
        padding: 14px 16px;
        margin-bottom: 20px;
      }
      .checkout-summary-title {
        font-family: var(--font-display);
        font-size: 10px; font-weight: 700;
        letter-spacing: 0.15em; text-transform: uppercase;
        color: var(--muted); margin-bottom: 10px;
      }
      .checkout-summary-item {
        display: flex; justify-content: space-between;
        font-size: 13px; margin-bottom: 6px;
        color: var(--text);
      }
      .checkout-summary-total {
        display: flex; justify-content: space-between;
        padding-top: 10px;
        border-top: 1px solid rgb(var(--c-blue-mid) / 0.12);
        margin-top: 8px;
        font-family: var(--font-display);
        font-size: 16px; font-weight: 800;
        color: rgb(var(--c-blue-bright));
      }
      .error-msg {
        background: rgb(var(--c-red) / 0.1);
        border: 1px solid rgb(var(--c-red) / 0.28);
        color: rgb(var(--c-red-soft));
        padding: 10px 14px; border-radius: 8px;
        font-size: 13px; margin: 16px 0;
      }
      /* Mobile cart bottom bar */
      .cart-mobile-bar {
        position: fixed; bottom: 0; left: 0; right: 0; z-index: 40;
        background: rgb(var(--c-bg-deep) / 0.97);
        border-top: 1px solid rgb(var(--c-blue-mid) / 0.2);
        padding: 12px 16px;
        display: flex;
        align-items: center; gap: 14px;
        backdrop-filter: blur(12px);
      }
      /* Mobile-first defaults */
      .cart-panel-desktop { display: none; }
      .product-grid { grid-template-columns: 1fr; }
      .form-row { grid-template-columns: 1fr; }
      .checkout-sheet { padding: 20px 16px 40px; }

      @media (min-width: 640px) {
        .product-grid { grid-template-columns: repeat(auto-fill, minmax(280px, 1fr)); }
      }
      @media (min-width: 900px) {
        .shop-layout { grid-template-columns: 1fr 340px; }
        .cart-panel-desktop { display: block; }
        .cart-mobile-bar { display: none; }
        .shop-page { padding-bottom: 48px; }
        .form-row { grid-template-columns: 1fr 1fr; }
        .checkout-sheet { padding: 28px 24px 40px; }
      }
    `}</style>
  )
}
