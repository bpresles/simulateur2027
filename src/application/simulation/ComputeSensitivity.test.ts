import { beforeEach, describe, expect, it, vi } from 'vitest'
import { computeSensitivity } from '../../domain/simulation/sensitivity'
import type { SensitivityRow } from '../../domain/simulation/sensitivity'
import type { Settings } from '../../domain/shared/types'
import { mockSimulationDataProvider, simulationDataMock } from '../../test/mocks/dataProviders'
import { opaque } from '../../test/mocks/opaque'
import { ComputeSensitivity } from './ComputeSensitivity'

vi.mock('../../domain/simulation/sensitivity', () => ({ computeSensitivity: vi.fn() }))

describe('ComputeSensitivity', () => {
  beforeEach(() => vi.clearAllMocks())

  it('calcule la sensibilité avec les données du fournisseur et les réglages reçus', () => {
    const settings = opaque<Settings>('settings')
    const rows = [opaque<SensitivityRow>('row')]
    vi.mocked(computeSensitivity).mockReturnValue(rows)
    const data = mockSimulationDataProvider()

    expect(new ComputeSensitivity({ data }).execute({ settings })).toBe(rows)
    expect(data.simulationData).toHaveBeenCalledTimes(1)
    expect(computeSensitivity).toHaveBeenCalledTimes(1)
    expect(computeSensitivity).toHaveBeenCalledWith(simulationDataMock, settings)
  })
})
