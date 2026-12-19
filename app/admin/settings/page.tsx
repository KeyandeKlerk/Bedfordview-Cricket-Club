'use client'
import { parseBands, validateBands } from '@/lib/age-groups'
import { CHECK_TYPES, checkLabel } from '@/lib/safeguarding'
import { useEffect, useState, useId } from 'react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { refreshClubBranding } from './actions'
import EmailDelivery from '@/components/admin/EmailDelivery'
import ImageUploadField from './_components/ImageUploadField'
import { createBrowserDb } from '@/lib/supabase/browser'
import { useClubStatus, useModules, useWords } from '@/components/layout/SessionProvider'
import { READ_ONLY_HINT } from '@/lib/club-status'
import { toDbError } from '@/lib/db/errors'
import { getClubSettings, getEntitlements, hasFeature, updateClubSettings, type ClubSettings, type Entitlements } from '@/lib/db/club'
import { MODULES, moduleOn, operatorContactEmail, upgradeMailto } from '@/lib/modules'
import { SOCIAL_KEYS, SOCIAL_LABELS, socialLinksToForm, validateSocialLinks, type SocialKey } from '@/lib/club/social-links'

interface Form {
  name: string; short_name: string; client_type: string
  primary_colour: string; secondary_colour: string; bg_colour: string
  logo_url: string; favicon_url: string
  default_scoring_mode: string
  contact_email: string; address: string
  social: Record<SocialKey, string>
  bank_name: string; bank_account_name: string; bank_account_number: string; bank_branch_code: string
  require_admin_mfa: boolean
  require_membership_for_selection: boolean
  junior_display: string
  limit_coaches: boolean
  bands: { label: string; under: string }[]
  cutoff_month: number; cutoff_day: string
  require_safeguarding: boolean
  safeguarding_types: string[]
}

function toForm(s: ClubSettings): Form {
  return {
    name: s.name, short_name: s.short_name, client_type: s.client_type,
    primary_colour: s.primary_colour, secondary_colour: s.secondary_colour, bg_colour: '#050c1a',
    logo_url: s.logo_url ?? '', favicon_url: s.favicon_url ?? '',
    default_scoring_mode: s.default_scoring_mode,
    contact_email: s.contact_email ?? '', address: s.address ?? '',
    social: socialLinksToForm(s.social_links),
    bank_name: s.bank_name ?? '', bank_account_name: s.bank_account_name ?? '',
    bank_account_number: s.bank_account_number ?? '', bank_branch_code: s.bank_branch_code ?? '',
    require_admin_mfa: s.require_admin_mfa,
    require_membership_for_selection: s.require_membership_for_selection,
    junior_display: s.junior_display,
    limit_coaches: s.limit_coaches_to_teams,
    bands: parseBands(s.age_bands).map(b => ({ label: b.label, under: String(b.under) })),
    cutoff_month: s.age_cutoff_month, cutoff_day: String(s.age_cutoff_day),
    require_safeguarding: s.require_safeguarding_for_junior_coaching,
    safeguarding_types: s.safeguarding_required_types,
  }
}

const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December']

const JUNIOR_OPTIONS = [
  { value: 'full', label: 'Off: full names, everything shown' },
  { value: 'first_name_initial', label: 'Level 1: first name + initial, no team or league player lists' },
  { value: 'hidden', label: 'Level 2: “Junior player”, no profiles or statistics' },
]

