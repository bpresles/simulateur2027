// @vitest-environment jsdom
// Synthèse probabiliste des issues simulées : description de la source de reports (3 branches),
// pied de page de scénario (horizon, incertitude des candidatures, alliances) et liste des
// prétendants (filtre, tri, paragraphe du leader). Résultat entièrement synthétique : seuls les
// champs lus par le composant sont fournis. composition/web est mocké hermétiquement (candidats
// et alliance factices) pour ne dépendre d'aucune donnée vivante.
//
// Les barres de probabilité sont des motion.div animés : on asserte les textes et la structure,
// jamais les styles animés (non déterministes en jsdom).
import { cleanup, render, screen } from '@testing-library/react'
import { act } from 'react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { SimulationResult } from '../../domain/shared/types'
import { useSettings } from '../../state/settingsStore'
import { ElectedPresident } from './ElectedPresident'

vi.mock('../../composition/web', () => ({
  simulationData: {
    polls: {
      candidates: [
        { id: 'alice', shortName: 'Alice', name: 'Alice A', color: '#111111', colorDark: '#222222' },
        { id: 'bob', shortName: 'Bob', name: 'Bob B', color: '#333333', colorDark: '#444444' },
        { id: 'carol', shortName: 'Carol', name: 'Carol C', color: '#555555', colorDark: '#666666' },
        { id: 'dave', shortName: 'Dave', name: 'Dave D', color: '#777777', colorDark: '#888888' },
      ],
      otherCandidates: [],
      alliances: [{ id: 'alice-bob', label: 'Alice rejoint Bob', members: ['bob', 'alice'], leader: 'bob' }],
    },
    transfers: { profiles: [] },
  },
}))

afterEach(() => {
  cleanup()
  act(() => useSettings.getState().resetAll())
})

function contender(candidateId: string, winProb: number, qualifProb: number) {
  return { candidateId, winProb, qualifProb, median: 20, p10: 15, p90: 25 }
}

/** Résultat minimal : seuls les champs lus par ElectedPresident sont fournis. */
function makeResult({
  candidates = { alice: contender('alice', 42, 80) },
  projectionEnabled = true,
  allianceIds = [] as string[],
}: {
  candidates?: Record<string, ReturnType<typeof contender>>
  projectionEnabled?: boolean
  allianceIds?: string[]
} = {}) {
  return {
    monteCarlo: {
      iterations: 2000,
      daysToElection: 120,
      candidates,
      displayedDuel: { a: 'alice', b: 'bob', aWinProb: 55, aScoreMedian: 52, aScoreP10: 45, aScoreP90: 60 },
    },
    secondRound: { a: 'alice', b: 'bob' },
    projection: { enabled: projectionEnabled },
    hypothesisSet: { label: 'Hypothèse centrale' },
    allianceIds,
  } as unknown as SimulationResult
}

/** Texte brut du paragraphe « Scénario : … » du pied de page. */
function scenarioText(): string {
  return screen.getByText(/Scénario :/).textContent ?? ''
}

