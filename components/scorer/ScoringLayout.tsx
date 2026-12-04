'use client'
import { useSyncExternalStore, type ReactNode } from 'react'

interface Props {
  /** Status banners (lock, sync, offline, free hit, errors). Never above the pad column when sideways. */
  banners: ReactNode
  top: ReactNode
  match: ReactNode
  pad: ReactNode
  /**
   * Offer Match | Scorecard tabs above the match panel. They render (with their tab/tabpanel roles) only while
   * TABLET_SIDEWAYS_QUERY matches; elsewhere there are no tabs (the scorecard opens as a dialog there) and the
   * match panel always shows.
   */
  scorecardTabs?: boolean
  /** The Scorecard tab's content (needed only while that tab is selected). */
  scorecardTab?: ReactNode
  tab?: LeftTab
  onTab?: (tab: LeftTab) => void
}

export type LeftTab = 'match' | 'scorecard'

/** Two columns: width ≥ 640px and ≥ 1.2 × height. The CSS below is built from these constants. */
export const TWO_COLUMN_QUERY = '(min-width: 640px) and (min-aspect-ratio: 6/5)'
/** A tablet sideways: two columns on a large screen. Only here does the scorecard live in a tab (spec goal 3). */
export const TABLET_SIDEWAYS_QUERY = `${TWO_COLUMN_QUERY} and (min-width: 900px) and (min-height: 600px)`

function subscribeTabletSideways(onChange: () => void): () => void {
  const mql = typeof window !== 'undefined' ? window.matchMedia?.(TABLET_SIDEWAYS_QUERY) : undefined
  if (!mql) return () => undefined
  mql.addEventListener('change', onChange)
  return () => mql.removeEventListener('change', onChange)
}
const isTabletSideways = () => typeof window !== 'undefined' && !!window.matchMedia?.(TABLET_SIDEWAYS_QUERY).matches

/** True while the screen is a tablet sideways (false on the server and where matchMedia is missing). */
function useTabletSideways(): boolean {
  return useSyncExternalStore(subscribeTabletSideways, isTabletSideways, () => false)
}

/**
 * The scoring screen's frame, decided by CSS (rotating never unmounts the match panel, pad or pop-ups, so they
 * survive; only the tablet's tab strip and scorecard tab come and go with TABLET_SIDEWAYS_QUERY).
 * - Upright: one column of banners, top bar, match, pad. The pad is pinned to the bottom (thumb zone) at a size
 *   set by the viewport alone (46dvh, clamped), so banners or errors never move its keys. The match row absorbs
 *   all variation and scrolls inside itself when it must; banners cap at 35dvh and scroll too.
 * - Sideways (width ≥ 640px and ≥ 1.2 × height): banners, top bar and match on the left (scrolls if needed); the
 *   pad fills the right column and never scrolls. On a tablet (≥ 900×600) Match | Scorecard tabs switch the left.
 */
export default function ScoringLayout({ banners, top, match, pad, scorecardTabs = false, scorecardTab, tab = 'match', onTab }: Props) {
  // The tabs only exist where they are shown: elsewhere a hidden tab would label the match panel as a tabpanel.
  const tabs = useTabletSideways() && scorecardTabs
  const showScorecard = tabs && tab === 'scorecard'
  return (
    <>
      <style>{`
        /* Everything on the scorer is position: fixed, which left the document 0px tall. iOS 26 Safari then painted
           only the parts it gives their own layer (the pad); the score bar and match panel were laid out but blank
           until a tab switch. A screen-tall document fixes that. */
        html { height: 100%; }
        body { min-height: 100%; }
        .scoring-layout {
          position: fixed; inset: 0; margin: 0 auto; max-width: 720px; overflow: hidden;
          display: flex; flex-direction: column;
        }
        /* Positioned, like the pad: iOS 26 Safari (26.6.1) lays out but does not paint non-positioned blocks inside
           this fixed layout (only the pad and the banner's positioned box showed; the score bar and match panel
           were blank until a tab switch). */
        .scoring-layout .sl-left { position: relative; flex: 1 1 0; min-height: 0; display: flex; flex-direction: column; }
        .scoring-layout .sl-banners { flex: none; max-height: 35dvh; overflow-y: auto; }
        .scoring-layout .sl-top { flex: none; }
        /* Absorbs every change in height (banners, sync chip, errors): takes the slack, or scrolls inside itself. */
        .scoring-layout .sl-match { flex: 1 1 0; min-height: 0; overflow-y: auto; }
        .scoring-layout .sl-tabs, .scoring-layout .sl-scorecard { display: none; }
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
          .scoring-layout .sl-tabs {
            display: flex; flex: none; gap: 4px; padding: 6px 16px 0; border-bottom: 1px solid var(--border);
          }
          .scoring-layout .sl-tab {
            flex: 1; min-height: 44px; background: none; border: none; border-bottom: 2px solid transparent;
            color: var(--muted); font-family: var(--font-display); font-weight: 700; font-size: 14px;
            letter-spacing: 0.04em; cursor: pointer; touch-action: manipulation;
          }
          .scoring-layout .sl-tab[aria-selected="true"] { color: var(--text); border-bottom-color: var(--blue-mid); }
          .scoring-layout.sl-show-scorecard .sl-match { display: none; }
          .scoring-layout.sl-show-scorecard .sl-scorecard { display: block; flex: none; }
        }
        @media ${TWO_COLUMN_QUERY} and (max-height: 500px) {
          .scoring-layout { grid-template-columns: minmax(0, 1fr) minmax(0, 1.2fr); }
          .scoring-layout .sl-pad { padding: 8px 12px max(8px, env(safe-area-inset-bottom)); }
        }
      `}</style>
      <div className={`scoring-layout${showScorecard ? ' sl-show-scorecard' : ''}`}>
        <div className="sl-left">
          <div className="sl-banners">{banners}</div>
          <div className="sl-top">{top}</div>
          {tabs && (
            <div
              className="sl-tabs" role="tablist" aria-label="Left panel"
              onKeyDown={e => {
                if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return
                const next: LeftTab = showScorecard ? 'match' : 'scorecard'
                onTab?.(next)
                document.getElementById(`sl-tab-${next}`)?.focus()
              }}
            >
              <button
                type="button" role="tab" id="sl-tab-match" className="sl-tab" aria-controls="sl-panel-match"
                aria-selected={!showScorecard} tabIndex={showScorecard ? -1 : 0} onClick={() => onTab?.('match')}
              >Match</button>
              <button
                type="button" role="tab" id="sl-tab-scorecard" className="sl-tab" aria-controls="sl-panel-scorecard"
                aria-selected={showScorecard} tabIndex={showScorecard ? 0 : -1} onClick={() => onTab?.('scorecard')}
              >Scorecard</button>
            </div>
          )}
          <div className="sl-match" {...(tabs ? { id: 'sl-panel-match', role: 'tabpanel', 'aria-labelledby': 'sl-tab-match' } : {})}>
            {match}
          </div>
          {showScorecard && (
            <div className="sl-scorecard" id="sl-panel-scorecard" role="tabpanel" aria-labelledby="sl-tab-scorecard">
              {scorecardTab}
            </div>
          )}
        </div>
        <div className="sl-pad" data-testid="scoring-pad">{pad}</div>
      </div>
    </>
  )
}