export default function ClubSettingsPage() {
  const w = useWords()
  const uid = useId()
  const { readOnly } = useClubStatus()
  const membershipsOn = moduleOn(useModules(), 'memberships')
  const router = useRouter()
  const [form, setForm]       = useState<Form | null>(null)
  const [ent, setEnt]         = useState<Entitlements | null>(null)
  const [loading, setLoading] = useState(true)
  const [saving, setSaving]   = useState(false)
  const [uploading, setUploading] = useState(false)
  const [success, setSuccess] = useState(false)
  const [error, setError]     = useState<string | null>(null)

  useEffect(() => {
    const db = createBrowserDb()
    Promise.all([getClubSettings(db, { withBank: true }), getEntitlements(db).catch(() => null)])
      .then(([s, e]) => { setForm(toForm(s)); setEnt(e) })
      .catch(e => setError(toDbError(e).message))
      .finally(() => setLoading(false))
  }, [])

  const set = <K extends keyof Form>(k: K, v: Form[K]) => setForm(p => (p ? { ...p, [k]: v } : p))

  async function handleSave(e: React.FormEvent) {
    e.preventDefault()
    if (!form) return
    setError(null); setSuccess(false)
    const links = validateSocialLinks(form.social)
    if (!links.ok) { setError(links.error); return }
    const blank = (v: string) => v.trim() || null
    const bands = form.bands.map(b => ({ label: b.label.trim(), under: Number(b.under) }))
    const bandsError = validateBands(bands)
    if (bandsError) { setError(bandsError); return }
    if (!(Number(form.cutoff_day) >= 1 && Number(form.cutoff_day) <= 28)) { setError('The age cutoff day is 1 to 28.'); return }
    setSaving(true)
    try {
      const saved = await updateClubSettings(createBrowserDb(), {
        name: form.name.trim(), short_name: form.short_name.trim(), client_type: form.client_type,
        primary_colour: form.primary_colour, secondary_colour: form.secondary_colour,
        logo_url: blank(form.logo_url), favicon_url: blank(form.favicon_url),
        default_scoring_mode: form.default_scoring_mode,
        contact_email: blank(form.contact_email), address: blank(form.address),
        social_links: links.value,
        bank_name: blank(form.bank_name), bank_account_name: blank(form.bank_account_name),
        bank_account_number: blank(form.bank_account_number), bank_branch_code: blank(form.bank_branch_code),
        require_admin_mfa: form.require_admin_mfa,
        require_membership_for_selection: form.require_membership_for_selection,
        junior_display: form.junior_display,
        limit_coaches_to_teams: form.limit_coaches,
        age_bands: bands, age_cutoff_month: form.cutoff_month, age_cutoff_day: Number(form.cutoff_day),
        require_safeguarding_for_junior_coaching: form.require_safeguarding,
        safeguarding_required_types: form.safeguarding_types,
      })
      setForm({ ...toForm(saved), bg_colour: form.bg_colour })
      // Branding is cached across requests: drop it, then re-render so the nav and colours update now.
      await refreshClubBranding()
      router.refresh()
      setSuccess(true)
      setTimeout(() => setSuccess(false), 3000)
    } catch (err) { setError(toDbError(err).message) }
    setSaving(false)
  }

  const operatorEmail = operatorContactEmail()

  return (
    <>
      <style>{`
        .settings-grid { display: grid; grid-template-columns: 1fr; gap: 12px; }
        @media (min-width: 640px) { .settings-grid { grid-template-columns: 1fr 1fr; } }
        .settings-input {
          width: 100%; padding: 8px 12px;
          background: var(--surface); border: 1px solid var(--border);
          border-radius: 4px; color: var(--text); font-size: 14px; min-height: 44px;
          box-sizing: border-box;
        }
        .settings-input:focus { outline: none; border-color: var(--blue-mid); }
        .settings-section {
          background: var(--panel); border: 1px solid var(--border);
          border-radius: 4px; padding: 24px; margin-bottom: 24px;
        }
        .settings-section-title {
          font-family: var(--font-display); font-weight: 800;
          text-transform: uppercase; letter-spacing: 0.06em;
          font-size: 13px; color: var(--muted); margin-bottom: 16px;
        }
        .color-row { display: flex; align-items: center; gap: 10px; }
        .color-swatch {
          width: 44px; height: 44px; border-radius: 4px;
          border: 1px solid var(--border); flex-shrink: 0; cursor: pointer;
          padding: 0; overflow: hidden; background: transparent;
        }
        .color-swatch input[type="color"] {
          width: 100%; height: 100%; border: none; padding: 0;
          cursor: pointer; opacity: 0; position: absolute; inset: 0;
        }
        .color-swatch-wrap { position: relative; width: 44px; height: 44px; flex-shrink: 0; }
        .color-hex {
          width: 100%; padding: 8px 12px;
          background: var(--surface); border: 1px solid var(--border);
          border-radius: 4px; color: var(--text); font-size: 14px;
          font-family: monospace; min-height: 44px; box-sizing: border-box;
        }
        .color-hex:focus { outline: none; border-color: var(--blue-mid); }
        .color-label { font-size: 13px; color: var(--muted); min-width: 130px; }
        .color-field-row { display: grid; grid-template-columns: 1fr; gap: 10px; }
        @media (min-width: 640px) { .color-field-row { grid-template-columns: 1fr 1fr 1fr; } }
        .logo-preview {
          margin-top: 12px; width: 80px; height: 80px; border-radius: 4px;
          border: 1px solid var(--border); object-fit: contain;
          background: var(--surface); display: block;
        }
        .preview-panel {
          border-radius: 6px; overflow: hidden;
          border: 1px solid var(--border); margin-top: 16px;
        }
        .preview-header {
          display: flex; align-items: center; gap: 12px;
          padding: 12px 16px;
        }
        .preview-logo {
          width: 32px; height: 32px; border-radius: 4px;
          object-fit: contain; background: rgba(255,255,255,0.08);
          flex-shrink: 0;
        }
        .preview-logo-placeholder {
          width: 32px; height: 32px; border-radius: 4px;
          display: flex; align-items: center; justify-content: center;
          font-size: 13px; font-weight: 800; flex-shrink: 0;
        }
        .preview-nav-links { display: flex; gap: 16px; margin-left: auto; }
        .preview-nav-link { font-size: 12px; font-weight: 500; opacity: 0.85; }
        .preview-body { padding: 16px; }
        .preview-stat {
          display: inline-block; padding: 6px 14px; border-radius: 4px;
          font-size: 13px; font-weight: 700; margin-right: 8px; margin-bottom: 8px;
        }
        .success-banner {
          background: rgb(var(--c-green) / 0.12); border: 1px solid rgb(var(--c-green) / 0.4);
          color: rgb(var(--c-green-bright)); border-radius: 4px; padding: 10px 14px;
          font-size: 13px; margin-bottom: 16px;
        }
        .error-banner {
          background: rgb(var(--c-red) / 0.08); border: 1px solid var(--red);
          color: var(--red); border-radius: 4px; padding: 10px 14px;
          font-size: 13px; margin-bottom: 16px;
        }
        .field-label { font-size: 13px; color: var(--muted); margin-bottom: 6px; display: block; }
        .save-row { display: flex; align-items: center; gap: 16px; margin-top: 8px; }
      `}</style>

      <div style={{ paddingTop: 'var(--nav-h)', minHeight: '100vh', paddingBottom: 80 }}>
        <div className="page-hero">
          <div className="container">
            <div className="section-label">Admin</div>
            <h1>{w.Org} Settings</h1>
          </div>
        </div>

        <div className="container" style={{ paddingTop: 32, maxWidth: 760 }}>
          {loading || !form ? (
            <div style={{ color: error ? 'var(--red)' : 'var(--muted)' }}>{error ?? 'Loading…'}</div>
          ) : (
            <form onSubmit={handleSave}>
              {success && <div className="success-banner" role="status">Settings saved successfully.</div>}
              {error   && <div className="error-banner" role="alert">{error}</div>}

              <div className="settings-section">
                <div className="settings-section-title">{w.Org} Identity</div>
                <div className="settings-grid">
                  <div>
                    <label className="field-label" htmlFor="s-name">{w.Org} Name</label>
                    <input id="s-name" className="settings-input" placeholder="e.g. Riverside Cricket Club" value={form.name} maxLength={100} onChange={e => set('name', e.target.value)} />
                  </div>
                  <div>
                    <label className="field-label" htmlFor="s-short">Short Name / Abbreviation</label>
                    <input id="s-short" className="settings-input" placeholder="e.g. ABC CC" value={form.short_name} maxLength={10} onChange={e => set('short_name', e.target.value)} />
                  </div>
                  <div>
                    <label className="field-label" htmlFor="s-type">This site is for</label>
                    <select id="s-type" className="settings-input" value={form.client_type} onChange={e => set('client_type', e.target.value)}>
                      <option value="club">A club</option>
                      <option value="school">A school</option>
                    </select>
                    <div style={{ color: 'var(--muted)', fontSize: 12, marginTop: 6 }}>Changes the words only: a school reads “school” and “learner”.</div>
                  </div>
                </div>
              </div>

              <div className="settings-section">
                <div className="settings-section-title">Logo &amp; Favicon</div>
                <div className="settings-grid">
                  <ImageUploadField
                    label="Logo" value={form.logo_url} onChange={v => set('logo_url', v)}
                    accept="image/png,image/jpeg,image/webp,image/svg+xml" hint="PNG, JPG, WebP or SVG, up to 2 MB. Save to apply."
                    previewSize={80} disabled={readOnly} disabledTitle={READ_ONLY_HINT} onUploadingChange={setUploading}
                  />
                  <ImageUploadField
                    label="Favicon" value={form.favicon_url} onChange={v => set('favicon_url', v)}
                    accept="image/png,image/svg+xml" hint="Square PNG or SVG (e.g. 64×64). Save to apply."
                    previewSize={32} disabled={readOnly} disabledTitle={READ_ONLY_HINT} onUploadingChange={setUploading}
                  />
                </div>
              </div>

              <div className="settings-section">
                <div className="settings-section-title">Brand Colours</div>
                <div className="color-field-row" style={{ marginBottom: 8 }}>
                  <ColorField label="Primary (accent / buttons)" value={form.primary_colour} onChange={v => set('primary_colour', v)} />
                  <ColorField label="Secondary (brand accent)" value={form.secondary_colour} onChange={v => set('secondary_colour', v)} />
                </div>
                {/* Live preview */}
                <div className="preview-panel">
                  <div
                    className="preview-header"
                    style={{ background: form.bg_colour }}
                  >
                    {form.logo_url ? (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img src={form.logo_url} alt="logo" className="preview-logo" />
                    ) : (
                      <div
                        className="preview-logo-placeholder"
                        style={{ background: form.primary_colour, color: form.bg_colour }}
                      >
                        {form.short_name || 'CC'}
                      </div>
                    )}
                    <span style={{ fontWeight: 700, fontSize: 14, color: '#ffffff' }}>
                      {form.name || `${w.Org} Name`}
                    </span>
                    <div className="preview-nav-links">
                      {['Fixtures', 'Results', 'Squad'].map(l => (
                        <span key={l} className="preview-nav-link" style={{ color: form.secondary_colour }}>{l}</span>
                      ))}
                    </div>
                  </div>
                  <div
                    className="preview-body"
                    style={{ background: form.bg_colour }}
                  >
                    <div style={{ fontSize: 11, color: 'rgba(255,255,255,0.45)', marginBottom: 10, textTransform: 'uppercase', letterSpacing: '0.08em' }}>
                      Live preview
                    </div>
                    <span
                      className="preview-stat"
                      style={{ background: form.primary_colour, color: '#ffffff' }}
                    >
                      {form.short_name || w.Org} 142/6
                    </span>
                    <span
                      className="preview-stat"
                      style={{ background: 'transparent', border: `1px solid ${form.primary_colour}`, color: form.secondary_colour }}
                    >
                      22.0 overs
                    </span>
                    <div style={{ marginTop: 6, fontSize: 13, color: form.secondary_colour, fontWeight: 600 }}>
                      Target: 178 · Need 36 off 28
                    </div>
                  </div>
                </div>
              </div>


              <div className="settings-section">
                <div className="settings-section-title">Scoring Defaults</div>
                <div>
                  <label className="field-label" id="s-scoring-mode">Default Scoring Mode for New Matches</label>
                  <div role="group" aria-labelledby="s-scoring-mode" style={{ display: 'flex', gap: 10, marginTop: 6 }}>
                    {(['club', 'professional'] as const).map(mode => (
                      <button key={mode} type="button" aria-pressed={form.default_scoring_mode === mode} className={form.default_scoring_mode === mode ? 'btn btn-primary' : 'btn btn-ghost'}
                        onClick={() => set('default_scoring_mode', mode)} style={{ flex: 1, justifyContent: 'center' }}>
                        {mode === 'club' ? w.everydayScoring : 'Professional'}
                      </button>
                    ))}
                  </div>
                </div>
              </div>

              <div className="settings-section">
                <div className="settings-section-title">Contact</div>
                <div className="settings-grid">
                  <div>
                    <label className="field-label" htmlFor="s-email">Contact Email</label>
                    <input id="s-email" className="settings-input" type="email" placeholder="contact@yourclub.com" value={form.contact_email} onChange={e => set('contact_email', e.target.value)} />
                  </div>
                  <div>
                    <label className="field-label" htmlFor="s-address">Address</label>
                    <input id="s-address" className="settings-input" maxLength={300} placeholder="Street, suburb, city" value={form.address} onChange={e => set('address', e.target.value)} />
                  </div>
                </div>
              </div>

              <div className="settings-section">
                <div className="settings-section-title">Social Links</div>
                <div className="settings-grid">
                  {SOCIAL_KEYS.map(k => (
                    <div key={k}>
                      <label className="field-label" htmlFor={`s-social-${k}`}>{SOCIAL_LABELS[k]}</label>
                      <input id={`s-social-${k}`} className="settings-input" placeholder="https://…" value={form.social[k]}
                        onChange={e => set('social', { ...form.social, [k]: e.target.value })} />
                    </div>
                  ))}
                </div>
                <p style={{ fontSize: 12, color: 'var(--muted)', marginTop: 8 }}>Links must start with https://. Leave blank to hide.</p>
              </div>

              <div className="settings-section">
                <div className="settings-section-title">Bank Details (shown on EFT orders)</div>
                <div className="settings-grid">
                  <div><label className="field-label" htmlFor={`${uid}-1`}>Bank</label><input id={`${uid}-1`} className="settings-input" value={form.bank_name} onChange={e => set('bank_name', e.target.value)} /></div>
                  <div><label className="field-label" htmlFor={`${uid}-2`}>Account Name</label><input id={`${uid}-2`} className="settings-input" value={form.bank_account_name} onChange={e => set('bank_account_name', e.target.value)} /></div>
                  <div><label className="field-label" htmlFor={`${uid}-3`}>Account Number</label><input id={`${uid}-3`} className="settings-input" value={form.bank_account_number} onChange={e => set('bank_account_number', e.target.value)} /></div>
                  <div><label className="field-label" htmlFor={`${uid}-4`}>Branch Code</label><input id={`${uid}-4`} className="settings-input" value={form.bank_branch_code} onChange={e => set('bank_branch_code', e.target.value)} /></div>
                </div>
              </div>

              <div className="settings-section">
                <div className="settings-section-title">Policies</div>
                <div style={{ display: 'grid', gap: 14 }}>
                  <label style={{ display: 'flex', gap: 10, alignItems: 'center', fontSize: 14 }}>
                    <input type="checkbox" checked={form.require_admin_mfa} onChange={e => set('require_admin_mfa', e.target.checked)} />
                    Require two-factor authentication for admins and shop managers
                  </label>
                  <label style={{ display: 'flex', gap: 10, alignItems: 'center', fontSize: 14 }}>
                    <input type="checkbox" disabled={!membershipsOn} checked={form.require_membership_for_selection} onChange={e => set('require_membership_for_selection', e.target.checked)} />
                    Require an active membership for selection{membershipsOn ? '' : ' (no effect: memberships aren’t on your plan)'}
                  </label>
                  <div>
                    <label style={{ display: 'flex', gap: 10, alignItems: 'center', fontSize: 14 }}>
                      <input type="checkbox" checked={form.limit_coaches} onChange={e => set('limit_coaches', e.target.checked)} />
                      Coaches work with their own teams only
                    </label>
                    <p style={{ fontSize: 12, color: 'var(--muted)', margin: '6px 0 0' }}>
                      A coach can then make fixtures, pick sides and ask for availability for their teams only, and sees contact details,
                      dates of birth and medical notes of their own players only. Names stay visible. First choose each team’s coaches
                      under <Link href="/admin/teams">Teams</Link>: a coach without a team can do none of this.
                    </p>
                  </div>
                  <div>
                    <label className="field-label" htmlFor="s-junior">Protecting children on public pages</label>
                    <select id="s-junior" className="settings-input" value={form.junior_display} onChange={e => set('junior_display', e.target.value)}>
                      {JUNIOR_OPTIONS.map(o => <option key={o.value} value={o.value}>{o.label}</option>)}
                    </select>
                    <p style={{ fontSize: 12, color: 'var(--muted)', margin: '6px 0 0' }}>
                      Coaches and admins always see everything. Photos of a child need a guardian’s consent at every level.
                    </p>
                  </div>
                </div>
              </div>

              <div className="settings-section" data-testid="age-safeguarding-settings">
                <div className="settings-section-title">Age groups and safeguarding</div>
                <div style={{ display: 'grid', gap: 14 }}>
                  <fieldset style={{ border: 'none', padding: 0, margin: 0 }}>
                    <legend className="field-label">Age groups (younger than; players older than the last are Senior)</legend>
                    {form.bands.map((b, i) => (
                      <div key={i} style={{ display: 'flex', gap: 8, marginBottom: 6 }}>
                        <input aria-label={`Age group ${i + 1} name`} className="settings-input" style={{ maxWidth: 120 }} value={b.label} maxLength={12}
                          onChange={e => set('bands', form.bands.map((x, j) => j === i ? { ...x, label: e.target.value } : x))} />
                        <input aria-label={`Age group ${i + 1} younger than`} className="settings-input" style={{ maxWidth: 90 }} type="number" min={2} max={30} value={b.under}
                          onChange={e => set('bands', form.bands.map((x, j) => j === i ? { ...x, under: e.target.value } : x))} />
                        <button type="button" className="btn btn-ghost" aria-label={`Remove age group ${b.label}`} onClick={() => set('bands', form.bands.filter((_, j) => j !== i))}>Remove</button>
                      </div>
                    ))}
                    <button type="button" className="btn btn-ghost" onClick={() => set('bands', [...form.bands, { label: '', under: '' }])}>Add age group</button>
                  </fieldset>
                  <div style={{ display: 'flex', gap: 8, alignItems: 'end', flexWrap: 'wrap' }}>
                    <div>
                      <label className="field-label" htmlFor="s-cut-m">Age is taken on (the latest such date before the season starts)</label>
                      <select id="s-cut-m" className="settings-input" value={form.cutoff_month} onChange={e => set('cutoff_month', Number(e.target.value))}>
                        {MONTHS.map((m, i) => <option key={m} value={i + 1}>{m}</option>)}
                      </select>
                    </div>
                    <div>
                      <label className="field-label" htmlFor="s-cut-d">Day</label>
                      <input id="s-cut-d" className="settings-input" style={{ maxWidth: 80 }} type="number" min={1} max={28} value={form.cutoff_day} onChange={e => set('cutoff_day', e.target.value)} />
                    </div>
                  </div>
                  <label style={{ display: 'flex', gap: 10, alignItems: 'center', fontSize: 14 }}>
                    <input type="checkbox" checked={form.require_safeguarding} onChange={e => set('require_safeguarding', e.target.checked)} />
                    Warn coaches without up-to-date safeguarding checks when they pick junior teams or open junior availability
                  </label>
                  <fieldset style={{ border: 'none', padding: 0, margin: 0 }}>
                    <legend className="field-label">Checks every coach needs</legend>
                    {CHECK_TYPES.map(t => (
                      <label key={t} style={{ display: 'flex', gap: 10, alignItems: 'center', fontSize: 14, marginBottom: 4 }}>
                        <input type="checkbox" checked={form.safeguarding_types.includes(t)}
                          onChange={e => set('safeguarding_types', e.target.checked ? [...form.safeguarding_types, t] : form.safeguarding_types.filter(x => x !== t))} />
                        {checkLabel(t)}
                      </label>
                    ))}
                  </fieldset>
                </div>
              </div>

              {ent && (
                <div className="settings-section" data-testid="entitlements">
                  <div className="settings-section-title">Plan</div>
                  <p style={{ fontSize: 13, color: 'var(--muted)', marginBottom: 10 }}>
                    Plan <strong style={{ color: 'var(--text)' }}>{ent.plan}</strong> · status <strong style={{ color: 'var(--text)' }}>{ent.billing_status}</strong>. Managed by your provider
                    {operatorEmail ? <>: <a href={`mailto:${operatorEmail}`} style={{ color: 'var(--accent-text)' }}>{operatorEmail}</a></> : null}.
                  </p>
                  <ul style={{ listStyle: 'none', padding: 0, margin: 0, display: 'grid', gap: 6 }}>
                    {MODULES.map(({ key: f, label }) => {
                      const on = ent && hasFeature(ent, f)
                      const mailto = on ? null : upgradeMailto(f, form.name || `our ${w.org}`)
                      return (
                        <li key={f} data-feature={f} style={{ display: 'flex', alignItems: 'center', gap: 10, fontSize: 13 }}>
                          <span className={`badge ${on ? 'badge-lime' : 'badge-muted'}`}>{on ? 'On' : 'Off'}</span>
                          <span style={{ color: 'var(--text)' }}>{label}</span>
                          {mailto && <a href={mailto} style={{ color: 'var(--accent-text)', marginLeft: 'auto' }}>Ask to add</a>}
                        </li>
                      )
                    })}
                  </ul>
                </div>
              )}

              <div className="save-row">
                <button type="submit" className="btn btn-primary" disabled={saving || uploading || readOnly} title={readOnly ? READ_ONLY_HINT : undefined}>
                  {saving ? 'Saving…' : 'Save Settings'}
                </button>
                {success && <span style={{ fontSize: 13, color: 'rgb(var(--c-green-bright))' }}>Saved.</span>}
              </div>
            </form>
          )}
          {form && <EmailDelivery />}
        </div>
      </div>
    </>
  )
}

