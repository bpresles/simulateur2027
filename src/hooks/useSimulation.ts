import { useMemo } from 'react'
import { useShallow } from 'zustand/react/shallow'
import { simulateElection } from '../composition/web'
import { selectSettings, useSettings } from '../state/settingsStore'

export function useSimulation() {
  const settings = useSettings(useShallow(selectSettings))
  return useMemo(() => simulateElection.execute({ settings }), [settings])
}
