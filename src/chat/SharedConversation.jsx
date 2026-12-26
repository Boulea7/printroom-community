import { useEffect, useState, useSyncExternalStore } from 'react'
import { ArrowRight, Link2Off, Clock3, LockKeyhole, RefreshCw } from 'lucide-react'
import Flex from '@lobehub/ui/es/Flex/FlexBasic'
import Text from '@lobehub/ui/es/Text/Text'
import { Button } from '../upstream/coss/ui/button'
import { Empty, EmptyHeader, EmptyMedia, EmptyTitle, EmptyDescription } from '../upstream/coss/ui/empty'
import { Spinner } from '../upstream/coss/ui/spinner'
import { readShareKey } from './share-text.mjs'

function subscribe(update) {
  window.addEventListener('hashchange', update)
  return () => window.removeEventListener('hashchange', update)
}
const linkKey = () => readShareKey(location.hash)
const missing = '链接无效、已撤销或已过期。'

function Snapshot({ api, navigate, user, access }) {
  const [result, setResult] = useState(null)
  const [round, setRound] = useState(0)
  useEffect(() => {
    if (!access) return
    const ctrl = new AbortController()
    let timer
    setResult(null)
    api('/api/shared-conversations/view', {
      method: 'POST',
      headers: { 'X-Printroom-History': user.historyId },
      body: { key: access },
      signal: ctrl.signal,
    })
      .then((data) => {
        if (ctrl.signal.aborted) return
        setResult(data)
        timer = setTimeout(() => setResult({ error: missing }), Math.max(0, data.expiresAt - Date.now()))
      })
      .catch((error) => {
        if (!ctrl.signal.aborted)
          setResult({ error: error.status === 404 ? missing : error.message, retry: error.status !== 404 })
      })
    return () => {
      clearTimeout(timer)
      ctrl.abort()
    }
  }, [access, api, user.historyId, round])
  useEffect(() => {
    const recheck = () => {
      setResult(null)
      if (document.visibilityState === 'visible') setRound((n) => n + 1)
    }
    document.addEventListener('visibilitychange', recheck)
    return () => document.removeEventListener('visibilitychange', recheck)
  }, [])

  const back = (
    <Button variant="outline" onClick={() => navigate('chat')}>
      进入我的对话 <ArrowRight />
    </Button>
  )
  if (!access || result?.error)
    return (
      <Empty className="bui-theme" role="status">
        <EmptyHeader>
          <EmptyMedia variant="icon">
            <Link2Off />
          </EmptyMedia>
          <EmptyTitle>无法打开分享</EmptyTitle>
          <EmptyDescription>{result?.error || missing}</EmptyDescription>
        </EmptyHeader>
        <Flex horizontal gap={12} wrap="wrap">
          {result?.retry && (
            <Button onClick={() => setRound((n) => n + 1)}>
              <RefreshCw />
              重试
            </Button>
          )}
          {back}
        </Flex>
      </Empty>
    )
  if (!result)
    return (
      <div className="shell-wait" role="status">
        <Spinner />
        正在打开分享…
      </div>
    )

  // Never render a shared snapshot as HTML, Markdown, an assistant message or a model action.
  return (
    <article className="bui-theme mx-auto w-full max-w-[760px] min-w-0 px-4 py-8 sm:px-8 sm:py-14">
      <Flex gap={12}>
        <Flex horizontal align="center" gap={6}>
          <LockKeyhole size={15} aria-hidden />
          <Text color="var(--muted)" fontSize={13}>
            仅限持有链接的本站成员
          </Text>
        </Flex>
        <h1 className="text-2xl font-semibold">对话分享</h1>
        <Text color="var(--muted)" fontSize={14}>
          以下文字由成员整理，可能经过编辑。不会加入你的历史记录。
        </Text>
      </Flex>
      <div
        dir="auto"
        className="my-6 border-y border-[var(--line)] py-6 text-base leading-8 whitespace-pre-wrap [overflow-wrap:anywhere]"
      >
        {result.text}
      </div>
      <Flex horizontal align="center" justify="space-between" gap={12} wrap="wrap">
        <Flex horizontal align="center" gap={6}>
          <Clock3 size={15} aria-hidden />
          <Text color="var(--muted)" fontSize={13}>
            {new Date(result.expiresAt).toLocaleString('zh-CN')} 到期
          </Text>
        </Flex>
        {back}
      </Flex>
    </article>
  )
}

export default function SharedConversation(props) {
  const access = useSyncExternalStore(subscribe, linkKey)
  // Remount before display if the fragment changes without leaving this route.
  return <Snapshot key={access} access={access} {...props} />
}
