// @vitest-environment node
import { ESLint } from 'eslint'

// Lints in-memory snippets against the real eslint.config.js, as if they lived
// at the given path. Proves the token rule for src/shared and src/features.
async function messagesFor(code: string, filePath: string) {
  const eslint = new ESLint()
  const [result] = await eslint.lintText(code, { filePath })
  return (result?.messages ?? []).filter((m) => m.ruleId === 'local/no-raw-color-utilities')
}

const bad = `export function Bad() {
  const tone = 'text-blue-600'
  return (
    <div className="flex bg-sky-500 dark:hover:border-slate-200/50 bg-white">
      <span className={\`p-2 \${tone} bg-[#1A6BFF]\`}>x</span>
      <span className="text-[#fff]">y</span>
    </div>
  )
}
`

const good = `export function Good() {
  return <div className="flex bg-surface text-ink border-line hover:bg-accent-surface text-accent-strong bg-transparent text-[11px] rounded-panel shadow-scene">x</div>
}
`

describe('eslint token rule (local/no-raw-color-utilities)', () => {
  it('reports raw palette, white/black and arbitrary hex colour utilities in src/features', async () => {
    const messages = await messagesFor(bad, 'src/features/demo/ui/Bad.tsx')
    const found = messages.map((m) => m.message.match(/"([^"]+)"/)?.[1])
    expect(found).toEqual([
      'text-blue-600',
      'bg-sky-500',
      'dark:hover:border-slate-200/50',
      'bg-white',
      'bg-[#1A6BFF]',
      'text-[#fff]',
    ])
    expect(messages.every((m) => m.severity === 2)).toBe(true)
  }, 30_000)

  it('reports the same violations in src/shared', async () => {
    const messages = await messagesFor(bad, 'src/shared/ui/Bad.tsx')
    expect(messages).toHaveLength(6)
  }, 30_000)

  it('allows token utilities', async () => {
    expect(await messagesFor(good, 'src/shared/ui/Good.tsx')).toEqual([])
  }, 30_000)

  it('does not apply to legacy folders outside src/shared and src/features', async () => {
    expect(await messagesFor(bad, 'src/components/Legacy.jsx')).toEqual([])
  }, 30_000)
})
