import type { SelectState } from '../_lib/useSelectXI'

export function ReorderSection({ s }: { s: SelectState }) {
  const { selectedPlayers, movePosition } = s
  return (
        <div style={{ marginBottom: 20 }}>
          <div className="sx-reorder-card">
            <div className="sx-reorder-header">Batting Order</div>
            {selectedPlayers.map((p, i) => (
              <div className="sx-reorder-row" key={p.id}>
                <div className="sx-reorder-pos">{p.position}</div>
                <div className="sx-reorder-name">{p.first_name} {p.last_name}</div>
                <div className="sx-reorder-btns">
                  <button
                    className="sx-reorder-btn"
                    onClick={() => movePosition(p.id, -1)}
                    disabled={i === 0}
                    aria-label="Move up"
                  >▲</button>
                  <button
                    className="sx-reorder-btn"
                    onClick={() => movePosition(p.id, 1)}
                    disabled={i === selectedPlayers.length - 1}
                    aria-label="Move down"
                  >▼</button>
                </div>
              </div>
            ))}
          </div>
        </div>
  )
}
