import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { test } from 'node:test'
import { readFileSync } from 'node:fs'

test('Codex discovers Hairline and each read uses only the displayed thread', () => {
  const uri = 'ui://hairline/footer'
  const read = state => ({ method: 'resources/read', params: {
    uri, _meta: { 'com.openai/codex-statusline-state': state },
  } })
  const requests = [
    { method: 'initialize' }, { method: 'tools/list' },
    read({
      thread: {
        id: '12345678-abcd', model: { display_name: 'GPT', reasoning_level: 'high' },
        workspace: { cwd: '/missing/hairline' }, agent: { state: 'thinking' },
        usage: { context: { used_percentage: 25 } },
      },
      account: { rate_limits: [{ limit_id: 'codex',
        primary_limit: { window_minutes: 300, used_percent: 36 },
        secondary_limit: { window_minutes: 10080, used_percent: 97 },
      }] },
    }),
    { method: 'resources/read', params: { uri: 'unknown' } },
    read({ thread: { model: { display_name: 'Other' } } }),
  ]
  const input = requests.map((request, id) => JSON.stringify({ jsonrpc: '2.0', id, ...request })).join('\n')
  const root = new URL('../', import.meta.url)
  const json = url => JSON.parse(readFileSync(url, 'utf8'))
  const marketplace = json(new URL('.agents/plugins/marketplace.json', root))
  const plugin = new URL(marketplace.plugins[0].source.path + '/', root)
  const manifest = json(new URL('.codex-plugin/plugin.json', plugin))
  assert.equal(manifest.version, json(new URL('package.json', root)).version)
  const server = json(new URL(manifest.mcpServers, plugin)).mcpServers.hairline
  const output = execFileSync(server.command, server.args,
    { cwd: new URL(server.cwd, plugin), input, encoding: 'utf8' })
  const [init, list, first, bad, next] = output.trim().split('\n').map(line => JSON.parse(line))
  assert.ok(init.result.capabilities.resources)
  assert.deepEqual(list.result.tools[0]._meta['openai/ui'].entrypoints, [{ type: 'statusline', resourceUri: uri }])
  const tree = reply => JSON.parse(reply.result.contents[0].text)
  const values = row => row.children.flatMap(item => item.children ?? [])
  const row = tree(first)
  const bar = row.children.shift()
  assert.deepEqual(values(bar), ['━'.repeat(3), '25%', '─'.repeat(9)])
  assert.deepEqual(values(row), ['hairline', 'thinking', '5h 36%', '7d 97%', 'GPT high', '12345678'])
  assert.equal(bad.error.code, -32602)
  assert.deepEqual(values(tree(next)), ['Other'])
})
