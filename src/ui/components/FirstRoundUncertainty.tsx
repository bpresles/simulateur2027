import { useMemo, useState } from 'react'
import { summarizeChoiceUncertainty } from '../../domain/choiceUncertainty/summary'
import type { SimulationResult } from '../../domain/shared/types'
import { cand, colorVars } from '../candidates'
import { date, fieldwork, integer, pct, shownScore } from '../format'
import { Segmented } from './controls'

type Summary = ReturnType<typeof summarizeChoiceUncertainty>

/** Aucune vague active n'a la donnée : la section reste, sans jamais montrer les chiffres d'une vague précédente. */
function UncertaintyUnavailable({ summary }: { summary: Summary }) {
  return (
    <section
      aria-labelledby="first-round-uncertainty-title"
      className="rounded-xl bg-surface p-5 shadow-(--ballot-shadow) sm:p-6"
    >
      <h2 id="first-round-uncertainty-title" className="text-2xl font-bold tracking-tight">
        Incertitude du choix au premier tour
      </h2>
      <p className="mt-1.5 max-w-4xl text-sm text-ink-2">
        {summary.awaitingInstitutes.length > 0
          ? `Pas encore disponible pour les vagues actuelles de : ${summary.awaitingInstitutes.join(', ')}.`
          : 'Pas encore disponible pour les vagues actuelles.'}
      </p>
    </section>
  )
}

/** Incertitude globale (moyenne des instituts) et valeur de chaque institut. */
function OverallUncertainty({ summary }: { summary: Summary }) {
  if (summary.overallMean === null || summary.overallCertaintyMean === null) return null
  return (
      <div
        aria-label="Incertitude globale"
        className="mt-4 flex flex-wrap items-center justify-between gap-x-6 gap-y-2 rounded-lg border border-rule bg-paper/50 px-4 py-3 text-sm"
      >
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5">
          <span className="font-medium text-ink">Incertitude globale</span>
          <span
            aria-hidden
            className="h-2.5 w-24 shrink-0 overflow-hidden rounded-full bg-sunken"
          >
            <span
              className="block h-full rounded-full bg-hypo/80"
              style={{ width: `${Math.min(100, Math.max(0, summary.overallMean))}%` }}
            />
          </span>
          <span className="num font-semibold text-ink">{pct(summary.overallMean)}</span>
          <span className="text-ink-3">
            (<span className="num">{pct(summary.overallCertaintyMean)}</span> sûrs de leur choix)
          </span>
        </div>
        <ul className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-ink-2">
          {summary.measuringPolls.map((p) => (
            <li key={p.id} className="flex items-center gap-1.5">
              <a href={p.source.url} target="_blank" rel="noreferrer" className="link font-medium">
                {p.institute}
              </a>
              <span className="num font-semibold text-ink">{pct(p.overall, 0)}</span>
            </li>
          ))}
        </ul>
      </div>
  )
}


function UncertaintyBar({ value, tone }: { value: number; tone: string }) {
  return (
    <span
      aria-hidden
      className="hidden h-2.5 w-24 shrink-0 overflow-hidden rounded-full bg-sunken sm:inline-block"
    >
      <span className={`block h-full rounded-full ${tone}`} style={{ width: `${Math.min(100, Math.max(0, value))}%` }} />
    </span>
  )
}

