import { describe, expect, it } from 'vitest'
import { DECLARED_STALE_DAYS, declaredTransfersAgeDays } from './freshness'

describe('freshness', () => {
  it('seuil de péremption : 45 jours', () => {
    expect(DECLARED_STALE_DAYS).toBe(45)
  })

  it.each([
    ['même jour', '2026-12-18', '2026-12-18', 0],
    ['un jour', '2026-12-17', '2026-12-18', 1],
    ['45 jours', '2026-11-03', '2026-12-18', 45],
    ['46 jours', '2026-11-02', '2026-12-18', 46],
    ['à cheval sur une année', '2026-12-31', '2027-01-02', 2],
    ['date future : âge négatif', '2026-12-20', '2026-12-18', -2],
  ])('âge en jours : %s', (_label, updatedAt, today, expected) => {
    expect(declaredTransfersAgeDays(updatedAt, today)).toBe(expected)
  })
})
