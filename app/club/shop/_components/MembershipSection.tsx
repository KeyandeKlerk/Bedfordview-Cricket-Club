import { useId } from 'react'
import Link from 'next/link'
import { daysLeft } from '@/lib/membership'
import type { ShopState } from '../_lib/useShop'
import { useWords } from '@/components/layout/SessionProvider'

export function MembershipSection({ shop }: { shop: ShopState }) {
  const w = useWords()
  const uid = useId()
  const { userId, club, readOnly, roTitle, formatPrice, loading, activeMembershipForm, setActiveMembershipForm, memForm, setMemForm, memSubmitting, memSubmitError, setMemSubmitError, buyers, orderingForPlayerId, setOrderingForPlayerId, membership, renewable, membershipProducts, handleMembershipJoin } = shop
  return (
    <>
      {(loading || membershipProducts.length > 0) && (
        <div className="mem-section" id="membership">
          <div className="container">
            <div className="section-heading">{club.name}</div>
            <div className="section-title">Membership</div>
            <p className="section-sub">Join {club.shortName} and be part of our cricket family. Season membership includes access to all home matches and our events.</p>

            {membership?.status === 'active' && (
              <div className="active-mem-banner">
                <span style={{ fontSize: 20 }}>✓</span>
                <div>
                  <div style={{ fontFamily: 'var(--font-display)', fontWeight: 700, color: 'rgb(var(--c-green-soft))', marginBottom: 2 }}>
                    Active Member — {membership.tier.charAt(0).toUpperCase() + membership.tier.slice(1)} Membership
                  </div>
                  <div style={{ fontSize: 13, color: 'var(--muted)' }}>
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
              <div style={{ background: 'rgb(var(--c-gold) / 0.08)', border: '1px solid rgb(var(--c-gold) / 0.28)', borderRadius: 12, padding: '14px 18px', marginBottom: 24, display: 'flex', alignItems: 'center', gap: 12 }}>
                <span style={{ fontSize: 20 }}>⏳</span>
                <div style={{ fontSize: 13, color: 'rgb(var(--c-amber))' }}>Payment pending — your membership will be activated within 1 business day of payment clearing.</div>
              </div>
            )}

            <div className="tier-grid">
              {loading ? (
                <>
                  <div style={{ background: 'rgb(var(--c-veil) / 0.02)', border: '1px solid var(--border)', borderRadius: 18, padding: 28, height: 220 }} />
                  <div style={{ background: 'rgb(var(--c-veil) / 0.02)', border: '1px solid var(--border)', borderRadius: 18, padding: 28, height: 220 }} />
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
                    <div style={{ padding: '10px 0', fontSize: 13, color: 'rgb(var(--c-green-soft))', textAlign: 'center' }}>You have an active membership</div>
                  ) : activeMembershipForm === product.id ? (
                    <form className="mem-join-form" onSubmit={e => handleMembershipJoin(product, e)}>
                      <div style={{ fontFamily: 'var(--font-display)', fontSize: 11, fontWeight: 700, letterSpacing: '0.1em', textTransform: 'uppercase', color: 'var(--muted)', marginBottom: 12 }}>Your Details</div>
                      {buyers.length > 0 ? (
                        <div style={{ marginBottom: 10 }}>
                          <label htmlFor={`${uid}-1`}>Who is this for?</label>
                          <select id={`${uid}-1`} className="input" value={orderingForPlayerId ?? ''} onChange={e => setOrderingForPlayerId(e.target.value || null)}>
                            {buyers.map(d => (
                              <option key={d.id} value={d.id}>{d.name}</option>
                            ))}
                          </select>
                        </div>
                      ) : (
                        <div style={{ fontSize: 13, color: 'var(--muted)', marginBottom: 10 }}>
                          A membership is held by a {w.person}. <Link href="/dashboard" style={{ color: 'var(--sky)' }}>Create your {w.person} profile</Link> first.
                        </div>
                      )}
                      <div style={{ marginBottom: 10 }}>
                        <label htmlFor={`${uid}-2`}>Full Name</label>
                        <input id={`${uid}-2`} className="input" required value={memForm.customerName} onChange={e => setMemForm(p => ({ ...p, customerName: e.target.value }))} placeholder="Your full name" />
                      </div>
                      <div style={{ marginBottom: 12 }}>
                        <label htmlFor={`${uid}-3`}>Email Address</label>
                        <input id={`${uid}-3`} className="input" type="email" required value={memForm.customerEmail} onChange={e => setMemForm(p => ({ ...p, customerEmail: e.target.value }))} placeholder="your@email.com" />
                      </div>
                      {memSubmitError && <div style={{ background: 'rgb(var(--c-red) / 0.1)', border: '1px solid rgb(var(--c-red) / 0.28)', color: 'rgb(var(--c-red-soft))', padding: '9px 12px', borderRadius: 7, fontSize: 13, marginBottom: 10 }}>{memSubmitError}</div>}
                      <div style={{ display: 'flex', gap: 8 }}>
                        <button type="button" onClick={() => setActiveMembershipForm(null)} style={{ flex: 1, padding: 11, borderRadius: 8, border: '1px solid var(--border)', background: 'rgb(var(--c-veil) / 0.02)', color: 'var(--muted)', cursor: 'pointer', fontFamily: 'var(--font-display)', fontSize: 13, fontWeight: 700, minHeight: 44 }}>Cancel</button>
                        <button type="submit" className="btn btn-primary" disabled={memSubmitting || readOnly || buyers.length === 0} title={roTitle} style={{ flex: 2, justifyContent: 'center', fontSize: 13 }}>{memSubmitting ? 'Processing...' : `Proceed — ${formatPrice(product.price_cents)}`}</button>
                      </div>
                    </form>
                  ) : (
                    userId ? (
                      <button className="btn btn-primary" onClick={() => { setActiveMembershipForm(product.id); setMemSubmitError(null) }} style={{ width: '100%', justifyContent: 'center' }}>{renewable ? 'Renew →' : 'Join Now →'}</button>
                    ) : (
                      <Link className="btn btn-primary" href="/login?next=/shop" style={{ width: '100%', justifyContent: 'center' }}>Sign in to join →</Link>
                    )
                  )}
                </div>
              ))}
            </div>
          </div>
        </div>
      )}
    </>
  )
}
