import { execFileSync } from 'node:child_process'
import { writeFileSync } from 'node:fs'
import { createServer } from 'node:http'
import { join } from 'node:path'
import { baseEnv, report, ROOT, scratch, Terminal } from './kit.ts'

const server = createServer((req, res) => {
  req.resume()
  if (!req.url?.endsWith('/responses')) return res.writeHead(404).end()
  res.writeHead(200, { 'Content-Type': 'text/event-stream' })
  const message = { id: 'msg_1', type: 'message', role: 'assistant',
    content: [{ type: 'output_text', text: 'The fake model answers.' }] }
  for (const event of [
    { type: 'response.created', response: { id: 'resp_1' } },
    { type: 'response.output_item.done', output_index: 0, item: message },
    { type: 'response.completed', response: { id: 'resp_1', output: [message],
      usage: { input_tokens: 25000, output_tokens: 10, total_tokens: 25010 } } },
  ]) res.write(`event: ${event.type}\ndata: ${JSON.stringify(event)}\n\n`)
  res.end()
})
await new Promise<void>(resolve => server.listen(0, '127.0.0.1', resolve))
const address = server.address()
if (!address || typeof address === 'string') throw Error('Missing model port')
const home = scratch('codex')
const env = { ...baseEnv(), CODEX_HOME: home }
writeFileSync(join(home, 'config.toml'), `
model = "gpt-5.4"
model_provider = "fake"
model_context_window = 100000
check_for_update_on_startup = false
[model_providers.fake]
name = "Fake"
base_url = "http://127.0.0.1:${address.port}/v1"
wire_api = "responses"
[projects.${JSON.stringify(ROOT)}]
trust_level = "trusted"
[tui]
screen_reader_detection_done = true
recap_2026_seen = true
status_line_provider = { server = "hairline", tool = "statusline" }
`)
execFileSync('codex', ['plugin', 'marketplace', 'add', ROOT], { env })
execFileSync('codex', ['plugin', 'add', 'hairline@hairline'], { env })
const term = new Terminal(['codex'], ROOT, env, 40, 140, 'codex-')
const checks: Record<string, boolean> = {}
try {
  const footer = (screen: string) => /hairline.*gpt-5\.4.*[a-f0-9]{8}/i.test(screen)
  checks['workspace, model and session'] = await term.wait(t => footer(t) && t.includes('0%────────────'), 12, 'idle')
  await term.send('Hello')
  term.write('\r')
  checks['reply and context bar'] = await term.wait(t =>
    t.includes('The fake model answers.') && footer(t) && /━+\d+%─+/.test(t), 12, 'after')
} finally {
  await term.stop()
  server.close()
}
report(checks)
