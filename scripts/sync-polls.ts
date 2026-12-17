// Synchronise src/data/polls-2027.json et src/data/polls-history-2027.json avec la page Wikipedia de la liste
// des sondages (bun run sync-polls), en y ajoutant les synthèses des instituts et les notices de la Commission
// des sondages. Extrait aussi l'incertitude du choix des rapports PDF d'Ifop-Fiducial et d'Elabe, en ajout seulement
// dans src/data/choice-uncertainty-2027.json (sans jamais faire échouer la synchronisation). N'écrit les fichiers
// que si les données changent ; échoue si la page est injoignable, si son format n'est plus reconnu ou si les
// données obtenues sont invalides.
import { appendFile, readFile, writeFile } from 'node:fs/promises'
import { parseData } from '../src/infra/data/parsers'
import { daysBetween } from '../src/domain/shared/dates'
import type { ChoiceUncertaintyData, PollHistoryData, PollsData } from '../src/domain/shared/types'
import { FEEDS, SYNTHESES } from '../src/domain/sync/sourceCatalog'
import { parseNoticeIndex } from '../src/infra/sources/commissionNotices'
import { parseFeed } from '../src/infra/sources/rssFeed'
import { wikipediaPageReader } from '../src/infra/sources/wikipedia'
import {
  appendChoiceUncertainty,
  choiceUncertaintyToExtract,
  detectChoiceUncertaintyToEnter,
  mergePollHistory,
  syncPolls,
  wavesWithoutChoiceUncertainty,
} from '../src/domain/sync/syncPolls'
import { canonicalInstitute } from '../src/domain/polls/identity'
import { extractChoiceUncertainty, waveLabel } from './extract-choice-uncertainty'
import choiceUncertainty from '../src/data/choice-uncertainty-2027.json'
import reference2012 from '../src/data/reference-2012.json'
import reference2017 from '../src/data/reference-2017.json'
import reference2022 from '../src/data/reference-2022.json'
import transfers from '../src/data/transfers-legislatives-2024.json'
import declaredTransfers from '../src/data/transfers-2027-declared.json'
import secondRoundDropout from '../src/data/second-round-dropout.json'
import secondRoundPollBias from '../src/data/second-round-poll-bias.json'

const POLLS_FILE = new URL('../src/data/polls-2027.json', import.meta.url)
const HISTORY_FILE = new URL('../src/data/polls-history-2027.json', import.meta.url)
const CHOICE_UNCERTAINTY_FILE = new URL('../src/data/choice-uncertainty-2027.json', import.meta.url)
const DECLARED_STALE_DAYS = 45

// Wikipedia demande un user-agent qui permette de contacter l'auteur.
const USER_AGENT = 'simulateur2027-sync (+https://github.com/bpresles/simulateur2027)'

const fail = (message: string): never => {
  console.error(`${message} Données inchangées.`)
  process.exit(1)
}

const today = process.env.SYNC_DATE ?? new Date().toISOString().slice(0, 10)
const res = await fetch(FEEDS.wikipedia.url, { headers: { 'user-agent': USER_AGENT } }).catch((e: unknown) =>
  fail(`Wikipedia injoignable (${e instanceof Error ? e.message : String(e)}).`),
)
if (!res.ok) fail(`Wikipedia : HTTP ${res.status}.`)
const wikitext = await res.text()

// Notices et flux des instituts : en parallèle, chacun facultatif.
const warnings: string[] = []
const optionalResponse = async (label: string, url: string): Promise<Response | null> => {
  try {
    const r = await fetch(url, { headers: { 'user-agent': USER_AGENT }, signal: AbortSignal.timeout(20_000) })
    if (!r.ok) throw new Error(`HTTP ${r.status}`)
    return r
  } catch (e) {
    warnings.push(`${label} injoignable (${e instanceof Error ? e.message : String(e)})`)
    return null
  }
}
const optional = async (label: string, url: string): Promise<string> =>
  (await (await optionalResponse(label, url))?.text()) ?? ''
