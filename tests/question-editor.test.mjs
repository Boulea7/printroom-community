import assert from 'node:assert/strict'
import test from 'node:test'
import { getEventListeners } from 'node:events'
import { readFileSync } from 'node:fs'
import { runInNewContext } from 'node:vm'
import { parse } from '@babel/parser'
import { transformWithEsbuild } from 'vite'
import {
  editorActions,
  revisionAttachment,
  openQuestionEditor,
  watchExpandedEditor,
} from '../src/chat/question-editor.mjs'

function setup(t, { top = 25, scrollTop = 94, max = 48, extra = 58 } = {}) {
  const pane = {
    clientHeight: 655,
    clientWidth: 770,
    scrollTop,
    getBoundingClientRect() {
      return { top: 52, bottom: 52 + this.clientHeight, height: this.clientHeight }
    },
  }
  const box = (offset, height) => {
    const y = 52 + top - pane.scrollTop + offset
    return { top: y, bottom: y + height, height }
  }
  const editor = {
    closest: () => pane,
    contains: (el) => el === input,
    get offsetHeight() {
      return input.offsetHeight + extra
    },
    getBoundingClientRect() {
      return box(0, this.offsetHeight)
    },
  }
  const input = {
    value: '壁厚改成两毫米',
    ownerDocument: {},
    scrollHeight: 1272,
    scrollTop: 0,
    offsetHeight: max,
    closest: () => editor,
    style: {
      setProperty(k, v) {
        if (k === '--pt-editor-space') input.offsetHeight = Math.min(max, parseFloat(v))
      },
    },
    focus(opts) {
      assert.ok(opts.preventScroll)
      this.ownerDocument.activeElement = this
    },
    setSelectionRange(start, end) {
      this.selectionStart = start
      this.selectionEnd = end
    },
    getBoundingClientRect() {
      return box(9, this.offsetHeight)
    },
  }
  let observer,
    tick,
    stopped = 0
  for (const [key, value] of Object.entries({
    ResizeObserver: class {
      nodes = []
      constructor(fn) {
        observer = this
        this.resize = fn
      }
      observe(target) {
        this.nodes.push(target)
      }
      disconnect() {
        this.nodes = []
      }
    },
    requestAnimationFrame(fn) {
      tick = fn
      return 1
    },
    cancelAnimationFrame() {
      tick = null
    },
  })) {
    const saved = Object.getOwnPropertyDescriptor(globalThis, key)
    Object.defineProperty(globalThis, key, { value, configurable: true })
    t.after(() =>
      saved ? Object.defineProperty(globalThis, key, saved) : Reflect.deleteProperty(globalThis, key),
    )
  }
  const close = openQuestionEditor(input, () => stopped++)
  assert.equal(stopped, 1)
  assert.equal(input.selectionStart, input.value.length)
  assert.deepEqual(observer.nodes, [pane, editor])
  return {
    pane,
    input,
    editor,
    observer,
    close,
    pending: () => !!tick,
    resize() {
      observer.resize()
      const frame = tick
      tick = null
      frame()
    },
  }
}
test('inline editing brings an obscured question below the header and releases observers on close', (t) => {
  const { pane, editor, close, observer, pending } = setup(t)
  assert.equal(pane.scrollTop, 17)
  assert.equal(editor.getBoundingClientRect().top, 60)
  observer.resize()
  assert.equal(pending(), true)
  close()
  assert.equal(pending(), false)
  assert.equal(observer.nodes.length, 0)
})
test('rotation keeps the last line and footer visible beside a pending attachment', (t) => {
  const { pane, input, editor, resize, close } = setup(t, { max: 240, top: 503, scrollTop: 0 })
  assert.ok(editor.getBoundingClientRect().bottom <= pane.getBoundingClientRect().bottom - 8)
  input.scrollTop = 4
  pane.clientHeight = 176
  pane.clientWidth = 700
  resize()
  assert.equal(input.offsetHeight, 100)
  assert.equal(input.scrollTop, input.scrollHeight)
  assert.ok(editor.getBoundingClientRect().top >= 60)
  assert.ok(editor.getBoundingClientRect().bottom <= pane.getBoundingClientRect().bottom - 8)
  close()
})
test('a reader selection and another focused control are not dragged to the end', (t) => {
  const { pane, input, resize, close } = setup(t, { max: 240, extra: 81 })
  input.setSelectionRange(1, 3)
  input.scrollTop = 36
  pane.clientWidth = 320
  pane.clientHeight = 168
  resize()
  assert.equal(input.scrollTop, 36)
  assert.deepEqual([input.selectionStart, input.selectionEnd], [1, 3])
  input.ownerDocument.activeElement = {}
  pane.scrollTop = 340
  pane.clientHeight = 260
  resize()
  assert.equal(pane.scrollTop, 340)
  close()
})
test('an already visible inline edit leaves the surrounding conversation in place', (t) => {
  const { pane, input, resize, close } = setup(t, { top: 285, scrollTop: 90 })
  input.scrollTop = 10
  resize()
  assert.equal(pane.scrollTop, 90)
  assert.equal(input.scrollTop, 10)
  close()
})

test('transferring and revising a question have different prerequisites', () => {
  const active = { busy: '', staged: false }
  assert.deepEqual(editorActions(active, ' 修改 ', '原文'), { canTransfer: true, canRevise: true })
  assert.deepEqual(editorActions(active, ' 原文 ', '原文'), { canTransfer: true, canRevise: false })
  assert.deepEqual(editorActions({ staged: true }, '新文字', '原文'), { canTransfer: true, canRevise: false })
  for (const [state, text] of [
    [active, '   '],
    [active, '改'.repeat(2001)],
    [{ busy: 'send' }, '新文字'],
  ])
    assert.deepEqual(editorActions(state, text, '原文'), { canTransfer: false, canRevise: false })
  assert.equal(editorActions(active, '改'.repeat(2000), '原文').canRevise, true)
})