// ── Colour field: swatch picker + hex text input ───────────────────────────
function ColorField({
  label,
  value,
  onChange,
}: {
  label: string
  value: string
  onChange: (v: string) => void
}) {
  const [hex, setHex] = useState(value)
  const hexId = useId()

  // keep local hex in sync when parent changes (e.g. initial load)
  // eslint-disable-next-line react-hooks/set-state-in-effect -- initial load; state is set after the awaited fetch
  useEffect(() => { setHex(value) }, [value])

  function commitHex(raw: string) {
    const v = raw.startsWith('#') ? raw : `#${raw}`
    if (/^#[0-9a-fA-F]{6}$/.test(v)) onChange(v)
    setHex(v)
  }

  return (
    <div>
      <label className="field-label" htmlFor={hexId}>{label}</label>
      <div className="color-row">
        <div className="color-swatch-wrap">
          <div
            className="color-swatch"
            style={{ background: /^#[0-9a-fA-F]{6}$/.test(value) ? value : '#888' }}
          />
          <input
            type="color"
            aria-label={`${label} picker`}
            value={/^#[0-9a-fA-F]{6}$/.test(value) ? value : '#888888'}
            onChange={e => { setHex(e.target.value); onChange(e.target.value) }}
            style={{ position: 'absolute', inset: 0, opacity: 0, width: '100%', height: '100%', cursor: 'pointer', border: 'none', padding: 0 }}
          />
        </div>
        <input
          id={hexId}
          className="color-hex"
          value={hex}
          onChange={e => setHex(e.target.value)}
          onBlur={e => commitHex(e.target.value)}
          onKeyDown={e => { if (e.key === 'Enter') { e.preventDefault(); commitHex((e.target as HTMLInputElement).value) } }}
          maxLength={7}
          spellCheck={false}
        />
      </div>
    </div>
  )
}
