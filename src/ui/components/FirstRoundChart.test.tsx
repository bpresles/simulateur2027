// @vitest-environment jsdom
// Tests unitaires de FirstRoundChart sur un univers entièrement synthétique : `cand()`
// (src/ui/candidates.ts) lit `simulationData` au chargement du module — remplacée ici par un
// `vi.mock` — et le résultat de simulation est construit à la main. Aucun chiffre ne provient
// des JSON vivants ni des fixtures figées, et `simulate` n'est pas appelé.
// Les infobulles sont les vrais InfoTip Radix : ouverts par le focus clavier de la ligne
// (ouverture synchrone, sans le délai de survol), contenu lu dans le portal via `screen`.
import * as Tooltip from '@radix-ui/react-tooltip'
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react'
import { act, type ComponentProps } from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { SimulationResult } from '../../domain/shared/types'
import { FirstRoundChart } from './FirstRoundChart'

vi.mock('../../composition/web', () => ({
  simulationData: {
    polls: {
      candidates: [
        { id: 'martin', name: 'Camille Martin', shortName: 'Martin', color: '#101010', colorDark: '#202020' },
        { id: 'durand', name: 'Karim Durand', shortName: 'Durand', color: '#303030', colorDark: '#404040' },
        { id: 'bernard', name: 'Léa Bernard', shortName: 'Bernard', color: '#505050', colorDark: '#606060' },
        // « roux » et « petit » sont des candidats minor ; seul « petit » a des donneurs documentés.
        {
          id: 'roux',
          name: 'Hugo Roux',
          shortName: 'Roux',
          color: '#707070',
          colorDark: '#808080',
          auto: true,
          minor: { transfers: [] },
        },
        {
          id: 'petit',
          name: 'Zoé Petit',
          shortName: 'Petit',
          color: '#909090',
          colorDark: '#a0a0a0',
          minor: { transfers: [] },
        },
        { id: 'faure', name: 'Yann Faure', shortName: 'Faure', color: '#b0b0b0', colorDark: '#c0c0c0' },
      ],
      otherCandidates: [],
    },
    transfers: { profiles: [] },
  },
}))

type OnOpenSettings = ComponentProps<typeof FirstRoundChart>['onOpenSettings']

/**
 * Résultat synthétique : 5 candidats (total 100), finalistes martin/durand, projection activée,
 * 8 instituts. Trous volontaires : « roux » sans projDelta ni donneurs, « petit » sans incertitude
 * Monte-Carlo. « roux » porte aussi auto=true pour couvrir la note des candidats ajoutés par synchronisation.
 */
const baseResult = {
  entrants: [
    { id: 'martin', score: 34 },
    { id: 'durand', score: 26 },
    { id: 'bernard', score: 18 },
    { id: 'roux', score: 14 },
    { id: 'petit', score: 8 },
  ],
  firstRound: [
    { candidateId: 'martin', score: 34, currentScore: 31 },
    { candidateId: 'durand', score: 26, currentScore: 27 },
    { candidateId: 'bernard', score: 18, currentScore: 18 },
    { candidateId: 'roux', score: 14, currentScore: 15 },
    { candidateId: 'petit', score: 8, currentScore: 8 },
  ],
  institutesUsed: 8,
  projection: {
    enabled: true,
    byCandidate: {
      martin: {
        candidateId: 'martin',
        current: 31,
        usefulVoteDelta: 2.4,
        reversionDelta: 0.6,
        trendDelta: -0.3,
        projected: 34,
      },
      durand: {
        candidateId: 'durand',
        current: 27,
        usefulVoteDelta: -1.2,
        reversionDelta: 0.01,
        trendDelta: 0.02,
        projected: 26,
      },
      bernard: {
        candidateId: 'bernard',
        current: 18,
        usefulVoteDelta: 0.4,
        reversionDelta: -0.08,
        trendDelta: 0,
        projected: 18,
      },
      petit: {
        candidateId: 'petit',
        current: 8,
        usefulVoteDelta: 0,
        reversionDelta: 0,
        trendDelta: 0,
        projected: 8,
      },
      // « roux » volontairement absent : projDelta undefined.
    },
  },
  secondRound: { a: 'martin', b: 'durand' },
  monteCarlo: {
    candidates: {
      martin: { candidateId: 'martin', median: 34, p10: 29, p90: 39, qualifProb: 77, winProb: 45 },
      durand: { candidateId: 'durand', median: 26, p10: 21, p90: 31, qualifProb: 62, winProb: 30 },
      bernard: { candidateId: 'bernard', median: 18, p10: 14, p90: 22, qualifProb: 3, winProb: 2 },
      roux: { candidateId: 'roux', median: 14, p10: 10, p90: 18, qualifProb: 0.2, winProb: 0.1 },
      // « petit » volontairement absent : uncertainty undefined.
    },
  },
  minorDonors: {
    petit: {
      parts: [
        { id: 'martin', weight: 0.5 },
        { id: 'durand', weight: 0.3 },
        { id: 'bernard', weight: 0.12 },
        { id: 'roux', weight: 0.06 },
        { id: 'faure', weight: 0.004 }, // sous le seuil de 0,005 : filtré par DonorsNote
      ],
      pairs: [
        { institute: 'Institut A', without: 'h1', with: 'h2' },
        { institute: 'Institut B', without: 'h3', with: 'h4' },
        { institute: 'Institut A', without: 'h5', with: 'h6' },
      ],
    },
    // « roux » (minor) volontairement absent : pas de note de donneurs.
  },
} as unknown as SimulationResult

