// Synchronise src/data/polls-2027.json et src/data/polls-history-2027.json avec la page Wikipedia de la liste
// des sondages (bun run sync-polls), en y ajoutant les synthèses des instituts et les notices de la Commission
// des sondages. Extrait aussi l'incertitude du choix des rapports PDF d'Ifop-Fiducial et d'Elabe, en ajout seulement
// dans src/data/choice-uncertainty-2027.json (sans jamais faire échouer la synchronisation). N'écrit les fichiers
// que si les données changent ; échoue si la page est injoignable, si son format n'est plus reconnu ou si les
// données obtenues sont invalides.
import { ExtractChoiceUncertainty } from '../src/application/choiceUncertainty/ExtractChoiceUncertainty'
import { SyncPolls } from '../src/application/sync/SyncPolls'
import type { SyncOutcome } from '../src/application/sync/SyncPolls'
import { SyncAbortedError } from '../src/domain/sync/errors'
import { staticDataValidator } from '../src/infra/data/staticDataValidator'
import { createJsonDataFiles } from '../src/infra/node/data/jsonDataFiles'
import { appendOutput, appendSummary, writeIfConfigured } from '../src/infra/node/github/actionsOutputs'
import { createHttp } from '../src/infra/node/http/fetchText'
import { createReportFetcher } from '../src/infra/node/http/reportFetcher'
import { ghostscriptReader } from '../src/infra/node/pdf/ghostscript'
import { createPublicationSource } from '../src/infra/node/sources/publicationSource'
import { createWikipediaPageSource } from '../src/infra/node/sources/wikipediaPageSource'
import { reportReader } from '../src/infra/sources/reports'
import { alertBody, choiceUncertaintyBody, stepSummary, syncReportLines } from './presenters/syncReport'

// Wikipedia demande un user-agent qui permette de contacter l'auteur.
const USER_AGENT = 'simulateur2027-sync (+https://github.com/bpresles/simulateur2027)'

const http = createHttp({ userAgent: USER_AGENT })
const syncPolls = new SyncPolls({
  pollPage: createWikipediaPageSource({ http }),
  publications: createPublicationSource({ http }),
  store: createJsonDataFiles(),
  validator: staticDataValidator,
  extraction: new ExtractChoiceUncertainty({
    reports: createReportFetcher({ http }),
    pdf: ghostscriptReader,
    reader: reportReader,
  }),
})

const today = process.env.SYNC_DATE ?? new Date().toISOString().slice(0, 10)
const outcome = await syncPolls.execute({ today }).catch((e: unknown) => {
  if (e instanceof SyncAbortedError) {
    console.error(`${e.message} Données inchangées.`)
    process.exit(1)
  }
  throw e
})

/** Alertes, saisie à faire, sorties du workflow et résumé de l'étape. */
async function publishSyncOutputs(o: SyncOutcome, lines: string[]) {
  const hasAlerts = o.report.structuralAlerts.length > 0
  const toEnter = o.report.choiceUncertaintyToEnter.length > 0
  if (hasAlerts) await writeIfConfigured('SYNC_ALERTS_FILE', alertBody(o, today))
  if (toEnter) await writeIfConfigured('SYNC_CHOICE_UNCERTAINTY_FILE', choiceUncertaintyBody(o, today))
  await appendOutput('changed', o.anyChanged)
  await appendOutput('has_alerts', hasAlerts)
  await appendOutput('has_choice_uncertainty_to_enter', toEnter)
  await appendOutput('has_choice_uncertainty_pending', o.choiceUncertaintyPending)
  await appendSummary(stepSummary(o, lines))
}

const lines = syncReportLines(outcome)
console.log(lines.join('\n'))
await publishSyncOutputs(outcome, lines)
