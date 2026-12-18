import { describe, expect, it, vi } from 'vitest'
import type { LegislativeDuelPolls2024Data } from '../../domain/shared/types'
import type { P3AuditJson } from '../../domain/validation/secondRoundP3'
import type { SigmaCalibration } from '../../domain/validation/sigmaCalibration'
import { referenceMatricesMock, simulationDataMock } from '../../test/mocks/dataProviders'
import { opaque } from '../../test/mocks/opaque'
import { GetReferenceData } from './GetReferenceData'
import type { ReferenceDataSource } from './GetReferenceData'

describe('GetReferenceData', () => {
  it('rassemble les cinq jeux de données de la source, un appel chacun', () => {
    const legislative = opaque<LegislativeDuelPolls2024Data>('legislative')
    const sigma = opaque<SigmaCalibration>('sigma')
    const audit = opaque<P3AuditJson>('audit')
    const source: ReferenceDataSource = {
      simulationData: vi.fn(() => simulationDataMock),
      secondRoundReferenceMatrices: vi.fn(() => referenceMatricesMock),
      legislativeDuelPolls2024: vi.fn(() => legislative),
      sigmaCalibration: vi.fn(() => sigma),
      p3Audit: vi.fn(() => audit),
    }

    expect(new GetReferenceData({ source }).execute()).toEqual({
      simulationData: simulationDataMock,
      secondRoundReferenceMatrices: referenceMatricesMock,
      legislativeDuelPolls2024: legislative,
      sigmaCalibration: sigma,
      p3Audit: audit,
    })
    for (const method of Object.values(source)) expect(method).toHaveBeenCalledTimes(1)
  })
})
