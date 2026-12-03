import type { SelectState } from '../_lib/useSelectXI'

export function StickyFooter({ s }: { s: SelectState }) {
  const { readOnly, roTitle, saving, announcing, selectedCount, xiSize, saveSelection, announceSelection } = s
  return (
    <div className="sx-footer">
      <div className="sx-footer-count">
        <strong>{selectedCount}</strong> / {xiSize} selected
      </div>
      <div className="sx-footer-actions">
        <button
          className="sx-save-btn"
          onClick={() => { void saveSelection() }}
          disabled={saving || selectedCount === 0 || readOnly}
          title={roTitle}
        >
          {saving ? 'Saving…' : 'Save'}
        </button>
        <button
          className="sx-announce-btn"
          onClick={announceSelection}
          disabled={selectedCount < xiSize || announcing || saving || readOnly}
          title={roTitle}
        >
          {announcing ? 'Announcing…' : 'Announce →'}
        </button>
      </div>
    </div>
  )
}