/** Ligne d'un candidat : score T1, incertitude moyenne, certitude et valeur de chaque institut. */
function CandidateUncertaintyRow({
  row,
  summary,
  score,
}: {
  row: Summary['rows'][number]
  summary: Summary
  score: number
}) {
  const info = cand(row.candidateId)
  const partialCount = summary.measuringPolls.length > 1 && row.pollCount < summary.measuringPolls.length
  return (
    <tr className="border-b border-rule/60">
      <td className="py-2 pr-4">
        <div className="flex items-center gap-2 font-medium text-ink">
          <span style={colorVars(info)} className="cand-fill h-2.5 w-2.5 shrink-0 rounded-full" />
          <span>{info.shortName}</span>
          {partialCount && <span className="text-xs font-normal text-ink-3">({row.pollCount} inst.)</span>}
        </div>
      </td>
      <td className="num py-2 pr-4 text-right text-ink-2">{pct(score)}</td>
      <td className="py-2 pr-4">
        <div className="flex items-center justify-end gap-2.5">
          <UncertaintyBar value={row.uncertaintyMean} tone="bg-hypo/80" />
          <span className="num font-semibold text-ink">{pct(row.uncertaintyMean)}</span>
        </div>
      </td>
      <td className="num py-2 pr-4 text-right text-ink-2">{pct(row.certaintyMean)}</td>
      {summary.measuringPolls.map((p) => {
        const val = row.byPoll[p.id]
        return (
          <td key={p.id} className="num py-2 pl-3 text-right text-ink-2">
            {val !== null && val !== undefined ? pct(val, 0) : '—'}
          </td>
        )
      })}
    </tr>
  )
}

/** Ligne de pied : l'ensemble des électeurs. */
function OverallUncertaintyFooter({ summary }: { summary: Summary }) {
  if (summary.overallMean === null || summary.overallCertaintyMean === null) return null
  return (
    <tfoot>
      <tr className="border-t border-rule bg-paper/50 font-medium text-ink">
        <td className="py-2.5 pr-4">Ensemble des électeurs</td>
        <td className="num py-2.5 pr-4 text-right text-ink-3">—</td>
        <td className="py-2.5 pr-4">
          <div className="flex items-center justify-end gap-2.5">
            <UncertaintyBar value={summary.overallMean} tone="bg-ink-2/60" />
            <span className="num font-semibold">{pct(summary.overallMean)}</span>
          </div>
        </td>
        <td className="num py-2.5 pr-4 text-right">{pct(summary.overallCertaintyMean)}</td>
        {summary.measuringPolls.map((p) => (
          <td key={p.id} className="num py-2.5 pl-3 text-right">
            {pct(p.overall, 0)}
          </td>
        ))}
      </tr>
    </tfoot>
  )
}

type SortBy = 'score' | 'uncertainty'