const chart = (result: SimulationResult, onOpenSettings: OnOpenSettings = () => {}) => (
  <Tooltip.Provider>
    <FirstRoundChart result={result} onOpenSettings={onOpenSettings} />
  </Tooltip.Provider>
)

/** Ouvre l'infobulle Radix d'une ligne par le focus clavier, puis retourne son contenu (portal). */
async function openTooltip(label: RegExp) {
  const row = screen.getByLabelText(label)
  act(() => row.focus())
  return await screen.findByRole('tooltip')
}

beforeEach(() => {
  // Requis par floating-ui (Radix Popper) dès que le contenu de l'infobulle est monté.
  vi.stubGlobal(
    'ResizeObserver',
    class {
      observe() {}
      unobserve() {}
      disconnect() {}
    },
  )
})

afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
})

describe('FirstRoundChart', () => {
  it('ouvre l’infobulle au focus et détaille projection et incertitude d’un finaliste', async () => {
    render(chart(baseResult))

    const tip = await openTooltip(/^1e : Martin/)

    // RowDetails : nom complet, libellé de base et score courant (projDelta.current).
    expect(within(tip).getByText('Camille Martin')).toBeTruthy()
    expect(within(tip).getByText('Moyenne pondérée')).toBeTruthy()
    expect(within(tip).getByText(/^31,0\s*%$/)).toBeTruthy()
    // ProjectionRows : vote utile toujours affiché ; amortissements au-dessus du seuil de 0,05 pt.
    expect(within(tip).getByText('Vote utile')).toBeTruthy()
    expect(within(tip).getByText(/^\+2,4\s*pts$/)).toBeTruthy()
    expect(within(tip).getByText('Amortissement précoce')).toBeTruthy()
    expect(within(tip).getByText(/^\+0,6\s*pt$/)).toBeTruthy()
    expect(within(tip).getByText('Tendance amortie')).toBeTruthy()
    expect(within(tip).getByText(/^−0,3\s*pt$/)).toBeTruthy()
    expect(within(tip).getByText('Score projeté avril 2027')).toBeTruthy()
    expect(within(tip).getByText(/^34,0\s*%$/)).toBeTruthy()
    // UncertaintyRows : intervalle P10–P90 et probabilités.
    expect(within(tip).getByText('Intervalle 80 % (P10–P90)')).toBeTruthy()
    expect(within(tip).getByText(/^29,0\s*%\s*–\s*39,0\s*%$/)).toBeTruthy()
    expect(within(tip).getByText('Probabilité de qualification')).toBeTruthy()
    expect(within(tip).getByText(/^77\s*%$/)).toBeTruthy()
    expect(within(tip).getByText('Probabilité de victoire')).toBeTruthy()
    expect(within(tip).getByText(/^45\s*%$/)).toBeTruthy()
  })

  it('ouvre les réglages sur l’onglet « reports » via le bouton du pied de section', () => {
    const onOpenSettings = vi.fn()
    render(chart(baseResult, onOpenSettings))

    act(() => fireEvent.click(screen.getByRole('button', { name: 'réglages' })))

    expect(onOpenSettings).toHaveBeenCalledTimes(1)
    expect(onOpenSettings).toHaveBeenCalledWith('reports')
  })

  it('adapte titre, légende et marqueur « aujourd’hui » à la projection, et surligne les finalistes', () => {
    const view = render(chart(baseResult))

    // Projection activée : titre projeté, légende « score projeté » + « aujourd’hui », marqueur par ligne.
    expect(screen.getByRole('heading', { name: 'Premier tour projeté (avril 2027)' })).toBeTruthy()
    let legend = screen.getByRole('list', { name: 'Légende' })
    expect(within(legend).getByText('score projeté')).toBeTruthy()
    expect(within(legend).getByText('aujourd’hui')).toBeTruthy()
    const martin = screen.getByLabelText(/^1e : Martin/)
    expect(martin.querySelector('.bg-ink')).not.toBeNull()

    // Finalistes (secondRound.a/b) surlignés, les autres non.
    expect(martin.className).toContain('bg-ballpoint-soft/60')
    expect(within(martin).getByText('Martin').className).toContain('font-semibold')
    const bernard = screen.getByLabelText(/^3e : Bernard/)
    expect(bernard.className).not.toContain('bg-ballpoint-soft/60')
    expect(within(bernard).getByText('Bernard').className).toContain('font-medium')

    // Mode instantané : titre simulé, légende « moyenne pondérée », plus de marqueur « aujourd’hui ».
    const instantane = { ...baseResult, projection: { ...baseResult.projection, enabled: false } }
    view.rerender(chart(instantane))
    expect(screen.getByRole('heading', { name: 'Premier tour simulé' })).toBeTruthy()
    legend = screen.getByRole('list', { name: 'Légende' })
    expect(within(legend).getByText('moyenne pondérée')).toBeTruthy()
    expect(within(legend).queryByText('aujourd’hui')).toBeNull()
    expect(screen.getByLabelText(/^1e : Martin/).querySelector('.bg-ink')).toBeNull()

    // Un seul institut retenu : légende « sondage retenu ».
    view.rerender(chart({ ...instantane, institutesUsed: 1 }))
    legend = screen.getByRole('list', { name: 'Légende' })
    expect(within(legend).getByText('sondage retenu')).toBeTruthy()
  })

  it('affiche la probabilité de qualification selon ses seuils, avec repli « < 1 % » sans incertitude', () => {
    render(chart(baseResult))

    const qualifCell = (label: RegExp, text: RegExp) => within(screen.getByLabelText(label)).getByText(text)

    // qualifProb >= 5 : valeur en % et texte renforcé.
    expect(qualifCell(/^1e : Martin/, /^77\s*%$/).className).toContain('text-ink-2')
    expect(qualifCell(/^2e : Durand/, /^62\s*%$/).className).toContain('text-ink-2')
    // 0,5 <= qualifProb < 5 : valeur en % mais texte attenué.
    expect(qualifCell(/^3e : Bernard/, /^3\s*%$/).className).toContain('text-ink-3')
    // qualifProb < 0,5 : « < 1 % ».
    expect(qualifCell(/^4e : Roux/, /^< 1 %$/).className).toContain('text-ink-3')
    // Sans incertitude (petit) : repli qualifProb = 0, donc « < 1 % » également.
    expect(qualifCell(/^5e : Petit/, /^< 1 %$/).className).toContain('text-ink-3')
  })

  it('masque les amortissements sous le seuil de 0,05 pt dans le détail projeté', async () => {
    render(chart(baseResult))

    const tip = await openTooltip(/^2e : Durand/)

    expect(within(tip).getByText('Vote utile')).toBeTruthy()
    expect(within(tip).getByText(/^−1,2\s*pt$/)).toBeTruthy()
    // reversionDelta = 0,01 et trendDelta = 0,02 : sous le seuil, les lignes sont absentes.
    expect(within(tip).queryByText('Amortissement précoce')).toBeNull()
    expect(within(tip).queryByText('Tendance amortie')).toBeNull()
    expect(within(tip).getByText('Score projeté avril 2027')).toBeTruthy()
    expect(within(tip).getByText(/^26,0\s*%$/)).toBeTruthy()
    // L'incertitude reste détaillée.
    expect(within(tip).getByText('Probabilité de victoire')).toBeTruthy()
  })

  it('détaille un candidat sans projection ni donneurs : replis sur le score et blocs absents', async () => {
    // Sans ligne firstRound pour « roux » : exerce le repli `?? e.score` (alimente un animate motion,
    // donc couvert à l'exécution seulement, sans assertion possible sur le style).
    const degraded = {
      ...baseResult,
      firstRound: baseResult.firstRound.filter((r) => r.candidateId !== 'roux'),
    }
    render(chart(degraded))

    const tip = await openTooltip(/^4e : Roux/)

    // projDelta absent : pas de bloc projection, score de base replié sur le score de l'entrant.
    expect(within(tip).getByText(/^14,0\s*%$/)).toBeTruthy()
    expect(within(tip).queryByText('Vote utile')).toBeNull()
    expect(within(tip).queryByText('Score projeté avril 2027')).toBeNull()
    // Incertitude présente : intervalle détaillé.
    expect(within(tip).getByText('Intervalle 80 % (P10–P90)')).toBeTruthy()
    // Candidat minor sans entrée dans minorDonors : hypothèses sans lui, mais pas de note de donneurs.
    expect(within(tip).getByText('Hypothèses sans Roux')).toBeTruthy()
    expect(within(tip).getByText('score imputé')).toBeTruthy()
    expect(within(tip).getByText(/Ajouté automatiquement par la synchronisation/)).toBeTruthy()
    expect(within(tip).queryByText(/pris à/)).toBeNull()
  })

  it('note les donneurs d’un petit candidat : filtre, top 3, paires exactes ou répartition par défaut', async () => {
    const view = render(chart(baseResult))

    const tip = await openTooltip(/^5e : Petit/)

    // Petit n'a pas d'incertitude : pas de bloc intervalle/probabilités.
    expect(within(tip).queryByText('Intervalle 80 % (P10–P90)')).toBeNull()
    // Bloc projection présent (deltas nuls) avec le format « ± », amortissements masqués.
    expect(within(tip).getByText('Vote utile')).toBeTruthy()
    expect(within(tip).getByText(/^±0,0\s*pt$/)).toBeTruthy()
    expect(within(tip).queryByText('Amortissement précoce')).toBeNull()

    // Donneurs : part < 0,005 filtrée (Faure), top 3 tronqué (Roux omis) d'où « … », paires citées.
    const note = within(tip).getByText(/pris à/)
    expect(note.textContent).toMatch(/Martin 50\s*%/)
    expect(note.textContent).toMatch(/Durand 30\s*%/)
    expect(note.textContent).toMatch(/Bernard 12\s*%/)
    expect(note.textContent).toMatch(/…/)
    expect(note.textContent).toMatch(/\(paires exactes dans Institut A, Institut B\)/)
    expect(note.textContent).not.toMatch(/Roux/)
    expect(note.textContent).not.toMatch(/Faure/)

    // Sans paire exacte : mention de la répartition par défaut (l'infobulle reste ouverte au rerender).
    const sansPaires = {
      ...baseResult,
      minorDonors: { ...baseResult.minorDonors, petit: { ...baseResult.minorDonors['petit']!, pairs: [] } },
    }
    view.rerender(chart(sansPaires))
    const updated = await screen.findByRole('tooltip')
    const note2 = within(updated).getByText(/pris à/)
    expect(note2.textContent).toMatch(/répartition par défaut : aucune paire exacte mono-candidat/)
    expect(note2.textContent).not.toMatch(/paires exactes dans/)

    // Au plus 3 donneurs au-dessus du seuil : pas de « … » de troncature.
    const deuxDonateurs = {
      ...baseResult,
      minorDonors: {
        ...baseResult.minorDonors,
        petit: {
          ...baseResult.minorDonors['petit']!,
          parts: [
            { id: 'martin', weight: 0.6 },
            { id: 'durand', weight: 0.4 },
          ],
        },
      },
    }
    view.rerender(chart(deuxDonateurs))
    const note3 = within(await screen.findByRole('tooltip')).getByText(/pris à/)
    expect(note3.textContent).toMatch(/Martin 60\s*%/)
    expect(note3.textContent).toMatch(/Durand 40\s*%/)
    expect(note3.textContent).not.toMatch(/…/)
  })
})
