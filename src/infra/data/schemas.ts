import { z } from 'zod'
import type {
  CampaignPolls,
  CandidacyWeightsComparison,
  ChoiceUncertaintyData,
  DeclaredTransfersData,
  LegislativeDuelPolls2024Data,
  PollHistoryData,
  PollsData,
  Reference2012,
  Reference2017,
  Reference2022,
  SecondRoundDropoutData,
  SecondRoundPollBiasData,
  SecondRoundReferenceMatricesData,
  TransfersData,
} from '../../domain/shared/types'

const isoDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'date ISO AAAA-MM-JJ attendue')
const percent = z.number().min(0).max(100)
const bloc = z.enum(['gauche', 'centre', 'droite', 'extreme_droite'])
const profileId = z.enum(['lfi_rn', 'ecolo_ps_pcf_rn', 'ensemble_rn', 'lr_rn'])
const provenance = z.enum([
  'franceinfo',
  'publicsenat',
  'lcp',
  'presidentielles2017_2022',
  'presidentielles2007_2012',
  'declare2027',
  'derive',
  'transpose',
  'camp',
  'hypothese',
])
const sourceLink = z.object({ label: z.string(), url: z.url() })
const pollSource = sourceLink.extend({ kind: z.enum(['synthese', 'notice']).optional() })
const fieldwork = z.object({ start: isoDate, end: isoDate })
const scores = z.record(z.string(), percent)
const pollOrigin = z.enum(['manuel', 'mieuxvoter', '2027etmoi', 'wikipedia'])

