import type { ExtractionOutcome, KnownCandidate } from '../../domain/choiceUncertainty/extraction'
import type {
  ChoiceUncertaintyData,
  DeclaredTransfersData,
  Poll,
  PollHistoryData,
  PollsData,
} from '../../domain/shared/types'
import type { LinkSources } from '../../domain/sync/links'
import type { PollPageReader } from '../../domain/sync/pollPage'

/** Fichiers JSON de `src/data/` : lus bruts (l'ordre des champs est conservé à la réécriture). */
export interface SyncDataStore {
  readPolls(): Promise<PollsData>
  readPollHistory(): Promise<PollHistoryData>
  readChoiceUncertainty(): Promise<ChoiceUncertaintyData>
  readDeclaredTransfers(): Promise<DeclaredTransfersData>
  writePolls(data: PollsData): Promise<void>
  writePollHistory(data: PollHistoryData): Promise<void>
  writeChoiceUncertainty(data: ChoiceUncertaintyData): Promise<void>
}

/** Même validation que l'application : lève l'erreur « Données invalides : … » telle quelle. */
export interface SimulationDataValidator {
  validate(input: { polls: PollsData; choiceUncertainty: ChoiceUncertaintyData; pollHistory: PollHistoryData }): void
}

export interface PollPageSource {
  /** Lève SyncAbortedError (« Wikipedia injoignable (…). » / « Wikipedia : HTTP 503. »). */
  fetch(): Promise<PollPageReader>
}

export interface PublicationSource {
  /** Notices de la Commission et flux des instituts, chacun facultatif : une source injoignable donne une liste vide et un avertissement. */
  fetchLinkSources(): Promise<{ links: LinkSources; warnings: string[] }>
}

/** Extraction de l'incertitude du choix depuis les rapports : jamais bloquante. */
export interface ChoiceUncertaintyExtraction {
  execute(input: { waves: Poll[]; candidates: readonly KnownCandidate[] }): Promise<ExtractionOutcome>
}
