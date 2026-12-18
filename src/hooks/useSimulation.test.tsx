// @vitest-environment jsdom
import { renderHook } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { Settings, SimulationResult } from '../domain/shared/types'
import { opaque } from '../test/mocks/opaque'
import { useSettings } from '../state/settingsStore'
import { simulateElection } from '../composition/web'
import { backtestReport, newVoterReferenceRates, useSimulation } from './useSimulation'

vi.mock('../composition/webValidation', () => ({
  historicalValidation: { backtest: { backtest: 1 }, newVoterRates: { rates: 1 } },
}))
vi.mock('../composition/web', () => ({ simulateElection: { execute: vi.fn() } }))
vi.mock('../state/settingsStore', () => ({ useSettings: vi.fn(), selectSettings: vi.fn() }))

describe('useSimulation', () => {
  const settings = opaque<Settings>('settings')
  const result = opaque<SimulationResult>('result')

  beforeEach(() => {
    vi.clearAllMocks()
    vi.mocked(useSettings).mockReturnValue(settings)
    vi.mocked(simulateElection.execute).mockReturnValue(result)
  })

  it('expose la validation historique calculée une fois', () => {
    expect(backtestReport).toEqual({ backtest: 1 })
    expect(newVoterReferenceRates).toEqual({ rates: 1 })
  })

  it('simule avec les réglages du magasin et mémorise le résultat tant qu\'ils sont identiques', () => {
    const { result: hook, rerender } = renderHook(() => useSimulation())

    expect(hook.current).toBe(result)
    expect(simulateElection.execute).toHaveBeenCalledTimes(1)
    expect(simulateElection.execute).toHaveBeenCalledWith({ settings })
    expect(vi.mocked(useSettings).mock.calls[0]).toHaveLength(1)

    rerender()

    expect(simulateElection.execute).toHaveBeenCalledTimes(1)
  })

  it('recalcule quand les réglages changent', () => {
    const { rerender } = renderHook(() => useSimulation())
    const next = opaque<Settings>('next')
    vi.mocked(useSettings).mockReturnValue(next)

    rerender()

    expect(simulateElection.execute).toHaveBeenCalledTimes(2)
    expect(simulateElection.execute).toHaveBeenLastCalledWith({ settings: next })
  })
})
