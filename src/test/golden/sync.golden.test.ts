// Tests de référence (golden master) de la synchronisation des sondages : `syncPolls` sur la page Wikipédia figée
// (`src/test/wikipediaFixture.ts`) à partir des sondages figés du 18/10/2026, et des fonctions de sélection,
// d'alerte et d'incertitude du choix. Aucun JSON vivant, aucune date du jour (la date de synchronisation est passée en argument).
import type { Poll, PollsData, SecondRoundPoll } from '../../domain/shared/types'
import { fromWikipedia } from '../../infra/sources/wikipedia'
import { CandidateResolver } from '../../domain/polls/identity'
import {
  appendChoiceUncertainty,
  autoCandidate,
  choiceUncertaintyToExtract,
  detectChoiceUncertaintyToEnter,
  detectStructuralAlerts,
  keepNoIntention,
  latestPerInstitute,
  mergePollHistory,
  promoteTested,
  selectDuels,
  selectPolls,
  stableStringify,
  syncPolls as syncPollsFromPage,
  testedNewcomers,
  wavesWithoutChoiceUncertainty,
} from '../../domain/sync/syncPolls'
import { addSecondRoundNotices } from '../../domain/sync/links'
import { parseNoticeIndex } from '../../infra/sources/commissionNotices'
import { parseFeed } from '../../infra/sources/rssFeed'
import type { LinkSources } from '../../domain/sync/links'
import { frozenData, frozenDataDecember } from '../frozenData'
import { WIKITEXT } from '../wikipediaFixture'
import { serialize } from './serialize'
import { wikipediaPageReader } from '../../infra/sources/wikipedia'

// Adaptateur local : `syncPolls` reçoit un lecteur de page (`PollPageReader`) ; les tests lui passent le wikitext figé.
type SyncPollsRest = Parameters<typeof syncPollsFromPage> extends [unknown, unknown, ...infer R] ? R : never
const syncPolls = (current: PollsData, wikitext: string, ...rest: SyncPollsRest) =>
  syncPollsFromPage(current, wikipediaPageReader(wikitext), ...rest)


const snapshot = (value: unknown, name: string) =>
  expect(serialize(value)).toMatchFileSnapshot(`./__snapshots__/sync/${name}.json`)

const current = frozenData.polls
const TODAY = '2026-10-20'
const noticeLine = (id: number, title: string) =>
  `<p class="download-line"><a href="/notices/medias/fichiers/add/${id}" class="pdf_download" target="_blank">${title}</a></p>`
const feedItem = (title: string, link: string, pubDate: string) =>
  `<item><title><![CDATA[${title}]]></title><link>${link}</link><pubDate>${pubDate}</pubDate></item>`

// Extrait réduit de la liste des notices de la Commission des sondages.
const NOTICE_INDEX = `
<h2 class="notices-mois-titre" rel="pannel_1">Octobre 2026</h2>
<div id=pannel_1 class="notices-elements">
${noticeLine(2329, '10313 Pres IV IFOP LCI 15 octobre')}
${noticeLine(2325, '10310 Pres IV ODOXA 14 octobre')}
${noticeLine(2323, '10308 Pres IV YOUGOV 17 octobre')}
${noticeLine(2090, '10102 Mun Colombes CLUSTER 17 Facebook février')}
</div>`

