import { copyFileSync } from 'node:fs'
copyFileSync(new URL('../skills/printroom/SKILL.md', import.meta.url), new URL('SKILL.md', import.meta.url))
copyFileSync(
  new URL('../src/preview-settings.mjs', import.meta.url),
  new URL('estimate.mjs', import.meta.url),
)
for (const file of ['material-stock.mjs', 'material-filter.mjs', 'search-terms.mjs']) {
  copyFileSync(new URL('../src/' + file, import.meta.url), new URL(file, import.meta.url))
}
