// @vitest-environment jsdom
// Tests unitaires ciblés de CampaignTrajectory : focus candidat, survol (curseur + lecture des scores),
// gardes de rendu, cône P10–P90 et repli du focus. Complète CampaignTrajectory.integration.test.tsx
// (pilotage par l'horizon global) sans le modifier. Chiffres issus de frozenDataDecember (figé) ou de
// fixtures synthétiques minimales — jamais des données vivantes resynchronisées.
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react'
import { act } from 'react'
import { defaultSettings, simulate } from '../../domain/simulation/simulate'
import type { CampaignTrajectoryData, SimulationResult, TrajectoryPoint } from '../../domain/shared/types'
import { frozenDataDecember } from '../../test/frozenData'
import { cand } from '../candidates'
import { date, pct } from '../format'
import { CampaignTrajectory } from './CampaignTrajectory'

// cand() lit les métadonnées dans composition/web : elles doivent venir du même instantané figé
// que la trajectoire, pas des JSON vivants resynchronisés.
vi.mock('../../composition/web', async () => {
  const { frozenDataDecember: frozen } = await import('../../test/frozenData')
  return { simulationData: frozen }
})

let res: SimulationResult

beforeAll(() => {
  // Monte-Carlo réduit à 1 itération : seuls les scores centraux et les bandes P10/P90 sont lus.
  res = simulate(frozenDataDecember, defaultSettings(), { monteCarloIterations: 1 })
})

afterEach(() => {
  cleanup()
  vi.restoreAllMocks()
})

/**
 * Result minimal : le composant ne lit que `trajectory` et `projection`.
 * Les ids candidats doivent être réels (`cand()` lève sur un id inconnu).
 */
function makeResult({
  points,
  trackedIds,
  projectionEnabled = false,
  daysRemaining = 0,
}: {
  points: TrajectoryPoint[]
  trackedIds: string[]
  projectionEnabled?: boolean
  daysRemaining?: number
}): SimulationResult {
  const trajectory: CampaignTrajectoryData = {
    asOf: '2026-12-10',
    electionDate: '2027-04-18',
    trackedIds,
    historyPollCount: 0,
    points,
  }
  return { trajectory, projection: { enabled: projectionEnabled, daysRemaining } } as SimulationResult
}

const getSvg = () => screen.getByRole('img', { name: /Trajectoire des intentions de vote/ })

/** jsdom retourne un rect nul : sans ce mock, rect.width = 0 → ratio NaN dans handlePointerMove. */
function mockSvgRect(svg: HTMLElement) {
  vi.spyOn(svg, 'getBoundingClientRect').mockReturnValue({
    left: 0,
    top: 0,
    width: 780,
    height: 300,
    right: 780,
    bottom: 300,
    x: 0,
    y: 0,
    toJSON: () => ({}),
  } as DOMRect)
}

/**
 * Géométrie interne du graphique, recalculée ici (constantes privées du composant) :
 * PAD.left = 42, PLOT_W = 644, viewBox W = 780. Coordonnée arrondie : l'init PointerEvent de
 * jsdom convertit clientX en entier (WebIDL long) ; l'arrondi (< 1 px) reste sans effet sur
 * nearestPointIndex, les points étant espacés d'au moins 5 jours.
 */
function clientXOfFactory(result: SimulationResult) {
  const points = result.trajectory.points
  const t0 = Date.parse(`${points[0]!.date}T00:00:00Z`)
  const t1 = Date.parse(`${points[points.length - 1]!.date}T00:00:00Z`)
  return (iso: string) => Math.round(42 + ((Date.parse(`${iso}T00:00:00Z`) - t0) / (t1 - t0)) * 644)
}

const readoutText = (container: HTMLElement) =>
  container.querySelector('[aria-live="polite"]')!.textContent ?? ''

