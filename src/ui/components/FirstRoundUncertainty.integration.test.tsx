// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react'
import { act } from 'react'
import { frozenDataDecember } from '../../test/frozenData'
import { defaultSettings, simulate } from '../../domain/simulation/simulate'
import { FirstRoundUncertainty } from './FirstRoundUncertainty'

afterEach(cleanup)

describe('FirstRoundUncertainty (tableau d’incertitude du choix au 1er tour)', () => {
  it('affiche l’incertitude globale visible par défaut et replie le détail par candidat', () => {
    const res = simulate(frozenDataDecember, defaultSettings(), { monteCarloIterations: 1 })
    render(<FirstRoundUncertainty result={res} />)

    expect(screen.getByRole('heading', { name: 'Incertitude du choix au premier tour' })).toBeTruthy()
    expect(screen.getByText(/2 instituts sur 8 · non utilisé dans le calcul/)).toBeTruthy()

    // L'incertitude globale est visible d'emblée au-dessus du détail repliable
    const globalBar = screen.getByLabelText('Incertitude globale')
    expect(within(globalBar).getByText('Incertitude globale')).toBeTruthy()
    expect(within(globalBar).getByText(/40,0\s*%/)).toBeTruthy()
    expect(within(globalBar).getByText(/60,0\s*%/)).toBeTruthy()
    expect(within(globalBar).getByText(/35\s*%/)).toBeTruthy()
    expect(within(globalBar).getByText(/45\s*%/)).toBeTruthy()

    const globalIfop = within(globalBar).getByRole('link', { name: 'Ifop-Fiducial' }) as HTMLAnchorElement
    const globalElabe = within(globalBar).getByRole('link', { name: 'Elabe' }) as HTMLAnchorElement
    expect(globalIfop.href).toBe('https://www.ifopgroup.com/wp-content/uploads/2026/12/122961-resultats-ensemble.pdf')
    expect(globalElabe.href).toBe('https://elabe.fr/fichier-pdf/13399-les-francais-et-lelection-presidentielle-2027/')

    // Le reste du bloc (notes sur les sondeurs/candidats manquants et sources) reste visible
    expect(screen.getByText(/Non mesuré dans la dernière vague de :/)).toBeTruthy()
    expect(screen.getByText(/Sources et bases des instituts évaluant l’incertitude/)).toBeTruthy()

    // Le détail par candidat (sélecteur de tri + tableau) est replié par défaut
    const detailSummary = screen.getByText(/Détail par candidat \(/)
    const details = detailSummary.closest('details')!
    expect(details.open).toBe(false)

    // À l'ouverture du détail, le sélecteur et le tableau complet deviennent visibles
    act(() => fireEvent.click(detailSummary))
    expect(details.open).toBe(true)
    expect(within(details).getByText('Trier par')).toBeTruthy()

    const table = within(details).getByRole('table')
    const tableIfop = within(table).getByRole('link', { name: 'Ifop-Fiducial' }) as HTMLAnchorElement
    const tableElabe = within(table).getByRole('link', { name: 'Elabe' }) as HTMLAnchorElement
    expect(tableIfop.href).toBe('https://www.ifopgroup.com/wp-content/uploads/2026/12/122961-resultats-ensemble.pdf')
    expect(tableElabe.href).toBe('https://elabe.fr/fichier-pdf/13399-les-francais-et-lelection-presidentielle-2027/')

    const lePenRow = within(table).getByText('Le Pen').closest('tr')!
    expect(within(lePenRow).getByText(/16,5\s*%/)).toBeTruthy()
    expect(within(lePenRow).getByText(/83,5\s*%/)).toBeTruthy()
    expect(within(lePenRow).getByText(/15\s*%/)).toBeTruthy()
    expect(within(lePenRow).getByText(/18\s*%/)).toBeTruthy()

    const philippeRow = within(table).getByText('Philippe').closest('tr')!
    expect(within(philippeRow).getByText(/62,5\s*%/)).toBeTruthy()
    expect(within(philippeRow).getByText(/37,5\s*%/)).toBeTruthy()

    const lisnardRow = within(table).getByText('Lisnard').closest('tr')!
    expect(within(lisnardRow).getByText('(1 inst.)')).toBeTruthy()
    expect(within(lisnardRow).getByText(/54,0\s*%/)).toBeTruthy()
    expect(within(lisnardRow).getByText('—')).toBeTruthy()

    const footerRow = within(table).getByText('Ensemble des électeurs').closest('tr')!
    expect(within(footerRow).getByText(/40,0\s*%/)).toBeTruthy()
    expect(within(footerRow).getByText(/60,0\s*%/)).toBeTruthy()
    expect(within(footerRow).getByText(/35\s*%/)).toBeTruthy()
    expect(within(footerRow).getByText(/45\s*%/)).toBeTruthy()

    // Le tri par incertitude place Dupont-Aignan (77,0 %) en tête et Le Pen (16,5 %) en bas
    const bodyRowsBefore = table.querySelectorAll('tbody tr')
    expect(within(bodyRowsBefore[0] as HTMLElement).getByText('Le Pen')).toBeTruthy()

    act(() => fireEvent.click(within(details).getByRole('radio', { name: 'Incertitude' })))
    const bodyRowsAfter = table.querySelectorAll('tbody tr')
    expect(within(bodyRowsAfter[0] as HTMLElement).getByText('Dupont-Aignan')).toBeTruthy()
    expect(within(bodyRowsAfter[bodyRowsAfter.length - 1] as HTMLElement).getByText('Le Pen')).toBeTruthy()
  })

  it('garde la section avec une phrase unique si aucune vague active n’a la donnée, sans chiffres anciens', () => {
    const res = simulate(
      frozenDataDecember,
      { ...defaultSettings(), excludedPolls: ['ifop-fiducial-20261130', 'elabe-20261113'] },
      { monteCarloIterations: 1 },
    )
    const { container } = render(<FirstRoundUncertainty result={res} />)
    expect(screen.getByRole('heading', { name: 'Incertitude du choix au premier tour' })).toBeTruthy()
    // Les vagues du 30/11 et du 13/11 sont écartées : ne restent actives que des vagues antérieures sans saisie.
    expect(container.textContent).toMatch(/Pas encore disponible pour les vagues actuelles/)
    expect(container.textContent).not.toMatch(/\d\s*%/)
    expect(container.querySelector('table')).toBeNull()
  })

  it('cite les instituts qui ont une saisie mais dont la vague active n’en a pas', () => {
    const res = simulate(
      frozenDataDecember,
      { ...defaultSettings(), excludedPolls: ['ifop-fiducial-20261130', 'elabe-20261113'] },
      { monteCarloIterations: 1 },
    )
    render(<FirstRoundUncertainty result={{ ...res, choiceUncertaintyInstitutes: ['Odoxa', 'Ipsos bva'] }} />)
    expect(screen.getByText('Pas encore disponible pour les vagues actuelles de : Odoxa, Ipsos BVA.')).toBeTruthy()
  })

  it('sans institut ayant une saisie, la phrase ne cite personne', () => {
    const res = simulate(
      frozenDataDecember,
      { ...defaultSettings(), excludedPolls: ['ifop-fiducial-20261130', 'elabe-20261113'] },
      { monteCarloIterations: 1 },
    )
    render(<FirstRoundUncertainty result={{ ...res, choiceUncertaintyInstitutes: [] }} />)
    expect(screen.getByText('Pas encore disponible pour les vagues actuelles.')).toBeTruthy()
  })
})
