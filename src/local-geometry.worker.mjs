import { inspectLocal, localPreviewError } from './local-geometry.mjs'

self.onmessage = async ({ data: file }) => {
  try {
    const result = await inspectLocal(file)
    self.postMessage(result, result.bytes ? [result.bytes] : [])
  } catch (error) {
    self.postMessage({ error: localPreviewError(error) })
  }
}
