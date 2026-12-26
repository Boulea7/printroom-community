import { spawnSync } from 'node:child_process'

// An explicitly selected executable is mandatory. A slow launch or a broken
// installation should exercise the actual workflow and fail, never report a skip.
export const hasBlender =
  Boolean(process.env.PRINTROOM_BLENDER) ||
  spawnSync('blender', ['-b', '--version'], { timeout: 10_000 }).error?.code !== 'ENOENT'
