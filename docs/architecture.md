# Architecture hexagonale du simulateur (partie 1 du refactoring)

Plan de la partie 1 : passer à l'architecture hexagonale **par déplacements de code uniquement**, sans changement
fonctionnel. Les tests de référence de `src/test/golden/` (partie 0, `dcfffd7`) doivent rester identiques : seuls
leurs chemins d'import changent. La complexité (partie 2) et les tests unitaires (partie 3) viennent après.

> État : partie 1 faite (étapes 0 à 11 du §6) ; partie 2 faite (complexité ≤ 9 par fonction, §10) ; partie 3 faite (tests unitaires stricts et seuils de couverture, §11). Les décisions prises sont en §8, les écarts au plan en §9. Les garde-fous sont vérifiés par `bun run lint` (règle `no-restricted-imports` par zone dans `eslint.config.js`).
>
> Les sections 2 à 6 conservent le plan de migration initial. L'état actuel des racines web et du lazy-loading de `/methodologie` est décrit en §3.1 et §5.1 ; le découpage core/validation, les garde-fous CI et les nettoyages de maintenabilité sont décrits en §12.

## 1. Structure cible

Un seul paquet, quatre zones sous `src/`, plus les scripts :

```text
src/
  domain/                     règles et calculs purs, sans I/O, sans React, sans zod, sans JSON importé
    shared/                   types.ts (modèle commun), dataValidation.ts (invariants des données)
    polls/                    moyenne des sondages, offre, alliances, projection de campagne, instituts
    choiceUncertainty/        incertitude du choix : résumé, rattachement, contrôles d'extraction
    simulation/               simulate, Monte-Carlo, sensibilité, nouveaux votants
    secondRound/              2nd tour, reports, front républicain
    validation/               backtest, calibrage σ, reproductions et évaluations P1 à P3
    sync/                     règles de la synchronisation : sélection, liens, alertes, ajout seul, catalogue des sources
  application/                cas d'usage (une classe, un `execute`) et leurs ports, par scénario
    simulation/  referenceData/  validation/  sync/  choiceUncertainty/  notices/  calibration/  evaluation/
  infra/                      adaptateurs : seuls à importer les JSON, zod, node:*, fetch, Ghostscript, process.env
    data/                     schémas zod, analyse et validation des JSON, données embarquées (sans node:*)
    sources/                  lecture des formats externes, fonctions pures : wikitext, notices, RSS, HTML, texte des PDF
    node/                     adaptateurs propres aux scripts (types Node) :
      data/  http/  sources/  pdf/  github/   fichiers JSON, fetch, sources distantes, Ghostscript, sorties GitHub
  composition/                assemblage adaptateurs → cas d'usage (racines de composition)
    web.ts                    pour l'interface : instancie l'adaptateur JSON et les cas d'usage
    webValidation.ts          audits chargés à la demande par /methodologie, puis mémorisés
  data/                       fichiers JSON seulement (inchangés, écrits par le robot de sync-polls.yml)
  ui/  hooks/  state/         points d'entrée de l'interface
  test/                       données figées et tests de référence (inchangés hors imports)
scripts/                      points d'entrée CLI : lecture des arguments, assemblage, affichage
```

