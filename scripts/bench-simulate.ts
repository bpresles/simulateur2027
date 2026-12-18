// Temps de calcul de `simulate` (réglages par défaut, données figées du 10/12/2026) : médiane de 20 exécutions
// après un tour de chauffe. Sert de repère avant/après un refactoring, ce n'est pas un test.
// Usage : bun scripts/bench-simulate.ts
import { SimulateElection } from '../src/application/simulation/SimulateElection'
import { defaultSettings } from '../src/domain/simulation/simulate'
import { frozenDataDecember } from '../src/test/frozenData'

const RUNS = 20
const settings = defaultSettings()
const simulateElection = new SimulateElection({ data: { simulationData: () => frozenDataDecember } })
const timeOnce = () => {
  const start = performance.now()
  simulateElection.execute({ settings })
  return performance.now() - start
}

timeOnce() // chauffe
const times = Array.from({ length: RUNS }, timeOnce).sort((a, b) => a - b)
const median = (times[RUNS / 2 - 1]! + times[RUNS / 2]!) / 2

console.log(
  `simulate (défaut, données du 10/12/2026), ${RUNS} exécutions : médiane ${median.toFixed(1)} ms, min ${times[0]!.toFixed(1)} ms, max ${times[RUNS - 1]!.toFixed(1)} ms`,
)
