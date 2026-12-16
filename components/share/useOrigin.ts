'use client'
import { useSyncExternalStore } from 'react'
import { siteOrigin } from '@/lib/site-url'

const subscribe = () => () => {}

/** The site's public origin in the browser ('' while server-rendering). */
export function useOrigin(): string {
  return useSyncExternalStore(subscribe, () => siteOrigin(window.location.origin), () => '')
}
