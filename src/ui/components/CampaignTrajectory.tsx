import { useMemo, useState } from 'react'
import type { CandidateId, SimulationResult, TrajectoryPoint } from '../../domain/shared/types'
import { cand, colorVars } from '../candidates'
import { date, integer, pct } from '../format'

const W = 780
const H = 300
const PAD = { top: 18, right: 94, bottom: 32, left: 42 }
const PLOT_W = W - PAD.left - PAD.right
const PLOT_H = H - PAD.top - PAD.bottom

const shortMonthFmt = new Intl.DateTimeFormat('fr-FR', { month: 'short', year: '2-digit', timeZone: 'UTC' })
const shortMonth = (iso: string) => shortMonthFmt.format(new Date(`${iso}T00:00:00Z`))

interface Scale {
  minTs: number
  maxTs: number
  maxY: number
  xOf: (iso: string) => number
  yOf: (v: number) => number
  ticksX: { iso: string; x: number; label: string }[]
  ticksY: number[]
  nowX: number
}

const dayTs = (iso: string) => Date.parse(`${iso}T00:00:00Z`)

/** Score maximal affiché (au moins 35), cône P90 compris en mode projection. */
function peakScore(points: TrajectoryPoint[], tracked: CandidateId[], hasFuture: boolean): number {
  let peak = 35
  for (const pt of points) {
    for (const id of tracked) {
      peak = Math.max(peak, pt.scores[id] ?? 0, hasFuture ? (pt.p90?.[id] ?? 0) : 0)
    }
  }
  return peak
}

/** Échelles du graphique : dates sur l'axe X, scores sur l'axe Y, repères temporels (~2–3 mois) et horizontaux. */
function computeScale(
  points: TrajectoryPoint[],
  tracked: CandidateId[],
  asOf: string,
  hasFuture: boolean,
): Scale {
  const ts = points.map((p) => dayTs(p.date))
  const minT = ts[0] ?? dayTs(asOf)
  const maxT = ts.at(-1) ?? dayTs(asOf)
  const spanT = Math.max(1, maxT - minT)

  const ceilY = Math.min(60, Math.ceil(peakScore(points, tracked, hasFuture) / 5) * 5)

  const x = (iso: string) => PAD.left + ((dayTs(iso) - minT) / spanT) * PLOT_W
  const y = (v: number) => PAD.top + PLOT_H - (Math.max(0, Math.min(ceilY, v)) / ceilY) * PLOT_H

  const tickCount = 6
  const tx: Scale['ticksX'] = []
  for (let i = 0; i <= tickCount; i++) {
    const iso = new Date(minT + (spanT * i) / tickCount).toISOString().slice(0, 10)
    tx.push({ iso, x: PAD.left + (PLOT_W * i) / tickCount, label: shortMonth(iso) })
  }
  const stepY = ceilY > 40 ? 10 : 5
  const ty: number[] = []
  for (let v = 0; v <= ceilY; v += stepY) ty.push(v)

  return { minTs: minT, maxTs: maxT, maxY: ceilY, xOf: x, yOf: y, ticksX: tx, ticksY: ty, nowX: x(asOf) }
}

/** Tracé d'une courbe (segments « M/L ») sur les points qui ont un score pour le candidat. */
function linePath(list: TrajectoryPoint[], id: CandidateId, scale: Scale): string {
  let d = ''
  for (const pt of list) {
    const v = pt.scores[id]
    if (v === undefined) continue
    const cmd = d === '' ? 'M' : 'L'
    d += `${cmd}${scale.xOf(pt.date).toFixed(1)},${scale.yOf(v).toFixed(1)}`
  }
  return d
}

/** Cône P10–P90 d'un candidat (polygone fermé) ; chaîne vide s'il y a moins de deux points. */
function conePath(futurePoints: TrajectoryPoint[], id: CandidateId, scale: Scale): string {
  const valid = futurePoints.filter((pt) => pt.p10?.[id] !== undefined && pt.p90?.[id] !== undefined)
  if (valid.length < 2) return ''
  const upper = valid.map((pt) => `${scale.xOf(pt.date).toFixed(1)},${scale.yOf(pt.p90![id]!).toFixed(1)}`).join(' L')
  const lower = [...valid]
    .reverse()
    .map((pt) => `${scale.xOf(pt.date).toFixed(1)},${scale.yOf(pt.p10![id]!).toFixed(1)}`)
    .join(' L')
  return `M${upper} L${lower} Z`
}

