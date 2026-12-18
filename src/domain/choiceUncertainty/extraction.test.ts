import { describe, expect, it } from 'vitest'
import { waveLabel } from './extraction'

describe('waveLabel', () => {
  it.each([
    ['même mois', '2026-12-14', '2026-12-16', 'Ifop-Fiducial (14-16/12)'],
    ['même jour', '2026-12-14', '2026-12-14', 'Ifop-Fiducial (14-14/12)'],
    ['mois différents', '2026-11-28', '2026-12-02', 'Ifop-Fiducial (28/11-02/12)'],
  ])('%s', (_label, start, end, expected) => {
    expect(waveLabel({ institute: 'Ifop-Fiducial', fieldwork: { start, end } })).toBe(expected)
  })
})
