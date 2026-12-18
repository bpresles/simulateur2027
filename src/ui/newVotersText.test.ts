import { describe, expect, it, vi } from 'vitest'
import { abstentionNote, finalist2022Name, unmeasuredNote } from './newVotersText'

vi.mock('../composition/web', () => ({
  simulationData: {
    secondRoundDropout: { newVoters: { ifop2022: { abstainersVote: [{ id: 'macron', share: 58.5 }] } } },
    reference2022: { candidates: [{ id: 'macron', name: 'Emmanuel Macron' }, { id: 'lepen', name: 'Marine Le Pen' }] },
  },
}))
vi.mock('./format', () => ({
  pct: (v: number, digits: number) => `${v.toFixed(digits)} %`,
  points: (v: number, digits: number, abs?: boolean) => `${v.toFixed(digits)} pts${abs ? ' abs' : ''}`,
}))

const rates = (insee: { year: number; share: number }[]) => ({ rAbs: 0.225, insee }) as never

describe('finalist2022Name', () => {
  it.each([
    ['nom de famille simple', 'macron', 'Macron'],
    ['nom composé', 'lepen', 'Le Pen'],
    ['identifiant inconnu', 'zemmour', 'zemmour'],
  ])('%s', (_label, id, expected) => {
    expect(finalist2022Name(id)).toBe(expected)
  })
})

describe('abstentionNote', () => {
  const insee2022 = 'Contrôle Insee (2022) : 20.0 % des absents du 1er tour ont voté au 2nd (blancs et nuls compris ; ~22,5 % exprimés en moyenne 2017–2022).'
  const ifop = 'Repère Ifop-Fiducial 2022 : environ 22.5 % des abstentionnistes du 1er tour se sont exprimés au 2nd (59 % pour Macron, identique à l’ensemble des votants T2 à 58,5 %).'

  it('sans mobilisation : repère Ifop puis contrôle Insee 2022', () => {
    expect(abstentionNote(rates([{ year: 2017, share: 30 }, { year: 2022, share: 20 }]))).toBe(`${ifop} ${insee2022}`)
  })

  it.each([
    ['mobilisation seule', 0.5, undefined, false, 'Paramètre de mobilisation (S1) : 50.0 % des non-exprimés du 1er tour votent valablement au 2nd.'],
    [
      'avec part anti-RN',
      0.5,
      0.6,
      false,
      'Paramètre de mobilisation (S1) : 50.0 % des non-exprimés du 1er tour votent valablement au 2nd (60.0 % pour l’adversaire du RN).',
    ],
    [
      'avec part anti-RN endogène',
      0.5,
      0.6,
      true,
      'Paramètre de mobilisation (S1) : 50.0 % des non-exprimés du 1er tour votent valablement au 2nd (60.0 % pour l’adversaire du RN, miroir neutre des exprimés T1).',
    ],
  ])('%s', (_label, mobilization, antiRn, endogenous, head) => {
    expect(abstentionNote(rates([{ year: 2022, share: 20 }]), mobilization, antiRn, endogenous)).toBe(
      `${head} ${ifop} ${insee2022}`,
    )
  })

  it('Insee : à défaut de 2022, dernière année disponible', () => {
    expect(abstentionNote(rates([{ year: 2017, share: 30 }]))).toContain('Contrôle Insee (2017) : 30.0 %')
  })

  it('sans donnée Insee : pas de contrôle', () => {
    expect(abstentionNote(rates([]))).toBe(ifop)
  })
})

describe('unmeasuredNote', () => {
  it('cite la part des inscrits et l\'hypothèse unifiée S1', () => {
    expect(unmeasuredNote(2.5)).toBe(
      'Aucune source publique ne mesure séparément le vote au 2nd tour des votants blancs ou nuls du 1er tour (2.5 pts abs des inscrits). Par hypothèse unifiée (S1), ils suivent le même taux de mobilisation et la même orientation que les abstentionnistes du 1er tour.',
    )
  })
})
