// Mise en forme du compte rendu de la synchronisation : lignes de la console, Markdown des alertes et du résumé.
import { canonicalInstitute } from '../../src/domain/polls/identity'
import type { SyncOutcome } from '../../src/application/sync/SyncPolls'

const list = (items: string[], none: string) => (items.length ? items.join(', ') : none)

/** Lignes du compte rendu affiché dans la console. */
export function syncReportLines({ report, history, anyChanged, extractedLabels, extractionWarnings, warnings }: SyncOutcome): string[] {
  return [
    anyChanged ? `Données mises à jour au ${report.asOf}.` : 'Aucun changement dans les données.',
    `Période retenue : ${report.period}${report.officialList ? ' (liste officielle)' : ''}`,
    `Historique des vagues (2025–2027) : ${history.polls.length} sondages`,
    `Sondages ajoutés : ${list(report.added, 'aucun')}`,
    `Sondages mis à jour : ${list(report.replaced, 'aucun')}`,
    `Sondages retirés : ${list(report.removed, 'aucun')}`,
    `Duels de 2nd tour : ${report.secondRound}`,
    `Duels sans part sans intention de vote (à saisir d'après la notice) : ${list(report.missingNoIntention, 'aucun')}`,
    `Incertitude du choix extraite : ${list(extractedLabels, 'aucune')}`,
    ...extractionWarnings.map((w) => `Avertissement : ${w}`),
    `Incertitude du choix à saisir : ${list(report.choiceUncertaintyToEnter.map((m) => `${m.label} — ${m.url}`), 'aucune')}`,
    `Liens ajoutés : ${list(report.newLinks, 'aucun')}`,
    `Candidats ajoutés aux simulés (≥ 3 instituts, bloc/couleurs/reports par défaut à compléter) : ${list(report.promoted, 'aucun')}`,
    `Nouveaux candidats non simulés : ${list(report.newCandidates, 'aucun')}`,
    `Alertes structurelles : ${report.structuralAlerts.length ? report.structuralAlerts.join(' ; ') : 'aucune'}`,
    `Lignes écartées : ${report.skipped.length ? report.skipped.join(' ; ') : 'aucune'}`,
    ...(warnings.length ? [`Avertissements : ${warnings.join(' ; ')}.`] : []),
  ]
}

/** Corps de l'issue d'alerte structurelle. */
export function alertBody({ report, data }: SyncOutcome, today: string): string {
  return [
    `## Alertes structurelles détectées le ${today}`,
    '',
    'La synchronisation quotidienne des sondages a détecté un changement de structure de l’offre de candidatures nécessitant une vérification humaine (les sondages valides restent publiés normalement) :',
    '',
    ...report.structuralAlerts.map((a) => `- ${a}`),
    '',
    `Période active : **${report.period}** (${data.polls.length} sondages retenus).`,
  ].join('\n')
}

/** Corps de l'issue de saisie de l'incertitude du choix. */
export function choiceUncertaintyBody({ report, extractionFailures }: SyncOutcome, today: string): string {
  return [
    `## Incertitude du choix à saisir (synchronisation du ${today})`,
    '',
    'Une nouvelle vague d’un institut qui publie l’incertitude du choix au 1er tour est apparue, et l’extraction automatique de son rapport a échoué :',
    '',
    ...report.choiceUncertaintyToEnter.map((m) => {
      const reason = extractionFailures.get(canonicalInstitute(m.label.split(',')[0]!))
      return `- [${m.label}](${m.url})${reason ? ` — raison : ${reason}` : ''}`
    }),
    '',
    'La synchronisation retente l’extraction à chaque passage tant que la vague n’a pas de saisie, et ferme cette issue quand plus aucune vague n’est en attente. Pour saisir la donnée sans attendre, ajouter une entrée à `src/data/choice-uncertainty-2027.json` (tableau `entries`, ajout seulement) d’après le rapport de l’institut :',
    '',
    '```json',
    '{',
    '  "institute": "Ifop-Fiducial",',
    '  "fieldworkEnd": "AAAA-MM-JJ",',
    '  "overall": 30,',
    '  "byCandidate": { "lepen": 13, "melenchon": 21 },',
    '  "note": "Base et question posée.",',
    '  "source": { "label": "Rapport (page)", "url": "https://…" }',
    '}',
    '```',
    '',
    '`institute` et `fieldworkEnd` doivent correspondre au sondage de `src/data/polls-2027.json` (institut comparé après harmonisation des noms). `byCandidate` : part (%) de chaque candidat qui peut encore changer d’avis, avec les identifiants de `polls-2027.json`.',
  ].join('\n')
}

/** Résumé Markdown de l'étape : les lignes du compte rendu, avec des liens pour les notices et saisies manquantes. */
export function stepSummary({ report }: SyncOutcome, lines: string[]): string {
  const missingMd = report.missingNoIntentionNotices.length
    ? report.missingNoIntentionNotices.map((m) => `[${m.label}](${m.url})`).join(', ')
    : 'aucun'
  const toEnterMd = report.choiceUncertaintyToEnter.length
    ? report.choiceUncertaintyToEnter.map((m) => `[${m.label}](${m.url})`).join(', ')
    : 'aucune'
  const summaryLines = lines.map((l) =>
    l.startsWith('Duels sans part sans intention de vote')
      ? `Duels sans part sans intention de vote (notices) : ${missingMd}`
      : l.startsWith('Incertitude du choix à saisir')
        ? `Incertitude du choix à saisir : ${toEnterMd}`
        : l,
  )
  return `## Synchronisation des sondages\n\n${summaryLines.map((l) => `- ${l}`).join('\n')}\n`
}