const [noticeIndex, ...feeds] = await Promise.all([
  optional('Liste des notices de la Commission des sondages', FEEDS.notices.url),
  ...Object.entries(SYNTHESES).map(([institute, { url }]) => optional(`Flux ${institute}`, url)),
])
const links = {
  notices: parseNoticeIndex(noticeIndex!),
  publications: Object.fromEntries(
    Object.keys(SYNTHESES).map((institute, i) => [institute, parseFeed(feeds[i]!)]),
  ),
}

// Fichier brut : l'ordre des champs est conservé à l'écriture.
const current = JSON.parse(await readFile(POLLS_FILE, 'utf8')) as PollsData
const currentHistory = JSON.parse(await readFile(HISTORY_FILE, 'utf8')) as PollHistoryData
parseData({
  polls: current,
  choiceUncertainty,
  pollHistory: currentHistory,
  reference2022,
  reference2017,
  reference2012,
  transfers,
  declaredTransfers,
  secondRoundDropout,
  secondRoundPollBias,
})
const result = syncPolls(current, wikipediaPageReader(wikitext), today, links, choiceUncertainty.entries)
if (!result) fail('Aucun sondage de 1er tour reconnu sur la page Wikipedia (format modifié ?).')
const { data, report } = result!
const { data: historyData, changed: historyChanged } = mergePollHistory(currentHistory, report.history)

// Incertitude du choix : extraction des rapports pour les vagues les plus récentes sans saisie, en ajout seulement.
// Jamais bloquant : un échec devient un avertissement et l'alerte de saisie prend le relais.
const currentChoiceUncertainty = JSON.parse(await readFile(CHOICE_UNCERTAINTY_FILE, 'utf8')) as ChoiceUncertaintyData
let nextChoiceUncertainty = currentChoiceUncertainty
let choiceUncertaintyChanged = false
const extractedLabels: string[] = []
const extractionFailures = new Map<string, string>()
const extractionWarnings: string[] = []
try {
  const targets = choiceUncertaintyToExtract(data.polls, currentChoiceUncertainty.entries)
  const fetchReport = async (url: string, kind: 'html' | 'pdf') => {
    const r = await fetch(url, {
      headers: { 'user-agent': USER_AGENT, accept: kind === 'pdf' ? 'application/pdf,*/*' : 'text/html,*/*' },
      signal: AbortSignal.timeout(30_000),
    })
    if (!r.ok) throw new Error(`HTTP ${r.status}`)
    return r
  }
  const known = [...data.candidates, ...data.otherCandidates].map((c) => ({ id: c.id, name: c.name }))
  const outcome = await extractChoiceUncertainty(targets, known, fetchReport)
  for (const w of outcome.warnings) {
    extractionFailures.set(w.institute, w.reason)
    extractionWarnings.push(`Incertitude du choix non extraite pour ${w.label} : ${w.reason}`)
  }
  const appended = appendChoiceUncertainty(currentChoiceUncertainty, outcome.entries)
  if (appended.added.length) {
    // Les saisies extraites passent la même validation que l'application, sinon elles sont écartées.
    try {
      parseData({
        polls: data,
        choiceUncertainty: appended.data,
        pollHistory: historyData,
        reference2022,
        reference2017,
        reference2012,
        transfers,
        declaredTransfers,
        secondRoundDropout,
        secondRoundPollBias,
      })
      nextChoiceUncertainty = appended.data
      choiceUncertaintyChanged = true
      for (const e of appended.added) {
        const p = targets.find((t) => canonicalInstitute(t.institute) === canonicalInstitute(e.institute))!
        extractedLabels.push(waveLabel(p))
      }
    } catch (e) {
      extractionWarnings.push(
        `Incertitude du choix extraite mais invalide, écartée : ${e instanceof Error ? e.message.split('\n')[0] : String(e)}`,
      )
    }
  }
} catch (e) {
  extractionWarnings.push(`Extraction de l’incertitude du choix interrompue : ${e instanceof Error ? e.message : String(e)}`)
}
// L'alerte ne voit que les vagues encore sans saisie après l'extraction.
report.choiceUncertaintyToEnter = detectChoiceUncertaintyToEnter(
  data.polls,
  [...report.added, ...report.replaced],
  nextChoiceUncertainty.entries,
)
const choiceUncertaintyPending = wavesWithoutChoiceUncertainty(data.polls, nextChoiceUncertainty.entries).length > 0

