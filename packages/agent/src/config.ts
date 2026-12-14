import { existsSync, readFileSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'

export type HarnessName = 'claude-code' | 'cursor'

export interface AgentConfig {
  harness: HarnessName
  model?: string
  port: number
  projectDir: string
}

/** Parse `--key value` / `--flag` pairs from argv. */
export function parseFlags(argv: string[]): Record<string, string> {
  const out: Record<string, string> = {}
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i]
    if (!a?.startsWith('--')) continue
    const key = a.slice(2)
    const next = argv[i + 1]
    if (next === undefined || next.startsWith('--')) {
      out[key] = 'true'
    } else {
      out[key] = next
      i++
    }
  }
  return out
}

function defaultProjectDir(): string {
  const env = process.env.PIXEL_PROJECT_DIR
  if (env) return resolve(env)
  // Prefer workspace root (package.json with workspaces) when run from a package dir.
  let dir = process.cwd()
  for (;;) {
    const pkg = join(dir, 'package.json')
    if (existsSync(pkg)) {
      try {
        if (JSON.parse(readFileSync(pkg, 'utf8')).workspaces) return dir
      } catch {
        /* ignore */
      }
    }
    const parent = dirname(dir)
    if (parent === dir) break
    dir = parent
  }
  return process.cwd()
}

export function resolveConfig(argv = process.argv.slice(2)): AgentConfig {
  const flags = parseFlags(argv)
  const harnessRaw = (flags.harness ?? process.env.PIXEL_HARNESS ?? 'claude-code').toLowerCase()
  const harness: HarnessName = harnessRaw === 'cursor' ? 'cursor' : 'claude-code'
  const port = Number(flags.port ?? process.env.PIXEL_AGENT_PORT ?? 41900)
  const projectDir = flags['project-dir']
    ? resolve(flags['project-dir'])
    : defaultProjectDir()
  const model = flags.model || process.env.PIXEL_AGENT_MODEL || undefined
  return { harness, model: model || undefined, port, projectDir }
}
