// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react'
import type { ReactNode } from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { getMethodologyValidation } from '../composition/webValidation'
import type { SimulationResult } from '../domain/shared/types'
import { useSimulation } from '../hooks/useSimulation'
import { opaque } from '../test/mocks/opaque'
import { App } from './App'
import { SettingsSheet } from './components/SettingsSheet'
import { Methodology } from './pages/Methodology'
import { Simulator } from './pages/Simulator'
import { useRoute } from './router'
import { useTheme } from './theme'

vi.mock('../composition/web', () => ({ simulationData: { polls: { asOf: '2026-12-18' } } }))
vi.mock('../composition/webValidation', () => ({
  getMethodologyValidation: vi.fn(() => ({ marker: 'validation' })),
}))
vi.mock('../hooks/useSimulation', () => ({ useSimulation: vi.fn() }))
vi.mock('./format', () => ({ date: (iso: string) => `le ${iso}` }))
vi.mock('./router', () => ({ useRoute: vi.fn() }))
vi.mock('./theme', () => ({ useTheme: vi.fn() }))
vi.mock('./Link', () => ({
  Link: ({ to, current, children }: { to: string; current?: boolean; children: ReactNode }) => (
    <a href={to} aria-current={current ? 'page' : undefined}>
      {children}
    </a>
  ),
}))
vi.mock('./pages/Simulator', () => ({ Simulator: vi.fn(() => <p>page simulateur</p>) }))
vi.mock('./pages/Methodology', () => {
  const Methodology = vi.fn(() => <p>page méthodologie</p>)
  return { default: Methodology, Methodology }
})
vi.mock('./components/SettingsSheet', () => ({ SettingsSheet: vi.fn(() => null) }))

describe('App', () => {
  const result = opaque<SimulationResult>('result')
  const setPreference = vi.fn()

  beforeEach(() => {
    vi.clearAllMocks()
    vi.mocked(useSimulation).mockReturnValue(result)
    vi.mocked(useRoute).mockReturnValue('simulateur')
    vi.mocked(useTheme).mockReturnValue({ preference: 'system', setPreference })
  })
  afterEach(cleanup)

  it('page simulateur : navigation, pied de page et feuille de réglages fermée', () => {
    render(<App />)

    expect(screen.getByText('page simulateur')).toBeTruthy()
    expect(screen.queryByText('page méthodologie')).toBeNull()
    expect(vi.mocked(Methodology)).not.toHaveBeenCalled()
    expect(getMethodologyValidation).not.toHaveBeenCalled()
    expect(screen.getByRole('link', { name: 'Simulateur' }).getAttribute('aria-current')).toBe('page')
    expect(screen.getByRole('link', { name: 'Méthodologie' }).hasAttribute('aria-current')).toBe(false)
    expect(screen.getByText(/Données au le 2026-12-18/)).toBeTruthy()
    expect(vi.mocked(Simulator).mock.calls[0]![0]).toMatchObject({ result })
    expect(vi.mocked(SettingsSheet).mock.calls[0]![0]).toMatchObject({ open: false, result, tab: 'reports' })
  })

  it('page méthodologie : charge la page à la demande avec le résultat', async () => {
    vi.mocked(useRoute).mockReturnValue('methodologie')

    render(<App />)

    expect(await screen.findByText('page méthodologie')).toBeTruthy()
    expect(screen.queryByText('page simulateur')).toBeNull()
    expect(getMethodologyValidation).toHaveBeenCalledTimes(1)
    expect(vi.mocked(Methodology).mock.calls[0]![0]).toMatchObject({
      result,
      validation: { marker: 'validation' },
    })
    expect(screen.getByRole('link', { name: 'Méthodologie' }).getAttribute('aria-current')).toBe('page')
  })

  it.each([
    ['system', 'Thème auto', 'light'],
    ['light', 'Thème clair', 'dark'],
    ['dark', 'Thème sombre', 'system'],
  ] as const)('thème %s : bouton « %s », un clic passe à %s', (preference, label, next) => {
    vi.mocked(useTheme).mockReturnValue({ preference, setPreference })

    render(<App />)
    fireEvent.click(screen.getByRole('button', { name: `${label}, changer de thème` }))

    expect(setPreference).toHaveBeenCalledTimes(1)
    expect(setPreference).toHaveBeenCalledWith(next)
  })

  it('bouton Réglages : ouvre la feuille sur l\'onglet « reports »', () => {
    render(<App />)

    fireEvent.click(screen.getByRole('button', { name: 'Réglages' }))

    expect(vi.mocked(SettingsSheet).mock.lastCall![0]).toMatchObject({ open: true, tab: 'reports' })
  })

  it('le simulateur peut ouvrir la feuille sur un autre onglet, puis la fermer', () => {
    render(<App />)
    const simulatorProps = () => vi.mocked(Simulator).mock.lastCall![0] as Parameters<typeof Simulator>[0]
    const props = () => vi.mocked(SettingsSheet).mock.lastCall![0] as Parameters<typeof SettingsSheet>[0]
    act(() => simulatorProps().onOpenSettings('projection'))
    expect(props()).toMatchObject({ open: true, tab: 'projection' })

    act(() => props().onTabChange!('reports'))
    expect(props().tab).toBe('reports')

    act(() => props().onOpenChange(false))
    expect(vi.mocked(SettingsSheet).mock.lastCall![0]).toMatchObject({ open: false })
  })
})
