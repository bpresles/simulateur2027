import { beforeEach, describe, expect, it, vi } from 'vitest'
import { computeP3Report, serializeP3AuditJson } from '../../domain/validation/secondRoundP3'
import type { P3AuditJson, P3Report } from '../../domain/validation/secondRoundP3'
import { mockEvaluationDataProvider, referenceMatricesMock, simulationDataMock } from '../../test/mocks/dataProviders'
import { opaque } from '../../test/mocks/opaque'
import { EvaluateP3 } from './EvaluateP3'

vi.mock('../../domain/validation/secondRoundP3', () => ({ computeP3Report: vi.fn(), serializeP3AuditJson: vi.fn() }))

describe('EvaluateP3', () => {
  const report = opaque<P3Report>('report')
  const audit = opaque<P3AuditJson>('audit')

  beforeEach(() => {
    vi.clearAllMocks()
    vi.mocked(computeP3Report).mockReturnValue(report)
    vi.mocked(serializeP3AuditJson).mockReturnValue(audit)
  })

  it('renvoie le rapport sans écrire quand l\'écriture n\'est pas demandée', async () => {
    const data = mockEvaluationDataProvider()
    const auditWriter = { write: vi.fn() }

    await expect(new EvaluateP3({ data, auditWriter }).execute()).resolves.toBe(report)
    expect(computeP3Report).toHaveBeenCalledWith(simulationDataMock, referenceMatricesMock)
    expect(serializeP3AuditJson).not.toHaveBeenCalled()
    expect(auditWriter.write).not.toHaveBeenCalled()
  })

  it('écrit l\'audit daté quand l\'écriture est demandée', async () => {
    const auditWriter = { write: vi.fn().mockResolvedValue(undefined) }

    await expect(
      new EvaluateP3({ data: mockEvaluationDataProvider(), auditWriter }).execute({ write: { generatedOn: '2026-12-18' } }),
    ).resolves.toBe(report)
    expect(serializeP3AuditJson).toHaveBeenCalledWith(report, '2026-12-18')
    expect(auditWriter.write).toHaveBeenCalledTimes(1)
    expect(auditWriter.write).toHaveBeenCalledWith(audit)
  })

  it('n\'écrit rien sans rédacteur d\'audit même si l\'écriture est demandée', async () => {
    const data = mockEvaluationDataProvider()

    await expect(new EvaluateP3({ data }).execute({ write: { generatedOn: '2026-12-18' } })).resolves.toBe(report)
    expect(serializeP3AuditJson).not.toHaveBeenCalled()
  })
})
