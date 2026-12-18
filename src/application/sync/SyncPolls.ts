import { waveLabel } from '../../domain/choiceUncertainty/extraction'
import { canonicalInstitute } from '../../domain/polls/identity'
import type { ChoiceUncertaintyData, Poll, PollHistoryData, PollsData } from '../../domain/shared/types'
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

interface ExtractedChoiceUncertainty {
  choiceUncertainty: ChoiceUncertaintyData
  changed: boolean
  labels: string[]
  failures: Map<string, string>
  warnings: string[]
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
    const { pollPage, publications, store, validator } = this.options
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

    const extracted = await this.extractChoiceUncertainty(data, historyData, currentChoiceUncertainty)
    const {
      choiceUncertainty: nextChoiceUncertainty,
      changed: choiceUncertaintyChanged,
      labels: extractedLabels,
      failures: extractionFailures,
      warnings: extractionWarnings,
    } = extracted
    // L'alerte ne voit que les vagues encore sans saisie après l'extraction.
    report.choiceUncertaintyToEnter = detectChoiceUncertaintyToEnter(
      data.polls,
      [...report.added, ...report.replaced],
      nextChoiceUncertainty.entries,
    )
    const choiceUncertaintyPending = wavesWithoutChoiceUncertainty(data.polls, nextChoiceUncertainty.entries).length > 0

    // Les données obtenues doivent passer la même validation que celle de l'application.
    validator.validate({ polls: data, choiceUncertainty: nextChoiceUncertainty, pollHistory: historyData })

    const staleWarning = await this.staleDeclaredTransfersWarning(today)
    if (staleWarning) warnings.push(staleWarning)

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

  /** Rappel non bloquant si les matrices de reports déclarés 2027 sont trop anciennes. */
  private async staleDeclaredTransfersWarning(today: string): Promise<string | undefined> {
    const declaredUpdatedAt = (await this.options.store.readDeclaredTransfers()).updatedAt
    const age = declaredUpdatedAt ? declaredTransfersAgeDays(declaredUpdatedAt, today) : 0
    if (!declaredUpdatedAt || age <= DECLARED_STALE_DAYS) return undefined
    return `Reports déclarés 2027 (src/data/transfers-2027-declared.json) mis à jour il y a ${age} j (${declaredUpdatedAt}) : vérifier si de nouvelles matrices Harris/Ipsos/Ifop ont été publiées`
  }

  /**
   * Incertitude du choix : extraction des rapports pour les vagues les plus récentes sans saisie, en ajout seulement.
   * Jamais bloquant : un échec devient un avertissement et l'alerte de saisie prend le relais.
   */
  private async extractChoiceUncertainty(
    data: PollsData,
    historyData: PollHistoryData,
    current: ChoiceUncertaintyData,
  ): Promise<ExtractedChoiceUncertainty> {
    const result: ExtractedChoiceUncertainty = {
      choiceUncertainty: current,
      changed: false,
      labels: [],
      failures: new Map<string, string>(),
      warnings: [],
    }
    try {
      const targets = choiceUncertaintyToExtract(data.polls, current.entries)
      const known = [...data.candidates, ...data.otherCandidates].map((c) => ({ id: c.id, name: c.name }))
      const outcome = await this.options.extraction.execute({ waves: targets, candidates: known })
      for (const w of outcome.warnings) {
        result.failures.set(w.institute, w.reason)
        result.warnings.push(`Incertitude du choix non extraite pour ${w.label} : ${w.reason}`)
      }
      const appended = appendChoiceUncertainty(current, outcome.entries)
      if (appended.added.length) this.acceptAppended(result, data, historyData, targets, appended)
    } catch (e) {
      result.warnings.push(
        `Extraction de l’incertitude du choix interrompue : ${e instanceof Error ? e.message : String(e)}`,
      )
    }
    return result
  }

  /** Les saisies extraites passent la même validation que l'application, sinon elles sont écartées. */
  private acceptAppended(
    result: ExtractedChoiceUncertainty,
    data: PollsData,
    historyData: PollHistoryData,
    targets: Poll[],
    appended: ReturnType<typeof appendChoiceUncertainty>,
  ): void {
    try {
      this.options.validator.validate({ polls: data, choiceUncertainty: appended.data, pollHistory: historyData })
      result.choiceUncertainty = appended.data
      result.changed = true
      for (const e of appended.added) {
        const p = targets.find((t) => canonicalInstitute(t.institute) === canonicalInstitute(e.institute))!
        result.labels.push(waveLabel(p))
      }
    } catch (e) {
      result.warnings.push(
        `Incertitude du choix extraite mais invalide, écartée : ${e instanceof Error ? e.message.split('\n')[0] : String(e)}`,
      )
    }
  }
}
