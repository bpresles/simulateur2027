import { waveLabel } from '../../domain/choiceUncertainty/extraction'
import { canonicalInstitute } from '../../domain/polls/identity'
import type { ChoiceUncertaintyData, PollHistoryData, PollsData } from '../../domain/shared/types'
import { SyncAbortedError } from '../../domain/sync/errors'
import { DECLARED_STALE_DAYS, declaredTransfersAgeDays } from '../../domain/sync/freshness'
import {
  appendChoiceUncertainty,
  choiceUncertaintyToExtract,
  detectChoiceUncertaintyToEnter,
  mergePollHistory,
  syncPolls,
  wavesWithoutChoiceUncertainty,
} from '../../domain/sync/syncPolls'
import type { SyncReport } from '../../domain/sync/syncPolls'
import type {
  ChoiceUncertaintyExtraction,
  PollPageSource,
  PublicationSource,
  SimulationDataValidator,
  SyncDataStore,
} from './ports'

export interface SyncPollsOptions {
  pollPage: PollPageSource
  publications: PublicationSource
  store: SyncDataStore
  validator: SimulationDataValidator
  extraction: ChoiceUncertaintyExtraction
}

export interface SyncOutcome {
  data: PollsData
  report: SyncReport
  history: PollHistoryData
  historyChanged: boolean
  choiceUncertainty: ChoiceUncertaintyData
  choiceUncertaintyChanged: boolean
  anyChanged: boolean
  extractedLabels: string[]
  extractionFailures: Map<string, string>
  extractionWarnings: string[]
  choiceUncertaintyPending: boolean
  warnings: string[]
}

/**
 * Synchronise sondages, historique et incertitude du choix avec les sources, et n'écrit les fichiers que si
 * les données changent. Lève SyncAbortedError si la page est injoignable ou son format non reconnu ; les
 * données invalides lèvent l'erreur de validation, avant toute écriture.
 */
export class SyncPolls {
  constructor(private readonly options: SyncPollsOptions) {}

  async execute({ today }: { today: string }): Promise<SyncOutcome> {
    const { pollPage, publications, store, validator, extraction } = this.options
    const readPage = await pollPage.fetch()
    const { links, warnings: linkWarnings } = await publications.fetchLinkSources()
    const warnings = [...linkWarnings]

    const current = await store.readPolls()
    const currentHistory = await store.readPollHistory()
    const currentChoiceUncertainty = await store.readChoiceUncertainty()
    validator.validate({ polls: current, choiceUncertainty: currentChoiceUncertainty, pollHistory: currentHistory })
    const result = syncPolls(current, readPage, today, links, currentChoiceUncertainty.entries)
    if (!result) {
      throw new SyncAbortedError('Aucun sondage de 1er tour reconnu sur la page Wikipedia (format modifié ?).')
    }
    const { data, report } = result
    const { data: historyData, changed: historyChanged } = mergePollHistory(currentHistory, report.history)

    // Incertitude du choix : extraction des rapports pour les vagues les plus récentes sans saisie, en ajout seulement.
    // Jamais bloquant : un échec devient un avertissement et l'alerte de saisie prend le relais.
    let nextChoiceUncertainty = currentChoiceUncertainty
    let choiceUncertaintyChanged = false
    const extractedLabels: string[] = []
    const extractionFailures = new Map<string, string>()
    const extractionWarnings: string[] = []
    try {
      const targets = choiceUncertaintyToExtract(data.polls, currentChoiceUncertainty.entries)
      const known = [...data.candidates, ...data.otherCandidates].map((c) => ({ id: c.id, name: c.name }))
      const outcome = await extraction.execute({ waves: targets, candidates: known })
      for (const w of outcome.warnings) {
        extractionFailures.set(w.institute, w.reason)
        extractionWarnings.push(`Incertitude du choix non extraite pour ${w.label} : ${w.reason}`)
      }
      const appended = appendChoiceUncertainty(currentChoiceUncertainty, outcome.entries)
      if (appended.added.length) {
        // Les saisies extraites passent la même validation que l'application, sinon elles sont écartées.
        try {
          validator.validate({ polls: data, choiceUncertainty: appended.data, pollHistory: historyData })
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
      extractionWarnings.push(
        `Extraction de l’incertitude du choix interrompue : ${e instanceof Error ? e.message : String(e)}`,
      )
    }
    // L'alerte ne voit que les vagues encore sans saisie après l'extraction.
    report.choiceUncertaintyToEnter = detectChoiceUncertaintyToEnter(
      data.polls,
      [...report.added, ...report.replaced],
      nextChoiceUncertainty.entries,
    )
    const choiceUncertaintyPending = wavesWithoutChoiceUncertainty(data.polls, nextChoiceUncertainty.entries).length > 0

    // Les données obtenues doivent passer la même validation que celle de l'application.
    validator.validate({ polls: data, choiceUncertainty: nextChoiceUncertainty, pollHistory: historyData })

    // Rappel non bloquant si les matrices de reports déclarés 2027 sont trop anciennes.
    const declaredUpdatedAt = (await store.readDeclaredTransfers()).updatedAt
    const age = declaredUpdatedAt ? declaredTransfersAgeDays(declaredUpdatedAt, today) : 0
    if (declaredUpdatedAt && age > DECLARED_STALE_DAYS) {
      warnings.push(
        `Reports déclarés 2027 (src/data/transfers-2027-declared.json) mis à jour il y a ${age} j (${declaredUpdatedAt}) : vérifier si de nouvelles matrices Harris/Ipsos/Ifop ont été publiées`,
      )
    }

    const anyChanged = report.changed || historyChanged || choiceUncertaintyChanged
    if (report.changed) await store.writePolls(data)
    if (historyChanged) await store.writePollHistory(historyData)
    if (choiceUncertaintyChanged) await store.writeChoiceUncertainty(nextChoiceUncertainty)

    return {
      data,
      report,
      history: historyData,
      historyChanged,
      choiceUncertainty: nextChoiceUncertainty,
      choiceUncertaintyChanged,
      anyChanged,
      extractedLabels,
      extractionFailures,
      extractionWarnings,
      choiceUncertaintyPending,
      warnings,
    }
  }
}
