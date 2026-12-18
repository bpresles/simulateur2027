import { beforeEach, describe, expect, it, vi } from 'vitest'
import { computeSigmaCalibration } from '../../domain/validation/sigmaCalibrationRun'
import type { SigmaCalibrationRun, SigmaCalibrationRunOptions } from '../../domain/validation/sigmaCalibrationRun'
import type { SigmaCalibration } from '../../domain/validation/sigmaCalibration'
import { mockSimulationDataProvider, simulationDataMock } from '../../test/mocks/dataProviders'
import { opaque } from '../../test/mocks/opaque'
import { CalibrateSigma } from './CalibrateSigma'

vi.mock('../../domain/validation/sigmaCalibrationRun', () => ({ computeSigmaCalibration: vi.fn() }))

describe('CalibrateSigma', () => {
  beforeEach(() => vi.clearAllMocks())

  it('calcule le calibrage, l\'écrit et renvoie le résultat', async () => {
    const calibration = opaque<SigmaCalibration>('calibration')
    const run = opaque<SigmaCalibrationRunOptions>('runOptions')
    const result = { calibration } as SigmaCalibrationRun
    vi.mocked(computeSigmaCalibration).mockReturnValue(result)
    const data = mockSimulationDataProvider()
    const writer = { write: vi.fn().mockResolvedValue(undefined) }

    await expect(new CalibrateSigma({ data, writer }).execute(run)).resolves.toBe(result)
    expect(computeSigmaCalibration).toHaveBeenCalledTimes(1)
    expect(computeSigmaCalibration).toHaveBeenCalledWith(simulationDataMock, run)
    expect(writer.write).toHaveBeenCalledTimes(1)
    expect(writer.write).toHaveBeenCalledWith(calibration)
  })

  it('propage l\'échec d\'écriture', async () => {
    vi.mocked(computeSigmaCalibration).mockReturnValue({ calibration: opaque('c') } as SigmaCalibrationRun)
    const writer = { write: vi.fn().mockRejectedValue(new Error('disque plein')) }
    const useCase = new CalibrateSigma({ data: mockSimulationDataProvider(), writer })

    await expect(useCase.execute(opaque<SigmaCalibrationRunOptions>('r'))).rejects.toThrow('disque plein')
  })
})