describe('ElectedPresident', () => {
  it('décrit la source de reports selon le réglage (historique, mélange, déclarations)', () => {
    act(() => useSettings.getState().setLfiLeftTransferRange([40, 60]))
    render(<ElectedPresident result={makeResult()} />)

    // Défaut : base historique 2022 ↔ 2024, front républicain par électorat et plage MC.
    expect(scenarioText()).toMatch(/base historique 2022 ↔ 2024/)
    expect(scenarioText()).toMatch(/gauche 100\s?%, centre 100\s?%, droite 100\s?%/)
    expect(scenarioText()).toMatch(/plage MC gauche hors LFI : 40–60 %/)

    act(() => {
      useSettings.getState().setDeclaredWeight(0.5)
      useSettings.getState().setTransferSource('blend')
    })
    expect(scenarioText()).toMatch(/mélange base historique \/ déclarations 2027 \(50\s?%\)/)

    act(() => useSettings.getState().setTransferSource('declared2027'))
    expect(scenarioText()).toMatch(/déclarations 2027 corrigées en logit/)
  })

  it('pied de page : horizon, incertitude des candidatures et alliances', () => {
    const { rerender } = render(<ElectedPresident result={makeResult({ projectionEnabled: false })} />)
    // Photographie actuelle, incertitude des candidatures active (défaut) et sans alliance.
    expect(scenarioText()).toMatch(/photographie actuelle/)
    expect(scenarioText()).toMatch(/Hypothèse centrale/)
    expect(scenarioText()).toMatch(/\+ incertitude des candidatures pondérée/)
    expect(scenarioText()).toMatch(/sans alliance/)

    // Projection activée avec alliance forcée : plus de suffixe d'incertitude, label de l'alliance.
    rerender(
      <ElectedPresident result={makeResult({ projectionEnabled: true, allianceIds: ['alice-bob'] })} />,
    )
    expect(scenarioText()).toMatch(/projection avril 2027/)
    expect(scenarioText()).not.toMatch(/incertitude des candidatures pondérée/)
    expect(scenarioText()).toMatch(/Alice rejoint Bob/)
    expect(scenarioText()).not.toMatch(/sans alliance/)

    // Sans alliance mais incertitude désactivée dans les réglages : pas de suffixe non plus.
    act(() => useSettings.getState().setCandidacyUncertaintyEnabled(false))
    rerender(<ElectedPresident result={makeResult({ projectionEnabled: true })} />)
    expect(scenarioText()).not.toMatch(/incertitude des candidatures pondérée/)
    expect(scenarioText()).toMatch(/sans alliance/)
  })

  it('liste les prétendants filtrés et triés, avec le paragraphe du leader', () => {
    render(
      <ElectedPresident
        result={makeResult({
          candidates: {
            // Bob est inséré avant Alice : sans le départage par qualifProb, le tri stable le garderait devant.
            bob: contender('bob', 42, 60),
            alice: contender('alice', 42, 80),
            carol: contender('carol', 0.5, 12), // incluse via qualifProb ≥ 5 uniquement
            dave: contender('dave', 0.5, 3), // exclue : sous les deux seuils
          },
        })}
      />,
    )
    expect(screen.getByRole('heading', { name: 'Issues simulées' })).toBeTruthy()
    expect(screen.getByText(/2\s000 tirages/)).toBeTruthy()
    expect(screen.getByText(/4 mois/)).toBeTruthy()

    // Paragraphe du leader (winProb le plus élevé) : probabilités et duel affiché.
    const lead = screen.getByText(/aucune issue n’est acquise/)
    expect(lead.textContent).toMatch(/Alice/)
    expect(lead.textContent).toMatch(/42\s?%/)
    expect(lead.textContent).toMatch(/80\s?%/)
    expect(lead.textContent).toMatch(/Alice – Bob/)

    // Liste : 3 prétendants (Dave exclu), triés par winProb puis qualifProb décroissants.
    const items = screen.getAllByRole('listitem')
    expect(items).toHaveLength(3)
    expect(items[0]!.textContent).toContain('Alice')
    expect(items[1]!.textContent).toContain('Bob')
    expect(items[2]!.textContent).toContain('Carol')
    expect(screen.queryByText('Dave')).toBeNull()
  })

  it('sans prétendant au-dessus des seuils, masque le paragraphe du leader', () => {
    render(
      <ElectedPresident
        result={makeResult({
          candidates: {
            alice: contender('alice', 0.2, 2),
            bob: contender('bob', 0, 0),
          },
        })}
      />,
    )
    expect(screen.getByRole('heading', { name: 'Issues simulées' })).toBeTruthy()
    expect(screen.queryByText(/aucune issue n’est acquise/)).toBeNull()
    expect(screen.queryAllByRole('listitem')).toHaveLength(0)
    // Le pied de page reste rendu.
    expect(scenarioText()).toMatch(/Scénario :/)
  })
})