/** Étiquettes de droite (évitement simple de chevauchement sur le score final). */
function spreadEndLabels(
  tracked: CandidateId[],
  lastPt: TrajectoryPoint,
  yOf: (v: number) => number,
): { id: CandidateId; score: number; y: number }[] {
  const endLabels = tracked
    .map((id) => ({ id, score: lastPt.scores[id] ?? 0, y: yOf(lastPt.scores[id] ?? 0) }))
    .sort((a, b) => a.y - b.y)
  for (let i = 1; i < endLabels.length; i++) {
    const prev = endLabels[i - 1]!
    const cur = endLabels[i]!
    if (cur.y - prev.y < 14) cur.y = prev.y + 14
  }
  return endLabels
}

/** Indice du point dont la date est la plus proche de `targetTs`. */
function nearestPointIndex(points: TrajectoryPoint[], targetTs: number): number {
  let bestIdx = 0
  let bestDist = Infinity
  points.forEach((pt, idx) => {
    const d = Math.abs(dayTs(pt.date) - targetTs)
    if (d < bestDist) {
      bestDist = d
      bestIdx = idx
    }
  })
  return bestIdx
}

const kindLabel = (kind: TrajectoryPoint['kind']) =>
  kind === 'history' ? 'historique lissé' : kind === 'now' ? 'aujourd’hui' : 'projection'

function TrajectoryHeader({ hasFuture, trajectory }: { hasFuture: boolean; trajectory: SimulationResult['trajectory'] }) {
  return (
    <div>
      <h2 id="trajectory-title" className="text-xl font-bold tracking-tight sm:text-2xl">
        {hasFuture ? 'Évolution et trajectoire vers avril 2027' : 'Évolution des intentions de vote'}
      </h2>
      <p className="mt-1 text-sm text-ink-2">
        {hasFuture
          ? `Projection structurelle jusqu’au ${date(trajectory.electionDate)} (vote utile par bloc sur ${integer(trajectory.historyPollCount)} vagues passées), avec cône d’incertitude à 80 %.`
          : `Courbe lissée sur ${integer(trajectory.historyPollCount)} vagues passées (demi-vie 14 j), arrêtée au ${date(trajectory.asOf)}.`}
      </p>
    </div>
  )
}

