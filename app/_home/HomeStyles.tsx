/** Styles of the home page and its sections. */
export default function HomeStyles() {
  return (
      <style>{`
        /* ── HERO ── */
        .hero {
          position: relative;
          min-height: 100vh;
          display: flex;
          align-items: center;
          overflow: hidden;
          padding: var(--nav-h) 0 0;
          background: linear-gradient(180deg, rgb(var(--c-bg-deep)) 0%, rgb(var(--c-bg)) 60%);
        }

        /* Radial glows */
        .hero-glow-1 {
          position: absolute;
          top: -100px; right: -100px;
          width: 700px; height: 700px;
          background: radial-gradient(circle, rgba(37,99,235,0.14) 0%, transparent 65%);
          pointer-events: none;
        }
        .hero-glow-2 {
          position: absolute;
          bottom: -80px; left: 5%;
          width: 500px; height: 500px;
          background: radial-gradient(circle, rgba(14,165,233,0.08) 0%, transparent 60%);
          pointer-events: none;
        }

        /* Animated ring decoration */
        .hero-ring {
          position: absolute;
          top: 50%; right: 8%;
          transform: translateY(-50%);
          width: 480px; height: 480px;
          border-radius: 50%;
          border: 1px solid rgb(var(--c-blue-mid) / 0.1);
          pointer-events: none;
        }
        .hero-ring::before {
          content: '';
          position: absolute;
          inset: 48px;
          border-radius: 50%;
          border: 1px solid rgb(var(--c-blue-mid) / 0.06);
        }
        .hero-ring::after {
          content: '';
          position: absolute;
          top: -4px; left: calc(50% - 4px);
          width: 8px; height: 8px; border-radius: 50%;
          background: rgb(var(--c-blue-mid));
          box-shadow: 0 0 20px 6px rgb(var(--c-blue-mid) / 0.5);
          animation: orbit 10s linear infinite;
          transform-origin: 4px 244px;
        }
        @keyframes orbit { to { transform: rotate(360deg); } }

        .hero-content {
          position: relative;
          z-index: 1;
          max-width: 1200px;
          margin: 0 auto;
          padding: 80px 24px 100px;
        }

        @media (max-width: 768px) {
          .hero-ring { display: none; }
          .hero-content { padding: 48px 20px 64px; }
          .hero-stat-num { font-size: 30px; }
          .hero-stat { padding-right: 28px; margin-right: 28px; }
          .hero-stats { margin-top: 52px; }
        }
        @media (max-width: 480px) {
          .hero-content { padding: 32px 20px 48px; }
          .hero-eyebrow { display: none; }
          .hero-title { margin-bottom: 20px; }
          .hero-sub { font-size: 15px; margin-bottom: 28px; }
          .hero-stats { margin-top: 32px; padding-top: 20px; gap: 0; flex-wrap: wrap; }
          .hero-stat { padding-right: 24px; margin-right: 24px; margin-bottom: 12px; }
          .hero-stat-num { font-size: 26px; }
          .hero-stat-label { font-size: 9px; }
          .preview-section { padding: 40px 0 52px; }
          .footer-inner { flex-direction: column; align-items: flex-start; gap: 16px; padding: 0 16px; }
          .footer-links { flex-wrap: wrap; margin-left: -8px; }
          .cta-section { padding: 48px 16px; }
          .cta-sub { font-size: 14px; }
          .hero-actions { gap: 10px; flex-direction: column; }
          .hero-actions .btn { width: 100%; justify-content: center; min-width: 0; }
          .match-row-body { padding: 12px 14px; }
          .match-vs { font-size: 13px; }
          .match-meta { font-size: 10px; white-space: normal; }
          .match-result { white-space: normal; font-size: 10px; }
        }

        .hero-eyebrow {
          display: flex;
          align-items: center;
          gap: 12px;
          margin-bottom: 28px;
        }
        .hero-eyebrow-line {
          width: 28px; height: 1px;
          background: linear-gradient(90deg, rgb(var(--c-sky)), transparent);
        }
        .hero-eyebrow-text {
          font-family: 'Outfit', sans-serif;
          font-size: 11px;
          font-weight: 600;
          letter-spacing: 0.25em;
          text-transform: uppercase;
          color: rgb(var(--c-sky));
        }

        .hero-title {
          font-family: 'Syne', sans-serif;
          font-size: clamp(16px, 8vw, 108px);
          font-weight: 800;
          line-height: 0.92;
          letter-spacing: -0.03em;
          margin-bottom: 32px;
          color: rgb(var(--c-ink-strong));
        }
        .hero-title .accent {
          background: linear-gradient(135deg, rgb(var(--c-blue-bright)) 0%, rgb(var(--c-sky)) 60%, rgb(var(--c-indigo-soft)) 100%);
          -webkit-background-clip: text;
          -webkit-text-fill-color: transparent;
          background-clip: text;
        }
        .hero-title .dim {
          color: rgb(var(--c-ink-soft) / calc(0.35 * var(--ink-k)));
        }

        .hero-sub {
          font-family: 'Outfit', sans-serif;
          font-size: 17px;
          color: rgb(var(--c-ink-soft) / calc(0.65 * var(--ink-k)));
          max-width: 500px;
          margin-bottom: 44px;
          line-height: 1.7;
          font-weight: 400;
        }

        .hero-actions { display: flex; gap: 12px; flex-wrap: wrap; }

        .hero-stats {
          display: flex;
          gap: 0;
          margin-top: 80px;
          padding-top: 36px;
          border-top: 1px solid rgb(var(--c-blue-mid) / 0.12);
          flex-wrap: wrap;
        }
        .hero-stat {
          padding-right: 48px;
          margin-right: 48px;
          border-right: 1px solid rgb(var(--c-blue-mid) / 0.12);
        }
        .hero-stat:last-child { border-right: none; padding-right: 0; margin-right: 0; }
        .hero-stat-num {
          font-family: 'Syne', sans-serif;
          font-size: 40px;
          font-weight: 800;
          color: rgb(var(--c-ink-soft));
          line-height: 1;
          margin-bottom: 6px;
        }
        .hero-stat-label {
          font-family: 'Outfit', sans-serif;
          font-size: 10px;
          font-weight: 600;
          letter-spacing: 0.2em;
          text-transform: uppercase;
          color: rgb(var(--c-ink-soft) / calc(0.4 * var(--ink-k)));
        }

        /* ── ABOUT SECTION ── */
        .about-section { border-bottom: 1px solid rgb(var(--c-blue-mid) / 0.1); }
        .about-lead {
          font-family: 'Outfit', sans-serif; font-size: 17px;
          color: rgb(var(--c-ink-soft) / calc(0.65 * var(--ink-k))); max-width: 620px;
          line-height: 1.75; margin-top: 20px;
        }
        .about-card { padding: 28px 24px; }
        .about-card-icon {
          width: 40px; height: 40px; border-radius: 10px;
          background: rgba(37,99,235,0.15); border: 1px solid rgb(var(--c-blue-mid) / 0.25);
          display: flex; align-items: center; justify-content: center;
          font-size: 18px; margin-bottom: 18px;
        }
        .about-card-label {
          font-family: 'Syne', sans-serif; font-size: 15px; font-weight: 800;
          color: rgb(var(--c-ink)); letter-spacing: -0.01em; margin-bottom: 8px;
        }
        .about-card-text {
          font-family: 'Outfit', sans-serif; font-size: 13px;
          color: rgb(var(--c-ink-soft) / calc(0.55 * var(--ink-k))); line-height: 1.6;
        }
        @media (max-width: 768px) {
          .about-lead { font-size: 15px; }
          .about-section { padding: 48px 0; }
        }

        /* ── MATCH PREVIEW SECTION ── */
        .preview-section {
          padding: 80px 0 90px;
        }
        .preview-grid {
          display: grid;
          grid-template-columns: 1fr 1fr;
          gap: 32px;
          align-items: start;
        }
        @media (max-width: 768px) { .preview-grid { grid-template-columns: 1fr; } }

        .preview-col-header {
          display: flex;
          align-items: center;
          justify-content: space-between;
          margin-bottom: 16px;
        }
        .preview-col-title {
          font-family: 'Syne', sans-serif;
          font-size: 20px;
          font-weight: 800;
          color: rgb(var(--c-ink));
          letter-spacing: -0.01em;
        }
        .preview-col-link {
          font-family: 'Outfit', sans-serif;
          font-size: 11px;
          font-weight: 700;
          letter-spacing: 0.15em;
          text-transform: uppercase;
          color: rgb(var(--c-blue-mid));
          text-decoration: none;
          display: flex; align-items: center; gap: 4px;
          transition: color 0.15s, gap 0.15s;
        }
        .preview-col-link:hover { color: rgb(var(--c-blue-bright)); gap: 8px; }

        .preview-card-list {
          background: rgb(var(--c-card) / 0.7);
          border: 1px solid rgb(var(--c-blue-mid) / 0.12);
          border-radius: 12px;
          overflow: hidden;
          position: relative;
        }
        .preview-card-list::before {
          content: '';
          position: absolute;
          top: 0; left: 0; right: 0;
          height: 1px;
          background: linear-gradient(90deg, transparent, rgb(var(--c-blue-mid) / 0.3), transparent);
        }

        .match-row {
          display: flex;
          align-items: center;
          padding: 0;
          border-bottom: 1px solid rgb(var(--c-blue-mid) / 0.08);
          text-decoration: none;
          transition: background 0.15s;
        }
        .match-row:last-child { border-bottom: none; }
        .match-row:hover { background: rgba(37,99,235,0.05); }
        .match-row-accent {
          width: 3px;
          align-self: stretch;
          background: linear-gradient(180deg, #2563eb, rgb(var(--c-sky)));
          flex-shrink: 0;
        }
        .match-row-body {
          flex: 1;
          padding: 16px 20px;
          display: flex;
          align-items: center;
          justify-content: space-between;
          gap: 12px;
        }
        .match-vs {
          font-family: 'Syne', sans-serif;
          font-size: 14px;
          font-weight: 700;
          color: rgb(var(--c-ink));
          margin-bottom: 4px;
          letter-spacing: -0.01em;
        }
        .match-meta {
          font-family: 'Outfit', sans-serif;
          font-size: 11px;
          color: rgb(var(--c-ink-soft) / calc(0.5 * var(--ink-k)));
        }
        .match-badge {
          padding: 3px 9px; border-radius: 5px;
          background: rgba(37,99,235,0.12);
          border: 1px solid rgb(var(--c-blue-mid) / 0.2);
          font-family: 'Outfit', sans-serif;
          font-size: 10px; font-weight: 700;
          letter-spacing: 0.1em; text-transform: uppercase;
          color: rgb(var(--c-blue-bright)); white-space: nowrap;
        }
        .match-result {
          font-family: 'Outfit', sans-serif;
          font-size: 11px; font-weight: 600;
          color: rgb(var(--c-sky)); white-space: nowrap;
          padding: 3px 9px; border-radius: 5px;
          background: rgb(var(--c-sky) / 0.08);
          border: 1px solid rgb(var(--c-sky) / 0.2);
        }

        .empty-state {
          padding: 40px 20px;
          text-align: center;
          color: rgb(var(--c-ink-soft) / calc(0.35 * var(--ink-k)));
          font-family: 'Outfit', sans-serif;
          font-size: 13px;
          line-height: 1.6;
        }

        /* ── CTA ── */
        .cta-section {
          position: relative;
          overflow: hidden;
          padding: 80px 24px;
          text-align: center;
          background: linear-gradient(135deg, rgb(var(--c-hero-2)) 0%, rgb(var(--c-hero-3)) 50%, rgb(var(--c-hero-4)) 100%);
          border-top: 1px solid rgb(var(--c-blue-mid) / 0.15);
          border-bottom: 1px solid rgb(var(--c-blue-mid) / 0.15);
        }
        .cta-section::before {
          content: '';
          position: absolute;
          top: 50%; left: 50%;
          transform: translate(-50%, -50%);
          width: 600px; height: 400px;
          background: radial-gradient(ellipse, rgba(37,99,235,0.15) 0%, transparent 65%);
          pointer-events: none;
        }
        .cta-inner { position: relative; z-index: 1; }
        .cta-eyebrow {
          font-family: 'Outfit', sans-serif;
          font-size: 10px; font-weight: 700;
          letter-spacing: 0.25em; text-transform: uppercase;
          color: rgb(var(--c-sky)); margin-bottom: 20px;
          display: flex; align-items: center; justify-content: center; gap: 10px;
        }
        .cta-eyebrow::before, .cta-eyebrow::after {
          content: '';
          display: inline-block;
          width: 24px; height: 1px;
          background: rgb(var(--c-sky));
        }
        .cta-title {
          font-family: 'Syne', sans-serif;
          font-size: clamp(32px, 5vw, 52px);
          font-weight: 800;
          color: rgb(var(--c-ink-strong));
          letter-spacing: -0.02em;
          margin-bottom: 16px;
        }
        .cta-sub {
          font-family: 'Outfit', sans-serif;
          font-size: 16px;
          color: rgb(var(--c-ink-soft) / calc(0.6 * var(--ink-k)));
          margin-bottom: 36px;
          font-weight: 400;
        }

        /* ── FOOTER ── */
        footer {
          background: rgb(var(--c-hero-5));
          border-top: 1px solid rgb(var(--c-blue-mid) / 0.1);
          padding: 40px 0;
        }
        .footer-inner {
          max-width: 1200px;
          margin: 0 auto;
          padding: 0 24px;
          display: flex;
          justify-content: space-between;
          align-items: center;
          gap: 20px;
          flex-wrap: wrap;
        }
        .footer-logo {
          font-family: 'Syne', sans-serif;
          font-size: 16px;
          font-weight: 800;
          color: rgb(var(--c-ink));
          letter-spacing: -0.01em;
          display: flex; align-items: center; gap: 8px;
        }
        .footer-logo-dot {
          width: 6px; height: 6px; border-radius: 50%;
          background: rgb(var(--c-blue-mid));
          box-shadow: 0 0 8px rgb(var(--c-blue-mid) / 0.6);
        }
        .footer-links {
          display: flex;
          gap: 4px;
          list-style: none;
        }
        .footer-links a {
          font-family: 'Outfit', sans-serif;
          font-size: 12px;
          font-weight: 600;
          letter-spacing: 0.05em;
          color: rgb(var(--c-ink-soft) / calc(0.45 * var(--ink-k)));
          text-decoration: none;
          padding: 6px 12px;
          border-radius: 6px;
          transition: color 0.15s, background 0.15s;
        }
        .footer-links a:hover { color: rgb(var(--c-ink-soft)); background: rgba(37,99,235,0.08); }
        .footer-copy {
          font-family: 'Outfit', sans-serif;
          font-size: 11px;
          color: rgb(var(--c-ink-soft) / calc(0.3 * var(--ink-k)));
          letter-spacing: 0.05em;
        }
      `}</style>
  )
}
