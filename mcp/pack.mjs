import { copyFile } from 'node:fs/promises'
await copyFile('../cli/client.mjs', 'shared.mjs')
await copyFile('../docs/mcp.md', 'README.md')
await copyFile('../src/preview-settings.mjs', 'estimate.mjs')