describe('CampaignTrajectory : interactions ciblées', () => {
  it('bascule le candidat mis en avant au clic (aria-pressed, courbes épaissies, cône déplacé)', () => {
    const tracked = res.trajectory.trackedIds
    expect(tracked.length).toBeGreaterThanOrEqual(2)
    const { container } = render(<CampaignTrajectory result={res} />)
    const group = screen.getByRole('group', { name: /Candidat mis en avant/ })
    const buttons = tracked.map((id) => within(group).getByRole('button', { name: cand(id).shortName }))

    // Par défaut, activeFocusOf replie le focus sur le premier candidat suivi.
    expect(buttons[0]!.getAttribute('aria-pressed')).toBe('true')
    expect(buttons[1]!.getAttribute('aria-pressed')).toBe('false')

    // Hors survol, le seul path.cand-svg est le cône ; seules les courbes du focus sont épaissies (2,5).
    const focusedPaths = () => Array.from(container.querySelectorAll('path[stroke-width="2.5"]'))
    const coneD = () => container.querySelector('path.cand-svg')?.getAttribute('d')
    const pathsBefore = focusedPaths()
    expect(pathsBefore).toHaveLength(2) // courbe historique + courbe projetée du focus
    const coneBefore = coneD()
    expect(coneBefore).toBeTruthy()

    act(() => fireEvent.click(buttons[1]!))

    expect(buttons[1]!.getAttribute('aria-pressed')).toBe('true')
    expect(buttons[0]!.getAttribute('aria-pressed')).toBe('false')
    const pathsAfter = focusedPaths()
    expect(pathsAfter).toHaveLength(2)
    expect(pathsAfter[0]).not.toBe(pathsBefore[0])
    expect(pathsAfter[1]).not.toBe(pathsBefore[1])
    expect(coneD()).toBeTruthy()
    expect(coneD()).not.toBe(coneBefore)
  })

  it('au survol, lit les scores du point le plus proche (curseur, kind, intervalle P10–P90)', () => {
    const tracked = res.trajectory.trackedIds
    const { container } = render(<CampaignTrajectory result={res} />)
    const svg = getSvg()
    mockSvgRect(svg)
    const points = res.trajectory.points
    const clientXOf = clientXOfFactory(res)

    // Au repos : aide de lecture, pas de curseur.
    expect(readoutText(container)).toMatch(/Survolez la courbe/)
    expect(container.querySelectorAll('circle')).toHaveLength(0)

    const now = points.find((p) => p.kind === 'now')!
    const hist = points.find((p) => p.kind === 'history')!
    const proj = points.find((p) => p.kind === 'projection')!

    // Point « aujourd'hui » : date + kind + un point par suivi, le focus en plus grand (r = 4).
    act(() => fireEvent.pointerMove(svg, { clientX: clientXOf(now.date) }))
    expect(readoutText(container)).toContain(date(now.date))
    expect(readoutText(container)).toMatch(/aujourd’hui/)
    const radii = Array.from(container.querySelectorAll('circle')).map((c) => c.getAttribute('r'))
    expect(radii).toHaveLength(tracked.length)
    expect(radii.filter((r) => r === '4')).toHaveLength(1)
    expect(radii.filter((r) => r === '2.5')).toHaveLength(tracked.length - 1)

    // Point historique : kind « historique lissé », pas d'intervalle (l'historique n'a pas de P10/P90).
    act(() => fireEvent.pointerMove(svg, { clientX: clientXOf(hist.date) }))
    expect(readoutText(container)).toMatch(/historique lissé/)
    expect(readoutText(container)).not.toMatch(/\[/)
    // Les suivis sans score à cette date sont ignorés (cercle et lecture) — données figées :
    // le premier point historique ne teste pas tous les suivis.
    const missingAtHist = tracked.find((id) => hist.scores[id] === undefined)!
    expect(readoutText(container)).not.toContain(cand(missingAtHist).shortName)
    const expectedDots = tracked.filter((id) => hist.scores[id] !== undefined).length
    expect(container.querySelectorAll('circle')).toHaveLength(expectedDots)

    // Point de projection : l'intervalle affiché est exactement celui du candidat focalisé par défaut.
    act(() => fireEvent.pointerMove(svg, { clientX: clientXOf(proj.date) }))
    const focused = tracked[0]!
    const lo = proj.p10?.[focused]
    const hi = proj.p90?.[focused]
    expect(lo).toBeDefined()
    expect(hi).toBeDefined()
    expect(readoutText(container)).toMatch(/\(projection\)/)
    expect(readoutText(container)).toContain(cand(focused).shortName)
    expect(readoutText(container)).toContain(`[${pct(lo!, 0)}–${pct(hi!, 0)}]`)
  })

  it('efface le survol hors de la zone, le clamp aux bords et la sortie du pointeur', () => {
    const { container } = render(<CampaignTrajectory result={res} />)
    const svg = getSvg()
    mockSvgRect(svg)
    const points = res.trajectory.points
    const clientXOf = clientXOfFactory(res)
    const first = points[0]!
    const last = points[points.length - 1]!

    // Survol nominal puis sortie à gauche (ratio < -0.02) : retour à l'aide de lecture.
    act(() => fireEvent.pointerMove(svg, { clientX: clientXOf(last.date) }))
    expect(readoutText(container)).not.toMatch(/Survolez la courbe/)
    act(() => fireEvent.pointerMove(svg, { clientX: 10 }))
    expect(readoutText(container)).toMatch(/Survolez la courbe/)
    expect(container.querySelectorAll('circle')).toHaveLength(0)

    // Bord gauche dans la tolérance (ratio ∈ [-0.02, 0]) : clampé à 0 → premier point.
    act(() => fireEvent.pointerMove(svg, { clientX: 35 }))
    expect(readoutText(container)).toContain(date(first.date))
    expect(readoutText(container)).toMatch(/historique lissé/)

    // Bord droit dans la tolérance (ratio ∈ [1, 1.02]) : clampé à 1 → dernier point.
    act(() => fireEvent.pointerMove(svg, { clientX: 690 }))
    expect(readoutText(container)).toContain(date(last.date))
    expect(readoutText(container)).toMatch(/\(projection\)/)

    // Sortie à droite (ratio > 1.02) : effacé.
    act(() => fireEvent.pointerMove(svg, { clientX: 740 }))
    expect(readoutText(container)).toMatch(/Survolez la courbe/)

    // Sortie du pointeur : React 19 synthétise onPointerLeave depuis l'événement natif pointerout
    // (registerDirectEvent("onPointerLeave", ["pointerout", "pointerover"])), pas depuis pointerleave.
    act(() => fireEvent.pointerMove(svg, { clientX: clientXOf(first.date) }))
    expect(container.querySelectorAll('circle').length).toBeGreaterThan(0)
    act(() => fireEvent.pointerOut(svg, { relatedTarget: document.body }))
    expect(readoutText(container)).toMatch(/Survolez la courbe/)
    expect(container.querySelectorAll('circle')).toHaveLength(0)
  })

  it('ne rend rien sans au moins deux points ou sans candidat suivi', () => {
    const pt = (d: string, kind: TrajectoryPoint['kind']): TrajectoryPoint => ({
      date: d,
      kind,
      scores: { lepen: 30, melenchon: 20 },
    })

    // Aucun point : computeScale tourne quand même avant la garde (branches `?? dayTs(asOf)`).
    const empty = render(<CampaignTrajectory result={makeResult({ points: [], trackedIds: ['lepen'] })} />)
    expect(empty.container.firstChild).toBeNull()
    empty.unmount()

    // Un seul point : span temporel nul (Math.max(1, maxT - minT)).
    const single = render(
      <CampaignTrajectory
        result={makeResult({ points: [pt('2026-12-10', 'now')], trackedIds: ['lepen'] })}
      />,
    )
    expect(single.container.firstChild).toBeNull()
    single.unmount()

    // Aucun candidat suivi.
    const noTracked = render(
      <CampaignTrajectory
        result={makeResult({
          points: [pt('2026-11-01', 'history'), pt('2026-12-10', 'now')],
          trackedIds: [],
        })}
      />,
    )
    expect(noTracked.container.firstChild).toBeNull()
  })

  it("n'affiche le cône 80 % que si au moins deux points futurs portent des bornes P10/P90", () => {
    const trackedIds = ['lepen', 'melenchon']
    const history: TrajectoryPoint = {
      date: '2026-11-01',
      kind: 'history',
      scores: { lepen: 30, melenchon: 20 },
    }
    const now: TrajectoryPoint = {
      date: '2026-12-10',
      kind: 'now',
      scores: { lepen: 31, melenchon: 21 },
      p10: { lepen: 29, melenchon: 19 },
      p90: { lepen: 33, melenchon: 23 },
    }
    const proj = (d: string, lepen: number, melenchon: number, withBand: boolean): TrajectoryPoint => ({
      date: d,
      kind: 'projection',
      scores: { lepen, melenchon },
      ...(withBand
        ? {
            p10: { lepen: lepen - 2, melenchon: melenchon - 2 },
            p90: { lepen: lepen + 2, melenchon: melenchon + 2 },
          }
        : {}),
    })

    // Mode projection actif (titre dédié, courbes pointillées) mais un seul point futur borné (« now ») :
    // conePath exige au moins deux points P10/P90 → pas de cône.
    const withoutCone = render(
      <CampaignTrajectory
        result={makeResult({
          points: [history, now, proj('2027-02-10', 32, 22, false), proj('2027-04-18', 33, 23, false)],
          trackedIds,
          projectionEnabled: true,
          daysRemaining: 129,
        })}
      />,
    )
    expect(screen.getByRole('heading', { name: /trajectoire vers avril 2027/ })).toBeTruthy()
    expect(withoutCone.container.querySelectorAll('path[stroke-dasharray="5 4"]').length).toBeGreaterThan(0)
    expect(withoutCone.container.querySelector('path.cand-svg')).toBeNull()
    withoutCone.unmount()

    // Bornes P10/P90 sur « now » et les deux projections : le cône (polygone fermé) apparaît.
    const withCone = render(
      <CampaignTrajectory
        result={makeResult({
          points: [history, now, proj('2027-02-10', 32, 22, true), proj('2027-04-18', 33, 23, true)],
          trackedIds,
          projectionEnabled: true,
          daysRemaining: 129,
        })}
      />,
    )
    const cone = withCone.container.querySelector('path.cand-svg')
    expect(cone).toBeTruthy()
    expect(cone!.getAttribute('d')).toMatch(/^M.*Z$/)
  })

  it('replie le focus sur le premier suivi si le candidat focalisé sort des suivis (rerender)', () => {
    const tracked = res.trajectory.trackedIds
    expect(tracked.length).toBeGreaterThanOrEqual(2)
    const first = tracked[0]!
    const focused = tracked[1]!
    const { container, rerender } = render(<CampaignTrajectory result={res} />)
    const group = screen.getByRole('group', { name: /Candidat mis en avant/ })

    act(() => fireEvent.click(within(group).getByRole('button', { name: cand(focused).shortName })))
    expect(
      within(group)
        .getByRole('button', { name: cand(focused).shortName })
        .getAttribute('aria-pressed'),
    ).toBe('true')

    // Les suivis changent (ex. nouveau top 6 après un réglage) sans démonter le composant :
    // l'état local focusedId persiste, mais le candidat focalisé n'est plus dans tracked.
    const resB: SimulationResult = {
      ...res,
      trajectory: { ...res.trajectory, trackedIds: tracked.filter((id) => id !== focused) },
    }
    rerender(<CampaignTrajectory result={resB} />)

    // activeFocusOf replie sur tracked[0] : le bouton du premier suivi redevient pressé.
    expect(screen.queryByRole('button', { name: cand(focused).shortName })).toBeNull()
    const groupAfter = screen.getByRole('group', { name: /Candidat mis en avant/ })
    expect(
      within(groupAfter)
        .getByRole('button', { name: cand(first).shortName })
        .getAttribute('aria-pressed'),
    ).toBe('true')
    expect(container.querySelector('path.cand-svg')).toBeTruthy()
  })
})
