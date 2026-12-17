// Sorties du workflow GitHub Actions et fichiers d'alerte, désignés par des variables d'environnement.
import { appendFile, writeFile } from 'node:fs/promises'

/** Ajoute `name=value` au fichier GITHUB_OUTPUT, s'il est défini. */
export async function appendOutput(name: string, value: string | boolean): Promise<void> {
  const path = process.env.GITHUB_OUTPUT
  if (path) await appendFile(path, `${name}=${value}\n`)
}

/** Ajoute du Markdown au résumé de l'étape (GITHUB_STEP_SUMMARY), s'il est défini. */
export async function appendSummary(markdown: string): Promise<void> {
  const path = process.env.GITHUB_STEP_SUMMARY
  if (path) await appendFile(path, markdown)
}

/** Écrit `body` dans le fichier désigné par la variable d'environnement `envName`, si elle est définie. */
export async function writeIfConfigured(envName: string, body: string): Promise<void> {
  const path = process.env[envName]
  if (path) await writeFile(path, `${body}\n`)
}
