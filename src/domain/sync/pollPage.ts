// Ce que la synchronisation attend de la lecture de la page des sondages (sans savoir comment elle est lue).
import type { HistoricalPoll, Poll, SecondRoundPoll } from '../shared/types'
import type { CandidateResolver } from '../polls/identity'

/** Fenêtre glissante par défaut (jours) pour relier deux sections consécutives (ex. fin décembre → début janvier). */
export const ROLLING_BRIDGE_DAYS = 21

export interface WikipediaPolls {
  /** Période la plus récente du 1er tour : titre de sa section et premier jour. */
  period: { label: string; start: string }
  /** Vrai dès que ≥ 3 instituts publient dans la section « liste officielle » des candidats. */
  officialList: boolean
  /** Sondages de cette période, dans l'ordre de la page (une entrée par bloc institut / dates / échantillon). */
  polls: Poll[]
  /** Historique agrégé des vagues de 1er tour (depuis 2025) pour la trajectoire temporelle. */
  history: HistoricalPoll[]
  /** Duels de 2nd tour entre candidats simulés terminés depuis le début de la période. */
  secondRound: SecondRoundPoll[]
  /** Lignes de la période écartées, pour le rapport. */
  skipped: string[]
}

/** Commanditaire : absent des tableaux, déduit quand c'est possible du nom de la notice officielle. */
export const NO_SPONSOR = 'Non indiqué'

/** Lecteur d'une page de sondages déjà récupérée : mêmes paramètres que `fromWikipedia`, sans le texte. */
export type PollPageReader = (
  resolver: CandidateResolver,
  simulated: ReadonlySet<string>,
  rollingWindowDays?: number,
  rnIds?: ReadonlySet<string>,
) => WikipediaPolls | undefined
