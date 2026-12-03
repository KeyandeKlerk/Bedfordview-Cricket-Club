'use client'
import { useProfileData } from './useProfileData'
import { useProfileCareer } from './useProfileCareer'
import { useProfileMetrics } from './useProfileMetrics'

export function usePlayerProfile() {
  const data = useProfileData()
  const career = useProfileCareer(data)
  const metrics = useProfileMetrics({ ...data, ...career })
  return { ...data, ...career, ...metrics }
}

export type ProfileState = ReturnType<typeof usePlayerProfile>
