import { useId } from 'react'
import Link from 'next/link'
import { daysLeft } from '@/lib/membership'
import type { ShopState } from '../_lib/useShop'
import { useWords } from '@/components/layout/SessionProvider'
import Icon from '@/components/ui/Icon'

export function MembershipSection({ shop }: { shop: ShopState }) {
  const w = useWords()
  const uid = useId()
  const { userId, club, readOnly, roTitle, formatPrice, loading, activeMembershipForm, setActiveMembershipForm, memForm, setMemForm, memSubmitting, memSubmitError, setMemSubmitError, buyers, orderingForPlayerId, setOrderingForPlayerId, membership, renewable, membershipProducts, handleMembershipJoin } = shop
  return (
    <>
      {(loading || membershipProducts.length > 0) && (
        <section className="mem-section" id="membership" aria-label="Memberships">
          <div className="container">
            <p className="section-sub">A season membership of {club.name} includes all home matches and our events.</p>

            {membership?.status === 'active' && (
              <div className="note good">
                <Icon name="check" size={20} />
                <div>
                  <div className="note-title">
                    Your {membership.tier} membership is active
                  </div>
                  <div className="note-sub">
                    {membership.valid_until
                      ? `Valid until ${new Date(membership.valid_until).toLocaleDateString('en-ZA', { day: 'numeric', month: 'long', year: 'numeric' })}`
                      : 'Season membership active'}
                    {renewable && (
                      <span data-testid="renew-due">
                        {` · ends in ${daysLeft(membership.valid_until)} days. Renew now: the new year starts when this one ends.`}
                      </span>
                    )}
                  </div>
                </div>
              </div>
            )}

            {membership?.status === 'pending' && (
              <div className="note warn">
                <Icon name="clock" size={20} />
                <div>Payment pending. Your membership starts within one business day of the payment clearing.</div>
              </div>
            )}

            <div className="tier-grid">
              {loading ? (
                <>
                  <div className="tier-skeleton" />
                  <div className="tier-skeleton" />
                </>
              ) : membershipProducts.map(product => (
                <div key={product.id} className="tier-card">
                  <div className="tier-name">{product.name}</div>
                  <div className="tier-price">{formatPrice(product.price_cents)}</div>
                  <div className="tier-price-sub">per season</div>
                  {product.description && (() => {
                    // Plain text, one benefit per line (rendered as text nodes, never HTML).
                    const lines = product.description.split('\n').map(l => l.trim()).filter(Boolean)
                    return lines.length > 1
                      ? <ul className="tier-benefits">{lines.map((l, i) => <li key={i} className="tier-benefit">{l}</li>)}</ul>
                      : <div className="tier-desc">{lines[0]}</div>
                  })()}
                  {membership?.status === 'active' && !renewable ? (
                    <div className="tier-held">You have an active membership</div>
                  ) : activeMembershipForm === product.id ? (
                    <form className="mem-join-form" onSubmit={e => handleMembershipJoin(product, e)}>
                      <div className="form-section-label" style={{ margin: 0 }}>Your details</div>
                      {buyers.length > 0 ? (
                        <div>
                          <label htmlFor={`${uid}-1`}>Who is this for?</label>
                          <select id={`${uid}-1`} className="input" value={orderingForPlayerId ?? ''} onChange={e => setOrderingForPlayerId(e.target.value || null)}>
                            {buyers.map(d => (
                              <option key={d.id} value={d.id}>{d.name}</option>
                            ))}
                          </select>
                        </div>
                      ) : (
                        <div style={{ fontSize: 15, color: 'var(--muted)' }}>
                          A membership is held by a {w.person}. <Link href="/dashboard" style={{ color: 'var(--link)' }}>Create your {w.person} profile</Link> first.
                        </div>
                      )}
                      <div>
                        <label htmlFor={`${uid}-2`}>Full name</label>
                        <input id={`${uid}-2`} className="input" required value={memForm.customerName} onChange={e => setMemForm(p => ({ ...p, customerName: e.target.value }))} placeholder="Your full name" />
                      </div>
                      <div>
                        <label htmlFor={`${uid}-3`}>Email address</label>
                        <input id={`${uid}-3`} className="input" type="email" required value={memForm.customerEmail} onChange={e => setMemForm(p => ({ ...p, customerEmail: e.target.value }))} placeholder="your@email.com" />
                      </div>
                      {memSubmitError && <div className="error-msg" role="alert" style={{ margin: 0 }}>{memSubmitError}</div>}
                      <div className="form-actions">
                        <button type="button" className="btn btn-outline" onClick={() => setActiveMembershipForm(null)}>Cancel</button>
                        <button type="submit" className="btn btn-primary" disabled={memSubmitting || readOnly || buyers.length === 0} title={roTitle}>{memSubmitting ? 'Placing order…' : `Continue · ${formatPrice(product.price_cents)}`}</button>
                      </div>
                    </form>
                  ) : (
                    userId ? (
                      <button className="btn btn-primary" onClick={() => { setActiveMembershipForm(product.id); setMemSubmitError(null) }}>{renewable ? 'Renew' : 'Join'}</button>
                    ) : (
                      <Link className="btn btn-primary" href="/login?next=/club/membership">Sign in to join</Link>
                    )
                  )}
                </div>
              ))}
            </div>
          </div>
        </section>
      )}
    </>
  )
}
