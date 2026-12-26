import { useEffect, useState } from 'react'
import Tag from '@lobehub/ui/es/Tag/Tag'
import { ExternalLink, LockKeyhole } from 'lucide-react'
import { describeSource } from './provenance.mjs'
import './SourceDetails.css'

export function ModelSourceDetails({ source }) {
  const link = describeSource(source)
  if (!link) return null
  const external = link.href.startsWith('https://')
  return (
    <div className="model-origin">
      <Tag size="small" icon={<LockKeyhole size={12} aria-hidden="true" />}>
        来源仅自己可见
      </Tag>
      <a
        href={link.href}
        target={external ? '_blank' : undefined}
        rel={external ? 'noopener noreferrer' : undefined}
      >
        {link.title}
        {external && <ExternalLink size={13} aria-hidden="true" />}
      </a>
      <span>{link.detail}</span>
    </div>
  )
}

const labels = { Designer: '设计者', License: '许可', ProfileTitle: '配置名' }

export function FileSourceDetails({ file }) {
  const [result, setResult] = useState(null)
  const isProject = /\.3mf$/i.test(file?.name)
  useEffect(() => {
    setResult(null)
    if (!isProject) return
    const controller = new AbortController()
    const { signal } = controller
    import('./file-metadata.mjs')
      .then(({ readProjectHeader }) => readProjectHeader(file, signal))
      .catch(() => null)
      .then((data) => {
        if (!signal.aborted) setResult({ file, data })
      })
    return () => controller.abort()
  }, [file, isProject])
  const entries = Object.entries(result?.file === file ? result?.data || {} : {})
  return (
    <div className="file-origin" role="status">
      {isProject &&
        (result?.file !== file ? (
          <small>正在本机读取 3MF 文件头…</small>
        ) : entries.length ? (
          <>
            <strong>3MF 文件自述</strong>
            <dl>
              {entries.map(([name, text]) => (
                <div key={name}>
                  <dt>{labels[name]}</dt>
                  <dd>
                    <bdi>{text}</bdi>
                  </dd>
                </div>
              ))}
            </dl>
            <small>这些信息未经验证，授权以原作为准。</small>
          </>
        ) : (
          <small>未读到设计者、许可或配置名，请到原作核对。</small>
        ))}
      <small>
        个人模型库将保存原作链接，仅自己可见。
        {isProject && '上传的原文件可能含元数据，管理员可查看。'}
      </small>
    </div>
  )
}