test('the confirmation describes the original input even if the next question has a similar file', () => {
  const model = { name: '方盒.stl', id: 'aaaa1111c123', dimensions: [96, 64, 32] }
  const selected = { ...model, id: 'aaaa1111b456', dimensions: [120, 80, 40] }
  assert.equal(revisionAttachment({ model }, selected), '方盒.stl · #aaaa1111c · 96 × 64 × 32 mm')
  assert.equal(revisionAttachment({ model }, model), '方盒.stl · #aaaa1111 · 96 × 64 × 32 mm')
  assert.equal(revisionAttachment({ modelId: model.id, missingModel: true }, selected), '原附件已移除')
  assert.equal(revisionAttachment({}, selected), '不附带模型')
})

test('the expanded editor follows the keyboard, keeps a selection and removes its listeners', (t) => {
  const viewport = Object.assign(new EventTarget(), { scale: 1, height: 844, offsetTop: 0 })
  let resize, observed
  for (const [key, value] of Object.entries({
    window: { innerHeight: 844, visualViewport: viewport },
    ResizeObserver: class {
      constructor(callback) {
        resize = callback
      }
      observe(target) {
        observed = target
      }
      disconnect() {
        observed = null
      }
    },
  })) {
    const saved = Object.getOwnPropertyDescriptor(globalThis, key)
    Object.defineProperty(globalThis, key, { value, configurable: true })
    t.after(() =>
      saved ? Object.defineProperty(globalThis, key, saved) : Reflect.deleteProperty(globalThis, key),
    )
  }
  const layer = { style: {} },
    panel = { style: {} }
  const field = {
    value: '长'.repeat(848),
    selectionStart: 846,
    scrollTop: 7,
    scrollHeight: 1200,
    closest: (selector) =>
      selector === '[role="dialog"]' ? layer : selector === '.pt-question-modal' ? panel : null,
  }
  const close = watchExpandedEditor(field)
  assert.equal(observed, field)
  assert.equal(layer.style.height, '')
  viewport.height = 390
  viewport.dispatchEvent(new Event('resize'))
  assert.equal(layer.style.height, '390px')
  assert.equal(panel.style.maxHeight, '378px')
  viewport.offsetTop = 21
  viewport.dispatchEvent(new Event('scroll'))
  assert.equal(layer.style.top, '21px')
  resize()
  assert.equal(field.scrollTop, 7)
  field.selectionStart = field.value.length
  resize()
  assert.equal(field.scrollTop, 1200)
  viewport.scale = 1.5
  viewport.dispatchEvent(new Event('resize'))
  assert.deepEqual(layer.style, { height: '', top: '' })
  assert.equal(panel.style.maxHeight, '')
  close()
  assert.equal(observed, null)
  for (const type of ['resize', 'scroll']) assert.equal(getEventListeners(viewport, type).length, 0)
})

// Use the actual JSX event bindings as well as the Conversation harness.
// Calling chat.edit() in isolation misses a disabled or miswired button.
test('pending files block the inline send button and shortcut but not the transfer button', async () => {
  const src = readFileSync(new URL('../src/chat/Thread.jsx', import.meta.url), 'utf8')
  const fn = parse(src, { sourceType: 'module', plugins: ['jsx'] }).program.body.find(
    (d) => d.id?.name === 'QuestionEditor',
  )
  const { code } = await transformWithEsbuild(src.slice(fn.start, fn.end), 'QuestionEditor.jsx', {
    jsx: 'transform',
  })
  const transfers = [],
    revisions = []
  const chat = {
    staged: true,
    edit: (item, done) => transfers.push([item.content, done]),
    revise: (i, text) => revisions.push([i, text]),
  }
  const finish = () => {}
  const controls = {}
  const tags = [
    'TextArea',
    'LobeButton',
    'ActionIcon',
    'Maximize2',
    'Dialog',
    'DialogClose',
    'DialogPopup',
    'DialogHeader',
    'DialogTitle',
    'DialogDescription',
    'DialogFooter',
    'Button',
  ]
  const render = runInNewContext(code + '\nQuestionEditor', {
    ...Object.fromEntries(tags.map((name) => [name, name])),
    React: {
      createElement: (name, props, ...children) => {
        if (name === 'LobeButton') controls[children[0].trim()] = props
        if (props?.['aria-label'] === '编辑问题') controls.field = props
      },
    },
    ChatContext: {},
    useContext: () => chat,
    useQuestionModal: () => ['LobeModal', () => {}],
    useState: (v) => [typeof v === 'string' ? '  改为四件  ' : v, () => {}],
    useLayoutEffect: () => {},
    useRef: () => ({ current: null }),
    useCallback: (fn) => fn,
    useId: () => 'i',
    editorActions,
  })
  const props = { entry: { content: '两件' }, index: 2, finish }
  const shortcut = { nativeEvent: {}, key: 'Enter', ctrlKey: true, preventDefault() {}, stopPropagation() {} }
  render(props)
  assert.equal(controls['转到输入框'].disabled, false)
  assert.equal(controls['确认修改'].disabled, true)
  controls.field.onKeyDown(shortcut)
  controls['转到输入框'].onClick()
  assert.deepEqual(transfers, [['改为四件', finish]])
  assert.deepEqual(revisions, [])
  chat.staged = false
  render(props)
  assert.equal(controls['确认修改'].disabled, false)
  controls.field.onKeyDown({ ...shortcut, nativeEvent: { isComposing: true } })
  assert.deepEqual(revisions, [])
  controls.field.onKeyDown(shortcut)
  assert.deepEqual(revisions, [[2, '改为四件']])
})