// Les données obtenues doivent passer la même validation que celle de l'application.
parseData({
  polls: data,
  choiceUncertainty: nextChoiceUncertainty,
  pollHistory: historyData,
  reference2022,
  reference2017,
  reference2012,
  transfers,
  declaredTransfers,
  secondRoundDropout,
  secondRoundPollBias,
})

// Rappel non bloquant si les matrices de reports déclarés 2027 datent de plus de 45 jours.
const declaredUpdatedAt = (declaredTransfers as { updatedAt?: string }).updatedAt
if (declaredUpdatedAt && daysBetween(declaredUpdatedAt, today) > DECLARED_STALE_DAYS) {
  const age = Math.round(daysBetween(declaredUpdatedAt, today))
  warnings.push(
    `Reports déclarés 2027 (src/data/transfers-2027-declared.json) mis à jour il y a ${age} j (${declaredUpdatedAt}) : vérifier si de nouvelles matrices Harris/Ipsos/Ifop ont été publiées`,
  )
}

const anyChanged = report.changed || historyChanged || choiceUncertaintyChanged
const hasAlerts = report.structuralAlerts.length > 0
const list = (items: string[], none: string) => (items.length ? items.join(', ') : none)
const missingMd = report.missingNoIntentionNotices.length
  ? report.missingNoIntentionNotices.map((m) => `[${m.label}](${m.url})`).join(', ')
  : 'aucun'
const toEnterMd = report.choiceUncertaintyToEnter.length
  ? report.choiceUncertaintyToEnter.map((m) => `[${m.label}](${m.url})`).join(', ')
  : 'aucune'
const toEnter = report.choiceUncertaintyToEnter.length > 0
const lines = [
  anyChanged ? `Données mises à jour au ${report.asOf}.` : 'Aucun changement dans les données.',
  `Période retenue : ${report.period}${report.officialList ? ' (liste officielle)' : ''}`,
  `Historique des vagues (2025–2027) : ${historyData.polls.length} sondages`,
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

console.log(lines.join('\n'))

if (report.changed) await writeFile(POLLS_FILE, `${JSON.stringify(data, null, 2)}\n`)
if (historyChanged) await writeFile(HISTORY_FILE, `${JSON.stringify(historyData, null, 2)}\n`)
if (choiceUncertaintyChanged) {
  await writeFile(CHOICE_UNCERTAINTY_FILE, `${JSON.stringify(nextChoiceUncertainty, null, 2)}\n`)
}

if (hasAlerts && process.env.SYNC_ALERTS_FILE) {
  const alertBody = [
    `## Alertes structurelles détectées le ${today}`,
    '',
    'La synchronisation quotidienne des sondages a détecté un changement de structure de l’offre de candidatures nécessitant une vérification humaine (les sondages valides restent publiés normalement) :',
    '',
    ...report.structuralAlerts.map((a) => `- ${a}`),
    '',
    `Période active : **${report.period}** (${data.polls.length} sondages retenus).`,
  ].join('\n')
  await writeFile(process.env.SYNC_ALERTS_FILE, `${alertBody}\n`)
}

if (toEnter && process.env.SYNC_CHOICE_UNCERTAINTY_FILE) {
  const body = [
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
  await writeFile(process.env.SYNC_CHOICE_UNCERTAINTY_FILE, `${body}\n`)
}

if (process.env.GITHUB_OUTPUT) {
  await appendFile(
    process.env.GITHUB_OUTPUT,
    `changed=${anyChanged}\nhas_alerts=${hasAlerts}\nhas_choice_uncertainty_to_enter=${toEnter}\nhas_choice_uncertainty_pending=${choiceUncertaintyPending}\n`,
  )
}
if (process.env.GITHUB_STEP_SUMMARY) {
  const summaryLines = lines.map((l) =>
    l.startsWith('Duels sans part sans intention de vote')
      ? `Duels sans part sans intention de vote (notices) : ${missingMd}`
      : l.startsWith('Incertitude du choix à saisir')
        ? `Incertitude du choix à saisir : ${toEnterMd}`
        : l,
  )
  await appendFile(
    process.env.GITHUB_STEP_SUMMARY,
    `## Synchronisation des sondages\n\n${summaryLines.map((l) => `- ${l}`).join('\n')}\n`,
  )
}