describe('syncPolls : page Wikipédia figée', () => {
  it('synchronisation complète depuis les sondages du 18/10', async () => {
    await snapshot(syncPolls(current, WIKITEXT, TODAY), 'sync-complete')
  })

  it('seconde synchronisation identique : rien ne change', async () => {
    const first = syncPolls(current, WIKITEXT, TODAY)!
    const again = syncPolls(first.data, WIKITEXT, '2026-10-21')!
    expect(again.data).toBe(first.data)
    await snapshot(again.report, 'sync-seconde-identique')
  })

  it('part sans intention de vote saisie à la main : conservée', async () => {
    const first = syncPolls(current, WIKITEXT, TODAY)!
    const noIntention = {
      share: 32.5,
      base: 'inscrits' as const,
      source: { label: 'Notice (Commission des sondages)', url: 'https://example.org/notice.pdf' },
    }
    const entered = { ...first.data, secondRoundPolls: first.data.secondRoundPolls.map((d) => ({ ...d, noIntention })) }
    await snapshot(syncPolls(entered, WIKITEXT, '2026-10-21'), 'sync-sans-intention-conservee')
  })

  it('avec notices et publications des instituts', async () => {
    const notices = parseNoticeIndex(NOTICE_INDEX)
    const publications = {
      'Ifop-Fiducial': parseFeed(
        `<rss><channel>${feedItem('Intentions de vote à la présidentielle', 'https://www.ifopgroup.com/synthese', 'Thu, 15 Oct 2026 09:00:00 +0000')}</channel></rss>`,
      ),
      OpinionWay: parseFeed(
        `<rss><channel>${feedItem('Intentions de vote : vague d’octobre', 'https://www.opinion-way.com/synthese', 'Fri, 16 Oct 2026 09:00:00 +0000')}</channel></rss>`,
      ),
    }
    const links: LinkSources = { notices, publications }
    const result = syncPolls(current, WIKITEXT, TODAY, links)!
    await snapshot(
      {
        notices,
        publications,
        sync: result,
        secondRoundNotices: addSecondRoundNotices(result.data.secondRoundPolls, result.data.polls, notices),
      },
      'sync-avec-liens',
    )
  })

  it('avec des saisies d’incertitude du choix existantes (vague à saisir signalée)', async () => {
    await snapshot(
      syncPolls(current, WIKITEXT, TODAY, undefined, [{ institute: 'Ifop', fieldworkEnd: '2026-09-01' }]),
      'sync-incertitude-du-choix',
    )
  })

  it('depuis les sondages du 10/12 (autre période, autres candidats)', async () => {
    await snapshot(syncPolls(frozenDataDecember.polls, WIKITEXT, TODAY), 'sync-depuis-decembre')
  })

  it('page méconnaissable : aucune donnée produite', () => {
    expect(syncPolls(current, '== Page vide ==', TODAY)).toBeUndefined()
  })

  it('lecture de la page : sondages, duels, période', async () => {
    const resolver = new CandidateResolver(current.candidates, current.otherCandidates)
    const simulated = new Set(current.candidates.map((c) => c.id))
    const rnIds = new Set(current.candidates.filter((c) => c.isRN).map((c) => c.id))
    await snapshot({ page: fromWikipedia(WIKITEXT, resolver, simulated, 21, rnIds), others: resolver.others }, 'lecture-wikipedia')
  })
})

