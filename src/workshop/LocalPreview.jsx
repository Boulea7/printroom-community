import ModelViewer from '../ModelViewer'
import { workshopBytes } from './import.mjs'

// This function only exists in memory. Saved API models always use the
// authenticated preview endpoint, even when they have the same filename.
export default function LocalPreview({ item, volume, color = item.color }) {
  const model = {
    id: 'workshop:' + item.id,
    name: item.title,
    dimensions: item.dimensions,
    triangles: item.triangles,
    readWorkshopBytes: (signal) => workshopBytes(item, signal),
  }
  return <ModelViewer model={model} color={color} volume={volume} />
}
