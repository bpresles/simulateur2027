import { useMemo } from 'react'
import { useShallow } from 'zustand/react/shallow'
import { historicalValidation } from '../composition/webValidation'
import { simulateElection } from '../composition/web'
import { selectSettings, useSettings } from '../state/settingsStore'

/** Validation historique (2017, 2022 et agrégats 2024) : indépendante des réglages, calculée une seule fois. */
export const backtestReport = historicalValidation.backtest

/** Taux de référence des nouveaux votants et blancs/nuls (2022 & Insee). */
export const newVoterReferenceRates = historicalValidation.newVoterRates

export function useSimulation() {
  const settings = useSettings(useShallow(selectSettings))
  return useMemo(() => simulateElection.execute({ settings }), [settings])
}
