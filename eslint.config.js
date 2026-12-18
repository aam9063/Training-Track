import js from '@eslint/js'
import globals from 'globals'
import reactHooks from 'eslint-plugin-react-hooks'
import reactRefresh from 'eslint-plugin-react-refresh'
import boundaries from 'eslint-plugin-boundaries'
import tseslint from 'typescript-eslint'
import { defineConfig, globalIgnores } from 'eslint/config'

const sourceExtensions = ['.js', '.jsx', '.ts', '.tsx']

// ESLint 9 core scope analysis does not count JSX references as usages, so
// `import { motion } from 'framer-motion'` used only as <motion.div> is reported
// by no-unused-vars. This marks JSX element names as used (same as
// eslint-plugin-react's jsx-uses-vars) without adding a dependency.
const jsxUsesVars = {
  meta: { type: 'problem', schema: [] },
  create(context) {
    return {
      JSXOpeningElement(node) {
        let name = node.name
        while (name.type === 'JSXMemberExpression') name = name.object
        if (name.type === 'JSXIdentifier') context.sourceCode.markVariableAsUsed(name.name, node)
      },
    }
  },
}

// Design-token guard for new code (src/shared, src/features): colour utilities must
// use the tokens from src/index.css (bg-surface, text-ink, border-line, bg-accent…).
// Reports raw Tailwind palette steps (bg-sky-500, text-gray-700), white/black, and
// arbitrary colour values (bg-[#1A6BFF], text-[rgb(…)]) in any string literal or
// template chunk, whatever the variants (dark:hover:…) or opacity modifier.
const COLOR_UTILITY = '(?:bg|text|border(?:-[xytrblse])?|ring(?:-offset)?|outline|fill|stroke|from|via|to|divide|placeholder|caret|accent|decoration|shadow|inset-shadow|inset-ring|drop-shadow|text-shadow)'
const PALETTE = '(?:slate|gray|zinc|neutral|stone|red|orange|amber|yellow|lime|green|emerald|teal|cyan|sky|blue|indigo|violet|purple|fuchsia|pink|rose)'
const rawPaletteClass = new RegExp(`^${COLOR_UTILITY}-(?:${PALETTE}-\\d{2,3}|white|black)(?:/\\S+)?$`)
const arbitraryColorClass = new RegExp(`^${COLOR_UTILITY}-\\[(?:#|(?:rgba?|hsla?|oklch|oklab|lab|lch|color)\\()`, 'i')

function rawColorClasses(text) {
  return text.split(/\s+/).filter((token) => {
    if (!token) return false
    const utility = token.split(':').pop().replace(/^!|!$/g, '').replace(/^-/, '')
    return rawPaletteClass.test(utility) || arbitraryColorClass.test(utility)
  })
}

const noRawColorUtilities = {
  meta: {
    type: 'problem',
    schema: [],
    messages: {
      raw: 'Raw colour utility "{{name}}" is not allowed in src/shared and src/features; use a design token utility (bg-surface, text-ink, border-line, bg-accent, ...).',
    },
  },
  create(context) {
    const check = (node, text) => {
      for (const name of rawColorClasses(text)) context.report({ node, messageId: 'raw', data: { name } })
    }
    return {
      Literal(node) {
        if (typeof node.value === 'string') check(node, node.value)
      },
      TemplateElement(node) {
        check(node, node.value.cooked ?? node.value.raw)
      },
    }
  },
}

const unusedVarsOptions = {
  varsIgnorePattern: '^[A-Z_]',
  argsIgnorePattern: '^_',
  caughtErrorsIgnorePattern: '^_',
  destructuredArrayIgnorePattern: '^_',
}

export default defineConfig([
  globalIgnores(['dist', 'node_modules', '.claude', '.agents', '.pi', 'docs', 'test-results', 'playwright-report']),
  {
    files: ['**/*.{js,jsx,ts,tsx}'],
    extends: [
      js.configs.recommended,
      reactHooks.configs.flat.recommended,
      reactRefresh.configs.vite,
    ],
    plugins: { local: { rules: { 'jsx-uses-vars': jsxUsesVars, 'no-raw-color-utilities': noRawColorUtilities } } },
    languageOptions: {
      ecmaVersion: 2020,
      globals: globals.browser,
      parserOptions: {
        ecmaVersion: 'latest',
        ecmaFeatures: { jsx: true },
        sourceType: 'module',
      },
    },
    rules: {
      'local/jsx-uses-vars': 'error',
      'no-unused-vars': ['error', unusedVarsOptions],
      // Context modules export their provider plus its hook; these helpers are
      // shared by name. Fast refresh falls back to a full reload for them.
      'react-refresh/only-export-components': ['error', {
        allowConstantExport: true,
        allowExportNames: ['useAuth', 'useTheme', 'useNotifications', 'getEventColor', 'getTypeLabel', 'getACWRZone'],
      }],
    },
  },
  {
    files: ['**/*.{ts,tsx}'],
    extends: [tseslint.configs.recommended],
    rules: {
      'no-unused-vars': 'off',
      '@typescript-eslint/no-unused-vars': ['error', unusedVarsOptions],
    },
  },
  // New code may only colour through design tokens (see src/index.css @theme).
  {
    files: ['src/shared/**/*.{js,jsx,ts,tsx}', 'src/features/**/*.{js,jsx,ts,tsx}'],
    rules: { 'local/no-raw-color-utilities': 'error' },
  },
  // Node-side code: build configs, scripts, Supabase Edge Functions (Deno) and tests.
  {
    files: ['*.config.{js,ts}', 'scripts/**/*.{js,mjs}', 'e2e/**/*.ts'],
    languageOptions: { globals: globals.node },
  },
  {
    files: ['supabase/functions/**/*.{js,ts}'],
    languageOptions: { globals: { ...globals.node, Deno: 'readonly' } },
  },
  {
    files: ['src/**/*.test.{js,jsx,ts,tsx}', 'src/test/**/*.{js,ts}'],
    languageOptions: { globals: { ...globals.node, ...globals.vitest } },
  },
  // Architecture boundaries (target structure, see AGENTS.md):
  // a feature may only reach another feature through its public index.*;
  // features may import shared freely. Code outside these folders is unclassified and not restricted.
  {
    files: ['src/**/*.{js,jsx,ts,tsx}'],
    plugins: { boundaries },
    settings: {
      'import/resolver': { node: { extensions: sourceExtensions } },
      'boundaries/elements': [
        { type: 'feature', pattern: 'src/features/*', capture: ['featureName'] },
        { type: 'shared', pattern: 'src/shared/*', capture: ['sharedName'] },
      ],
    },
    rules: {
      'boundaries/dependencies': ['error', {
        default: 'allow',
        policies: [
          {
            from: { element: { type: 'feature' } },
            disallow: { to: { element: { type: 'feature' } } },
            message: 'A feature may only import another feature through its index.* public API',
          },
          {
            from: { element: { type: 'feature' } },
            allow: [
              { to: { element: { type: 'feature', captured: { featureName: '{{ from.element.captured.featureName }}' } } } },
              { to: { element: { type: 'feature', fileInternalPath: 'index.*' } } },
            ],
          },
          {
            from: { element: { type: 'feature' } },
            allow: { to: { element: { type: 'shared' } } },
          },
        ],
      }],
    },
  },
])
