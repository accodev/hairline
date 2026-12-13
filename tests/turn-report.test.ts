import { expect, test } from 'claude-code/testing'
import { turnFigures, turnReport } from '../claude/register.tsx'

test('the turn report names the duration, the output tokens and the rate', () => {
  expect(turnFigures(2_000, 23_256)).toBe('2k out · 86 t/s')
  expect(turnFigures(0, 0)).toBe('0 out · 0 t/s') // a zero-length turn divides by nothing
  expect(turnReport(2_000, 23_256)).toBe('⏱ 23s · 2k out · 86 t/s')
  expect(turnReport(0, 0)).toBe('⏱ 0s · 0 out · 0 t/s') // a zero-length turn divides by nothing
  expect(turnReport(1_500, 65_000)).toBe('⏱ 1m 5s · 2k out · 23 t/s')
})

const usage = (output: number) => ({ input_tokens: 10, cache_creation_input_tokens: 0, cache_read_input_tokens: 0, output_tokens: output, model: 'claude-opus-5-5' })

test('appends the turn report to the engine line that closes a turn', async ($, on) => {
  // The hook beneath the plugin answers each turn's usage, as the engine's does, and stands for
  // the engine's drawing of the line the report appends to.
  on('turn.complete', ($, e) => ({ text: 'done', usage: e.agentId ? usage(500) : e.durationMs === 23_256 ? usage(2_000) : usage(700) } as never))
  on('ui.render', () => ({ type: 'Text', props: {}, children: ['Baked for 23s'] }))
  await $.turn.complete({ answer: 'done', durationMs: 23_256, isAborted: false, turnId: 't1', reason: 'answer' } as never)
  await $.turn.complete({ answer: 'done', durationMs: 7_000, isAborted: false, turnId: 't2', reason: 'answer' } as never)
  // A re-render of the first line shows that turn's figures, not the newest.
  const ui = await $.ui.mount({ plugin: 'hairline', component: 'TurnDuration', requestId: 'TurnDuration', surface: 'terminal', viewport: { columns: 80, rows: 24 }, props: { word: 'Baked', durationMs: 23_256 } })
  const appended = await ui.find({ type: 'Text', text: / · .* t\/s$/ })
  expect(appended?.text).toBe(' · 2k out · 86 t/s')
  expect(appended?.props.dimColor).toBe(true)
  // A narrow terminal cuts the report on one row instead of wrapping it to a second line.
  expect(appended?.props.wrap).toBe('truncate-end')
  await ui.unmount()
})

test('a subagent turn report draws under its Agent result', async ($, on) => {
  on('turn.complete', ($, e) => ({ text: 'done', usage: e.agentId ? usage(500) : usage(2_000) } as never))
  // The test's ui.render hook stands for the engine's drawing of the Agent result.
  on('ui.render', () => ({ type: 'Text', props: {}, children: ['agent done'] }))
  // The Agent tool itself does not run under the test: the hook beneath answers its record.
  let agentCallId = ''
  on('tool.call', { tool: 'Agent' }, ($, e) => {
    agentCallId = e.tool_use_id
    return { result: { agentId: 'agent-1', content: [], totalToolUseCount: 0, totalDurationMs: 5_000, totalTokens: 600, usage: { input_tokens: 100, output_tokens: 500, cache_creation_input_tokens: null, cache_read_input_tokens: null, server_tool_use: null, service_tier: null, cache_creation: null } } } as never
  })
  await $.tool.call({ tool: 'Agent', description: 'explore', prompt: 'go' } as never)
  await $.turn.complete({ answer: '', durationMs: 5_000, isAborted: false, turnId: 't2', agentId: 'agent-1', reason: 'answer' } as never)
  const ui = await $.ui.mount({ plugin: 'hairline', component: 'ToolResult', requestId: 'ToolResult', surface: 'terminal', viewport: { columns: 80, rows: 24 }, props: { tool: 'Agent', tool_use_id: agentCallId, output: {}, isErrored: false } })
  const line = await ui.find({ type: 'Text', text: /⏱/ })
  expect(line?.text).toBe('⏱ 5s · 500 out · 100 t/s')
  expect(line?.props.dimColor).toBe(true)
  // A narrow terminal cuts the report on one row instead of wrapping it to a second line.
  expect(line?.props.wrap).toBe('truncate-end')
  await ui.unmount()
})