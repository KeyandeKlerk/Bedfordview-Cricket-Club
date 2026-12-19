'use client'
import { useSyncExternalStore, type ReactNode } from 'react'

interface Props {
  /** Status banners (lock, sync, offline, free hit, errors). Never above the pad column when sideways. */
  banners: ReactNode
  top: ReactNode
  match: ReactNode
  pad: ReactNode
  /**
   * The live scorecard, always open under the match panel on a tablet sideways (redesign §6.10). Rendered only while
   * TABLET_SIDEWAYS_QUERY matches; elsewhere the scorecard opens as a dialog from the pad.
   */
  scorecard?: ReactNode
}

/** Two columns: width ≥ 640px and ≥ 1.2 × height. The CSS below is built from these constants. */
export const TWO_COLUMN_QUERY = '(min-width: 640px) and (min-aspect-ratio: 6/5)'
/** A tablet sideways: two columns on a large screen. Only here is the scorecard always open beside the pad (§6.10). */
export const TABLET_SIDEWAYS_QUERY = `${TWO_COLUMN_QUERY} and (min-width: 900px) and (min-height: 600px)`

function subscribeTabletSideways(onChange: () => void): () => void {
  const mql = typeof window !== 'undefined' ? window.matchMedia?.(TABLET_SIDEWAYS_QUERY) : undefined
  if (!mql) return () => undefined
  mql.addEventListener('change', onChange)
  return () => mql.removeEventListener('change', onChange)
}
const isTabletSideways = () => typeof window !== 'undefined' && !!window.matchMedia?.(TABLET_SIDEWAYS_QUERY).matches

/** True while the screen is a tablet sideways (false on the server and where matchMedia is missing). */
export function useTabletSideways(): boolean {
  return useSyncExternalStore(subscribeTabletSideways, isTabletSideways, () => false)
}

/**
 * The scoring screen's frame, decided by CSS (rotating never unmounts the match panel, pad or pop-ups, so they
 * survive; only the tablet's tab strip and scorecard tab come and go with TABLET_SIDEWAYS_QUERY).
 * - Upright: one column of banners, top bar, match, pad. The pad is pinned to the bottom (thumb zone) at a size
 *   set by the viewport alone (46dvh, clamped), so banners or errors never move its keys. The match row absorbs
 *   all variation and scrolls inside itself when it must; banners cap at 35dvh and scroll too.
 * - Sideways (width ≥ 640px and ≥ 1.2 × height): banners, top bar and match on the left (scrolls if needed); the
 *   pad fills the right column and never scrolls. On a tablet (≥ 900×600) the left column also holds the live
 *   scorecard, always open, and the pad keeps phone size (≤ 420px wide), centred in its column.
 */
export default function ScoringLayout({ banners, top, match, pad, scorecard }: Props) {
  const tablet = useTabletSideways()
  return (
    <>
      <style>{`
        /* Everything on the scorer is position: fixed, so the document was 0px tall, and iOS 26 Safari (26.6.1, checked
           on an iPhone) then painted only the pad: the score bar and match panel were laid out but blank until a tab
           switch. A screen-tall document fixes it (tests/e2e/scorer/scorer-layout.spec.ts checks the height). */
        html { height: 100%; }
        body { min-height: 100%; }
        .scoring-layout {
          position: fixed; inset: 0; margin: 0 auto; max-width: 720px; overflow: hidden;
          display: flex; flex-direction: column;
        }
        /* A real flex column (no display: contents) that takes the space above the pad. */
        .scoring-layout .sl-left { position: relative; flex: 1 1 0; min-height: 0; display: flex; flex-direction: column; }
        .scoring-layout .sl-banners { flex: none; max-height: 35dvh; overflow-y: auto; }
        .scoring-layout .sl-top { flex: none; }
        /* Absorbs every change in height (banners, sync chip, errors): takes the slack, or scrolls inside itself. */
        .scoring-layout .sl-match { flex: 1 1 0; min-height: 0; overflow-y: auto; }
        .scoring-layout .sl-scorecard { display: none; }
        /* The pad's own box: fills the pad area (the tablet caps it at phone size). */
        .scoring-layout .sl-pad-box { flex: 1 1 0; min-height: 0; display: flex; flex-direction: column; }
        /* Pinned to the bottom. Its box depends on the viewport only, so the keys never move or resize mid-over
           (250px still leaves 44px keys at 320×568). */
        .scoring-layout .sl-pad {
          position: relative; box-sizing: border-box;
          flex: 0 0 clamp(250px, 46dvh, 460px);
          display: flex; flex-direction: column;
          padding: 8px 16px max(8px, env(safe-area-inset-bottom));
        }
        @media ${TWO_COLUMN_QUERY} {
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
          .scoring-layout .sl-match { flex: none; overflow: visible; }
          .scoring-layout .sl-pad { grid-area: pad; min-height: 0; padding: 12px 16px max(12px, env(safe-area-inset-bottom)); }
        }
        @media ${TABLET_SIDEWAYS_QUERY} {
          .scoring-layout { grid-template-columns: minmax(0, 1fr) minmax(360px, 480px); }
          .scoring-layout .sl-scorecard { display: block; flex: none; border-top: 1px solid var(--border); }
          /* The pad at phone size, centred: no giant stretched tiles (§6.10). */
          .scoring-layout .sl-pad { align-items: center; justify-content: center; }
          .scoring-layout .sl-pad > .sl-pad-box { flex: none; width: 100%; max-width: 420px; height: min(100%, 460px); }
        }
        @media ${TWO_COLUMN_QUERY} and (max-height: 500px) {
          .scoring-layout { grid-template-columns: minmax(0, 1fr) minmax(0, 1.2fr); }
          .scoring-layout .sl-pad { padding: 8px 12px max(8px, env(safe-area-inset-bottom)); }
        }
      `}</style>
      <div className="scoring-layout">
        <div className="sl-left">
          <div className="sl-banners">{banners}</div>
          <div className="sl-top">{top}</div>
          <div className="sl-match">{match}</div>
          {tablet && scorecard && (
            <section className="sl-scorecard" aria-label="Scorecard">{scorecard}</section>
          )}
        </div>
        <div className="sl-pad" data-testid="scoring-pad"><div className="sl-pad-box">{pad}</div></div>
      </div>
    </>
  )
}
