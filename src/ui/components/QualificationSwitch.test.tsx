// @vitest-environment jsdom
// Duels plausibles de second tour : rendu conditionnel (null si ≤ 1 duel), fréquences affichées
// (« < 1 % » sous 0,5 %) et sélection d'un duel dans le store de réglages. Résultat synthétique :
// seuls selectableDuels, secondRound.{a,b} et monteCarlo.iterations sont lus par le composant.
// composition/web est mocké hermétiquement (candidats factices) pour ne dépendre d'aucune donnée vivante.
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react'
import { act } from 'react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { SimulationResult } from '../../domain/shared/types'
import { useSettings } from '../../state/settingsStore'
import { QualificationSwitch } from './QualificationSwitch'

vi.mock('../../composition/web', () => ({
  simulationData: {
    polls: {
      candidates: [
        { id: 'alice', shortName: 'Alice', name: 'Alice A', color: '#111111', colorDark: '#222222' },
        { id: 'bob', shortName: 'Bob', name: 'Bob B', color: '#333333', colorDark: '#444444' },
        { id: 'carol', shortName: 'Carol', name: 'Carol C', color: '#555555', colorDark: '#666666' },
      ],
      otherCandidates: [],
      alliances: [],
    },
    transfers: { profiles: [] },
  },
}))

afterEach(() => {
  cleanup()
  act(() => useSettings.getState().resetAll())
})

function duel(id: string, a: string, b: string, frequency: number, pa = 48.6, pb = 51.4) {
  return { id, a, b, frequency, result: { pct: { a: pa, b: pb } } }
}

function resultWith(duels: ReturnType<typeof duel>[], active: [string, string] = ['alice', 'carol']) {
  return {
    selectableDuels: duels,
    secondRound: { a: active[0], b: active[1] },
    monteCarlo: { iterations: 2000 },
  } as unknown as SimulationResult
}

/** Trois duels : défaut (duels[0]), affiché (secondRound) et rare (fréquence < 0,5). */
function threeDuels() {
  return [
    duel('alice|bob', 'alice', 'bob', 30),
    duel('alice|carol', 'alice', 'carol', 8, 41.7, 58.3),
    duel('bob|carol', 'bob', 'carol', 0.3, 50, 50),
  ]
}

const group = () => screen.getByRole('radiogroup', { name: 'Duel de second tour affiché' })

describe('QualificationSwitch', () => {
  it('ne rend rien quand il y a au plus un duel sélectionnable', () => {
    const { container, rerender } = render(<QualificationSwitch result={resultWith([])} />)
    expect(container.firstChild).toBeNull()

    rerender(<QualificationSwitch result={resultWith([duel('alice|bob', 'alice', 'bob', 30)])} />)
    expect(container.firstChild).toBeNull()
  })

  it('affiche les duels, leurs fréquences et le duel actif', () => {
    render(<QualificationSwitch result={resultWith(threeDuels())} />)
    expect(screen.getByRole('heading', { name: 'Duels plausibles au second tour' })).toBeTruthy()
    expect(screen.getByText(/Fréquence > 30/)).toBeTruthy()
    expect(screen.getByText(/2\s000 simulations/)).toBeTruthy()

    const defaultDuel = within(group()).getByRole('radio', { name: /Alice – Bob/ })
    const activeDuel = within(group()).getByRole('radio', { name: /Alice – Carol/ })
    const rareDuel = within(group()).getByRole('radio', { name: /Bob – Carol/ })
    expect(defaultDuel.getAttribute('aria-checked')).toBe('false')
    expect(activeDuel.getAttribute('aria-checked')).toBe('true')
    expect(rareDuel.getAttribute('aria-checked')).toBe('false')

    // Fréquence ≥ 0,5 → pourcentage arrondi ; < 0,5 → « < 1 % ».
    expect(within(defaultDuel).getByText(/^30\s?%$/)).toBeTruthy()
    expect(within(rareDuel).getByText('< 1 %')).toBeTruthy()
    // Scores du duel affiché dans chaque item.
    expect(within(defaultDuel).getByText(/48,6\s?%/)).toBeTruthy()
    expect(within(defaultDuel).getByText(/51,4\s?%/)).toBeTruthy()
  })

  it('mémorise un duel non défaut dans le store et réinitialise sur le duel par défaut', () => {
    render(<QualificationSwitch result={resultWith(threeDuels())} />)

    // Duel ni défaut ni actif → son identifiant est mémorisé.
    act(() => fireEvent.click(within(group()).getByRole('radio', { name: /Bob – Carol/ })))
    expect(useSettings.getState().selectedDuel).toBe('bob|carol')

    // Duel par défaut (duels[0]) → retour au duel automatique (null).
    act(() => fireEvent.click(within(group()).getByRole('radio', { name: /Alice – Bob/ })))
    expect(useSettings.getState().selectedDuel).toBeNull()
  })

  it('ignore la déselection du duel actif (valeur vide émise par Radix)', () => {
    act(() => useSettings.getState().setSelectedDuel('bob|carol'))
    render(<QualificationSwitch result={resultWith(threeDuels(), ['bob', 'carol'])} />)

    // Le duel affiché et le store sont alignés : Radix émet '', le handler conserve la sélection.
    act(() => fireEvent.click(within(group()).getByRole('radio', { name: /Bob – Carol/ })))
    expect(useSettings.getState().selectedDuel).toBe('bob|carol')
  })
})
