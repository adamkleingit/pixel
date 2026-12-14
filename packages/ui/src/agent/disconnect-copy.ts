export type DisconnectTarget = 'server' | 'agent' | 'both'

/**
 * Clipboard text asking a coding agent to launch Pixel's ingest server and/or
 * coding agent. Tailored to which process(es) appear down.
 */
export function buildDisconnectCopy(target: DisconnectTarget): string {
  if (target === 'server') {
    return [
      'Pixel ingest server is not running. Please start it for this project.',
      '',
      'Add (if missing) and run:',
      '  npm run pixel',
      '',
      'Or start just the server:',
      '  PIXEL_PROJECT_DIR=. npx @getpixel/server',
      '',
      'Expected package.json script (server + agent):',
      '  "pixel": "PIXEL_PROJECT_DIR=. npx concurrently -k \\"npx @getpixel/server\\" \\"npx @getpixel/agent\\""',
    ].join('\n')
  }
  if (target === 'agent') {
    return [
      'Pixel coding agent is not running. Please start it for this project.',
      '',
      'Add (if missing) and run:',
      '  npm run pixel',
      '',
      'Or start just the agent:',
      '  PIXEL_PROJECT_DIR=. npx @getpixel/agent',
      '',
      'Expected package.json script (server + agent):',
      '  "pixel": "PIXEL_PROJECT_DIR=. npx concurrently -k \\"npx @getpixel/server\\" \\"npx @getpixel/agent\\""',
    ].join('\n')
  }
  return [
    'Pixel is not running. Please start the ingest server and agent for this project.',
    '',
    'Add (if missing) and run:',
    '  npm run pixel',
    '',
    'Expected package.json script:',
    '  "pixel": "PIXEL_PROJECT_DIR=. npx concurrently -k \\"npx @getpixel/server\\" \\"npx @getpixel/agent\\""',
    '',
    'Also wire the UI: httpSink(\'http://localhost:41789\') and config.agent.url = \'http://localhost:41900\'.',
    'Wrap app content in <PixelStateRoot> (Overlay stays outside) for time travel.',
  ].join('\n')
}

export function disconnectLabel(target: DisconnectTarget): string {
  if (target === 'server') return 'Pixel server unreachable'
  if (target === 'agent') return 'Pixel agent unreachable'
  return 'Pixel server & agent unreachable'
}
