import { frozenDataDecember } from '../../test/frozenData'
import { summarizeChoiceUncertainty } from './summary'
import { defaultSettings, simulate } from '../simulation/simulate'

describe('summarizeChoiceUncertainty (incertitude du choix au 1er tour)', () => {
  it('calcule la moyenne simple par candidat et pour l’ensemble parmi les instituts qui l’évaluent', () => {
    const res = simulate(frozenDataDecember, defaultSettings(), { monteCarloIterations: 1 })
    const summary = summarizeChoiceUncertainty(res.pollUsage, res.entrants)

    expect(summary.measuringPolls.map((p) => p.institute)).toEqual(['Ifop-Fiducial', 'Elabe'])
    expect(summary.totalActivePolls).toBe(8)
    expect(summary.measuringPolls.length + summary.notMeasuringInstitutes.length).toBe(summary.totalActivePolls)
    expect(summary.notMeasuringInstitutes).toEqual(
      expect.arrayContaining([
        'Harris Interactive (Toluna)',
        'Ipsos BVA',
        'Cluster17',
        'OpinionWay',
        'YouGov',
        'Odoxa',
      ]),
    )

    expect(summary.overallMean).toBeCloseTo(40, 10)
    expect(summary.overallCertaintyMean).toBeCloseTo(60, 10)

    const byId = new Map(summary.rows.map((r) => [r.candidateId, r]))
    expect(byId.get('lepen')).toMatchObject({
      uncertaintyMean: 16.5,
      certaintyMean: 83.5,
      pollCount: 2,
      byPoll: { 'ifop-fiducial-20261130': 15, 'elabe-20261113': 18 },
    })
    expect(byId.get('melenchon')).toMatchObject({
      uncertaintyMean: 23.5,
      certaintyMean: 76.5,
      pollCount: 2,
      byPoll: { 'ifop-fiducial-20261130': 22, 'elabe-20261113': 25 },
    })
    expect(byId.get('philippe')).toMatchObject({
      uncertaintyMean: 62.5,
      certaintyMean: 37.5,
      pollCount: 2,
      byPoll: { 'ifop-fiducial-20261130': 53, 'elabe-20261113': 72 },
    })
    expect(byId.get('lisnard')).toMatchObject({
      uncertaintyMean: 54,
      certaintyMean: 46,
      pollCount: 1,
      byPoll: { 'ifop-fiducial-20261130': 54, 'elabe-20261113': null },
    })

    // Conserve l'ordre des entrants (score 1er tour décroissant)
    for (let i = 1; i < summary.rows.length; i++) {
      expect(summary.rows[i - 1]!.firstRoundScore).toBeGreaterThanOrEqual(summary.rows[i]!.firstRoundScore)
    }

    // Candidats non détaillés par Ifop/Elabe
    expect(summary.unmeasuredCandidates).toEqual(expect.arrayContaining(['arthaud']))
  })

  it('se replie sur le seul institut restant si l’autre est exclu', () => {
    const res = simulate(
      frozenDataDecember,
      { ...defaultSettings(), excludedPolls: ['elabe-20261113'] },
      { monteCarloIterations: 1 },
    )
    const summary = summarizeChoiceUncertainty(res.pollUsage, res.entrants)

    expect(summary.measuringPolls.map((p) => p.institute)).toEqual(['Ifop-Fiducial'])
    expect(summary.overallMean).toBeCloseTo(35, 10)
    expect(summary.overallCertaintyMean).toBeCloseTo(65, 10)
    const byId = new Map(summary.rows.map((r) => [r.candidateId, r]))
    expect(byId.get('lepen')?.uncertaintyMean).toBe(15)
    expect(byId.get('lepen')?.pollCount).toBe(1)
  })

  it('renvoie un résumé vide si aucun sondage actif ne mesure l’indicateur', () => {
    const res = simulate(
      frozenDataDecember,
      { ...defaultSettings(), excludedPolls: ['ifop-fiducial-20261130', 'elabe-20261113'] },
      { monteCarloIterations: 1 },
    )
    const summary = summarizeChoiceUncertainty(res.pollUsage, res.entrants)

    expect(summary.measuringPolls).toEqual([])
    expect(summary.rows).toEqual([])
    expect(summary.overallMean).toBeNull()
    expect(summary.overallCertaintyMean).toBeNull()
    expect(summary.totalActivePolls).toBe(6)
  })

  it('liste les instituts ayant une saisie mais dont la vague active n’en a pas, sans reprendre d’anciens chiffres', () => {
    const res = simulate(
      frozenDataDecember,
      { ...defaultSettings(), excludedPolls: ['ifop-fiducial-20261130', 'elabe-20261113'] },
      { monteCarloIterations: 1 },
    )
    expect(summarizeChoiceUncertainty(res.pollUsage, res.entrants, ['Ifop-Fiducial', 'Elabe']).awaitingInstitutes).toEqual(
      [],
    )
    // Appellation différente d'un même institut ; un institut absent des vagues actives est ignoré.
    const summary = summarizeChoiceUncertainty(res.pollUsage, res.entrants, ['Odoxa', 'Ipsos bva', 'Inconnu'])
    expect(summary.awaitingInstitutes).toEqual(['Odoxa', 'Ipsos BVA'])
    expect(summary.measuringPolls).toEqual([])
    expect(summarizeChoiceUncertainty(res.pollUsage, res.entrants).awaitingInstitutes).toEqual([])
  })
})
