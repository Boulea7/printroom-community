import { copyFileSync } from 'node:fs'
copyFileSync(new URL('../skills/printroom/SKILL.md', import.meta.url), new URL('SKILL.md', import.meta.url))
copyFileSync(
  new URL('../src/preview-settings.mjs', import.meta.url),
  new URL('estimate.mjs', import.meta.url),
)
copyFileSync(
  new URL('../src/material-stock.mjs', import.meta.url),
  new URL('material-stock.mjs', import.meta.url),
)
