import assert from 'node:assert/strict'
import { spawn, type ChildProcess } from 'node:child_process'
import { fileURLToPath } from 'node:url'
import { chromium, type Browser } from '@playwright/test'

interface ResourceMetric {
  name: string
  transferSize: number
  duration: number
}

interface InitialMetrics {
  title: string
  path: string
  domContentLoadedMs: number | null
  loadMs: number | null
  firstContentfulPaintMs: number | null
  simulatorReadyMs: number | null
  archivoLoaded: boolean
  resources: ResourceMetric[]
  longTasks: { startTime: number; duration: number }[]
}

interface MethodologyMetrics {
  title: string
  path: string
  readyAfterClickMs: number | null
  sourceSerifLoaded: boolean
  sourceSerifItalicLoaded: boolean
  resources: ResourceMetric[]
}

interface PreviewServer {
  process: ChildProcess
  origin: string
  logs: () => string
}

const ROOT = fileURLToPath(new URL('../', import.meta.url))
const VITE_BIN = fileURLToPath(new URL('../node_modules/.bin/vite', import.meta.url))
const delay = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms))

const INIT_SCRIPT = `
(() => {
  window.__longTasks = []
  new PerformanceObserver((list) => {
    for (const entry of list.getEntries()) {
      window.__longTasks.push({ startTime: entry.startTime, duration: entry.duration })
    }
  }).observe({ type: 'longtask', buffered: true })
  let simulatorMarked = false
  let methodologyMarked = false
  const observer = new MutationObserver(() => {
    const title = document.querySelector('h1')?.textContent ?? ''
    if (!simulatorMarked && title.includes('Présidentielle 2027')) {
      performance.mark('simulateur-pret')
      simulatorMarked = true
    }
    if (!methodologyMarked && title.includes('Méthodologie et validation')) {
      performance.mark('methodologie-prete')
      methodologyMarked = true
      observer.disconnect()
    }
  })
  observer.observe(document, { childList: true, subtree: true })
})()
`

const INITIAL_METRICS = `
(() => {
  const round = (value) => value == null ? null : Math.round(value * 10) / 10
  const navigation = performance.getEntriesByType('navigation')[0]
  const paint = performance.getEntriesByName('first-contentful-paint')[0]
  const ready = performance.getEntriesByName('simulateur-pret')[0]
  const resources = performance.getEntriesByType('resource')
    .map((entry) => ({ name: entry.name, transferSize: entry.transferSize, duration: round(entry.duration) }))
  return {
    title: document.querySelector('h1')?.textContent ?? '',
    path: location.pathname,
    domContentLoadedMs: round(navigation?.domContentLoadedEventEnd),
    loadMs: round(navigation?.loadEventEnd),
    firstContentfulPaintMs: round(paint?.startTime),
    simulatorReadyMs: round(ready?.startTime),
    archivoLoaded: document.fonts.check('16px Archivo'),
    resources,
    longTasks: window.__longTasks.map((entry) => ({
      startTime: round(entry.startTime),
      duration: round(entry.duration),
    })),
  }
})()
`

const METHODOLOGY_METRICS = `
(() => {
  const start = performance.getEntriesByName('methodologie-debut')[0]
  const end = performance.getEntriesByName('methodologie-prete')[0]
  const resources = performance.getEntriesByType('resource')
    .filter(
      (entry) =>
        entry.name.includes('/assets/Methodology-') ||
        entry.name.includes('/assets/webValidation-') ||
        entry.name.includes('/fonts/') ||
        entry.name.includes('.json'),
    )
    .map((entry) => ({ name: entry.name, transferSize: entry.transferSize, duration: Math.round(entry.duration * 10) / 10 }))
  return {
    title: document.querySelector('h1')?.textContent ?? '',
    path: location.pathname,
    readyAfterClickMs: start && end ? Math.round((end.startTime - start.startTime) * 10) / 10 : null,
    sourceSerifLoaded: document.fonts.check('16px "Source Serif 4"'),
    sourceSerifItalicLoaded: document.fonts.check('italic 16px "Source Serif 4"'),
    resources,
  }
})()
`

async function startServer(): Promise<PreviewServer> {
  const port = Number(process.env.PORT ?? 4173)
  const origin = `http://127.0.0.1:${port}`
  const server = spawn(
    VITE_BIN,
    ['preview', '--host', '127.0.0.1', '--port', String(port), '--strictPort'],
    { cwd: ROOT, stdio: ['ignore', 'pipe', 'pipe'] },
  )
  let output = ''
  server.stdout?.on('data', (chunk) => { output += String(chunk) })
  server.stderr?.on('data', (chunk) => { output += String(chunk) })

  try {
    for (let attempt = 0; attempt < 100; attempt += 1) {
      if (server.exitCode !== null) throw new Error(`vite preview s'est arrêté :\n${output}`)
      try {
        const response = await fetch(origin)
        if (response.ok) return { process: server, origin, logs: () => output }
      } catch {
        // Le serveur n'est pas encore prêt.
      }
      await delay(100)
    }
    throw new Error(`vite preview ne répond pas :\n${output}`)
  } catch (error) {
    server.kill('SIGTERM')
    throw error
  }
}

