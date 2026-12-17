// @vitest-environment jsdom
// Tests de référence (golden master) du rendu HTML des deux pages (Simulateur et Méthodologie), en jsdom.
// Les données vivantes sont remplacées par les sondages figés du 10/12/2026 et la date est figée.
//
// Cible du `vi.mock` : aujourd'hui `src/data/schema` (importé par l'interface et par `src/hooks/useSimulation.ts`).
// Elle changera à la partie 1 du refactoring (déplacement des modules) ; l'instantané, lui, doit rester identique.
import { cleanup, render } from '@testing-library/react'
import { MotionConfig } from 'motion/react'
import * as Tooltip from '@radix-ui/react-tooltip'
import type { ReactNode } from 'react'
import { afterEach, beforeEach, vi } from 'vitest'
import { simulationData } from '../../data/schema'
import { defaultProjectionSettings } from '../../domain/polls/campaignProjection'
import { defaultSettings, simulate } from '../../domain/simulation/simulate'
import { useSettings } from '../../state/settingsStore'
import { Methodology } from '../../ui/pages/Methodology'
import { Simulator } from '../../ui/pages/Simulator'

vi.mock('../../data/schema', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../../data/schema')>()
  const { buildFrozenDecember } = await import('./frozenDecember')
  return { ...actual, simulationData: buildFrozenDecember(actual.parseData) }
})

/** HTML lisible (une balise par ligne) ; identifiants React/Radix (`useId`) neutralisés : ils dépendent de l'ordre des rendus. */
const toHtml = (container: HTMLElement) =>
  `${container.innerHTML
    .replace(/(?:radix-)?[«:]r[0-9a-z]+[»:]/g, '[id]')
    .replace(/></g, '>\n<')}\n`

/** Mêmes fournisseurs que `src/ui/main.tsx`. */
const Providers = ({ children }: { children: ReactNode }) => (
  <MotionConfig reducedMotion="user">
    <Tooltip.Provider delayDuration={150}>{children}</Tooltip.Provider>
  </MotionConfig>
)

const initialState = useSettings.getState()

beforeEach(() => {
  vi.stubGlobal(
    'ResizeObserver',
    class {
      observe() {}
      unobserve() {}
      disconnect() {}
    },
  )
  vi.useFakeTimers({ toFake: ['Date'] })
  vi.setSystemTime(new Date('2026-12-17T12:00:00Z'))
  localStorage.clear()
  useSettings.setState(initialState, true)
})

afterEach(() => {
  cleanup()
  vi.useRealTimers()
  vi.unstubAllGlobals()
})

const snapshot = (container: HTMLElement, name: string) =>
  expect(toHtml(container)).toMatchFileSnapshot(`./__snapshots__/pages/${name}.html`)

describe('rendu HTML des pages : instantanés de référence', () => {
  it('utilise bien les données figées (et pas les JSON vivants)', () => {
    expect(simulationData.polls.asOf).toBe('2026-12-10')
  })

  it('Simulateur, réglages par défaut', async () => {
    const result = simulate(simulationData, defaultSettings())
    const { container } = render(<Simulator result={result} onOpenSettings={() => {}} />, { wrapper: Providers })
    await snapshot(container, 'simulateur-defaut')
  })

  it('Simulateur, mode instantané et duel imposé', async () => {
    const settings = {
      ...defaultSettings(),
      projection: { ...defaultProjectionSettings(), enabled: false },
      selectedDuel: 'lepen|philippe',
    }
    useSettings.setState(settings)
    const { container } = render(<Simulator result={simulate(simulationData, settings)} onOpenSettings={() => {}} />, {
      wrapper: Providers,
    })
    await snapshot(container, 'simulateur-instantane-duel')
  })

  it('Méthodologie, réglages par défaut', async () => {
    const result = simulate(simulationData, defaultSettings())
    const { container } = render(<Methodology result={result} />, { wrapper: Providers })
    await snapshot(container, 'methodologie-defaut')
  })
})
