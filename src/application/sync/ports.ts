import type {
  ChoiceUncertaintyData,
  DeclaredTransfersData,
  PollHistoryData,
  PollsData,
} from '../../domain/shared/types'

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
