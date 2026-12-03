'use client'
import type { ReactNode } from 'react'

interface Props {
  /** Status banners (lock, sync, offline, free hit, errors). Never above the pad column when sideways. */
  banners: ReactNode
  top: ReactNode
  match: ReactNode
  pad: ReactNode
}

/**
 * The scoring screen's frame, decided by CSS only (rotating never unmounts anything, so open pop-ups survive).
 * - Upright: one column of banners, top bar, match, pad. The pad is pinned to the bottom (thumb zone) with up to
 *   46% of the height; the match row absorbs the slack. When banners need room the pad's keys shrink first (to
 *   44px), and only then does the match row scroll inside itself.
 * - Sideways (width ≥ 640px and ≥ 1.2 × height): banners, top bar and match on the left (scrolls if needed),
 *   the pad fills the right column and never scrolls.
 */
export default function ScoringLayout({ banners, top, match, pad }: Props) {
  return (
    <>
      <style>{`
        .scoring-layout {
          position: fixed; inset: 0; height: 100dvh; margin: 0 auto; max-width: 720px; overflow: hidden;
          display: flex; flex-direction: column;
        }
        .scoring-layout .sl-left { display: contents; }
        .scoring-layout .sl-banners { flex: none; max-height: 35dvh; overflow-y: auto; }
        .scoring-layout .sl-top { flex: none; }
        /* Takes the slack; scrolls inside itself only once the pad is down to its minimum. */
        .scoring-layout .sl-match { flex: 1 1 auto; flex-shrink: 0.001; min-height: 0; overflow-y: auto; }
        /* Pinned to the bottom. Shrinks first (keys towards 44px) when banners need room, never below its content. */
        .scoring-layout .sl-pad {
          position: relative; box-sizing: border-box;
          flex: 0 1000 clamp(250px, 46dvh, 460px); min-height: 216px;
          display: flex; flex-direction: column;
          padding: 8px 16px max(8px, env(safe-area-inset-bottom));
        }
        @media (min-width: 640px) and (min-aspect-ratio: 6/5) {
          .scoring-layout {
            max-width: none; display: grid;
            grid-template-columns: minmax(0, 1.1fr) minmax(0, 1fr);
            grid-template-rows: minmax(0, 1fr);
            grid-template-areas: "left pad";
          }
          .scoring-layout .sl-left {
            grid-area: left; display: flex; flex-direction: column; min-height: 0; overflow-y: auto;
            border-right: 1px solid var(--border);
          }
          .scoring-layout .sl-banners { max-height: none; overflow: visible; flex-shrink: 0; }
          .scoring-layout .sl-top, .scoring-layout .sl-match { flex-shrink: 0; }
          .scoring-layout .sl-match { overflow: visible; }
          .scoring-layout .sl-pad { grid-area: pad; min-height: 0; padding: 12px 16px max(12px, env(safe-area-inset-bottom)); }
        }
        @media (min-width: 640px) and (min-aspect-ratio: 6/5) and (max-height: 500px) {
          .scoring-layout { grid-template-columns: minmax(0, 1fr) minmax(0, 1.2fr); }
          .scoring-layout .sl-pad { padding: 8px 12px max(8px, env(safe-area-inset-bottom)); }
        }
      `}</style>
      <div className="scoring-layout">
        <div className="sl-left">
          <div className="sl-banners">{banners}</div>
          <div className="sl-top">{top}</div>
          <div className="sl-match">{match}</div>
        </div>
        <div className="sl-pad" data-testid="scoring-pad">{pad}</div>
      </div>
    </>
  )
}