export const pollsSchema: z.ZodType<PollsData> = z.object({
  asOf: isoDate,
  electionDate: isoDate,
  windowDays: z.number().int().positive(),
  period: z.object({ label: z.string(), start: isoDate }).optional(),
  officialList: z.boolean().optional(),
  collection: z.object({ description: z.string(), sources: z.array(sourceLink) }),
  candidates: z.array(
    z.object({
      id: z.string(),
      name: z.string(),
      shortName: z.string(),
      party: z.string(),
      bloc: bloc.nullable(),
      color: z.string().regex(/^#[0-9a-f]{6}$/i),
      colorDark: z.string().regex(/^#[0-9a-f]{6}$/i),
      duelProfile: profileId.nullable(),
      isRN: z.boolean().optional(),
      minor: z
        .object({
          transfers: z
            .array(
              z.object({
                id: z.string(),
                label: z.string(),
                parts: z.array(z.object({ id: z.string(), weight: z.number().positive() })).min(1),
                note: z.string(),
                sources: z.array(sourceLink).optional(),
              }),
            )
            .min(1),
        })
        .optional(),
      auto: z.boolean().optional(),
    }),
  ),
  otherCandidates: z.array(z.object({ id: z.string(), name: z.string() })),
  hypothesisSets: z.array(
    z.object({
      id: z.string(),
      label: z.string(),
      description: z.string(),
      default: z.boolean().optional(),
      require: z.array(z.string()),
      exclude: z.array(z.string()),
    }),
  ),
  alliances: z.array(
    z.object({
      id: z.string(),
      label: z.string(),
      description: z.string().optional(),
      members: z.array(z.string()).min(2),
      leader: z.string(),
    }),
  ),
  polls: z.array(
    z.object({
      id: z.string(),
      origin: pollOrigin.optional(),
      institute: z.string(),
      sponsor: z.string(),
      fieldwork,
      sampleSize: z.number().int().positive(),
      sources: z.array(pollSource).min(1),
      verified: z.string().optional(),
      note: z.string().optional(),
      hypotheses: z
        .array(
          z.object({
            id: z.string(),
            label: z.string().optional(),
            scores,
            replacing: z.record(z.string(), z.string()).optional(),
          }),
        )
        .min(1),
      // Saisie dans choice-uncertainty-2027.json, rattachée au chargement (attachChoiceUncertainty).
      choiceUncertainty: z.never({ error: 'à saisir dans choice-uncertainty-2027.json, pas dans polls-2027.json' }).optional(),
    }),
  ),
  secondRoundPolls: z.array(
    z.object({
      origin: pollOrigin.optional(),
      institute: z.string(),
      sponsor: z.string(),
      fieldwork,
      sampleSize: z.number().int().positive(),
      url: z.url(),
      scores,
      noIntention: z
        .object({
          share: percent,
          base: z.enum(['inscrits', 'votants']),
          undecided: percent.optional(),
          calculation: z.string().optional(),
          source: sourceLink,
        })
        .optional(),
    }),
  ),
})

export const choiceUncertaintySchema: z.ZodType<ChoiceUncertaintyData> = z.object({
  description: z.string(),
  entries: z.array(
    z.object({
      institute: z.string().min(1),
      fieldworkEnd: isoDate,
      overall: percent,
      byCandidate: z.record(z.string(), percent),
      note: z.string(),
      source: sourceLink,
    }),
  ),
})

/** Campagne d'une élection passée : fichiers dédiés 2017/2022, bloc inline de `reference-2012.json`. */
export const campaignPollsSchema: z.ZodType<CampaignPolls> = z.object({
  description: z.string(),
  windowDays: z.number().int().positive(),
  require: z.array(z.string()),
  exclude: z.array(z.string()),
  otherCandidates: z.array(z.object({ id: z.string(), name: z.string() })),
  source: sourceLink,
  polls: z.array(
    z.object({
      institute: z.string(),
      fieldwork,
      sampleSize: z.number().int().positive(),
      url: z.url(),
      hypotheses: z.array(z.object({ id: z.string(), label: z.string().optional(), scores })).min(1),
    }),
  ),
})

const pastElectionShape = {
  electionDate: isoDate,
  windowDays: z.number().int().positive(),
  description: z.string(),
  resultsSource: sourceLink,
  pollsSource: sourceLink,
  expressed: z.number().int().positive(),
  registered: z.number().int().positive(),
  voters: z.number().int().positive(),
  candidates: z.array(z.object({ id: z.string(), name: z.string(), votes: z.number().int().nonnegative() })),
  polls: z.array(
    z.object({
      institute: z.string(),
      sponsor: z.string().optional(),
      fieldwork,
      sampleSize: z.number().int().positive(),
      url: z.url(),
      scores,
    }),
  ),
  // Absent du noyau initial : validé quand il est fourni (racine de validation, tests, scripts).
  campaignPolls: campaignPollsSchema.optional(),
}

const secondRoundShape = z.object({
  registered: z.number().int().positive(),
  voters: z.number().int().positive(),
  blank: z.number().int().nonnegative(),
  invalid: z.number().int().nonnegative(),
  expressed: z.number().int().positive(),
  source: sourceLink,
})

export const referenceSchema: z.ZodType<Reference2022> = z.object({
  ...pastElectionShape,
  secondRound: secondRoundShape.extend({
    candidates: z.array(z.object({ id: z.string(), votes: z.number().int().nonnegative() })).min(2),
  }),
})

export const reference2012Schema: z.ZodType<Reference2012> = z.object({
  ...pastElectionShape,
  secondRound: z.object({
    registered: z.number().int().positive(),
    voters: z.number().int().positive(),
    blankOrInvalid: z.number().int().nonnegative(),
    expressed: z.number().int().positive(),
    candidates: z.array(z.object({ id: z.string(), votes: z.number().int().nonnegative() })).min(2),
    source: sourceLink,
  }),
})

export const reference2017Schema: z.ZodType<Reference2017> = z.object({
  ...pastElectionShape,
  secondRound: secondRoundShape.extend({
    candidates: z.array(z.object({ id: z.string(), votes: z.number().int().nonnegative() })).min(2),
  }),
})

const transferValuesSchema = z.object({ finalist: percent, rn: percent, abstention: percent })
const transferRow = transferValuesSchema.extend({
  camp: z.enum(['finalist', 'rn']).optional(),
  provenance: z.object({ finalist: provenance, rn: provenance, abstention: provenance }),
  note: z.string().optional(),
})
const fidelitySplitSchema = z.object({ loyal: percent, cross: percent, abstention: percent })
const blocRecord = <T extends z.ZodType>(value: T) => z.record(bloc, value)

export const transfersSchema: z.ZodType<TransfersData> = z.object({
  sources: z.record(
    provenance,
    z.object({ label: z.string(), description: z.string(), url: z.url().optional() }),
  ),
  completionRule: z.string(),
  fidelity: z.object({
    default: fidelitySplitSchema,
    byCandidate: z.record(z.string(), fidelitySplitSchema),
    note: z.string(),
  }),
  presidentialCenterRn: z.object({
    description: z.string(),
    defaultWeight: z.number().min(0).max(1),
    anchor2017Position: z.number(),
    elections: z.object({
      '2017': blocRecord(transferValuesSchema),
      '2022': blocRecord(transferValuesSchema),
    }),
    rows: blocRecord(transferRow),
  }),
  profiles: z.array(
    z.object({ id: profileId, label: z.string(), sourceDuel: z.string(), rows: blocRecord(transferRow) }),
  ),
  nonRnPresidential: z.object({
    description: z.string(),
    leftVsCenterRight: blocRecord(z.object({ left: percent, right: percent, abstention: percent })),
    sameSide: z.object({
      abstention: blocRecord(percent),
      affinity: blocRecord(blocRecord(z.number().min(0))),
    }),
  }),
})

export const declaredTransfersSchema: z.ZodType<DeclaredTransfersData> = z.object({
  description: z.string(),
  updatedAt: isoDate.optional(),
  sources: z.array(sourceLink).min(1),
  logitCorrection: z.object({
    description: z.string(),
    deltaFinalist: z.number(),
    deltaRn: z.number(),
  }),
  fidelity: z.object({
    default: fidelitySplitSchema,
    byCandidate: z.record(z.string(), fidelitySplitSchema),
    note: z.string(),
  }),
  profiles: z.record(
    profileId,
    blocRecord(
      transferValuesSchema.extend({
        camp: z.enum(['finalist', 'rn']).optional(),
        historicalFallback: z.boolean().optional(),
        note: z.string().optional(),
      }),
    ),
  ),
})

const presidentialRound = z.object({
  registered: z.number().int().positive(),
  voters: z.number().int().positive(),
  expressed: z.number().int().positive(),
  source: sourceLink,
})

const aggregatedProfile = z.object({
  label: z.string(),
  finalistBlocs: z.array(bloc).min(2),
  constituenciesCount: z.number().int().positive(),
  firstRoundExpressed: z.number().int().positive(),
  secondRoundExpressed: z.number().int().positive(),
  secondRoundVotes: z.object({ finalist: z.number().int().nonnegative(), rn: z.number().int().nonnegative() }),
  firstRoundVotesByBloc: blocRecord(z.number().int().nonnegative()),
})

const finalistShares = z.array(z.object({ id: z.string(), share: percent })).length(2)

const newVotersSchema = z.object({
  description: z.string(),
  ifop2022: z.object({
    description: z.string(),
    source: sourceLink.extend({ pages: z.string() }),
    abstainedFirstRound: finalistShares,
    abstainersVote: finalistShares,
    allVotersVote: finalistShares,
    abstainersWhoVotedShare: percent,
    roundingMargin: z.number().nonnegative(),
  }),
  insee: z.array(
    z.object({
      year: z.number().int(),
      bothRounds: percent,
      firstOnly: percent,
      secondOnly: percent,
      neither: percent,
      scope: z.string(),
      source: sourceLink,
    }),
  ),
  legislatives2024: z.object({
    constituencies: z.number().int().positive(),
    votersFirstRound: z.number().int().positive(),
    votersSecondRound: z.number().int().positive(),
    expressedFirstRound: z.number().int().positive(),
    expressedSecondRound: z.number().int().positive(),
    note: z.string(),
    sources: z.array(sourceLink).min(1),
  }),
  blankNullNote: z.string(),
})

export const secondRoundDropoutSchema: z.ZodType<SecondRoundDropoutData> = z.object({
  description: z.string(),
  newVoters: newVotersSchema,
  presidential: z.object({
    description: z.string(),
    elections: z.array(
      z.object({
        year: z.number().int(),
        duel: z.string(),
        rn: z.boolean(),
        firstRound: presidentialRound,
        secondRound: presidentialRound,
      }),
    ),
  }),
  legislatives2024: z.object({
    description: z.string(),
    method: z.string(),
    nuanceBlocs: blocRecord(z.array(z.string())),
    sources: z.array(sourceLink).min(1),
    profiles: z.record(profileId, aggregatedProfile),
  }),
})

const pollBiasPhase = z.enum(['avantPremierTour', 'entreDeuxTours'])

export const secondRoundPollBiasSchema: z.ZodType<SecondRoundPollBiasData> = z.object({
  description: z.string(),
  elections: z.array(
    z.object({
      year: z.number().int(),
      duel: z.string(),
      electionDate: isoDate,
      secondRoundDate: isoDate,
      result: z.object({ antiRn: percent, rn: percent, source: sourceLink }),
      listSource: sourceLink,
      polls: z.array(
        z.object({
          institute: z.string(),
          end: isoDate,
          phase: pollBiasPhase,
          antiRn: percent,
          rn: percent,
          url: z.url(),
        }),
      ),
    }),
  ),
})

export const pollHistorySchema: z.ZodType<PollHistoryData> = z.object({
  description: z.string(),
  polls: z.array(
    z.object({
      id: z.string(),
      institute: z.string(),
      fieldwork,
      sampleSize: z.number().int().positive(),
      scores,
    }),
  ),
})

const referenceTransferTripletSchema = z.object({
  antiRn: percent,
  rn: percent,
  nonExpressed: percent,
})

const referenceMatrixRowSchema = z.object({
  candidateId: z.string(),
  bySurvey: z.record(z.string(), referenceTransferTripletSchema.nullable()),
})

const referenceParticipationTableSchema = z.object({
  surveyId: z.string(),
  pdfPage: z.number().int().positive(),
  printedPage: z.number().int().positive().nullable(),
  abstentionPctByCandidate: z.record(z.string(), percent),
})

export const secondRoundReferenceMatricesSchema: z.ZodType<SecondRoundReferenceMatricesData> = z.object({
  description: z.string(),
  surveys: z
    .array(
      z.object({
        id: z.string(),
        year: z.union([z.literal(2017), z.literal(2022)]),
        institute: z.enum(['Ipsos Sopra Steria', 'Ifop-Fiducial']),
        fieldwork,
        timing: z.enum(['before', 'electionDay', 'after']),
        sampleSize: z.number().int().positive(),
        mode: z.string(),
        weighting: z.string().nullable(),
        note: z.string().optional(),
        url: z.url(),
        noticeUrl: z.url().optional(),
        pdfPage: z.number().int().positive(),
        printedPage: z.number().int().positive().nullable(),
        participationPdfPage: z.number().int().positive().optional(),
        participationPrintedPage: z.number().int().positive().nullable().optional(),
      }),
    )
    .min(1),
  rows: z.object({
    '2017': z.array(referenceMatrixRowSchema).min(1),
    '2022': z.array(referenceMatrixRowSchema).min(1),
  }),
  participation: z.object({
    '2017': referenceParticipationTableSchema,
    '2022': referenceParticipationTableSchema,
  }),
  abstainers: z.object({
    '2022': z.object({
      surveyId: z.string(),
      turnoutPdfPage: z.number().int().positive(),
      turnoutPrintedPage: z.number().int().positive().nullable(),
      expressedPdfPage: z.number().int().positive(),
      expressedPrintedPage: z.number().int().positive().nullable(),
      votersSharePct: percent,
      expressedSplit: z.object({ antiRn: percent, rn: percent }),
    }),
  }),
})

const legislativeDuelCandidateSchema = z.object({
  name: z.string().min(1),
  party: z.string().min(1),
  officialNuance: z.string().min(1),
  partySource: sourceLink,
  pollScore: percent,
  officialScore: percent,
})

export const legislativeDuelPolls2024Schema: z.ZodType<LegislativeDuelPolls2024Data> = z.object({
  description: z.string(),
  inventoryNote: z.string(),
  electionDates: z.object({ firstRound: isoDate, secondRound: isoDate }),
  candidateParties: z.record(z.string(), z.string().min(1).nullable()),
  polls: z.array(
    z.object({
      id: z.string().min(1),
      constituencyCode: z.string().min(1),
      constituencyLabel: z.string().min(1),
      institute: z.string().min(1),
      sponsor: z.string().min(1),
      fieldwork,
      sampleSize: z.number().int().positive(),
      sampleNote: z.string().optional(),
      url: z.url(),
      officialResultSource: sourceLink,
      candidates: z.tuple([legislativeDuelCandidateSchema, legislativeDuelCandidateSchema]),
    }),
  ),
})

const candidateUncertaintySchema = z.object({
  candidateId: z.string(),
  median: percent,
  p10: percent,
  p90: percent,
  qualifProb: percent,
  winProb: percent,
})

const duelUncertaintySchema = z.object({
  id: z.string(),
  a: z.string(),
  b: z.string(),
  frequency: percent,
  aWinProb: percent,
  aScoreMedian: percent,
  aScoreP10: percent,
  aScoreP90: percent,
})

const candidacyWeightVariantSchema = z.object({
  weights: z.array(z.object({ id: z.string(), weight: z.number().min(0).max(1) })).min(1),
  candidates: z.record(z.string(), candidateUncertaintySchema),
  displayedDuel: duelUncertaintySchema.omit({ frequency: true }).extend({ id: z.string() }),
  topDuels: z.array(duelUncertaintySchema),
})

export const candidacyWeightsComparisonSchema: z.ZodType<CandidacyWeightsComparison> = z.object({
  description: z.string().min(1),
  dataAsOf: isoDate,
  iterations: z.number().int().positive(),
  seed: z.number().int(),
  variants: z.object({
    current: candidacyWeightVariantSchema,
    uniform: candidacyWeightVariantSchema,
  }),
})