describe('sélection, part sans intention, alertes', () => {
  const imported = syncPolls(current, WIKITEXT, TODAY)!.data

  it('selectPolls, latestPerInstitute et selectDuels', async () => {
    await snapshot(
      {
        selected: selectPolls(current.polls, imported.polls, '2026-10-01'),
        selectedFromPreviousPeriod: selectPolls(current.polls, imported.polls, '2026-07-01'),
        latest: latestPerInstitute([...current.polls, ...imported.polls]).map((p) => p.id),
        duels: selectDuels([...current.secondRoundPolls, ...imported.secondRoundPolls]),
      },
      'selection',
    )
  })

  it('keepNoIntention reporte la saisie sur le duel identique seulement', async () => {
    const duels: SecondRoundPoll[] = imported.secondRoundPolls
    const noIntention = { share: 30, base: 'inscrits' as const, source: { label: 'Notice', url: 'https://example.org/n.pdf' } }
    const known = duels.map((d) => ({ ...d, noIntention }))
    const other = duels.map((d) => ({ ...d, fieldwork: { ...d.fieldwork, end: '2026-01-01' } }))
    await snapshot(
      { kept: keepNoIntention(known, duels), notKeptOtherDuel: keepNoIntention(other, duels), nothing: keepNoIntention([], duels) },
      'keep-no-intention',
    )
  })

  it('alertes structurelles : liste officielle, candidat absent, remplaçant fréquent, promotion', async () => {
    const replacing: Poll[] = ['A', 'B', 'C'].map((inst) => ({
      id: `${inst.toLowerCase()}-20270201`,
      institute: inst,
      sponsor: '',
      fieldwork: { start: '2027-01-30', end: '2027-02-01' },
      sampleSize: 1000,
      sources: [],
      hypotheses: [
        {
          id: 'H1',
          scores: { arthaud: 1, melenchon: 20, roussel: 2, tondelier: 4, glucksmann: 12, philippe: 18, retailleau: 8, 'dupont-aignan': 2, zemmour: 3, bardella: 30 },
          replacing: { bardella: 'lepen' },
        },
      ],
    }))
    const withReplacement = {
      ...current,
      otherCandidates: [...current.otherCandidates, { id: 'bardella', name: 'Jordan Bardella' }],
      polls: replacing,
    }
    await snapshot(
      {
        none: detectStructuralAlerts(current, [], false, false),
        officialList: detectStructuralAlerts(current, [], true, false),
        replacement: detectStructuralAlerts(withReplacement, [], true, false),
        promoted: detectStructuralAlerts(current, [current.candidates[0]!], false, false),
      },
      'alertes-structurelles',
    )
  })

  it('candidats apparus : testedNewcomers, autoCandidate, promoteTested', async () => {
    const [first, second] = current.candidates.filter((c) => !c.minor).map((c) => c.id) as [string, string]
    const poll = (id: string, scores: Record<string, number>): Poll => ({
      id,
      institute: id,
      sponsor: '',
      fieldwork: { start: '2026-10-10', end: '2026-10-11' },
      sampleSize: 1000,
      sources: [],
      hypotheses: [{ id: 'H1', scores }],
    })
    const polls = [
      poll('a', { [first]: 60, [second]: 30, nouveau: 10, rare: 2 }),
      poll('b', { [first]: 50, [second]: 40, nouveau: 10 }),
      poll('c', { [first]: 55, [second]: 35, nouveau: 10 }),
    ]
    const others = [
      { id: 'nouveau', name: 'Camille Nouveau' },
      { id: 'rare', name: 'Sam Rare' },
    ]
    const input = { ...current, candidates: current.candidates.filter((c) => !c.auto), otherCandidates: others, polls }
    await snapshot(
      {
        newcomers: testedNewcomers(polls, new Set([first, second])),
        auto: autoCandidate('x', 'X Candidat', polls, input.candidates),
        promoted: promoteTested(input),
      },
      'candidats-apparus',
    )
  })

  it('historique des sondages et comparaison indépendante de l’ordre des champs', async () => {
    const history = frozenDataDecember.pollHistory
    const incoming = history.polls.slice(0, 3).map((p) => ({ ...p, scores: { ...p.scores, lepen: p.scores.lepen! + 1 } }))
    const merged = mergePollHistory(history, incoming)
    expect(mergePollHistory(merged.data, incoming).changed).toBe(false)
    expect(stableStringify({ a: 1, b: { c: 2, d: 3 } })).toBe(stableStringify({ b: { d: 3, c: 2 }, a: 1 }))
    await snapshot({ changed: merged.changed, first: merged.data.polls.slice(0, 5), count: merged.data.polls.length }, 'historique')
  })
})

describe('incertitude du choix : vagues à saisir, à extraire, ajout seulement', () => {
  const polls = frozenDataDecember.polls.polls
  const entries = frozenDataDecember.choiceUncertainty.entries

  it('vagues à saisir, en attente et à extraire', async () => {
    const withoutOne = entries.filter((e) => e.fieldworkEnd !== entries[0]!.fieldworkEnd)
    await snapshot(
      {
        toEnter: detectChoiceUncertaintyToEnter(polls, polls.map((p) => p.id), withoutOne),
        toEnterOldEntryOnly: detectChoiceUncertaintyToEnter(polls, polls.map((p) => p.id), [{ institute: 'Ifop', fieldworkEnd: '2026-09-01' }]),
        toEnterNothingChanged: detectChoiceUncertaintyToEnter(polls, [], withoutOne),
        waiting: wavesWithoutChoiceUncertainty(polls, withoutOne).map((p) => p.id),
        waitingAll: wavesWithoutChoiceUncertainty(polls, entries).map((p) => p.id),
        toExtract: choiceUncertaintyToExtract(polls, withoutOne).map((p) => p.id),
        toExtractNone: choiceUncertaintyToExtract(polls, []).map((p) => p.id),
      },
      'incertitude-vagues',
    )
  })

  it('appendChoiceUncertainty : ajout en fin de fichier, doublons écartés', async () => {
    const base = { ...frozenDataDecember.choiceUncertainty, entries: entries.slice(0, 1) }
    const added = { ...entries[0]!, fieldworkEnd: '2027-01-02', overall: 11 }
    const duplicate = { ...entries[0]!, overall: 99 }
    await snapshot(
      {
        appended: appendChoiceUncertainty(base, [added, duplicate]),
        nothing: appendChoiceUncertainty(base, [duplicate]).added,
      },
      'incertitude-ajout',
    )
  })
})
