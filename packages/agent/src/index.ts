import { resolveConfig } from './config.js'
import { AgentRuntime } from './runtime.js'
import { startAgentServer } from './server.js'

try {
  process.loadEnvFile?.()
} catch {
  /* no .env — fine */
}

const config = resolveConfig()
console.log(
  `[pixel-agent] harness=${config.harness}` +
    `${config.model ? ` model=${config.model}` : ''}` +
    ` project=${config.projectDir} port=${config.port}`,
)

const runtime = new AgentRuntime(config)

async function main(): Promise<void> {
  await runtime.start()
  await startAgentServer(runtime, config.port)
}

function shutdown(): void {
  void runtime.stop().finally(() => process.exit(0))
}

process.on('SIGINT', shutdown)
process.on('SIGTERM', shutdown)

main().catch((err) => {
  console.error('[pixel-agent] failed to start:', err)
  process.exit(1)
})
