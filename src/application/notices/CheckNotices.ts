import { choiceUncertaintyKey } from '../../domain/choiceUncertainty/attach'
import type { Poll, PollSource, SecondRoundPoll } from '../../domain/shared/types'
import { DECLARED_STALE_DAYS, declaredTransfersAgeDays } from '../../domain/sync/freshness'
import { addSecondRoundNotices } from '../../domain/sync/links'
import type { NoticeEntry } from '../../domain/sync/links'
import { groupMissingByWave, preferredSource } from '../../domain/sync/noticeCheck'
import type { MissingNoIntentionWave } from '../../domain/sync/noticeCheck'
import type { SyncDataStore } from '../sync/ports'

export type NoticeCheckStore = Pick<SyncDataStore, 'readPolls' | 'readChoiceUncertainty' | 'readDeclaredTransfers'>

export interface NoticeIndexSource {
  /** Liste vide si la réponse n'est pas OK ; lève si la Commission est injoignable (le cas d'usage avertit). */
  fetchNotices(): Promise<NoticeEntry[]>
}

export interface CheckNoticesOptions {
  store: NoticeCheckStore
  notices: NoticeIndexSource
}

export interface NoticeCheckReport {
  /** Avertissements non bloquants (Commission injoignable : mode local). */
  warnings: string[]
  secondRound: {
    followed: number
    withNoIntention: number
    missing: number
    missingWaves: MissingNoIntentionWave[]
  }
  declaredTransfers: { updatedAt: string; ageDays: number; stale: boolean } | undefined
  firstRound: {
    followed: number
    withUncertainty: number
    withoutUncertainty: { poll: Poll; link: PollSource | undefined }[]
  }
}

/** Contrôle des notices de 2nd tour, de la fraîcheur des reports déclarés et des saisies d'incertitude du choix. */
export class CheckNotices {
  constructor(private readonly options: CheckNoticesOptions) {}

  async execute({ today, offline }: { today: string; offline: boolean }): Promise<NoticeCheckReport> {
    const polls = await this.options.store.readPolls()
    const choiceUncertainty = await this.options.store.readChoiceUncertainty()
    const declared = await this.options.store.readDeclaredTransfers()
    const entered = new Set(choiceUncertainty.entries.map((e) => choiceUncertaintyKey(e)))

    const warnings: string[] = []
    let notices: NoticeEntry[] = []
    if (!offline) {
      try {
        notices = await this.options.notices.fetchNotices()
      } catch (e) {
        warnings.push(`Commission des sondages injoignable (${e instanceof Error ? e.message : String(e)}), mode local.`)
      }
    }

    const enriched = addSecondRoundNotices(polls.secondRoundPolls, polls.polls, notices)
    const missing = enriched.filter((d: SecondRoundPoll) => !d.noIntention)
    const withUncertainty = polls.polls.filter((p) => entered.has(choiceUncertaintyKey({ institute: p.institute, fieldworkEnd: p.fieldwork.end })))
    const withoutUncertainty = polls.polls.filter((p) => !withUncertainty.includes(p))
    const ageDays = declared.updatedAt ? declaredTransfersAgeDays(declared.updatedAt, today) : 0

    return {
      warnings,
      secondRound: {
        followed: enriched.length,
        withNoIntention: enriched.length - missing.length,
        missing: missing.length,
        missingWaves: groupMissingByWave(missing),
      },
      declaredTransfers: declared.updatedAt
        ? { updatedAt: declared.updatedAt, ageDays, stale: ageDays > DECLARED_STALE_DAYS }
        : undefined,
      firstRound: {
        followed: polls.polls.length,
        withUncertainty: withUncertainty.length,
        withoutUncertainty: withoutUncertainty.map((poll) => ({ poll, link: preferredSource(poll) })),
      },
    }
  }
}
