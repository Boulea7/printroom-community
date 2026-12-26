import { localModels } from './catalog.mjs'
import { parseMakerLink } from './makerworld.mjs'

// Only persist a catalog key or canonical page link. Neither the selected file
// nor the metadata it declares is proof of authorship or permission.
export function normalizeSource(input) {
  if (!input || typeof input !== 'object' || Array.isArray(input) || Object.keys(input).length !== 2)
    return null
  const { kind } = input
  if (kind === 'makerworld') {
    const item = parseMakerLink(input.url)
    return item ? { kind, url: item.url } : null
  }
  if (kind === 'local') {
    const item = localModels.find((m) => m.id === input.id)
    return item ? { kind, id: item.id } : null
  }
  if (
    kind === 'smithsonian' &&
    typeof input.object === 'string' &&
    /^[a-f\d]{8}-(?:[a-f\d]{4}-){3}[a-f\d]{12}$/i.test(input.object)
  )
    return { kind, object: input.object.toLowerCase() }
  return null
}

export function workshopSource(item, file) {
  if (!file) return normalizeSource({ kind: 'local', id: item?.id })
  if (item?.kind === 'smithsonian') return normalizeSource({ kind: item.kind, object: item.object })
  return normalizeSource({ kind: 'makerworld', url: item?.url })
}

export function describeSource(source) {
  const value = normalizeSource(source)
  if (!value) return null
  if (value.kind === 'local') {
    const item = localModels.find((m) => m.id === value.id)
    return {
      href: '#workshop?id=' + encodeURIComponent(item.id),
      title: item.title,
      detail: [item.author || 'Printroom', item.license].filter(Boolean).join(' · '),
    }
  }
  if (value.kind === 'smithsonian')
    return {
      href: 'https://3d.si.edu/object/3d/' + value.object,
      title: 'Smithsonian 3D',
      detail: '开放馆藏 · 许可见原作',
    }
  const item = parseMakerLink(value.url)
  return {
    href: value.url,
    title: 'MakerWorld ' + (item.region === 'cn' ? '中国站' : '国际站') + ' #' + item.modelId,
    detail: [item.profileId && '配置 #' + item.profileId, '许可见原作'].filter(Boolean).join(' · '),
  }
}