async function stopServer(server: ChildProcess): Promise<void> {
  if (server.exitCode !== null || server.signalCode !== null) return
  const exited = new Promise<void>((resolve) => server.once('exit', () => resolve()))
  server.kill('SIGTERM')
  await Promise.race([exited, delay(2000)])
  if (server.exitCode === null && server.signalCode === null) {
    server.kill('SIGKILL')
    await exited
  }
}

async function measure(browser: Browser, origin: string) {
  const context = await browser.newContext()
  const page = await context.newPage()
  const pageErrors: string[] = []
  const consoleErrors: string[] = []
  page.on('pageerror', (error) => pageErrors.push(error.message))
  page.on('console', (message) => {
    if (message.type() === 'error') consoleErrors.push(message.text())
  })

  await page.addInitScript({ content: INIT_SCRIPT })
  await page.goto(origin, { waitUntil: 'domcontentloaded' })
  await page.waitForFunction(`performance.getEntriesByName('simulateur-pret').length > 0`)
  await page.waitForLoadState('load')
  await page.evaluate('document.fonts.ready')
  const initial = await page.evaluate<InitialMetrics>(INITIAL_METRICS)
  const initialMethodology = initial.resources.filter((resource) => resource.name.includes('/Methodology-'))
  const initialWebValidation = initial.resources.filter((resource) => resource.name.includes('/webValidation-'))
  const localFonts = initial.resources.filter(
    (resource) => resource.name.includes('/fonts/') && resource.name.endsWith('.woff2'),
  )
  const externalFonts = initial.resources.filter((resource) =>
    /^https:\/\/fonts\.(googleapis|gstatic)\.com\//.test(resource.name),
  )
  const initialJsonRequests = initial.resources.filter((resource) => resource.name.includes('.json'))

  await page.evaluate(`performance.mark('methodologie-debut')`)
  await page.getByRole('link', { name: 'Méthodologie', exact: true }).click()
  await page.waitForFunction(`performance.getEntriesByName('methodologie-prete').length > 0`, undefined, {
    timeout: 60_000,
  })
  await page.evaluate('document.fonts.ready')
  const methodology = await page.evaluate<MethodologyMetrics>(METHODOLOGY_METRICS)
  const methodologyJsonRequests = methodology.resources.filter((resource) => resource.name.includes('.json'))

  const report = {
    measuredAt: new Date().toISOString(),
    browser: `Chromium ${browser.version()}`,
    mode: 'Chromium complet headless, profil neuf, vite preview local',
    initial: {
      ...initial,
      methodologyChunkLoaded: initialMethodology.length > 0,
      webValidationChunkLoaded: initialWebValidation.length > 0,
      localFontCount: localFonts.length,
      externalFontCount: externalFonts.length,
      jsonRequestCount: initialJsonRequests.length,
    },
    methodology: {
      ...methodology,
      jsonRequestCount: methodologyJsonRequests.length,
    },
    pageErrors,
    consoleErrors,
  }
  console.log(JSON.stringify(report, null, 2))

  assert.match(initial.title, /Présidentielle 2027/)
  assert.equal(initial.path, '/')
  assert.equal(externalFonts.length, 0, 'Aucune police ne doit être demandée à Google Fonts')
  assert.ok(localFonts.length >= 1, 'Archivo locale doit être chargée au démarrage')
  assert.equal(initial.archivoLoaded, true, 'Archivo doit être disponible')
  assert.equal(initialMethodology.length, 0, 'Le chunk Méthodologie ne doit pas être chargé au démarrage')
  assert.equal(initialWebValidation.length, 0, 'Le chunk de validation ne doit pas être chargé au démarrage')
  assert.equal(initialJsonRequests.length, 0, 'Les données initiales sont embarquées dans les chunks JavaScript')
  assert.equal(
    methodologyJsonRequests.length,
    0,
    'Les JSON historiques sont embarqués dans le chunk lazy, pas demandés comme ressources HTTP séparées',
  )
  assert.equal(methodology.title, 'Méthodologie et validation')
  assert.equal(methodology.path, '/methodologie')
  assert.equal(methodology.sourceSerifLoaded, true, 'Source Serif 4 doit être disponible')
  assert.equal(methodology.sourceSerifItalicLoaded, true, 'Source Serif 4 italique doit être disponible')
  assert.equal(
    methodology.resources.filter((resource) => resource.name.includes('/Methodology-')).length,
    1,
    'La navigation doit charger le chunk Méthodologie',
  )
  assert.equal(
    methodology.resources.filter((resource) => resource.name.includes('/webValidation-')).length,
    1,
    'La navigation doit charger le chunk de validation',
  )
  assert.deepEqual(pageErrors, [], 'Aucune erreur JavaScript ne doit survenir')
  await context.close()
}

async function main() {
  const server = await startServer()
  let browser: Browser | undefined
  try {
    browser = await chromium.launch({ headless: true, channel: 'chromium' })
    await measure(browser, server.origin)
  } catch (error) {
    console.error(server.logs())
    throw error
  } finally {
    await browser?.close()
    await stopServer(server.process)
  }
}

await main()
