import { writeFile } from 'node:fs/promises'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { P3AuditJson } from '../../../domain/validation/secondRoundP3'
import type { SigmaCalibration } from '../../../domain/validation/sigmaCalibration'
import { createP3AuditWriter, createSigmaCalibrationWriter } from './calibrationWriters'

vi.mock('node:fs/promises', () => ({ writeFile: vi.fn() }))

describe('calibrationWriters', () => {
  beforeEach(() => vi.clearAllMocks())

  it('écrit le calibrage de σ en JSON indenté avec retour à la ligne final', async () => {
    await createSigmaCalibrationWriter('/d/sigma.json').write({ sigmaRef: 1 } as unknown as SigmaCalibration)

    expect(writeFile).toHaveBeenCalledTimes(1)
    expect(writeFile).toHaveBeenCalledWith('/d/sigma.json', '{\n  "sigmaRef": 1\n}\n', 'utf8')
  })

  it('écrit l\'audit P3 en JSON indenté avec retour à la ligne final', async () => {
    await createP3AuditWriter('/d/audit.json').write({ a: [1] } as unknown as P3AuditJson)

    expect(writeFile).toHaveBeenCalledTimes(1)
    expect(writeFile).toHaveBeenCalledWith('/d/audit.json', '{\n  "a": [\n    1\n  ]\n}\n', 'utf8')
  })

  it('propage l\'échec d\'écriture', async () => {
    vi.mocked(writeFile).mockRejectedValue(new Error('EACCES'))

    await expect(createP3AuditWriter('/d/x.json').write({} as P3AuditJson)).rejects.toThrow('EACCES')
  })
})
