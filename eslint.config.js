import js from '@eslint/js'
import globals from 'globals'
import reactHooks from 'eslint-plugin-react-hooks'
import reactRefresh from 'eslint-plugin-react-refresh'
import tseslint from 'typescript-eslint'

// Dépendances autorisées : infra -> application -> domain (docs/architecture.md, §1). Les tests `*.test.*` sont exemptés.
const zone = (files, patterns, ignores = ['**/*.test.{ts,tsx}']) => ({
  files,
  ignores,
  rules: { 'no-restricted-imports': ['error', { patterns }] },
})
const forbid = (message, ...group) => ({ group, message })
const OUTER = ['**/composition/**', '**/ui/**', '**/hooks/**', '**/state/**']
const EXTERNAL = [
  forbid('Les JSON ne sont lus que par infra/.', '**/*.json'),
  forbid('zod et node:* sont réservés à infra/.', 'zod', 'node:*'),
  forbid('React est réservé aux points d’entrée de l’interface.', 'react', 'react-dom', 'react/*'),
]

export default tseslint.config(
  { ignores: ['dist'] },
  {
    extends: [js.configs.recommended, ...tseslint.configs.recommended],
    files: ['**/*.{ts,tsx}'],
    languageOptions: { ecmaVersion: 2022, globals: globals.browser },
    plugins: { 'react-hooks': reactHooks, 'react-refresh': reactRefresh },
    rules: {
      ...reactHooks.configs.recommended.rules,
      'react-refresh/only-export-components': ['warn', { allowConstantExport: true }],
      // Complexité cyclomatique maximale : 9 par fonction (erreur ; découper en étapes nommées plutôt que relever la limite).
      complexity: ['error', 9],
      '@typescript-eslint/no-unused-vars': ['error', { ignoreRestSiblings: true, varsIgnorePattern: '^_' }],
    },
  },  zone(['src/domain/**/*.{ts,tsx}'], [
    forbid('Le domaine n’importe que le domaine.', '**/application/**', '**/infra/**', ...OUTER),
    ...EXTERNAL,
  ]),
  zone(['src/application/**/*.{ts,tsx}'], [
    forbid('Un cas d’usage dépend du domaine et de ses ports seulement.', '**/infra/**', ...OUTER),
    ...EXTERNAL,
  ]),
  zone(['src/infra/**/*.{ts,tsx}'], [
    forbid('L’infra ne dépend pas des points d’entrée.', ...OUTER, '**/scripts/**'),
    forbid('node:* est réservé à src/infra/node/.', 'node:*'),
  ], ['**/*.test.{ts,tsx}', 'src/infra/node/**']),
  zone(['src/infra/node/**/*.ts'], [forbid('L’infra ne dépend pas des points d’entrée.', ...OUTER, '**/scripts/**')]),
  zone(['src/composition/**/*.{ts,tsx}'], [forbid('La composition n’importe pas l’interface.', '**/ui/**', '**/hooks/**', '**/state/**')]),
  zone(['src/ui/**/*.{ts,tsx}', 'src/hooks/**/*.{ts,tsx}', 'src/state/**/*.{ts,tsx}'], [
    forbid('L’interface passe par composition/web.ts et les cas d’usage.', '**/infra/**', '**/data/schema'),
    forbid('Les JSON et zod sont réservés à infra/.', '**/*.json', 'zod'),
  ]),
  zone(['scripts/**/*.ts'], [
    forbid('Les scripts passent par les cas d’usage et les adaptateurs.', '**/infra/data/schemas', '**/infra/data/parsers', '**/infra/data/coreData', '**/infra/data/validationData', '**/ui/**', '**/hooks/**', '**/state/**', '**/composition/**'),
    forbid('Les JSON et zod sont réservés à infra/.', '**/*.json', 'zod'),
  ], ['scripts/bench-simulate.ts']),
)