Règles de dépendance (sens unique vers l'intérieur) :

| Zone | Peut importer | Ne doit jamais importer |
| --- | --- | --- |
| `domain/` | `domain/` uniquement | `application`, `infra`, `composition`, `data/*.json`, `ui`, zod, React, `node:*` |
| `application/` | `domain/` | `infra`, `composition`, `data/*.json`, `ui`, zod, React, `node:*`, `fetch`, `process` |
| `infra/` | `domain/`, `application/` (pour implémenter les ports), `data/*.json`, zod, `node:*` | `ui`, `hooks`, `state`, `composition`, `scripts` |
| `composition/` | `infra/`, `application/`, `domain/` | `ui`, `hooks`, `state` |
| `ui/`, `hooks/`, `state/` | `composition/web.ts`, `application/` (types), `domain/` (types, constantes, aides d'affichage pures) | `infra/`, `data/` (ni `schema.ts` ni JSON), zod |
| `scripts/` | `infra/`, `application/`, `domain/` (types, constantes) | `src/data/*.json` en import direct, `src/test/` (sauf `bench-simulate.ts`, voir §5) |

Interdits complémentaires :

- aucun `index.ts` de réexport (barrels) : ils masquent les cycles et ralentissent Vitest ;
- un sous-domaine n'importe un autre sous-domaine que par le fichier qui porte la fonction (pas de cycle entre
  sous-domaines ; `shared/` n'importe rien) ;
- l'interface ne calcule rien de lourd elle-même : simulation, sensibilité, backtest, reproductions, rapports
  d'étapes et lecture des fichiers de calibrage passent par un cas d'usage (voir §3) ;
- les composants peuvent encore appeler des fonctions pures du domaine **d'affichage** (sélecteurs, libellés,
  `noIntentionRange`, `newestFirst`, `effectiveProfiles`…) : décision 1 du §8.

Pourquoi `infra/node/` : `tsconfig.app.json` compile tout `src/` avec les types `vite/client`, sans les types Node,
alors que `tsconfig.node.json` ne compile que `scripts/`. Les adaptateurs qui utilisent `node:fs`,
`node:child_process` ou `process` vont donc dans `src/infra/node/`, exclu de `tsconfig.app.json` (`"exclude":
["src/infra/node"]`) et ajouté à `tsconfig.node.json` (`"include": ["vite.config.ts", "scripts", "src/infra/node"]`).
Ils restent sous `src/`, donc dans le périmètre de couverture de Vitest pour la partie 3, et ne peuvent pas entrer
dans le paquet du navigateur.

Contrôle automatique proposé (dans la partie 1, dernière étape) : règle ESLint `no-restricted-imports` par zone
(`files` + `patterns`), qui rend ces interdits vérifiables par `bun run lint`.

## 2. Correspondance fichier par fichier

Principe : chaque fichier est **déplacé tel quel** (`git mv`, pour garder l'historique) ; un fichier n'est scindé
que s'il mélange deux zones. Les tests `*.integration.test.ts(x)` suivent leur fichier et ne changent que par
leurs imports. Aucun renommage de fonction ou de type exporté, sauf mention.

### 2.1 Domaine (`src/domain/` → `src/domain/<sous-domaine>/`)

| Fichier actuel | Nouvelle place | Remarque |
| --- | --- | --- |
| `types.ts` | `shared/types.ts` | tel quel (le découper par sous-domaine pourra venir plus tard) |
| `pollAverage.ts` | `polls/pollAverage.ts` + `shared/dates.ts` | `daysBetween` et `addDays` vont dans `shared/dates.ts` : sinon `secondRound/` → `polls/` → `secondRound/` forme un cycle entre dossiers |
| `offerProjection.ts` | `polls/offerProjection.ts` | cycle de fichiers existant avec `pollAverage.ts`, gardé dans le même dossier |
| `alliances.ts` | `polls/alliances.ts` | |
| `campaignProjection.ts` | `polls/campaignProjection.ts` | |
| `choiceUncertainty.ts` | `choiceUncertainty/summary.ts` | importe `canonicalInstitute` depuis `polls/identity.ts` (corrige la dépendance vers `sync/feeds`) |
| `simulate.ts` | `simulation/simulate.ts` | |
| `monteCarlo.ts` | `simulation/monteCarlo.ts` | |
| `sensitivity.ts` | `simulation/sensitivity.ts` | |
| `newVoters.ts` | `simulation/newVoters.ts` | |
| `secondRound.ts` | `secondRound/secondRound.ts` | |
| `transfers.ts` | `secondRound/transfers.ts` | |
| `backtest.ts` | `validation/backtest.ts` | |
| `sigmaCalibration.ts` | `validation/sigmaCalibration.ts` | sans `parseSigmaCalibration` (→ `infra/data/calibrationFiles.ts`) ; reçoit le calcul aujourd'hui écrit dans `scripts/calibrate-sigma.ts` (voir 2.4) |
| `secondRoundReproduction.ts` | `validation/secondRoundReproduction.ts` | |
| `secondRoundDegradation.ts` | `validation/secondRoundDegradation.ts` | |
| `secondRoundStep3.ts` | `validation/secondRoundStep3.ts` | |
| `secondRoundP1Bis.ts` | `validation/secondRoundP1Bis.ts` | |
| `secondRoundP2.ts` | `validation/secondRoundP2.ts` | |
| `secondRoundP3.ts` | `validation/secondRoundP3.ts` | sans `parseP3AuditJson` (→ `infra/data/calibrationFiles.ts`) ; `serializeP3AuditJson` reste (projection pure du rapport) |

### 2.2 `src/data/schema.ts` (959 lignes) : scindé en cinq

| Contenu | Nouvelle place |
| --- | --- |
| schémas zod (`isoDate`, `percent`, `pollsSchema`… `secondRoundReferenceMatricesSchema`, `legislativeDuelPolls2024Schema`) | `src/infra/data/schemas.ts` |
| `validatePastElection`, `validateData`, `validateSecondRoundReferenceMatrices`, `validateLegislativeDuelPolls2024` (contrôles croisés, sans zod) | `src/domain/shared/dataValidation.ts` |
| `choiceUncertaintyKey`, `attachChoiceUncertainty` | `src/domain/choiceUncertainty/attach.ts` |
| `parseData`, `parseSecondRoundReferenceMatrices`, `parseLegislativeDuelPolls2024` (zod puis contrôles du domaine, erreur levée) | `src/infra/data/parsers.ts` |
| imports des JSON et constantes `simulationData`, `secondRoundReferenceMatrices`, `legislativeDuelPolls2024` | `src/infra/data/bundledData.ts` (cible du `vi.mock`, voir §5.3) |

`src/data/data.integration.test.ts` → `src/infra/data/data.integration.test.ts`. Les JSON et `src/data/__fixtures__/`
**ne bougent pas**.

### 2.3 `src/sync/` : règles vers le domaine, lecture des formats vers l'infra

| Fichier actuel | Fonctions | Nouvelle place |
| --- | --- | --- |
| `feeds.ts` | `INSTITUTES`, `knownInstitute`, `canonicalInstitute`, `fold`, `slugify`, `CandidateResolver`, `pollId` | `src/domain/polls/identity.ts` |
| `feeds.ts` | `FEEDS`, `SYNTHESES` (libellés et URL écrits dans les données, motifs de titre des synthèses) | `src/domain/sync/sourceCatalog.ts` |
| `feeds.ts` | `isoDate` (jour calendaire valide) | `src/infra/sources/frenchDates.ts` (seuls les lecteurs l'utilisent) |
| `sync.ts` | tout (`stableStringify`, `latestPerInstitute`, `selectPolls`, `selectDuels`, `keepNoIntention`, `detectChoiceUncertaintyToEnter`, `wavesWithoutChoiceUncertainty`, `choiceUncertaintyToExtract`, `appendChoiceUncertainty`, `AUTO_COLORS`, `testedNewcomers`, `autoCandidate`, `promoteTested`, `SyncReport`, `detectStructuralAlerts`, `mergePollHistory`, `syncPolls`) | `src/domain/sync/syncPolls.ts` ; deux inversions, voir ci-dessous |
| `links.ts` | `NoticeEntry`, `FeedItem`, `LinkSources`, `NO_LINKS`, `SYNTHESIS_LABEL`, `NOTICE_LABEL`, `PUBLICATION_DAYS`, `isVotingIntentionNotice`, `findNotice`, `addSecondRoundNotices`, `findSynthesis`, `addLinks` (+ aides locales `plain`, `addDays`, `publishedAfter`, `earliest`, `isNotice`) | `src/domain/sync/links.ts` |
| `links.ts` | `parseNoticeIndex` (HTML de la Commission) + `ENTITIES`, `text` | `src/infra/sources/commissionNotices.ts` |
| `links.ts` | `parseFeed` (RSS) | `src/infra/sources/rssFeed.ts` (importe `text` depuis `commissionNotices.ts`, ou `infra/sources/markup.ts` si partagé) |
| `wikipedia.ts` | `WikipediaPolls`, `ROLLING_BRIDGE_DAYS`, `NO_SPONSOR` | `src/domain/sync/pollPage.ts` (+ nouveau type `PollPageReader`) |
| `wikipedia.ts` | `surname` | `src/domain/polls/identity.ts` |
| `wikipedia.ts` | `month`, `MONTHS` | `src/infra/sources/frenchDates.ts` |
| `wikipedia.ts` | reste (`readTables`, `parseFieldwork`, `parsePercent`, `sponsorFromNotice`, `fromWikipedia`…) | `src/infra/sources/wikipedia.ts` (+ `wikipediaPageReader`, voir ci-dessous) |
| `choiceUncertaintyExtract.ts` | `MIN_EXTRACTED_CANDIDATES`, `KnownCandidate`, `ExtractInput`, `ExtractResult`, `Extractor`, `fail`, `Row`, `toByCandidate`, `done` | `src/domain/choiceUncertainty/extraction.ts` |
| `choiceUncertaintyExtract.ts` | `checkFieldwork`, `checkColumnOrder`, `lines`, `plain`, `fold`, `extractIfop`, `extractElabe`, `EXTRACTORS`, `extractorFor`, `htmlToText`, `findReportLinks`, `MAX_REPORT_LINKS` | `src/infra/sources/reports.ts` |
| `__fixtures__/*.json` | rapports figés | `src/infra/sources/__fixtures__/` |

Les deux seules inversions de dépendance (pas de changement de comportement) :

1. **`syncPolls` ne lit plus le wikitext lui-même.** Son deuxième paramètre devient
   `readPage: PollPageReader` au lieu de `wikitext: string`, et ses deux appels à `fromWikipedia(wikitext, …)`
   deviennent `readPage(…)` avec les mêmes arguments. L'infra fournit
   `wikipediaPageReader(wikitext): PollPageReader`, qui referme `fromWikipedia` sur le texte.
2. **Le domaine ne connaît plus le registre des extracteurs.** `wavesWithoutChoiceUncertainty` et
   `choiceUncertaintyToExtract` appellent `extractorFor(p.institute)` (infra) ; ils appelleront
   `hasReportExtractor(p.institute)`, défini dans `domain/choiceUncertainty/extraction.ts` à partir de
   `EXTRACTED_INSTITUTES = ['Ifop-Fiducial', 'Elabe'] as const`. Dans l'infra,
   `EXTRACTORS: Record<ExtractedInstitute, Extractor>` : le compilateur garantit que les deux listes coïncident.

### 2.4 Scripts : la logique en ligne remonte, le script assemble

| Script | Logique déplacée | Vers |
| --- | --- | --- |
| `sync-polls.ts` | ordre des étapes, avertissements, validations successives, ajout seul de l'incertitude, relance de l'alerte de saisie | `application/sync/SyncPolls.ts` |
| `sync-polls.ts` | `DECLARED_STALE_DAYS` et test d'ancienneté des reports déclarés (aussi dans `check-notices.ts`, avec 45 en dur) | `domain/sync/freshness.ts` : `DECLARED_STALE_DAYS`, `declaredTransfersAgeDays(updatedAt, today)` |
| `sync-polls.ts` | `fetch` avec user-agent et délai, lecture et écriture des JSON, `GITHUB_OUTPUT`, `GITHUB_STEP_SUMMARY`, fichiers d'alerte | `infra/node/http/fetchText.ts`, `infra/node/data/jsonDataFiles.ts`, `infra/node/github/actionsOutputs.ts` |
| `sync-polls.ts` | texte du compte rendu (lignes, Markdown des alertes et du résumé) | `scripts/presenters/syncReport.ts` (mise en forme pure) |
| `extract-choice-uncertainty.ts` | `ExtractionOutcome`, `extractChoiceUncertainty` (parcours des pages, contrôle taille et signature `%PDF`), `MAX_PDF_BYTES`, `reasonOf` | `application/choiceUncertainty/ExtractChoiceUncertainty.ts` |
| `extract-choice-uncertainty.ts` | `waveLabel`, `range` | `domain/choiceUncertainty/extraction.ts` |
| `extract-choice-uncertainty.ts` | `INDEX_PAGES` | `domain/sync/sourceCatalog.ts` |
| `extract-choice-uncertainty.ts` | `hasGhostscript`, `pdfPages`, `run` | `infra/node/pdf/ghostscript.ts` |
| `check-notices.ts` | regroupement des duels sans part par vague, clé de saisie, choix du lien | `application/notices/CheckNotices.ts` (+ `domain/sync/noticeCheck.ts` pour le regroupement) |
| `check-notices.ts` | `fetch` de la liste des notices, lecture des JSON | `infra/node/http/fetchText.ts`, `infra/node/data/jsonDataFiles.ts` |
| `check-notices.ts` | affichage console et modèle JSON à copier | reste dans le script (ou `scripts/presenters/noticeCheck.ts`) |
| `calibrate-sigma.ts` | `evaluate`, boucles CRPS et couverture, `PREVIOUS`, choix de σ, construction de `SigmaCalibration` | `domain/validation/sigmaCalibration.ts` : `computeSigmaCalibration(data): SigmaCalibrationRun` |
| `calibrate-sigma.ts` | écriture du fichier (`--out`) | `infra/node/data/calibrationWriters.ts` |
| `evaluate-p1-bis.ts`, `evaluate-p2.ts`, `evaluate-p3.ts`, `reproduce-second-round.ts`, `step2-degradation.ts`, `step3-evaluation.ts` | appel du calcul ; `--write` de P3 | `application/evaluation/*` ; écriture via `infra/node/data/calibrationWriters.ts` ; l'affichage reste dans le script |
| `bench-simulate.ts` | rien | inchangé hors imports (voir §5.2) |

### 2.5 Interface (`src/ui/`, `src/hooks/`, `src/state/`) : aucun déplacement

Les fichiers restent en place. Seuls leurs imports changent :

- `simulationData`, `secondRoundReferenceMatrices`, `legislativeDuelPolls2024` : depuis `src/composition/web.ts`
  (au lieu de `data/schema`), dans les 13 fichiers concernés (`App.tsx`, `candidates.ts`, `newVotersText.ts`,
  `pages/Simulator.tsx`, `pages/Methodology.tsx`, `components/AllianceSwitches.tsx`, `BetweenRoundsBiasControl.tsx`,
  `ElectedPresident.tsx`, `Provenance.tsx`, `RepublicanFrontControls.tsx`, `ScenarioBar.tsx`, `SecondRoundDuel.tsx`,
  `SettingsSheet.tsx`) et `hooks/useSimulation.ts` ;
- `Methodology.tsx` : ses deux imports JSON (`sigma-calibration.json`, `second-round-p3-audit.json`) et ses
  calculs de module (`parseSigmaCalibration`, `parseP3AuditJson`, `reproduceReferenceElection`, `computeStep2Report`,
  `computeStep3Report`) sont remplacés par les résultats exposés par `composition/web.ts` (§3, §5.1) ;
- `SecondRoundDuel.tsx` : `computeSensitivity(simulationData, settings)` → `computeSensitivity.execute({ settings })` ;
- tous les imports `domain/<fichier>` deviennent `domain/<sous-domaine>/<fichier>`.

`src/test/frozenData.ts`, `src/test/golden/*` : imports seulement (`parseData` depuis `infra/data/parsers`,
`sync/*` vers `domain/sync/*` ou `infra/sources/*`).

## 3. Cas d'usage

Forme commune : une classe par scénario, ports reçus dans **un objet d'options** au constructeur, une seule
méthode `execute`. Chaque cas d'usage déclare **ses** ports dans son fichier (ports étroits : un adaptateur peut en
implémenter plusieurs, par typage structurel). Un calcul pur passe par un cas d'usage fin, sans logique ajoutée.

```ts
// Modèle (exemple réel : application/simulation/SimulateElection.ts)
export interface SimulateElectionOptions {
  data: SimulationDataProvider
}
export class SimulateElection {
  constructor(private readonly options: SimulateElectionOptions) {}
  execute({ settings }: { settings: Settings }): SimulationResult {
    return simulate(this.options.data.simulationData(), settings)
  }
}
```

### 3.1 Interface

| Cas d'usage (fichier) | Rôle | Signature |
| --- | --- | --- |
| `application/simulation/SimulateElection.ts` | simuler l'élection pour les réglages courants | `new SimulateElection({ data: SimulationDataProvider })` · `execute({ settings }): SimulationResult` |
| `application/simulation/ComputeSensitivity.ts` | tableau de sensibilité du duel (fin) | `new ComputeSensitivity({ data: SimulationDataProvider })` · `execute({ settings }): SensitivityRow[]` (type de retour actuel de `computeSensitivity`) |
| `application/referenceData/GetReferenceData.ts` | données affichées : données de simulation, matrices de référence, duels législatifs 2024, calibrage σ, audit P3 | `new GetReferenceData({ source: ReferenceDataSource })` · `execute(): ReferenceData` |
| `application/validation/GetHistoricalValidation.ts` | validation historique (2017, 2022, agrégats 2024) et taux de référence des nouveaux votants | `new GetHistoricalValidation({ data: SimulationDataProvider })` · `execute(): { backtest: BacktestReport; newVoterRates: NewVoterRates }` |

```ts
export interface ReferenceData {
  simulationData: SimulationData
  secondRoundReferenceMatrices: SecondRoundReferenceMatricesData
  legislativeDuelPolls2024: LegislativeDuelPolls2024Data
  sigmaCalibration: SigmaCalibration
  p3Audit: P3AuditJson
}
```

**Comment l'interface obtient les données.** Les données sont statiques et embarquées par Vite ; leur lecture
reste **synchrone et faite une fois au chargement des modules de données**. Le noyau initial suit la chaîne
`src/data/*.json` → `infra/data/coreData.ts` (`parseData`) → `bundledDataSource.ts` → `composition/web.ts`.
La racine de validation suit `src/data/*.json` → `infra/data/validationData.ts` (`parseHistoricalData`, qui exige
2012 et les trois campagnes) → `bundledFullDataSource.ts` → `composition/webValidation.ts`. Cette seconde racine est
importée seulement par le chargeur `React.lazy` de `/methodologie` et par les scripts d'évaluation ; elle expose le
calibrage σ, l'audit P3 et `getMethodologyValidation()`, exécuté à la première demande puis mémorisé. Les JSON sont
intégrés aux chunks JavaScript, pas exposés comme ressources HTTP séparées. Le code de la page est asynchrone
(`Suspense`), mais pas la lecture des JSON.

### 3.2 Évaluations (scripts et page Méthodologie)

Tous reçoivent `{ data: EvaluationDataProvider }` (données de simulation + matrices de référence). La page
Méthodologie réutilise les trois premiers pour ses tableaux, au lieu de rappeler les fonctions du domaine.

| Cas d'usage (`application/evaluation/`) | Rôle | `execute` |
| --- | --- | --- |
| `ReproduceSecondRound.ts` | P1 étape 1 : reproduction 2017 et 2022, toutes variantes | `execute(): Record<'2017' \| '2022', Record<ReproductionVariant, ReturnType<typeof reproduceReferenceElection>>>` |
| `EvaluateDegradation.ts` | étape 2 : dégradation des matrices | `execute(): Record<'2017' \| '2022', Step2Report>` |
| `EvaluateStep3.ts` | étape 3 (R14) | `execute(): R14EvaluationResult` |
| `EvaluateP1Bis.ts` | P1 bis | `execute(): P1BisReport` |
| `EvaluateP2.ts` | P2 | `execute(): P2Report` |
| `EvaluateP3.ts` | P3, écriture facultative de l'audit | options `{ data, auditWriter?: P3AuditWriter }` · `execute({ write }: { write?: { generatedOn: string } }): P3Report` |
| `application/calibration/CalibrateSigma.ts` | calibrer σ et écrire `sigma-calibration.json` | options `{ data: SimulationDataProvider, writer: SigmaCalibrationWriter }` · `execute(): Promise<SigmaCalibrationRun>` (résultat + diagnostics affichés par le script) |

Le nom exact des types de rapport est celui déjà exporté par chaque module du domaine ; le développeur le reprend
sans le renommer.

### 3.3 Synchronisation et extraction

| Cas d'usage | Rôle | Signature |
| --- | --- | --- |
| `application/sync/SyncPolls.ts` | synchroniser sondages, historique et incertitude du choix | options `{ pollPage, publications, store, validator, extraction }` · `execute({ today }): Promise<SyncOutcome>` |
| `application/choiceUncertainty/ExtractChoiceUncertainty.ts` | extraire l'incertitude du choix des rapports PDF (jamais bloquant) | options `{ reports: ReportFetcher, pdf: PdfTextReader, reader: ReportReader }` · `execute({ waves, candidates }): Promise<ExtractionOutcome>` |
| `application/notices/CheckNotices.ts` | contrôler les notices de 2nd tour, la fraîcheur des reports déclarés et les saisies d'incertitude | options `{ store: NoticeCheckStore, notices: NoticeIndexSource }` · `execute({ today, offline }): Promise<NoticeCheckReport>` |

`SyncPolls.execute` reprend **dans le même ordre** les étapes de `scripts/sync-polls.ts` :

1. `pollPage.fetch()` → `PollPageReader` ; une indisponibilité lève `SyncAbortedError` (même message) ;
2. `publications.fetchLinkSources()` → `{ links, warnings }` (chaque source facultative, avertissement si injoignable) ;
3. `store.readPolls()`, `store.readPollHistory()` (JSON bruts, ordre des champs gardé), `validator.validate(…)` ;
4. `syncPolls(current, readPage, today, links, choiceUncertainty.entries)` ; `undefined` → `SyncAbortedError('Aucun sondage de 1er tour reconnu…')` ;
5. `mergePollHistory` ; puis extraction via `extraction.execute(…)`, `appendChoiceUncertainty`, validation des
   saisies ajoutées (écartées avec avertissement si invalides) ; toute erreur → avertissement, jamais d'échec ;
6. recalcul de `choiceUncertaintyToEnter`, `wavesWithoutChoiceUncertainty`, validation finale ;
7. avertissement d'ancienneté (`declaredTransfersAgeDays > DECLARED_STALE_DAYS`) ;
8. écritures conditionnelles `store.writePolls` / `writePollHistory` / `writeChoiceUncertainty`.

```ts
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
```

`SyncPolls` reçoit l'extraction comme un port (`ChoiceUncertaintyExtraction`), que l'instance
d'`ExtractChoiceUncertainty` satisfait : pas d'appel direct d'un cas d'usage par un autre, et l'extraction reste
testable seule.

Erreur du domaine : `domain/sync/errors.ts` → `export class SyncAbortedError extends Error {}`. Les erreurs de
validation des données restent les `Error` actuelles (« Données invalides : … ») : changer leur type serait un
changement de comportement visible des scripts.

## 4. Ports et adaptateurs

Chaque port est déclaré dans le fichier du cas d'usage qui l'utilise ; quand plusieurs cas d'usage partagent le
même, il est déclaré une fois dans `application/<scénario>/ports.ts` et importé. Les types viennent du domaine.

### 4.1 Données embarquées (interface, évaluations)

```ts
// application/simulation/ports.ts
export interface SimulationDataProvider {
  simulationData(): SimulationData
}

// application/evaluation/ports.ts
export interface EvaluationDataProvider extends SimulationDataProvider {
  secondRoundReferenceMatrices(): SecondRoundReferenceMatricesData
}

// application/referenceData/GetReferenceData.ts
export interface ReferenceDataSource extends EvaluationDataProvider {
  legislativeDuelPolls2024(): LegislativeDuelPolls2024Data
  sigmaCalibration(): SigmaCalibration
  p3Audit(): P3AuditJson
}
```

Adaptateur : `infra/data/bundledDataSource.ts` → `export const bundledDataSource: ReferenceDataSource`, dont chaque
méthode renvoie une constante de `infra/data/bundledData.ts` (lue et validée une seule fois au chargement). Il sert
l'interface et les scripts d'évaluation (Bun importe aussi les JSON).

### 4.2 Fichiers JSON de `src/data/` (scripts)

```ts
// application/sync/ports.ts
export interface SyncDataStore {
  /** JSON bruts : l'ordre des champs est conservé à la réécriture. */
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

// application/notices/CheckNotices.ts
export type NoticeCheckStore = Pick<SyncDataStore, 'readPolls' | 'readChoiceUncertainty' | 'readDeclaredTransfers'>

// application/calibration/CalibrateSigma.ts et application/evaluation/EvaluateP3.ts
export interface SigmaCalibrationWriter {
  write(calibration: SigmaCalibration): Promise<void>
}
export interface P3AuditWriter {
  write(audit: P3AuditJson): Promise<void>
}
```

Adaptateurs :

- `infra/node/data/jsonDataFiles.ts` → `createJsonDataFiles(dir = new URL('../../../data/', import.meta.url)): SyncDataStore`
  (`node:fs/promises`, écriture `${JSON.stringify(data, null, 2)}\n` comme aujourd'hui ; le chemin relatif part de
  `src/infra/node/data/` et doit retomber sur `src/data/`, voir §6) ;
- `infra/data/staticDataValidator.ts` → `staticDataValidator: SimulationDataValidator` : complète l'entrée avec les
  JSON de référence importés (2012, 2017, 2022, reports, reports déclarés, abandons, biais) et appelle `parseData` ;
- `infra/data/calibrationFiles.ts` → `parseSigmaCalibration`, `parseP3AuditJson` (déplacés du domaine, sans
  `node:*`, utilisés par `bundledData.ts`) ;
- `infra/node/data/calibrationWriters.ts` → `createSigmaCalibrationWriter(path)` (format `JSON.stringify(result, null, 2) + '\n'`, `utf8`),
  `createP3AuditWriter(path)` (format actuel de `evaluate-p3.ts`, `writeFileSync` conservé ou passé en asynchrone :
  sans effet visible).

### 4.3 Sources externes (synchronisation, notices, extraction)

```ts
// domain/sync/pollPage.ts
export type PollPageReader = (
  resolver: CandidateResolver,
  simulated: ReadonlySet<string>,
  rollingWindowDays?: number,
  rnIds?: ReadonlySet<string>,
) => WikipediaPolls | undefined

// application/sync/ports.ts
export interface PollPageSource {
  /** Lève SyncAbortedError (« Wikipedia injoignable (…). » / « Wikipedia : HTTP 503. »). */
  fetch(): Promise<PollPageReader>
}
export interface PublicationSource {
  /** Notices de la Commission et flux des instituts, chacun facultatif : une source injoignable donne une liste vide et un avertissement. */
  fetchLinkSources(): Promise<{ links: LinkSources; warnings: string[] }>
}
export interface ChoiceUncertaintyExtraction {
  execute(input: { waves: Poll[]; candidates: readonly KnownCandidate[] }): Promise<ExtractionOutcome>
}

// application/notices/CheckNotices.ts
export interface NoticeIndexSource {
  /** Liste vide si la réponse n'est pas OK ; lève si la Commission est injoignable (le cas d'usage avertit). */
  fetchNotices(): Promise<NoticeEntry[]>
}

// application/choiceUncertainty/ports.ts
export interface ReportFetcher {
  /** Lève sur erreur réseau ou statut non OK (« HTTP 404 »). */
  html(url: string): Promise<string>
  pdf(url: string): Promise<Uint8Array>
}
export interface PdfTextReader {
  isAvailable(): Promise<boolean>
  pages(pdf: Uint8Array): Promise<string[]>
}
export interface ReportReader {
  extractorFor(institute: string): Extractor | undefined
  htmlToText(html: string): string
  findReportLinks(html: string, baseUrl: string): string[]
}
```

| Port | Adaptateur (`src/infra/`) | Contenu |
| --- | --- | --- |
| `PollPageSource` | `node/sources/wikipediaPageSource.ts` → `createWikipediaPageSource({ http })` | `fetch(FEEDS.wikipedia.url)` puis `wikipediaPageReader(text)` |
| `PublicationSource` | `node/sources/publicationSource.ts` → `createPublicationSource({ http })` | `optionalResponse` / `optional` actuels, `parseNoticeIndex`, `parseFeed` ; mêmes libellés d'avertissement, même délai de 20 s |
| `NoticeIndexSource` | `node/sources/noticeIndexSource.ts` → `createNoticeIndexSource({ http })` | délai de 15 s, user-agent de `check-notices` |
| `ReportFetcher` | `node/http/reportFetcher.ts` → `createReportFetcher({ http })` | en-têtes `accept` html/pdf, délai de 30 s |
| `PdfTextReader` | `node/pdf/ghostscript.ts` → `ghostscriptReader` | `hasGhostscript`, `pdfPages` (dossier temporaire, `gs`) |
| `ReportReader` | `sources/reports.ts` → `reportReader` | `extractorFor`, `htmlToText`, `findReportLinks` |
| — (aide d'adaptateur) | `node/http/fetchText.ts` → `createHttp({ userAgent })` | `fetch` avec user-agent, `AbortSignal.timeout`, contrôle `res.ok` |
| — (sortie de script) | `node/github/actionsOutputs.ts` | `appendOutput(name, value)`, `appendSummary(markdown)`, `writeIfConfigured(envName, body)` : lit `process.env`, `appendFile` |

`USER_AGENT` (deux valeurs, sync et check-notices) devient un paramètre de `createHttp`, fixé par chaque script :
rien ne change dans les en-têtes envoyés.

## 5. Points d'entrée

### 5.1 Interface : `composition/web.ts`, `useSimulation`, composants

`src/composition/web.ts` assemble les dépendances communes au simulateur, évaluées une fois au chargement :

```ts
export const simulationData = bundledDataSource.simulationData()
export const legislativeDuelPolls2024 = bundledDataSource.legislativeDuelPolls2024()
export const newVoterReferenceRates = newVoterRates(simulationData)
export const simulateElection = new SimulateElection({ data: bundledDataSource })
export const computeSensitivity = new ComputeSensitivity({ data: bundledDataSource })
```

`bundledDataSource` lit `coreData.ts` : ni la référence 2012 ni les campagnes 2017/2022 ne sont dans le chunk
initial. Les tests d'intégration du simulateur (UI, polls, sync et second tour) utilisent aussi `coreData.ts` pour
rester représentatifs de ce noyau.

`src/hooks/useSimulation.ts` ne dépend que de cette racine et mémorise le résultat tant que les réglages sont
identiques. `VoteFlow.tsx` lit les taux légers `newVoterReferenceRates` dans `composition/web.ts`, sans déclencher
le backtest.

La page Méthodologie est chargée à la demande dans `App.tsx` :

```ts
const Methodology = lazy(async () => {
  const [{ default: Page }, { getMethodologyValidation }] = await Promise.all([
    import('./pages/Methodology'),
    import('../composition/webValidation'),
  ])
  const validation = getMethodologyValidation()
  return { default: ({ result }) => <Page result={result} validation={validation} /> }
})
// …
<Suspense fallback={<p role="status">Chargement de la méthodologie…</p>}>
  <Methodology result={result} />
</Suspense>
```

Sa racine `src/composition/webValidation.ts` lit les données complètes via `bundledFullDataSource` et
`GetReferenceData`, puis instancie les cas d'usage de validation sans exécuter les audits. La fonction `getMethodologyValidation()` lance le backtest et les
audits P1 à la première demande, puis retourne le même objet mémorisé lors des navigations suivants. Elle est appelée
dans le chargeur `lazy`, pendant que le fallback `Suspense` est visible, et non pendant le render React.
`Methodology.tsx` reçoit le résultat en prop ; aucun audit n'est exécuté au scope module ni au chargement initial du
simulateur.

Résultat attendu, vérifiable par `rg`: aucun `from '…/data/schema'`, aucun `.json'` et aucun `infra/` dans
`src/ui`, `src/hooks`, `src/state`.

### 5.2 Scripts : assemblage adaptateurs → cas d'usage

Chaque script garde son nom (la page Méthodologie cite `scripts/calibrate-sigma.ts`, le workflow lance
`bun run sync-polls`) et ne fait plus que : lire ses arguments et variables d'environnement, construire les
adaptateurs, appeler `execute`, afficher, traduire les erreurs en code de sortie.

```ts
// scripts/sync-polls.ts (forme cible)
const http = createHttp({ userAgent: USER_AGENT })
const extraction = new ExtractChoiceUncertainty({
  reports: createReportFetcher({ http }),
  pdf: ghostscriptReader,
  reader: reportReader,
})
const syncPolls = new SyncPolls({
  pollPage: createWikipediaPageSource({ http }),
  publications: createPublicationSource({ http }),
  store: createJsonDataFiles(),
  validator: staticDataValidator,
  extraction,
})
const today = process.env.SYNC_DATE ?? new Date().toISOString().slice(0, 10)
const outcome = await syncPolls.execute({ today }).catch((e: unknown) => {
  if (e instanceof SyncAbortedError) {
    console.error(`${e.message} Données inchangées.`)
    process.exit(1)
  }
  throw e
})
console.log(syncReportLines(outcome).join('\n'))
await publishSyncOutputs(outcome) // alertes, saisie à faire, GITHUB_OUTPUT, GITHUB_STEP_SUMMARY
```

| Script | Assemblage |
| --- | --- |
| `sync-polls.ts` | ci-dessus ; `syncReportLines`, `alertBody`, `choiceUncertaintyBody`, `stepSummary` dans `scripts/presenters/syncReport.ts` (mêmes textes, au caractère près) ; `publishSyncOutputs` utilise `infra/node/github/actionsOutputs.ts` |
| `extract-choice-uncertainty.ts` | supprimé : il n'était qu'un module importé par `sync-polls.ts` (pas de commande `package.json`, pas d'appel dans le workflow) ; son contenu est réparti (§2.4) |
| `check-notices.ts` | `new CheckNotices({ store: createJsonDataFiles(), notices: createNoticeIndexSource({ http }) }).execute({ today, offline: process.argv.includes('--offline') })`, puis affichage |
| `calibrate-sigma.ts` | `new CalibrateSigma({ data: bundledDataSource, writer: createSigmaCalibrationWriter(outPath) })`, `--out` lu par le script, durée mesurée par le script |
| `evaluate-p1-bis.ts`, `evaluate-p2.ts`, `step2-degradation.ts`, `step3-evaluation.ts`, `reproduce-second-round.ts` | `new <CasDUsage>({ data: bundledDataSource }).execute()`, puis l'affichage actuel |
| `evaluate-p3.ts` | `new EvaluateP3({ data: bundledDataSource, auditWriter: createP3AuditWriter(outPath) }).execute({ write: argv.includes('--write') ? { generatedOn } : undefined })` |
| `bench-simulate.ts` | `new SimulateElection({ data: { simulationData: () => frozenDataDecember } }).execute({ settings: defaultSettings })` ; l'import de `src/test/frozenData` est la seule exception admise (données figées voulues pour la mesure) |

### 5.3 Redirection du `vi.mock` de `pages.golden.test.tsx`

La cible devient le module qui porte les données parsées, **en amont** de tout calcul dérivé (validation
historique, rapports de la page Méthodologie), comme `schema.ts` aujourd'hui :

```ts
import { simulationData } from '../../composition/web' // au lieu de '../../data/schema'

vi.mock('../../infra/data/bundledData', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../../infra/data/bundledData')>()
  const { parseData } = await import('../../infra/data/parsers')
  const { buildFrozenDecember } = await import('./frozenDecember')
  return { ...actual, simulationData: buildFrozenDecember(parseData) }
})
```

Conditions pour que l'instantané reste identique :

- `bundledDataSource` lit les constantes de `bundledData.ts` **à l'appel** (`simulationData: () => simulationData`),
  pas par copie : la liaison d'import pointe alors vers le module simulé ;
- `bundledData.ts` importe `parseData` depuis `parsers.ts` (module distinct, non simulé) ; `frozenDecember.ts`
  type son paramètre avec `typeof import('../../infra/data/parsers').parseData` ;
- le commentaire d'en-tête du test (lignes 5-6) est mis à jour ; aucun autre changement.

`sync.golden.test.ts` appelle `syncPolls(current, WIKITEXT, …)`. Pour garder le corps du test intact, il déclare en
tête un adaptateur local :

```ts
import { syncPolls as syncPollsFromPage } from '../../domain/sync/syncPolls'
import { wikipediaPageReader } from '../../infra/sources/wikipedia'
type Rest = Parameters<typeof syncPollsFromPage> extends [unknown, unknown, ...infer R] ? R : never
const syncPolls = (current: PollsData, wikitext: string, ...rest: Rest) =>
  syncPollsFromPage(current, wikipediaPageReader(wikitext), ...rest)
```

Même procédé pour `sync.integration.test.ts` (déplacé dans `domain/sync/`). Les tests `*.test.ts(x)` sont exemptés
des règles d'import par zone (§1) : les tests d'intégration et de référence assemblent volontairement plusieurs
couches ; la partie 3 ajoutera les tests unitaires stricts par couche.

## 6. Ordre de migration et risques

Chaque étape se termine par, dans cet ordre : `bun run lint`, `bun run typecheck`, `bun run test`, `bun run build`,
puis un commit (« refactor: … »). Les tests de référence (`src/test/golden/`) ne changent que par leurs imports ;
`git diff --stat src/test/golden/__snapshots__` doit rester vide à chaque étape. Déplacer avec `git mv`, puis
corriger les imports (`tsc` liste ceux qui cassent).

| # | Étape | Contenu | Contrôle propre à l'étape |
| --- | --- | --- | --- |
| 0 | Référence | relever la médiane de `bun run bench` ; enregistrer dans le bloc-notes la sortie des scripts déterministes : `evaluate-p1-bis`, `evaluate-p2`, `evaluate-p3` (sans `--write`), `reproduce-second-round`, `step2-degradation`, `step3-evaluation`, `check-notices --offline`, `calibrate-sigma --out <tmp>` | aucun changement de code |
| 1 | Configuration | `tsconfig.app.json` exclut `src/infra/node`, `tsconfig.node.json` l'inclut ; dossiers vides | `typecheck` |
| 2 | Sous-domaines | `git mv` des 21 fichiers du domaine vers leurs sous-dossiers (§2.1), `shared/dates.ts` extrait de `pollAverage.ts` ; imports de `ui`, `state`, `hooks`, `data`, `sync`, `scripts`, tests | `bun run bench` (médiane ±10 %) |
| 3 | `feeds.ts` | `polls/identity.ts`, `sync/sourceCatalog.ts`, `infra/sources/frenchDates.ts` ; `choiceUncertainty/summary.ts` et `schema.ts` n'importent plus `src/sync` | `rg "sync/feeds" src/domain src/data` vide |
| 4 | `schema.ts` (a) | création de `infra/data/{schemas,parsers,bundledData,calibrationFiles}.ts`, `domain/shared/dataValidation.ts`, `domain/choiceUncertainty/attach.ts` ; `src/data/schema.ts` devient **provisoirement** un fichier de réexport, pour que les 21 imports et le `vi.mock` actuels restent valables | instantanés inchangés |
| 5 | Interface (b) | ports et cas d'usage de §3.1 et §3.2 (trois premiers), `infra/data/bundledDataSource.ts`, `composition/web.ts`, `composition/webValidation.ts` ; bascule de `ui`, `hooks`, `state` et **dans le même commit** du `vi.mock` vers `infra/data/bundledData` (§5.3) | `pages.golden.test.tsx` vert sans `-u` ; `rg` de §5.1 vide |
| 6 | Fin de `schema.ts` (c) | imports des tests d'intégration, de `src/test/frozenData.ts`, `frozenDecember.ts` et des scripts vers `infra/data/*` ; suppression de `src/data/schema.ts` | `rg "data/schema" src scripts` vide |
| 7 | `src/sync/` | `domain/sync/{syncPolls,links,pollPage,errors}.ts`, `domain/choiceUncertainty/extraction.ts`, `infra/sources/*` ; les deux inversions (§2.3) ; adaptateur local dans `sync.golden.test.ts` et `sync.integration.test.ts` ; suppression de `src/sync/` | `sync.golden` et `extract.golden` verts sans `-u` |
| 8 | Évaluations | `application/evaluation/*`, `application/calibration/CalibrateSigma.ts`, `computeSigmaCalibration` dans le domaine, `infra/node/data/calibrationWriters.ts` ; scripts d'évaluation et `calibrate-sigma.ts` réduits à l'assemblage | sorties identiques à l'étape 0 (hors lignes de durée) |
| 9 | Notices | `application/notices/CheckNotices.ts`, `domain/sync/noticeCheck.ts`, `domain/sync/freshness.ts`, `infra/node/{http,sources,data}` ; `check-notices.ts` réduit | sortie de `check-notices --offline` identique |
| 10 | Synchronisation | `ExtractChoiceUncertainty`, `SyncPolls`, `infra/node/{pdf,github}`, `scripts/presenters/syncReport.ts` ; `sync-polls.ts` réduit, `extract-choice-uncertainty.ts` supprimé | comparaison avant/après décrite ci-dessous |
| 11 | Garde-fous | `no-restricted-imports` par zone dans `eslint.config.js` (§1) ; mise à jour de ce document (« État : fait ») | `lint` |

Comparaison de la synchronisation (étape 10), le même jour et à quelques minutes d'intervalle : sur `main`, lancer
`SYNC_DATE=<jour> GITHUB_OUTPUT=<tmp>/out-a GITHUB_STEP_SUMMARY=<tmp>/sum-a SYNC_ALERTS_FILE=<tmp>/al-a
SYNC_CHOICE_UNCERTAINTY_FILE=<tmp>/cu-a bun run sync-polls > <tmp>/log-a`, copier `src/data/*.json` modifiés, puis
`git checkout -- src/data` ; refaire sur la branche avec les suffixes `-b` ; comparer les huit sorties. Un écart ne
peut venir que d'une source distante modifiée entre les deux lancements (relancer alors les deux).

### Risques

| Risque | Où | Parade |
| --- | --- | --- |
| Cycles d'import | `polls/` ↔ `secondRound/` (via `daysBetween`) ; `pollAverage.ts` ↔ `offerProjection.ts` (déjà présent) ; `composition` importée par l'infra par erreur | `shared/dates.ts` à l'étape 2 ; garder le cycle existant dans un même dossier ; vérifier à chaque étape avec `bunx madge --circular --extensions ts,tsx src scripts` (sans l'ajouter aux dépendances) : la liste ne doit pas s'allonger |
| Ordre d'évaluation des modules | une constante de module lue avant initialisation à cause d'un cycle (erreur `Cannot access … before initialization`) | même parade ; `bundledData.ts` n'importe que `parsers.ts` et les JSON |
| Chemins des JSON | `new URL('../src/data/…', import.meta.url)` dans les scripts ; imports `../../data/*.json` depuis `src/infra/data/` ; `--out` par défaut de `calibrate-sigma` et `--write` de P3 | chemins calculés relativement au **nouveau** fichier ; vérifier par les comparaisons des étapes 8 et 10 qu'ils écrivent bien dans `src/data/` ; les JSON ne bougent pas, la page Méthodologie et `sync-polls.yml` restent justes |
| Imports des tests d'intégration | 20 tests importent `data/schema` ; `frozenData.ts` et `frozenDecember.ts` | réexport provisoire (étape 4), puis bascule groupée (étape 6) |
| `vi.mock` | une cible en aval des calculs dérivés (par exemple `composition/web`) laisserait la validation historique sur les données vivantes et changerait l'instantané de Méthodologie | cible `infra/data/bundledData` et lecture à l'appel (§5.3) |
| Performance | wrappers de cas d'usage dans la boucle de `useMemo` ; calcul au chargement déplacé | `execute` n'ajoute qu'un appel de méthode ; `bun run bench` après les étapes 2, 5 et 11 (médiane ~33 ms, tolérance ±10 %) ; depuis le lazy-loading de `/methodologie`, vérifier que `webValidation.ts` n'est importé que par le chargeur lazy et `Methodology.tsx` |
| Paquet du navigateur | un module Node atteint par l'interface | `src/infra/node` exclu de `tsconfig.app.json` : `typecheck` échoue d'emblée ; `build` le confirme |
| Ordre des écritures de `sync-polls` | `SyncPolls` écrit les fichiers avant que le script n'affiche le compte rendu (aujourd'hui : affichage puis écriture) | sans effet sur les fichiers ni les sorties GitHub ; seule une erreur d'écriture serait affichée avant le compte rendu au lieu d'après |
| Scripts sans tests | `sync-polls`, `check-notices`, évaluations | comparaisons de sorties des étapes 0, 8, 9 et 10 ; les tests unitaires viennent à la partie 3 |

## 7. Hors périmètre

- **Complexité (partie 2)** : aucun découpage de fonction pour la complexité, même dans les fichiers déplacés
  (`syncPolls`, `fromWikipedia`, `simulate`, `runMonteCarlo`, extracteurs, `Methodology.tsx`). La structure les
  isole déjà : la partie 2 découpe dans le fichier de chaque sous-domaine, sans franchir de couche (faite, §10).
- **Tests et couverture (partie 3)** : aucun nouveau test ; les tests existants ne changent que par leurs imports
  (et l'adaptateur local de §5.3). Les ports étroits et les fabriques d'adaptateurs (`create…({ http })`) sont
  prévus pour les remplacer par des objets simulés typés à la partie 3. Les seuils de `vite.config.ts` ne changent
  pas.
- **Comportement** : aucun changement de calcul, de libellé, de message d'erreur ou d'avertissement, d'en-tête HTTP,
  de délai, de format ou d'emplacement des fichiers de données, de sortie console ou GitHub.
- **Données** : les JSON restent dans `src/data/` avec leurs noms et leur format ; `src/data/__fixtures__/` aussi.
- **Renommages** : pas de renommage de fonction ni de type exporté (par exemple `WikipediaPolls` garde son nom bien
  qu'il vive dans le domaine) ; pas de découpage de `shared/types.ts`.
- **Dépendances** : aucune bibliothèque ajoutée (pas d'injection de dépendances, pas d'outil de graphe ajouté au
  `package.json`).

## 8. Décisions prises

1. **Fonctions du domaine appelées par les composants** : l'interface peut importer du domaine les types, les
   constantes et les fonctions pures d'affichage ; seuls les calculs lourds passent par un cas d'usage.
2. **Adaptateurs Node sous `src/infra/node/`** (exclu de `tsconfig.app.json`, inclus dans `tsconfig.node.json`) : toute
   l'infra au même endroit et dans le périmètre de couverture.
3. **Catalogue des sources dans le domaine** (`domain/sync/sourceCatalog.ts` : `FEEDS`, `SYNTHESES`, `INDEX_PAGES`).
4. **`syncPolls` reçoit `readPage: PollPageReader`** au lieu du texte wikitext ; adaptateur local dans deux tests.
5. **`SyncPolls` écrit les fichiers avant l'affichage** du compte rendu (sans effet sur les fichiers ni sur les sorties GitHub).
6. **`scripts/extract-choice-uncertainty.ts` supprimé** : son contenu est réparti entre domaine, application et infra.

## 9. Architecture réelle et écarts au plan

Réalisé tel que décrit en §1 à §5, avec ces écarts :

- `domain/shared/dataValidation.ts` importe `domain/choiceUncertainty/attach` (`choiceUncertaintyKey`) : `shared/`
  n'importe donc pas « rien » strictement.
- `computeSigmaCalibration` est dans `domain/validation/sigmaCalibrationRun.ts` et non `sigmaCalibration.ts`, pour
  éviter un cycle avec `backtest` ; options `onStart`, `onCaseDone`, `generatedOn`.
- Plusieurs aides d'extraction sont exportées par le domaine (`domain/choiceUncertainty/extraction.ts`) : `plain`,
  `fold`, `fail`, `done`, `toByCandidate`, `Row`, `MAX_REPORT_LINKS`, `ExtractionOutcome`, `waveLabel` (le plan en
  plaçait une partie en infra ou application). `fold` et `plain` sont aussi dupliqués localement dans quelques
  lecteurs d'`infra/sources/` (déplacement pur).
- `EvaluateStep3.execute` renvoie `Step3Report` (et non `R14EvaluationResult`) ; `EvaluateP3.execute` est asynchrone.
- Les scripts importent encore quelques fonctions pures du domaine (`newVoterRates` dans `reproduce-second-round`,
  `canonicalInstitute` dans `presenters/syncReport`) ainsi que des types et constantes. La règle ESLint des scripts
  interdit JSON, zod, schémas, analyseurs, données embarquées et interface, mais pas le domaine.
- `createHttp` expose `get` et `getOk` ; `appendOutput(name, value)` est appelé quatre fois.
- `bench-simulate.ts` passe par `SimulateElection` avec les données figées de `src/test/frozenData` (seule exception
  admise à `src/test/` pour un script).

### Garde-fous ESLint

`eslint.config.js` : `no-restricted-imports` par zone (domaine, application, infra, infra/node, composition,
interface, scripts), fichiers `*.test.*` exemptés. La règle `complexity: ['error', 9]` s'applique à tout le dépôt
(§10).

## 10. Partie 2 : complexité cyclomatique (≤ 9 par fonction)

> État : faite. `bun run lint` ne signale plus aucun avertissement (67 au départ) et la règle `complexity` de
> `eslint.config.js` est passée de `warn` à `error` (limite 9, sans `eslint-disable`).

**Méthode.** Chaque fonction au-dessus de 9 est découpée en étapes nommées, dans le fichier du sous-domaine concerné
et sans franchir de couche. Aucun comportement, paramètre, réglage, message ou ordre de tirage aléatoire ne change.

**Répartition des 67 fonctions.**

| Zone | Fonctions découpées |
| --- | --- |
| `domain/polls` | `majorityOfferSet`, `testedOptions`, `computeDampedTrend`, `projectCampaign`, `buildTrajectory`, `measurePairTransfers`, `projectHypothesis`, `observedDonors`, `averageHypothesisPolls` |
| `domain/secondRound` | `matchingLegislativeDuelPolls`, `implicitNoIntention`, `computeSecondRound`, `fidelityFor`, `resolveDuel` |
| `domain/shared` | `validateData` (18 contrôles nommés), `validatePastElection`, `validateSecondRoundReferenceMatrices`, `validateLegislativeDuelPolls2024` |
| `domain/simulation` | `runMonteCarlo` (dont `evalPairFast` et `ensureProfile`), `computeSensitivity` (une fonction par ligne du tableau), `simulate` |
| `domain/sync` | `addLinks`, `detectStructuralAlerts` |
| `domain/validation` | `computeBacktest`, `evaluateSecondRoundConfig`, `computeP1BisReport`, `solveS2017`, `simulateFixedR1Distribution`, `evaluateEtaCalibrationCurve`, `resolveReferenceRows`, `evalPresidentialWithBlocRows` |
| `application` | `SyncPolls.execute`, `ExtractChoiceUncertainty.execute` (méthodes privées de la classe) |
| `infra` | `parseSigmaCalibration`, `parseNoticeIndex`, `checkFieldwork`, `extractIfop`, `extractElabe`, `readTables`, `parseFieldwork`, `readPollRows`, `fromWikipedia` |
| `state` | `migrate` des réglages persistés |
| `ui` | 10 composants et la page Méthodologie (sous-composants, sections de page) |
| `scripts` | `printCurve` de `evaluate-p3.ts` |

**Choix notables.**

- `runMonteCarlo` et `simulateFixedR1Distribution` passent par un objet de contexte (`McSetup`, `PairEngine`,
  `FixedR1Context`) au lieu de fermetures ; l'ordre des appels au générateur aléatoire et les expressions
  flottantes sont conservés, ce qui garde les instantanés golden et la calibration de σ identiques. Le bench est
  resté dans la fourchette de référence (médiane 18 à 21 ms).
- `cleanPairAddition`, `pairDeltas` et `addNormalizedShares` sont portés par `domain/polls/pollAverage.ts` et
  réutilisés par `offerProjection.ts` (la logique des paires propres y était dupliquée).
- La migration des réglages persistés vit dans `src/state/settingsMigration.ts` (une fonction par version,
  table `MIGRATIONS`) ; `settingsStore.ts` ne garde que `migrate: migrateSettings`.
- `parseSigmaCalibration` évalue une liste ordonnée de vérifications (la première qui échoue désigne le champ).
- `Methodology.tsx` : une section par étape (`Step1Polls` à `Step6Validation`, `LimitsAndSources`) reçoit un
  `MethodContext` calculé une fois par la page.

**Vérifications.** Lint (0 avertissement), typecheck, 38 fichiers / 359 tests, build : sans changement. Instantanés
golden inchangés (aucun `-u`). Sorties identiques à la référence pour les six scripts d'évaluation et
`calibrate-sigma` ; `check-notices` (en ligne et hors ligne), le lecteur Wikipedia (quatre fenêtres de pont) et
`sync-polls` (journal, sortie GitHub, fichiers de données) identiques à ceux de `95910e8` sur les mêmes sources
réseau ; migration des réglages identique pour les versions -1 à 23 ; HTML rendu identique pour les composants
d'interface testés (quatre jeux de réglages).

Le point ouvert sur les seuils de couverture est traité à la partie 3 (§11).

## 11. Partie 3 : tests unitaires stricts et couverture

**Fait.** 40 fichiers de tests ajoutés (38 -> 78 fichiers, 359 -> 606 tests), aucun code de production modifié,
instantanés golden inchangés (aucun `-u`, données `polls-2027.json` du 17/12 comprises).

| Couche | Tests ajoutés | Principe |
|---|---|---|
| application | les 13 cas d'usage (`SyncPolls`, `ExtractChoiceUncertainty`, `CheckNotices`, `CalibrateSigma`, évaluations, simulation, validation, données de référence) | fonctions du domaine mockées (`vi.mock`), ports en objets `vi.fn()` typés ; règles vérifiées avant tout appel de port, chaque erreur et chaque avertissement, appels et paramètres |
| infra | `src/infra/node/**` (fichiers JSON, sorties GitHub, `fetch`, Ghostscript, sources Wikipedia, notices et publications), `staticDataValidator`, `markup`, `rssFeed` | `node:fs/promises`, `node:child_process`, `fetch` simulés ; entrées exactes, échecs propagés, statut non OK traduit en `SyncAbortedError` |
| domaine | `freshness`, `noticeCheck`, `waveLabel`, `sigmaCalibrationRun` | entrées et sorties simples, bornes en `it.each` (45 / 46 jours) ; le balayage de σ est testé avec `runMonteCarlo` et la grille simulés |
| état et interface | `settingsStore` (toutes les actions), `useSimulation`, `router`, `theme`, `Link`, `App`, `Simulator`, `candidates`, `newVotersText`, `provenance` | transport seulement : composants enfants et modules simulés, aucun calcul métier testé ici |

Les données de mock partagées (`opaque`, fournisseurs de données simulés) sont dans `src/test/mocks/`. Les tests
d'intégration existants (`*.integration.test.*`) et les instantanés golden restent en place.

**Couverture (v8, `src/**`).** Lignes 89,6 % -> 96,5 %, fonctions 87,0 % -> 95,7 %, branches 77,6 % -> 82,2 %.
Seuils de `vite.config.ts` relevés de 94 / 92 / 79 % à 95 % (lignes) / 94 % (fonctions) / 81 % (branches), tous au
moins égaux à 80 %.

**Vérifications.** Lint 0 problème, typecheck, 78 fichiers / 606 tests, couverture au-dessus des seuils, build,
bench (médiane 18,7 ms).

**Points ouverts.** Quelques fichiers restent sous 80 % de branches, tenus par la couverture globale : composants
d'interface lourds (`SecondRoundChart`, `SettingsSheet`, `CampaignTrajectory`, `controls`), `Methodology.tsx`, et
`domain/shared/dataValidation.ts`, `secondRoundP3.ts`, `sigmaCalibration.ts`. Les scripts (`scripts/*.ts`) restent
hors du périmètre de couverture (sous `src/` seulement).

## 12. Durcissement CI, données et maintenabilité (v22)

> État : implémenté. Cette section décrit l'état courant et complète le plan historique des sections 2 à 6.

### Découpage des données et bundle

- `infra/data/coreData.ts` contient le noyau du simulateur ; `bundledDataSource.ts` l'expose via le port
  `SimulatorDataSource`. Les tests UI, polls, sync et second tour utilisent ce noyau, comme la production.
- `infra/data/validationData.ts` contient la racine complète ; `bundledFullDataSource.ts` l'expose aux audits lazy et
  aux scripts. `parseHistoricalData` refuse une racine sans référence 2012 ou sans l'une des campagnes 2012, 2017 et
  2022. Les campagnes 2017/2022 sont dans `campaign-polls-*.json` ; celle de 2012 reste inline dans son fichier de
  référence, entièrement lazy.
- `scripts/check-bundle.ts` (commande `check:bundle`, exécutée en CI après le build) impose `index-*.js <= 500 kB` et
  compare sept empreintes des JSON historiques et de comparaison : absentes de tous les chunks référencés par
  `index.html` (script et modulepreload), présentes dans `webValidation-*.js`.
- `scripts/measure-startup.ts` vérifie dans Chromium que les chunks Methodology et validation sont absents de `/`,
  chargés sur `/methodologie`, sans requête JSON séparée, sans Google Fonts et sans erreur JavaScript.

### CI et fraîcheur des sources

- Le job `verify` est requis sur `main`, avec branche à jour et protection applicable aux administrateurs.
- `sync-polls.yml` publie les données via la PR technique `sync-polls/automated` : comme une PR créée avec
  `GITHUB_TOKEN` ne déclenche pas la CI, le workflow exécute lui-même les mêmes contrôles sur le commit, publie un
  statut de commit `verify` (`statuses: write`), puis fusionne automatiquement après succès. La fusion dans `main`
  déclenche Vercel ; aucun push direct sur la branche protégée n'est tenté.
- `sync-polls.yml` ouvre/commente `[sync-polls] Synchronisation en échec` puis ferme l'issue après rétablissement.
- `data-freshness.yml` vérifie toutes les 6 h le dernier succès de synchronisation sur `main` et alerte au-delà de 48 h, y
  compris si le workflow est désactivé ou ne produit plus de run.

### Maintenabilité et tests

- Les réglages persistés sont en v22 ; la migration v21 → v22 conserve tous les choix au lieu de les faire passer par
  le chemin legacy.
- Les primitives stochastiques dupliquées sont regroupées dans `domain/shared/sampling.ts` et `historicalBloc` dans
  `domain/validation/historical.ts`. Les déplacements conservent les expressions et l'ordre du RNG.
- Les paramètres inutilisés des audits et la fonction `duelKey` morte ont été supprimés ; les primitives sigma ont des
  tests unitaires dédiés et le sérialiseur P3 un test de round-trip JSON.
- Aucun arbitrage métier n'est modifié. Les golden masters de simulation, validation et pages doivent rester
  strictement inchangés.

Vérifications de référence : `bun run lint`, `bun run typecheck`, `bun run test`, `bun run test:coverage`,
`bun run build`, `bun run check:bundle`, puis `PORT=4174 bun run measure:startup`.
