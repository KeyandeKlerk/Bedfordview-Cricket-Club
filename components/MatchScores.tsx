/** The two scores of a match, as text: entered by hand with the result, or the totals of a scored one. */
export default function MatchScores({ ourName, theirName, ours, theirs }: {
  ourName: string
  theirName: string
  ours: string | null
  theirs: string | null
}) {
  if (!ours && !theirs) return null
  return (
    <dl data-testid="match-scores" style={{ display: 'grid', gap: 10, margin: '20px auto', maxWidth: 560 }}>
      {([[ourName, ours], [theirName, theirs]] as const).map(([name, score], i) => (
        <div key={i} className="card" style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 16, padding: '14px 18px' }}>
          <dt style={{ fontWeight: 700, minWidth: 0, overflowWrap: 'anywhere' }}>{name}</dt>
          <dd style={{ margin: 0, fontFamily: 'var(--font-display)', fontSize: 20, fontWeight: 800, whiteSpace: 'nowrap' }}>{score ?? '–'}</dd>
        </div>
      ))}
    </dl>
  )
}
