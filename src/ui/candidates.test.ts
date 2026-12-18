import { describe, expect, it, vi } from 'vitest'
import { anyName, BLOC_LABELS, BLOC_VOTERS, cand, candidatesById, colorVars, entrantLabel, MINOR_CANDIDATES, profileLabel, transferLabel } from './candidates'

vi.mock('../composition/web', () => ({
  simulationData: {
    polls: {
      candidates: [
        { id: 'a', name: 'Alice A', shortName: 'A', color: '#111', colorDark: '#222' },
        { id: 'b', name: 'Bob B', shortName: 'B', color: '#333', colorDark: '#444', minor: true },
      ],
      otherCandidates: [{ id: 'z', name: 'Zoé Z' }],
    },
    transfers: { profiles: [{ id: 'p1', label: 'Profil un' }] },
  },
}))
vi.mock('./format', () => ({ pct: (v: number, digits: number) => `${v.toFixed(digits)} %` }))

describe('candidates', () => {
  it('index par identifiant et petits candidats dans l\'ordre des données', () => {
    expect([...candidatesById.keys()]).toEqual(['a', 'b'])
    expect(MINOR_CANDIDATES.map((c) => c.id)).toEqual(['b'])
  })

  it('cand : renvoie le candidat, lève sur un identifiant inconnu', () => {
    expect(cand('a').name).toBe('Alice A')
    expect(() => cand('inconnu')).toThrow('Candidat inconnu : inconnu')
  })

  it.each([
    ['candidat simulé', 'a', 'Alice A'],
    ['candidat non simulé', 'z', 'Zoé Z'],
    ['identifiant inconnu', 'q', 'q'],
  ])('anyName : %s', (_label, id, expected) => {
    expect(anyName(id)).toBe(expected)
  })

  it('colorVars : variables CSS claires et sombres', () => {
    expect(colorVars(cand('a'))).toEqual({ '--c': '#111', '--c-dark': '#222' })
  })

  it('entrantLabel : nom court', () => {
    expect(entrantLabel({ id: 'b' } as never)).toBe('B')
  })

  it.each([
    ['profil connu', 'p1', 'Profil un'],
    ['profil inconnu : identifiant', 'p9', 'p9'],
  ])('profileLabel : %s', (_label, id, expected) => {
    expect(profileLabel(id as never)).toBe(expected)
  })

  it('libellés des blocs : quatre blocs', () => {
    expect(Object.keys(BLOC_LABELS)).toEqual(['gauche', 'centre', 'droite', 'extreme_droite'])
    expect(Object.keys(BLOC_VOTERS)).toEqual(['gauche', 'centre', 'droite', 'extreme_droite'])
  })

  it.each([
    ['une seule part : nom seul', [{ id: 'a', weight: 3 }], 'A'],
    ['deux parts : pourcentages arrondis à l\'entier', [{ id: 'a', weight: 1 }, { id: 'b', weight: 3 }], 'A 25 %, B 75 %'],
  ])('transferLabel : %s', (_label, parts, expected) => {
    expect(transferLabel(parts as never)).toBe(expected)
  })
})
