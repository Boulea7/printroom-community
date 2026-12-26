// A fresh stdio app-server per owner request. No daemon, port or resumable thread.
// Only the fixed operations below are allowed. Never answer tool or approval RPCs.
const fail = (code = 'UNAVAILABLE') => {
  throw Object.assign(new Error('Codex stream unavailable'), { code })
}

// Never include the provider's free-form diagnostics in a browser error.
function failedTurn(info) {
  const connection =
    info?.httpConnectionFailed ??
    info?.responseStreamConnectionFailed ??
    info?.responseStreamDisconnected ??
    info?.responseTooManyFailedAttempts
  const status = connection?.httpStatusCode
  if (info === 'unauthorized' || status === 401 || status === 403) fail('AUTH')
  if (status === 429 || (typeof info === 'string' && /LimitExceeded$|^sessionBudgetExceeded$/.test(info)))
    fail('QUOTA')
  if (connection) fail('NETWORK')
  fail()
}

export function codexTurn({ cwd, instructions, input, schema, send, onText }) {
  let expected = 1
  let remoteOff = false
  let threadId, turnId, itemId, completed
  let received = ''
  const start = () =>
    send({
      id: 1,
      method: 'initialize',
      params: {
        clientInfo: { name: 'printroom', title: 'Printroom', version: '1.0.0' },
        capabilities: { experimentalApi: true, requestAttestation: false },
      },
    })
  function response({ id, method, result, error }) {
    if (method || id !== expected || !result || error) fail(expected <= 2 ? 'INIT' : 'UNAVAILABLE')
    expected++
    if (id === 1) {
      send({ method: 'initialized' })
      send({
        id: 2,
        method: 'thread/start',
        params: {
          cwd,
          sandbox: 'read-only',
          approvalPolicy: 'never',
          ephemeral: true,
          isolatedDynamicTools: true,
          dynamicTools: [],
          environments: [],
          baseInstructions: '你仅提供 3D 打印建议，不使用工具。只返回符合要求的 JSON 对象。',
          developerInstructions: instructions,
        },
      })
    } else if (id === 2) {
      // Older hosts may silently ignore experimental fields. Confirm isolation
      // and the lack of mounted tools/workspaces before passing any user input.
      const { thread, sandbox } = result
      if (
        !remoteOff ||
        result.isolatedDynamicTools !== true ||
        thread?.ephemeral !== true ||
        typeof thread.id !== 'string' ||
        !thread.id ||
        thread.environments?.length !== 0 ||
        result.runtimeWorkspaceRoots?.length !== 0 ||
        result.instructionSources?.length !== 0 ||
        result.cwd !== cwd ||
        result.modelProvider !== 'openai' ||
        result.approvalPolicy !== 'never' ||
        sandbox?.type !== 'readOnly' ||
        sandbox.networkAccess !== false
      )
        fail('INIT')
      threadId = thread.id
      send({
        id: 3,
        method: 'turn/start',
        params: { threadId, input: [{ type: 'text', text: input, text_elements: [] }], outputSchema: schema },
      })
    } else if (id === 3 && typeof result.turn?.id === 'string' && result.turn.id) {
      turnId = result.turn.id
    } else fail()
  }

  function accept(message) {
    if (message.id !== undefined) return response(message)
    const { method, params } = message
    if (method === 'remoteControl/status/changed') {
      if (params.status !== 'disabled') fail('INIT')
      remoteOff = true
    }
    if (!threadId || !turnId || params?.threadId !== threadId) return
    if (method === 'turn/completed' && params.turn?.id === turnId) {
      if (params.turn.status !== 'completed' || params.turn.error || !completed)
        failedTurn(params.turn.error?.codexErrorInfo)
      return completed
    }
    if (params.turnId !== turnId) return
    if (method === 'item/agentMessage/delta') {
      if (!itemId || itemId !== params.itemId || completed) return
      if (typeof params.delta !== 'string' || received.length + params.delta.length > 65536) fail()
      received += params.delta
      onText(params.delta)
      return
    }
    if (method !== 'item/started' && method !== 'item/completed') return
    const { item } = params
    if (item.type === 'userMessage' || item.type === 'reasoning') return
    if (item.type !== 'agentMessage') fail()
    if (item.phase != null && item.phase !== 'final_answer') return
    if (
      item.moderation?.moderated ||
      ['block', 'hide'].includes(item.moderation?.display?.mode) ||
      !item.id ||
      completed
    )
      fail()
    if (method === 'item/started') {
      if (itemId) fail()
      itemId = item.id
    } else {
      if ((itemId && itemId !== item.id) || typeof item.text !== 'string' || item.text.length > 65536) fail()
      if (received && received !== item.text) fail()
      completed = item.text
    }
  }
  return { start, accept }
}
