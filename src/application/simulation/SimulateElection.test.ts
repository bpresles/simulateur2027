import { beforeEach, describe, expect, it, vi } from 'vitest'
import { simulate } from '../../domain/simulation/simulate'
import type { Settings, SimulationResult } from '../../domain/shared/types'
import { mockSimulationDataProvider, simulationDataMock } from '../../test/mocks/dataProviders'
import { opaque } from '../../test/mocks/opaque'
import { SimulateElection } from './SimulateElection'

vi.mock('../../domain/simulation/simulate', () => ({ simulate: vi.fn() }))

describe('SimulateElection', () => {
  beforeEach(() => vi.clearAllMocks())

  it('simule avec les données du fournisseur et les réglages reçus', () => {
    const settings = opaque<Settings>('settings')
    const result = opaque<SimulationResult>('result')
    vi.mocked(simulate).mockReturnValue(result)
    const data = mockSimulationDataProvider()

    expect(new SimulateElection({ data }).execute({ settings })).toBe(result)
    expect(data.simulationData).toHaveBeenCalledTimes(1)
    expect(simulate).toHaveBeenCalledTimes(1)
    expect(simulate).toHaveBeenCalledWith(simulationDataMock, settings)
  })

  it('transmet les options de simulation lorsqu’elles sont fournies', () => {
    const settings = opaque<Settings>('settings')
    const options = { monteCarloIterations: 1 }
    const result = opaque<SimulationResult>('result')
    vi.mocked(simulate).mockReturnValue(result)
    const data = mockSimulationDataProvider()

    expect(new SimulateElection({ data }).execute({ settings, options })).toBe(result)
    expect(simulate).toHaveBeenCalledWith(simulationDataMock, settings, options)
  })
})
