import { describe, expect, it } from 'vitest'
import type { Poll, PollSource, SecondRoundPoll } from '../shared/types'
import { groupMissingByWave, preferredSource } from './noticeCheck'

const duel = (institute: string, end: string, url: string, tag: string) =>
  ({ institute, fieldwork: { end }, url, tag }) as unknown as SecondRoundPoll
const source = (kind: string, url: string) => ({ kind, url }) as unknown as PollSource

describe('groupMissingByWave', () => {
  it('liste vide : aucune vague', () => {
    expect(groupMissingByWave([])).toEqual([])
  })

  it('regroupe les duels d\'une même vague (institut canonique, fin, source) en gardant l\'ordre', () => {
    const a1 = duel('Ifop', '2026-12-01', 'https://a', 'a1')
    const a2 = duel('ifop-fiducial', '2026-12-01', 'https://a', 'a2')
    const b = duel('Elabe', '2026-12-01', 'https://b', 'b')
    const c = duel('Ifop', '2026-12-08', 'https://a', 'c')

    const waves = groupMissingByWave([a1, b, a2, c])

    expect(waves).toHaveLength(3)
    expect(waves[0]!.duels).toEqual([a1, a2])
    expect(waves[0]).toMatchObject({ end: '2026-12-01', url: 'https://a' })
    expect(waves[1]).toMatchObject({ end: '2026-12-01', url: 'https://b', duels: [b] })
    expect(waves[2]).toMatchObject({ end: '2026-12-08', url: 'https://a', duels: [c] })
  })

  it.each([
    ['institut différent', duel('Elabe', '2026-12-01', 'https://a', 'x')],
    ['fin différente', duel('Ifop', '2026-12-02', 'https://a', 'x')],
    ['source différente', duel('Ifop', '2026-12-01', 'https://z', 'x')],
  ])('%s : vague distincte', (_label, other) => {
    expect(groupMissingByWave([duel('Ifop', '2026-12-01', 'https://a', 'y'), other])).toHaveLength(2)
  })
})

describe('preferredSource', () => {
  const synthese = source('synthese', 'https://s')
  const notice = source('notice', 'https://n')
  const other = source('autre', 'https://o')

  it.each([
    ['synthèse avant notice', [other, notice, synthese], synthese],
    ['notice à défaut de synthèse', [other, notice], notice],
    ['première source à défaut', [other, source('x', 'https://x')], other],
    ['aucune source', [], undefined],
  ])('%s', (_label, sources, expected) => {
    expect(preferredSource({ sources } as unknown as Pick<Poll, 'sources'>)).toBe(expected)
  })
})