/** Sélecteur de candidat mis en avant (et cône d'incertitude 80 % en mode projection). */
function CandidatePicker({
  hasFuture,
  tracked,
  activeFocus,
  onFocus,
}: {
  hasFuture: boolean
  tracked: CandidateId[]
  activeFocus: CandidateId | null
  onFocus: (id: CandidateId) => void
}) {
  return (
    <div
      className="mt-4 flex flex-wrap items-center gap-1.5"
      role="group"
      aria-label={hasFuture ? 'Candidat mis en avant pour le cône d’incertitude' : 'Candidat mis en avant sur la courbe'}
    >
      <span className="mr-1 text-xs text-ink-3">{hasFuture ? 'Cône 80 % :' : 'Mettre en avant :'}</span>
      {tracked.map((id) => {
        const c = cand(id)
        const active = activeFocus === id
        return (
          <button
            key={id}
            type="button"
            onClick={() => onFocus(id)}
            aria-pressed={active}
            className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs font-medium transition-colors ${
              active
                ? 'border-ballpoint bg-ballpoint-soft text-ink'
                : 'border-rule bg-paper text-ink-2 hover:border-ink-3'
            }`}
          >
            <span style={colorVars(c)} className="cand-fill h-2 w-2 rounded-full" />
            {c.shortName}
          </button>
        )
      })}
    </div>
  )
}

/** Grille horizontale et graduations des scores. */
function GridLines({ scale }: { scale: Scale }) {
  return (
    <>
      {scale.ticksY.map((v) => (
        <g key={v}>
          <line
            x1={PAD.left}
            x2={W - PAD.right}
            y1={scale.yOf(v)}
            y2={scale.yOf(v)}
            className="stroke-rule"
            strokeWidth={1}
          />
          <text x={PAD.left - 8} y={scale.yOf(v) + 3.5} textAnchor="end" className="fill-ink-3 text-[10px]">
            {v} %
          </text>
        </g>
      ))}
    </>
  )
}

/** Zone future légèrement teintée (mode projection) et repère vertical « Aujourd'hui ». */
function TodayMarker({ nowX, hasFuture, asOf }: { nowX: number; hasFuture: boolean; asOf: string }) {
  return (
    <>
      {hasFuture && (
        <rect
          x={nowX}
          y={PAD.top}
          width={Math.max(0, W - PAD.right - nowX)}
          height={PLOT_H}
          className="fill-sunken/45"
        />
      )}
      <line
        x1={nowX}
        x2={nowX}
        y1={PAD.top}
        y2={PAD.top + PLOT_H}
        className="stroke-ink-3"
        strokeWidth={1.25}
        strokeDasharray="3 3"
      />
      <text
        x={nowX}
        y={PAD.top - 5}
        textAnchor={hasFuture ? 'middle' : 'end'}
        className="fill-ink-2 text-[10px] font-medium"
      >
        Aujourd’hui ({date(asOf)})
      </text>
    </>
  )
}

/** Courbes d'une série de points (traits pleins ou pointillés), le candidat mis en avant étant plus épais. */
function Curves({
  list,
  tracked,
  activeFocus,
  scale,
  keyPrefix,
  dashed,
}: {
  list: TrajectoryPoint[]
  tracked: CandidateId[]
  activeFocus: CandidateId | null
  scale: Scale
  keyPrefix: string
  dashed: boolean
}) {
  return (
    <>
      {tracked.map((id) => {
        const c = cand(id)
        const isFocus = activeFocus === id
        const d = linePath(list, id, scale)
        if (!d) return null
        return (
          <path
            key={`${keyPrefix}-${id}`}
            d={d}
            fill="none"
            style={{ stroke: 'var(--c)', ...colorVars(c) }}
            strokeWidth={isFocus ? 2.5 : 1.5}
            strokeOpacity={isFocus ? 1 : 0.65}
            {...(dashed ? { strokeDasharray: '5 4' } : {})}
          />
        )
      })}
    </>
  )
}

/** Étiquettes de droite à la date du 1er tour. */
function EndLabels({
  labels,
  activeFocus,
}: {
  labels: { id: CandidateId; score: number; y: number }[]
  activeFocus: CandidateId | null
}) {
  return (
    <>
      {labels.map(({ id, score, y }) => {
        const c = cand(id)
        const isFocus = activeFocus === id
        return (
          <text
            key={`lbl-${id}`}
            x={W - PAD.right + 6}
            y={Math.min(PAD.top + PLOT_H, Math.max(PAD.top + 8, y + 3.5))}
            className={`text-[11px] ${isFocus ? 'fill-ink font-semibold' : 'fill-ink-2'}`}
          >
            {c.shortName} {pct(score, 0)}
          </text>
        )
      })}
    </>
  )
}

/** Curseur au survol : ligne verticale et un point par candidat suivi. */
function HoverCursor({
  hovered,
  tracked,
  activeFocus,
  scale,
}: {
  hovered: TrajectoryPoint
  tracked: CandidateId[]
  activeFocus: CandidateId | null
  scale: Scale
}) {
  return (
    <g pointerEvents="none">
      <line
        x1={scale.xOf(hovered.date)}
        x2={scale.xOf(hovered.date)}
        y1={PAD.top}
        y2={PAD.top + PLOT_H}
        className="stroke-ballpoint"
        strokeWidth={1}
      />
      {tracked.map((id) => {
        const v = hovered.scores[id]
        if (v === undefined) return null
        return (
          <circle
            key={`dot-${id}`}
            cx={scale.xOf(hovered.date)}
            cy={scale.yOf(v)}
            r={activeFocus === id ? 4 : 2.5}
            style={colorVars(cand(id))}
            className="cand-svg stroke-surface"
            strokeWidth={1.5}
          />
        )
      })}
    </g>
  )
}

/** Lecture des scores à la date survolée. */
function HoverReadout({
  hovered,
  tracked,
  hasFuture,
  activeFocus,
}: {
  hovered: TrajectoryPoint
  tracked: CandidateId[]
  hasFuture: boolean
  activeFocus: CandidateId | null
}) {
  return (
    <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
      <span className="font-semibold text-ink">
        {date(hovered.date)} ({kindLabel(hovered.kind)}) :
      </span>
      {tracked.map((id) => {
        const v = hovered.scores[id]
        if (v === undefined) return null
        const lo = hovered.p10?.[id]
        const hi = hovered.p90?.[id]
        return (
          <span key={id} className="num">
            <strong>{cand(id).shortName}</strong> {pct(v)}
            {hasFuture &&
              activeFocus === id &&
              lo !== undefined &&
              hi !== undefined &&
              ` [${pct(lo, 0)}–${pct(hi, 0)}]`}
          </span>
        )
      })}
    </div>
  )
}

/** Aide de lecture affichée quand rien n'est survolé. */
function ReadingHelp({
  hasFuture,
  maxY,
  trajectory,
  daysRemaining,
}: {
  hasFuture: boolean
  maxY: number
  trajectory: SimulationResult['trajectory']
  daysRemaining: number
}) {
  return (
    <p className="text-ink-3">
      {hasFuture ? (
        <>
          Survolez la courbe pour lire les scores à chaque date. Trait plein : moyenne glissante des vagues publiées ;
          pointillés : trajectoire projetée jusqu’au {date(trajectory.electionDate)} (J−
          {daysRemaining}).
          {maxY > 0 && ' Le cône ombré représente l’intervalle à 80 % (P10–P90) du candidat sélectionné.'}
        </>
      ) : (
        <>
          Survolez la courbe pour lire les scores à chaque date. Trait plein : moyenne pondérée glissante des vagues
          publiées jusqu’au {date(trajectory.asOf)} (photographie actuelle, sans projection).
        </>
      )}
    </p>
  )
}

/** Candidat mis en avant : celui choisi s'il est suivi, sinon le premier suivi. */
const activeFocusOf = (focusedId: CandidateId | null, tracked: CandidateId[]): CandidateId | null =>
  focusedId && tracked.includes(focusedId) ? focusedId : (tracked[0] ?? null)

interface TrajectorySvgProps {
  points: TrajectoryPoint[]
  tracked: CandidateId[]
  activeFocus: CandidateId | null
  hasFuture: boolean
  scale: Scale
  asOf: string
  hovered: TrajectoryPoint | null
  onHoverIndex: (index: number | null) => void
}

/** Courbes, cône d'incertitude, repères et curseur de survol. */
function TrajectorySvg({
  points,
  tracked,
  activeFocus,
  hasFuture,
  scale,
  asOf,
  hovered,
  onHoverIndex,
}: TrajectorySvgProps) {
  const histPoints = points.filter((p) => p.kind === 'history' || p.kind === 'now')
  const futurePoints = points.filter((p) => p.kind === 'now' || p.kind === 'projection')
  const lastPt = points.at(-1)!
  const endLabels = spreadEndLabels(tracked, lastPt, scale.yOf)
  const cone = hasFuture && activeFocus ? conePath(futurePoints, activeFocus, scale) : ''

  const handlePointerMove = (e: React.PointerEvent<SVGSVGElement>) => {
    const rect = e.currentTarget.getBoundingClientRect()
    const svgX = ((e.clientX - rect.left) / rect.width) * W
    const ratio = (svgX - PAD.left) / PLOT_W
    if (ratio < -0.02 || ratio > 1.02) {
      onHoverIndex(null)
      return
    }
    const targetTs = scale.minTs + Math.max(0, Math.min(1, ratio)) * (scale.maxTs - scale.minTs)
    onHoverIndex(nearestPointIndex(points, targetTs))
  }

  return (
    <svg
      role="img"
      aria-label={`Trajectoire des intentions de vote du ${date(points[0]!.date)} au ${date(lastPt.date)}`}
      viewBox={`0 0 ${W} ${H}`}
      className="block h-auto w-full min-w-[560px] select-none"
      onPointerMove={handlePointerMove}
      onPointerLeave={() => onHoverIndex(null)}
    >
      <GridLines scale={scale} />
      <TodayMarker nowX={scale.nowX} hasFuture={hasFuture} asOf={asOf} />

      {/* Cône d'incertitude 80 % du candidat sélectionné (uniquement en mode projection) */}
      {cone && activeFocus && (
        <path d={cone} style={colorVars(cand(activeFocus))} className="cand-svg" fillOpacity={0.16} />
      )}

      {/* Courbes historiques (traits pleins) */}
      <Curves list={histPoints} tracked={tracked} activeFocus={activeFocus} scale={scale} keyPrefix="hist" dashed={false} />

      {/* Courbes futures (pointillés, uniquement en mode projection) */}
      {hasFuture && (
        <Curves list={futurePoints} tracked={tracked} activeFocus={activeFocus} scale={scale} keyPrefix="fut" dashed />
      )}

      <EndLabels labels={endLabels} activeFocus={activeFocus} />

      {/* Axe des dates */}
      {scale.ticksX.map((t) => (
        <text key={t.iso} x={t.x} y={H - 8} textAnchor="middle" className="fill-ink-3 text-[10px]">
          {t.label}
        </text>
      ))}

      {hovered && <HoverCursor hovered={hovered} tracked={tracked} activeFocus={activeFocus} scale={scale} />}
    </svg>
  )
}

/**
 * Graphique de trajectoire temporelle :
 * - courbes pleines : moyenne pondérée glissante des sondages passés (2025–2026) jusqu'à aujourd'hui ;
 * - ligne verticale « Aujourd'hui » ;
 * - en mode « Projection avril 2027 » uniquement : courbes en pointillés jusqu'au 1er tour et cône
 *   translucide représentant l'intervalle d'incertitude à 80 % (P10–P90) du candidat sélectionné.
 */
export function CampaignTrajectory({ result }: { result: SimulationResult }) {
  const { trajectory, projection } = result

  const [focusedId, setFocusedId] = useState<CandidateId | null>(null)
  const [hoverIndex, setHoverIndex] = useState<number | null>(null)

  const points = trajectory.points
  const tracked = trajectory.trackedIds
  const activeFocus = activeFocusOf(focusedId, tracked)
  const hasFuture = projection.enabled && points.some((p) => p.kind === 'projection')

  const scale = useMemo(
    () => computeScale(points, tracked, trajectory.asOf, hasFuture),
    [points, tracked, trajectory.asOf, hasFuture],
  )

  if (points.length < 2 || tracked.length === 0) return null

  const hovered = hoverIndex !== null ? (points[hoverIndex] ?? null) : null

  return (
    <section
      aria-labelledby="trajectory-title"
      className="rounded-xl bg-surface p-5 shadow-[var(--ballot-shadow)] sm:p-6"
    >
      <TrajectoryHeader hasFuture={hasFuture} trajectory={trajectory} />

      <CandidatePicker hasFuture={hasFuture} tracked={tracked} activeFocus={activeFocus} onFocus={setFocusedId} />

      <div className="mt-3 overflow-x-auto">
        <TrajectorySvg
          points={points}
          tracked={tracked}
          activeFocus={activeFocus}
          hasFuture={hasFuture}
          scale={scale}
          asOf={trajectory.asOf}
          hovered={hovered}
          onHoverIndex={setHoverIndex}
        />
      </div>

      {/* Bandeau de lecture au survol ou résumé de l'horizon */}
      <div className="mt-2 min-h-[2rem] text-xs text-ink-2" aria-live="polite">
        {hovered ? (
          <HoverReadout hovered={hovered} tracked={tracked} hasFuture={hasFuture} activeFocus={activeFocus} />
        ) : (
          <ReadingHelp
            hasFuture={hasFuture}
            maxY={scale.maxY}
            trajectory={trajectory}
            daysRemaining={projection.daysRemaining}
          />
        )}
      </div>
    </section>
  )
}
