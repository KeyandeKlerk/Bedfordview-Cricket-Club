'use client'
import { useState } from 'react'
import type { ExtrasType } from '@/lib/cricket/types'
import ExtraRunsModal, { type NoBallRunsType } from './ExtraRunsModal'

interface Props {
  onExtra: (type: ExtrasType, extrasRuns: number, batRuns: number, noballRunsType?: NoBallRunsType) => void
  disabled?: boolean
  /** 5+ (5, 6 all run, 7…): opens the runs picker. */
  onMore: () => void
}

export default function ExtrasRow({ onExtra, disabled, onMore }: Props) {
  const [open, setOpen] = useState<ExtrasType | null>(null)

  const btnBase: React.CSSProperties = {
    fontSize: 'clamp(11px, 1.85dvh, 15px)' as any,
    height: 'clamp(44px, 5.5dvh, 50px)' as any,
    padding: 0,
    minHeight: 44,
    justifyContent: 'center',
    whiteSpace: 'nowrap',
    borderRadius: 8,
    cursor: disabled ? 'not-allowed' : 'pointer',
    opacity: disabled ? 0.4 : 1,
    fontFamily: 'var(--font-display)',
    fontWeight: 700,
    border: '1px solid rgb(var(--c-slate) / 0.22)',
    background: 'transparent',
    color: 'var(--text)',
    display: 'flex',
    alignItems: 'center',
    touchAction: 'manipulation',
    WebkitTapHighlightColor: 'transparent',
  }

  return (
    <>
      {/* Extras and the rare 5+: 5 equal columns */}
      <div role="group" aria-label="Extras" style={{ display: 'grid', gridTemplateColumns: 'repeat(5, 1fr)', gap: 6, marginBottom: 8 }}>
        <button disabled={disabled} onClick={() => !disabled && setOpen('wide')} style={btnBase}>
          Wide
        </button>
        <button disabled={disabled} onClick={() => !disabled && setOpen('no_ball')} style={btnBase}>
          No ball
        </button>
        <button disabled={disabled} onClick={() => !disabled && setOpen('bye')} style={btnBase}>
          Bye
        </button>
        <button disabled={disabled} onClick={() => !disabled && setOpen('leg_bye')} style={btnBase}>
          Leg bye
        </button>
        <button disabled={disabled} onClick={() => !disabled && onMore()} style={btnBase}>
          5+
        </button>
      </div>

      {open && (
        <ExtraRunsModal
          extrasType={open}
          onConfirm={(extrasRuns, batRuns, noballRunsType) => {
            onExtra(open, extrasRuns, batRuns, noballRunsType)
          }}
          onClose={() => setOpen(null)}
        />
      )}
    </>
  )
}
