import type { CandidacyWeightsComparison as CandidacyWeightsComparisonData } from '../../domain/shared/types'
import { anyName } from '../candidates'
import { date, pct, pts } from '../format'

const th = 'border-b border-rule px-3 py-2 text-left font-medium'
const td = 'border-b border-rule/60 px-3 py-2'

/** Comparaison figée des poids de candidatures, sans modifier les réglages actifs. */
export function CandidacyWeightsComparison({
  comparison,
}: {
  comparison: CandidacyWeightsComparisonData
}) {
  const { current, uniform } = comparison.variants
  const rows = Object.values(current.candidates)
    .filter((stats) => stats.winProb > 0 || (uniform.candidates[stats.candidateId]?.winProb ?? 0) > 0)
    .sort((a, b) => b.winProb - a.winProb)
  const currentDuel = current.displayedDuel
  const uniformDuel = uniform.displayedDuel
  const duelDelta = uniformDuel.aWinProb - currentDuel.aWinProb

  return (
    <section aria-labelledby="candidacy-weights-title" className="mt-6">
      <h3 id="candidacy-weights-title" className="text-lg font-semibold text-ink">
        Poids des scénarios de candidatures : actuels contre uniformes
      </h3>
      <p className="mt-2 text-sm leading-relaxed text-ink-2">
        {comparison.description} Comparaison reproductible sur les données au {date(comparison.dataAsOf)}, avec{' '}
        {comparison.iterations} tirages et la graine {comparison.seed}, produite par{' '}
        <code>scripts/evaluate-candidacy-weights.ts</code>.
      </p>

      <div className="mt-3 overflow-x-auto">
        <table className="w-full border-collapse text-sm">
          <caption className="pb-2 text-left text-ink-2">
            Probabilités de victoire globale, tous duels confondus
          </caption>
          <thead>
            <tr>
              <th className={th} scope="col">Candidat</th>
              <th className={`${th} text-right`} scope="col">Poids actuels</th>
              <th className={`${th} text-right`} scope="col">Poids uniformes</th>
              <th className={`${th} text-right`} scope="col">Écart</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((stats) => {
              const uniformStats = uniform.candidates[stats.candidateId]!
              return (
                <tr key={stats.candidateId}>
                  <th className={`${td} text-left font-medium`} scope="row">
                    {anyName(stats.candidateId)}
                  </th>
                  <td className={`${td} num text-right`}>{pct(stats.winProb, 2)}</td>
                  <td className={`${td} num text-right`}>{pct(uniformStats.winProb, 2)}</td>
                  <td className={`${td} num text-right`}>{pts(uniformStats.winProb - stats.winProb, 2)}</td>
                </tr>
              )
            })}
          </tbody>
        </table>
      </div>

      <p className="mt-3 text-sm leading-relaxed text-ink-2">
        <strong>Duel affiché {anyName(currentDuel.a)} – {anyName(currentDuel.b)} :</strong>{' '}
        {anyName(currentDuel.a)} gagne {pct(currentDuel.aWinProb, 2)} avec les poids actuels contre{' '}
        {pct(uniformDuel.aWinProb, 2)} avec les poids uniformes ({pts(duelDelta, 2)}). Score médian de{' '}
        {anyName(currentDuel.a)} : {pct(currentDuel.aScoreMedian, 2)} contre {pct(uniformDuel.aScoreMedian, 2)}.
      </p>
    </section>
  )
}
