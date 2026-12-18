# Reprise : partie 3 du refactoring (tests unitaires stricts) — TERMINÉE (commits 12c6886..docs, non poussés)

## Fait
Commits : application (12c6886), infra (2f7ef94), domaine (f154b0e), état/UI (3972468), seuils vite.config (af9512c), docs §11.
Couverture lignes 89,6 -> 96,5 %, fonctions 87,0 -> 95,7 %, branches 77,6 -> 82,2 % ; seuils 95/94/81.
Lint 0, typecheck OK, 78 fichiers / 606 tests, build OK, bench 18,7 ms, golden inchangés.

## Reste à faire (facultatif)
Fichiers sous 80 % de branches : SecondRoundChart, SettingsSheet, CampaignTrajectory, controls, Methodology,
dataValidation, secondRoundP3, sigmaCalibration, format.ts, wikipedia.ts. Pousser les commits.

## Pièges
- Mocks partagés : src/test/mocks (opaque, dataProviders). vi.hoisted pour une fabrique utilisée dans vi.mock.
- Simulator calcule NO_INTENTION au chargement du module : vi.resetModules + import dynamique dans le test.
- `// @vitest-environment jsdom` en tête des tests de hooks/composants ; ne pas utiliser `git commit -a`, ne pas commiter .claude/.
