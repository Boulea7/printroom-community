import { Unzip, UnzipInflate } from 'fflate'
import { SaxesParser } from 'saxes'

const archiveLimit = 512 * 1024
const headerLimit = 64 * 1024
const fields = new Set(['Designer', 'License', 'ProfileTitle'])
const stop = Symbol('end of metadata')

// Read only the metadata preceding resources. Files can be much larger than
// the header, and declared ZIP sizes are not a safe allocation bound.
export async function readProjectHeader(file, signal) {
  signal?.throwIfAborted()
  if (!/\.3mf$/i.test(file?.name) || !file.size || file.size > 80 * 1024 * 1024) return null
  const bytes = new Uint8Array(await file.slice(0, archiveLimit).arrayBuffer())
  signal?.throwIfAborted()
  if (bytes.length < 30 || new DataView(bytes.buffer).getUint32(0, true) !== 0x04034b50) return null
  let count = 0
  let found = false
  const values = {}
  const zip = new Unzip((entry) => {
    if (++count > 128) throw Error()
    if (entry.name.toLowerCase() !== '3d/3dmodel.model') return
    if (found || ![0, 8].includes(entry.compression)) throw Error()
    found = true
    const parser = new SaxesParser()
    const decoder = new TextDecoder('utf-8', { fatal: true })
    let seen = 0
    let depth = 0
    let name = null
    let text = ''
    parser.on('doctype', () => {
      throw Error()
    })
    parser.on('opentag', (tag) => {
      depth++
      if (depth === 1 && tag.name !== 'model') throw Error()
      if (depth === 2 && tag.name === 'resources') throw stop
      if (depth > 2) throw Error()
      if (depth === 2 && tag.name === 'metadata' && fields.has(tag.attributes.name)) {
        name = tag.attributes.name
        text = ''
      }
    })
    function append(value) {
      if (name) text += value
    }
    parser.on('text', append)
    parser.on('cdata', append)
    parser.on('closetag', () => {
      if (name) {
        const label = text.replace(/[\p{Cc}\p{Bidi_Control}\s]+/gu, ' ').trim()
        if (label) {
          if (Object.hasOwn(values, name) || label.length > 160) throw Error()
          values[name] = label
        }
        name = null
      }
      if (--depth === 0) throw stop
    })
    entry.ondata = (error, chunk, final) => {
      if (error) throw error
      const part = chunk.subarray(0, headerLimit - seen)
      seen += part.length
      parser.write(decoder.decode(part, { stream: !final }))
      if (seen === headerLimit || final) throw Error()
    }
    entry.start()
  })
  zip.register(UnzipInflate)
  try {
    for (let pos = 0; pos < bytes.length; pos += 512) {
      zip.push(bytes.subarray(pos, pos + 512))
    }
  } catch (error) {
    if (error === stop && Object.keys(values).length) return values
  }
  return null
}
