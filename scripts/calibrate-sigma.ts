// Calage de SIGMA_CAMPAIGN_REF (v2.2, second amendement du 23/11/2026 à la règle 3, docs/changelog-methode.md) :
// σ dont la couverture [P10 ; P90] moyenne par élection est la plus proche de 80 % ; CRPS publié en diagnostic.
// Hors exécution de l'application : écrit src/data/sigma-calibration.json (versionné), lu par la page Méthodologie.
// Usage : bun scripts/calibrate-sigma.ts [--out chemin.json]
import { CalibrateSigma } from '../src/application/calibration/CalibrateSigma'
import { bundledFullDataSource } from '../src/infra/data/bundledFullDataSource'
import { createSigmaCalibrationWriter } from '../src/infra/node/data/calibrationWriters'

const outIdx = process.argv.indexOf('--out')
const outPath = outIdx >= 0 ? process.argv[outIdx + 1]! : new URL('../src/data/sigma-calibration.json', import.meta.url).pathname

const t0 = Date.now()
const seconds = () => Math.round((Date.now() - t0) / 1000)
const calibrateSigma = new CalibrateSigma({ data: bundledFullDataSource, writer: createSigmaCalibrationWriter(outPath) })
const { diagnostics } = await calibrateSigma.execute({
  generatedOn: new Date().toISOString().slice(0, 10),
  onStart: ({ cases, skipped, gridSize }) =>
    console.error(`${cases} dates retenues, ${skipped} écartées, ${gridSize} valeurs de σ`),
  onCaseDone: ({ year, daysBefore }) => console.error(`  ${year} J−${daysBefore} fait (${seconds()} s)`),
})
console.error(
  `σ retenu ${diagnostics.sigmaRef} (couverture moyenne par élection ${(100 * diagnostics.coverageMeanAtSigmaRef).toFixed(1)} %, poolée ${(100 * diagnostics.coveragePooledAtSigmaRef).toFixed(1)} %, CRPS ${diagnostics.crpsAtSigmaRef.toFixed(4)}) ; minimum du CRPS à ${diagnostics.crpsArgminSigma} ; écrit dans ${outPath} (${seconds()} s)`,
)