/** Détail par candidat : tri, tableau des candidats et ligne « Ensemble des électeurs ». */
function CandidateDetails({
  result,
  summary,
  sortBy,
  onSortChange,
}: {
  result: SimulationResult
  summary: Summary
  sortBy: SortBy
  onSortChange: (sortBy: SortBy) => void
}) {
  const entrantsById = new Map(result.entrants.map((e) => [e.id, e]))
  const rows =
    sortBy === 'uncertainty'
      ? [...summary.rows].sort(
          (a, b) => b.uncertaintyMean - a.uncertaintyMean || b.firstRoundScore - a.firstRoundScore,
        )
      : summary.rows

  return (
    <details className="mt-4">
      <summary className="cursor-pointer text-sm font-medium text-ink-2 hover:text-ink">
        Détail par candidat ({rows.length} candidats)
      </summary>
      <div className="mt-3">
        <div className="mb-3 flex flex-wrap items-center justify-end gap-2.5">
          <span className="text-xs font-medium text-ink-3">Trier par</span>
          <Segmented<SortBy>
            label="Trier les candidats par"
            value={sortBy}
            onValueChange={onSortChange}
            options={[
              { value: 'score', label: 'Score 1er tour' },
              { value: 'uncertainty', label: 'Incertitude' },
            ]}
          />
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead>
              <tr className="border-b border-rule text-xs text-ink-3">
                <th className="py-2 pr-4 font-medium">Candidat</th>
                <th className="py-2 pr-4 text-right font-medium">Score T1</th>
                <th className="py-2 pr-4 text-right font-medium">Incertitude (moy.)</th>
                <th className="py-2 pr-4 text-right font-medium">Sûr de son choix</th>
                {summary.measuringPolls.map((p) => (
                  <th key={p.id} className="py-2 pl-3 text-right font-medium">
                    <a href={p.source.url} target="_blank" rel="noreferrer" className="link">
                      {p.institute}
                    </a>
                    <div className="num text-[0.7rem] font-normal text-ink-3">{date(p.fieldwork.end)}</div>
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {rows.map((row) => (
                <CandidateUncertaintyRow
                  key={row.candidateId}
                  row={row}
                  summary={summary}
                  score={shownScore(result, entrantsById.get(row.candidateId)!)}
                />
              ))}
            </tbody>
            <OverallUncertaintyFooter summary={summary} />
          </table>
        </div>
      </div>
    </details>
  )
}

/** Notes sous le tableau et sources des instituts. */
function UncertaintyFootnotes({ summary }: { summary: Summary }) {
  return (
    <>
      <div className="mt-3 space-y-1 text-xs text-ink-3">
        {summary.notMeasuringInstitutes.length > 0 && (
          <p>Non mesuré dans la dernière vague de : {summary.notMeasuringInstitutes.join(', ')}.</p>
        )}
        {summary.unmeasuredCandidates.length > 0 && (
          <p>
            Candidats non détaillés par ces instituts :{' '}
            {summary.unmeasuredCandidates.map((id) => cand(id).shortName).join(', ')}.
          </p>
        )}
        <p>
          Sous-échantillons par candidat parfois réduits (marges d’erreur plus larges) ; indicateur purement
          descriptif, non utilisé dans les tirages Monte-Carlo.
        </p>
      </div>

      <details className="mt-2.5 text-xs text-ink-3">
        <summary className="cursor-pointer font-medium text-ink-2">
          Sources et bases des instituts évaluant l’incertitude
        </summary>
        <ul className="mt-2 space-y-1.5">
          {summary.measuringPolls.map((p) => (
            <li key={p.id}>
              <strong className="font-medium text-ink">{p.institute}</strong> (
              <span className="num">{fieldwork(p.fieldwork)}</span>,{' '}
              <span className="num">{integer(p.sampleSize)}</span> pers.) —{' '}
              <a href={p.source.url} target="_blank" rel="noreferrer" className="link">
                {p.source.label}
              </a>
              . {p.note}
            </li>
          ))}
        </ul>
      </details>
    </>
  )
}

export function FirstRoundUncertainty({ result }: { result: SimulationResult }) {
  const [sortBy, setSortBy] = useState<SortBy>('score')

  const summary = useMemo(
    () => summarizeChoiceUncertainty(result.pollUsage, result.entrants, result.choiceUncertaintyInstitutes),
    [result.pollUsage, result.entrants, result.choiceUncertaintyInstitutes],
  )

  if (summary.measuringPolls.length === 0) return <UncertaintyUnavailable summary={summary} />
  if (summary.rows.length === 0) return null

  return (
    <section
      aria-labelledby="first-round-uncertainty-title"
      className="rounded-xl bg-surface p-5 shadow-(--ballot-shadow) sm:p-6"
    >
      <div className="flex flex-wrap items-baseline justify-between gap-x-6 gap-y-2">
        <h2 id="first-round-uncertainty-title" className="text-2xl font-bold tracking-tight">
          Incertitude du choix au premier tour
        </h2>
        <span className="text-xs text-ink-3">
          {summary.measuringPolls.length} institut{summary.measuringPolls.length > 1 ? 's' : ''} sur{' '}
          {summary.totalActivePolls} · non utilisé dans le calcul
        </span>
      </div>

      <p className="mt-1.5 max-w-4xl text-sm text-ink-2">
        Part des électeurs exprimant une intention de vote au 1er tour qui déclarent pouvoir encore changer
        d’avis d’ici au scrutin (complément à 100 % des électeurs « sûrs de leur choix »). Moyenne simple parmi
        les instituts publiant cet indicateur.
      </p>

      <OverallUncertainty summary={summary} />

      <CandidateDetails result={result} summary={summary} sortBy={sortBy} onSortChange={setSortBy} />

      <UncertaintyFootnotes summary={summary} />
    </section>
  )
}
