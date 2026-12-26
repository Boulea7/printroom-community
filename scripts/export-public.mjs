// A new tree built from Git blobs, never a clone or a branch of the operator's repo.
import { execFileSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import {
  existsSync,
  lstatSync,
  mkdirSync,
  readFileSync,
  readdirSync,
  realpathSync,
  renameSync,
  writeFileSync,
} from 'node:fs'
import { dirname, join, resolve, isAbsolute, sep } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = dirname(dirname(fileURLToPath(import.meta.url)))
const git = (cwd, args, input) =>
  execFileSync('git', ['-C', cwd, ...args], {
    input,
    maxBuffer: 32 * 1024 * 1024,
    env: { ...process.env, GIT_OPTIONAL_LOCKS: '0' },
  })
const digest = (data) => createHash('sha256').update(data).digest('hex')
const projectDocs = [
  'README.md',
  'README.en.md',
  'README.zh-TW.md',
  'README.ja.md',
  'README.ru.md',
  'CONTRIBUTING.md',
]
const allow = new Set(
  (
    '.github/workflows/ci.yml .gitignore LICENSE .env.example package.json package-lock.json index.html vite.config.mjs ' +
    'cli/.gitignore cli/README.md cli/package.json cli/pack-skill.mjs cli/printroom.mjs cli/client.mjs cli/LICENSE ' +
    'mcp/.gitignore mcp/main.mjs mcp/package.json mcp/package-lock.json mcp/pack.mjs mcp/LICENSE skills/printroom/SKILL.md ' +
    'scripts/compress-assets.mjs scripts/printer-gallery.py scripts/reel.py scripts/agent-codex.mjs scripts/blender-worker.py scripts/bundle.mjs scripts/export-public.mjs scripts/h3c-studio.py scripts/printer-snapshot.mjs scripts/printer-studio.mjs ' +
    'scripts/sync-beautiful.mjs scripts/sync-coss.mjs src/RoomShell.jsx src/RoomShell.css src/navigation.mjs src/queue-review.mjs src/submit-draft.mjs src/ui/LICENSE.assistant-ui ' +
    'src/upstream/beautiful/ApprovalCard.tsx src/upstream/beautiful/Chat.tsx src/upstream/beautiful/theme.css src/upstream/beautiful/README.md ' +
    'src/chat-history.mjs src/ui/ChatParts.jsx src/ui/ChatParts.css src/ui/SegmentedControl.jsx src/ui/SegmentedControl.css ' +
    'server/studio-receipt.mjs src/StudioReceipt.jsx src/StudioReceipt.css ' +
    'src/ui/LobeRoot.jsx src/ui/LobeRoot.css src/ui/LobeMessageFallback.jsx src/ui/PrintMark.jsx src/ui/PrintMark.css ' +
    'src/workshop/import.mjs src/workshop/makerworld.mjs src/workshop/LocalPreview.jsx src/chat/versions.mjs src/chat/version-diff.mjs src/chat/question-editor.mjs ' +
    'src/ui/ModelLibrary.jsx src/ui/ModelLibrary.css src/model-size.mjs ' +
    'src/ui/LICENSE.beautiful-ui src/ui/LICENSE.affect src/ui/LICENSE.arc ' +
    'src/h3c-materials.mjs src/guides/HotendGuide.jsx src/guides/HotendGuide.css src/guides/SearchField.jsx src/guides/SearchField.css src/guides/FilterTable.jsx src/guides/FilterMenu.tsx src/guides/RecommendationCard.tsx src/guides/SelectionActions.jsx ' +
    'src/ui/coss.jsx src/ui/LICENSE.coss src/catalog.mjs src/filaments.mjs src/estimate-cost.mjs src/usage-export.mjs src/api.mjs src/model-updates.mjs src/base.css src/main.jsx src/preview-canvas.mjs src/preview-model.css src/preview-scene.mjs src/preview-settings.mjs src/guides/QuickPick.jsx src/guides/topics.mjs'
  ).split(' '),
)
for (const file of projectDocs) allow.add(file)
const names = 'agent app assets auth blender catalog google jobs mail metrics models printer start'.split(' ')
for (const module of names) allow.add('server/' + module + '.mjs')
for (const component of 'App Auth Chat Guide Home Materials Metrics ModelViewer Printer3D Queue Reel Settings Submit Workshop'.split(
  ' ',
)) {
  allow.add('src/' + component + '.jsx')
  allow.add('src/' + component + '.css')
}
for (const doc of 'architecture operations accounts agent google catalog filaments components blender cli design inventory mail mcp metrics models printer product queue release server deployment workshop'.split(
  ' ',
))
  allow.add('docs/' + doc + '.md')
for (const suite of [
  ...names,
  'agent-client',
  'chat-history',
  'chat-versions',
  'version-diff',
  'question-editor',
  'workshop-import',
  'workshop-links',
  'chat-draft',
  'usage-export',
  'queue-review',
  'submit-draft',
  'cli',
  'codex-owner',
  'filaments',
  'integration',
  'journey',
  'export',
  'e2e',
])
  allow.add('tests/' + suite + '.test.mjs')
// Only these additional modules belong to the public workbench. Conversation
// databases, personal model sources and login configuration stay on the site.
for (const group of [
  'server/advice-stream.mjs server/conversations.mjs server/shared-conversations.mjs',
  'server/open-catalog.mjs server/hotends.mjs server/spoken.mjs server/workshop.mjs scripts/codex-stream.mjs scripts/studio-project.mjs',
  'src/FilamentViewer.jsx src/FilamentViewer.css src/filament-geometry.mjs src/search-terms.mjs docs/spools.md',
  'src/material-filter.mjs src/material-stock.mjs src/material-receipt.mjs src/submission-check.mjs',
  'src/room-search.mjs src/task-preferences.mjs src/studio-settings.mjs',
  'src/chat/ConversationSync.jsx src/chat/SharedConversation.jsx src/chat/dictation.mjs',
  'src/chat/picker.mjs src/chat/reply.mjs src/chat/share-text.mjs src/chat/sync.mjs',
  'src/workshop/OpenCatalog.css src/workshop/OpenCatalog.jsx src/workshop/open-catalog.mjs',
  'src/mesh-reader.mjs src/local-geometry.mjs src/local-geometry.worker.mjs',
  'src/ui/LocalFilePreview.jsx src/ui/LocalFilePreview.css src/local-preview.mjs',
  'src/workshop/SourceDetails.css src/workshop/SourceDetails.jsx src/workshop/file-metadata.mjs',
  'src/workshop/provenance.mjs src/workshop/search.mjs src/workshop/showcase.mjs',
  'docs/conversations.md docs/makerworld-sources.md docs/model-origin.md docs/open-catalog.md',
  'docs/estimates.md docs/sharing.md docs/spoken.md docs/workshop-catalog.md',
  'mcp/tests/workflow.test.mjs',
]) {
  for (const file of group.split(' ')) allow.add(file)
}
for (const suite of [
  'advice-stream',
  'chat-interactions',
  'chat-picker',
  'model-updates',
  'chat-reply',
  'chat-dictation',
  'conversations',
  'model-origin',
  'local-preview',
  'open-catalog',
  'room-search',
  'guide-stock',
  'shared-conversations',
  'estimates',
  'model-geometry',
  'filament-geometry',
  'spoken',
  'submission-check',
  'studio-settings',
  'mail-smtp',
  'workshop-catalog',
  'workshop-search',
  'workshop-service',
])
  allow.add('tests/' + suite + '.test.mjs')
allow.add('mcp/tests/stdio.test.mjs')
allow.add('tests/blender-available.mjs')
// A reviewed registry is pinned here, not trusted solely because it is in Git.
// Re-review changed files and license terms before updating a manifest digest.
const pinned = new Map()
function pin(path, sha) {
  if (!/^[0-9a-f]{64}$/.test(sha) || pinned.has(path)) throw Error('组件清单重复或摘要无效')
  pinned.set(path, sha)
  allow.add(path)
}
// Product previews and source renders retained from the previous reviewed release.
pin('public/h3c-studio.glb', 'dde9fb65615f8e30a43a908b47444a05a1f40b1e2dcfe32c9836762736009e47')
pin('public/h3c-icon.webp', '4283dfec571b73ebd78e20a4e648fe9f58365e64319b3d8ea85d76b78880293a')
pin('public/spool-icon.webp', '37d99ede6d9d3d0cc205ab5d141c476b3e9ff29ce82508753843ac691950dabc')
pin('public/h3c-studio.webp', 'fd2af49b2549ab1e3b81616e621d26a532ebbf58713eff070265d1cb6de580e1')
pin('public/mark.svg', '1ebc2b81ef62b569b2ee80653f968e08764737633a82f30017160f411adc087e')
pin('public/refill-black.png', '5c3f1c987288aef789ccd61d1d90a2b64047a1b4d541352850f475cd25451874')
pin('public/refill-white.png', '0589971ae039208dd1f33e1317d11beeab5ad3f6fee38bb4e8c4f56416b63ade')
pin('public/spool-black.png', 'e18beaf339639d2b5f94a25495a21a5f1bb8e4ad3e4afdeb4bf2e69ec6ed8791')
pin('public/spool-white.png', '4b9682adb57eedbbcfb8603d1ab289828504a927c0a86e2526121ee2be56e6bf')
pin('public/printers/a1-mini.webp', 'ab70fd31a3b801c83e12f7e9e31dd2689b30390f90ae73a126df7248bea0f447')
pin('public/printers/a1.webp', '27bb5c590eae8c7d2a682097b1d71baeac9f9bcb2efb6084e7c0018932b86048')
pin('public/printers/a2l.webp', 'acc1d77cf670ef80bcc45fc3c2f69c784390c613af3c0da81a258899896b6084')
pin('public/printers/generic.webp', '58bef5011905b82b02382d37898f54fce9c2ad5a2e67b695c65df38c7b61ebc5')
pin('public/printers/h2c.webp', 'cb63dda9c6d4e1016da6bb3496b92a3f8142a4575dae6e59c2140135c46e0d98')
pin('public/printers/h2d-pro.webp', '5ab28f620fb5d437fc49b37600c0d9a4f940378a228e463ebdda0edf3c215503')
pin('public/printers/h2d.webp', '66217c9df47aa13b42f7eb2027ce92902c6fe1ae689678ae309682e369850256')
pin('public/printers/h2s.webp', '9be945b766374f5426875449331b740e2ca2db7cbd41b8dcd0868c2b8dd9ecfe')
pin('public/printers/p1p.webp', '6d11fb3e9377ccc76fc65907f1bc09c2cb3f36f6fed02dff050d5d50233d5d8a')
pin('public/printers/p1s.webp', 'b2bc2305ddfe5d7c903bdf210ce48dd16e03b90bd3686e5895b1f03664b8deb0')
pin('public/printers/p2s.webp', 'b5fe849be5479a2bafc828689dae6923c84df785e774deab21db9a6b36a16a37')
pin('public/printers/p3c.webp', '5fd1176cd8fe7f48c308db3f13d66cfc619630b14e75b70e7be5264ab1055a50')
pin('public/printers/x1.webp', '086de83145cb1993a35657bb09977ece1cf2e3c17f77478e3d66d8e16a4ae408')
pin('public/printers/x1c.webp', 'd35e0274ce6b0e301d9f84b5d27dce76e2dc0106361d5f34f6f68d3f70ba5492')
pin('public/printers/x1e.webp', '019341c12980068beacb66217010bb4a214ef1a23d13283be0ff14022a514bb7')
pin('public/printers/x2d.webp', 'ecaa4af01758d2272eebee0e26b626bbf40dcbbc528869515369246ee6ef1779')
// Synthetic accounts only. Review new in-app screenshots before pinning each replacement.
pin('docs/preview/login.webp', '2412d1bdc3f47c2a33765df33133ea65caaafcd80e69a50e88f51b93d1ca1e73')
pin('docs/preview/chat.webp', '3fbd9fba40fdc7a3c57ccbafb819e16990d07c75ae7c9569eb4a3745165bd570')
pin('docs/preview/workshop.webp', 'de41323e0d04767df14150198f1fb53840bd21ecd3a43521d2826f1ee0e60579')
pin('src/chat/Thread.Horizon.LICENSE', '07fe65d8e50b8c706b382dde3f1e9a83b28e8017388ada0d7ef43e8b3f0738ae')
pin('src/ui/LICENSE.flowbite-icons', 'b3282d91fbf0ac51c848c7f18fc82b67a1ffbcfaada35af81cfa0fd8966101d3')
pin('src/upstream/lobe/LICENSE', 'e30877f436714ad1d95afeecd22ab7c0f08d963ec20eacf1540995854f63beb5')
pin('src/upstream/lobe/README.md', 'efb95ee01ef0692d572a8e402d2942e27d932908cd11be52af9f4463cefe8d88')
// Original, geometry-only printer previews validated with the matching Three.js reader.
pin('public/printers/a1-mini.glb', '1eee248a00141460e508cc768dc389e6abefb98e075684ec4f7fe299a1cb9221')
pin('public/printers/a1.glb', 'f3b2539c23675c182434d0aeb7d9b9e461a2a82c07c9b01db5c5fed61ddc5d72')
pin('public/printers/a2l.glb', '32454e0e5c9cba12dfdc0629d812cd37a8b0dcfb57a555f521afb602b9e20e6f')
pin('public/printers/h2c.glb', '53a94404d82a60e36812bd52d75f6467fe258906d0c554069738502939e63b20')
pin('public/printers/h2d-pro.glb', '65d77338ee2c67a72d5fac2d08435f48cc7f05a690adb9277797a72477ca4e74')
pin('public/printers/h2d.glb', '5385aaf78b2a458c3c5f90753f28109397d107afa6c8f5a73f5a9fe470dbdd0d')
pin('public/printers/h2s.glb', 'e2ba2155852c8d108441b603cc1449085de45883ec61fcadbb1616c562d1b164')
pin('public/printers/p1p.glb', '6597d2b3508e07887419cfbe2e005020640a8933fb60ec3ce3f471b81ddc8f1c')
pin('public/printers/p1s.glb', '7b678ab539b134136305416c1adb46ef64abf1433dfa9ade836fd969ba0571fb')
pin('public/printers/p2s.glb', '14b94b161623137447b21b0584422700b3b0191f114b8162094f8dfdf1de35e4')
pin('public/printers/p3c.glb', '42c485b8334865ef696280d50c3769dbbdba6aa0098c2d137bbfcc9c368c5e25')
pin('public/printers/x1.glb', 'e5eeceb4cdbcd0683d6ad2fd2eebb165110fcf96ff5242687e1ea4d2ab6b969b')
pin('public/printers/x1c.glb', '0ad3ce2d4f4811ee57cfbb2b6e72554e48452c67289334d9c8702982d86def0a')
pin('public/printers/x1e.glb', '729a7567e1497965ee57adc1441ee4764e7f4c9b44527886f4480a5d156fe9f2')
pin('public/printers/x2d.glb', '482b6c6b61bcb62f6cce22ff1489785e5a61445c82de2ac17f815b06ab69d64e')
// Every workshop model, its studio render and the catalog recording origin and
// licensing are one reviewed set. Never export an operator's personal library.
pin('src/workshop/catalog.mjs', '13774b1ce8e99e6ce257f7d112e885b7962db8d9d2fd9799b4ed61b384caa4fc')
pin('public/workshop/fox.stl', 'fefed5bd694f01d13ff13480566f72655bba1ff87f5144407c571b5140a9efef')
pin('public/workshop/fox.webp', '234de0ad6337d752af028608cab97fe52167fc5e99574caf674a3c8a7531e3ab')
pin('public/workshop/bin.stl', '846e37ce85a6b699ca9c2d1fd80dcc6521be348233a29036436f8a1b4b381031')
pin('public/workshop/bin.webp', 'a5eb3872b1cc7ffd204a3bbe567d1e486c4f38af1ed0b7151f7b41bdee48d7bd')
pin('public/workshop/grid.stl', '37cfc3674b898303d4dc5b9ce92345d1ef8e7ca9ff20bc1221092aeffd5d5feb')
pin('public/workshop/grid.webp', '311ede6d213029e6e79bd9486b217b7ee72fb9ec47c9dad00f5ebadab6d7784c')
pin('public/workshop/edge.stl', 'a5b293f4a54ad627b6e1edf2a722bbe09a2d540f7f89ef03848d340d29a0a462')
pin('public/workshop/edge.webp', '5981ea229193b375282b9cc26a39d20f163374a667d4729ee25e951d66842511')
pin('public/workshop/pick.stl', 'd59d6816f706ace7cc7642bb464c468bc5475ec49b14bfa256176b999b82ff8f')
pin('public/workshop/pick.webp', '316d58a65698a199fa29c4dbd3cc8e58992cc465f37314bac7e5cb78ad894898')
pin('public/workshop/seedling.stl', '52316b5186750291a3e5319b9a17fa5af8517eaaa4661ee0cc69266a4de1c3cd')
pin('public/workshop/seedling.webp', 'c05ed5e1ef034387523993b66ee6b9aba91da9c65f29a3326c60944b78fc403f')
pin('public/workshop/fit.stl', '3caad33c3c6f61ba3aef039093d5b479a50ee731a3d80ef4913ea6e692b8833e')
pin('public/workshop/fit.webp', '2c302ad3bc05701fd9ca811812ee48cdba866c5d3c2401693fd17f1764e9c071')
pin('public/workshop/key.stl', '9fa92e626e543af9e603176387f6deed362c1218ca0f3cea2898b42cfb855292')
pin('public/workshop/key.webp', '0583ac078d04f184a97bf2e25d313a021db357889c02a37f5d0544812d3026d5')
pin('public/workshop/whale.stl', 'b2e74f75aa044a072674c7ba2aa320ac524d5dffca3ad02b5ca074fd90d81571')
pin('public/workshop/whale.webp', '0d454528beaa4deb3251fc15bab01acc3e53d0597808521a81d3b15ac0dfc1d1')
pin('public/workshop/wind.stl', 'b59ae69cea576a92b55236179ef77d8d960028402ad031a119231e290b23bb22')
pin('public/workshop/wind.webp', 'a01a0b0b5521a1c63b68969a00b2be3e9663b455bc3ff596241078d06576bc0f')
pin('public/workshop/slide.stl', '89ca7c963da39229521ef84b3cd36268e506c23d1c7b22e5987f3507b5fa972c')
pin('public/workshop/slide.webp', '5035f731fc81ac43e569ae342106145d41280d1a4384ac1e90fe31aef9c48c29')
pin('public/workshop/cards.stl', 'c552b85e9bdd9273df940db144a53f65e6a0611aa489699164cca8c24787bae4')
pin('public/workshop/cards.webp', 'bf6fa987a0da5db954f03475a75b5a6621c46f1142fb49cd264ea8fad630b697')
pin('public/workshop/slots.stl', '5be88775c7b2969c5005de747c27ed7639b785cafe4acbde61a946c5b94a3bf9')
pin('public/workshop/slots.webp', '6258752920dfac8c27d9503a0dc1c8a6f5dc48061b06ed5bdb0f31f0c775ad3d')
pin('public/workshop/leaf.stl', '59d0f4b5050d15c34c8bbc86603b32873724ac165135c2c0b276144bc3417c22')
pin('public/workshop/leaf.webp', '40176cddf7466c1f9015b10225bd08d99becc7d959e49b2f1d59861e5d143ec4')
pin('public/workshop/tray.stl', '7196820569aec62ccbea829c4e7662ad20cf4ed681ed5ed21346e5e30005ed67')
pin('public/workshop/tray.webp', '33644689f7c006b2a5e7b56abf3adbcbe4cef1a3fe8f30bc4839379d789f4c53')
pin('public/workshop/dice.stl', 'eb6803a28ce54670321426e6e949fd77fe3c51c660def20910afc2c696bbea6d')
pin('public/workshop/dice.webp', '1529905cdd50c7cb733a530904f800a9b38f75389fe0b386eb1e13450673c3bd')
pin('public/workshop/gaps.stl', '9cf5c62629a2286fbc728bfe22e8dae6190b524ac8344148bb263dc64188b1fb')
pin('public/workshop/gaps.webp', '2bd5f532248772a425ec77f23a0d3114e403506626fd42a63e3203528eecf0fc')
pin('public/workshop/dock.stl', 'f4e6f04aa7e9babbd2473636e60c98ce90d84ac4b0f7c7af8c0a829461cfa75f')
pin('public/workshop/dock.webp', '57e38dffa5fd76da15c664bdb4f1e5583a6463bc7b2b0611e8bbdb45d210cb9a')
pin('public/workshop/puzzle.stl', '78742f14ff166caaf52869f78b35ac75e36f9f6444bf0e51a7f1d7af3d16a3d3')
pin('public/workshop/puzzle.webp', 'c6565ffb7260a5e1ca3c50c890d22e8499926c6c35a1d2cca8b095fb1b243875')
pin('src/chat/Composer.Editor.LICENSE', '854eb89325647c694b9d7933b253d7ad42e898cf4b083c00f6a84da6bf309a36')
pin('public/workshop/chandra.webp', '09c7e496d47ab8d49ad93628a9e69e869cf0056958ac6bf6ce55bac92ea5f4e7')
pin('public/workshop/bits.stl', '9521fe9edee1d5e81df11c1a71b7b626b99e2b9d16f656070a2c4bef9f496bae')
pin('public/workshop/bits.webp', '2083ada66c645fe1a1dab0c2045949fcc566989d69959088a6982fa4e278c4f4')
pin('public/workshop/chess.stl', 'bc083af8346f707e98fb5cf3033dabd83721e5314486c452504a64ca9281f82c')
pin('public/workshop/chess.webp', '2cb214b39be6c408a1b84eb04b6f3571c4f4557365f7a25f3130b5eae565804e')
pin('public/workshop/cord.stl', '8fd082eda2c546780d5e8a561fd60c42f07ca20f8261e9d80bb3d42c28ab8986')
pin('public/workshop/cord.webp', 'c4cdebd022aa2040067fa4396336b1826b6b4179a4d18fb8619727828e8c42f9')
pin('public/workshop/duo.stl', '209f6f488bf475269fa02a7e652ae96d1ddb53c26b8826de0155ce7ef03c13a0')
pin('public/workshop/duo.webp', '602814ebce1a5354eba8afecbcad16cb1448bd4280f145885f98edd1a67a7853')
pin('public/workshop/flute.stl', '9a1e1a468111760ab85488978258996081ada12622c33bd2754402fde3ca627e')
pin('public/workshop/flute.webp', '389e93d569ec8723a600d6e10666e9aecfcd44647eac6af4ec07da50a3b79c7e')
pin('public/workshop/fold.stl', 'fdacdf4164445d31459d7453528b7c89c4a98dbf722e04d06100617645e4f14e')
pin('public/workshop/fold.webp', 'c853d56fce659f4538224500c4c548e747002afa1606cf9d067e3817f0b6331a')
pin('public/workshop/gauge.stl', '6f55d9c3ae58393e7144387085b627597d1eb5208078078132351d41dda57229')
pin('public/workshop/gauge.webp', '769df34f4e4114ed2d4bd39db9029f7c7d11c0ea78ac0398608e23d8eee19732')
pin('public/workshop/lean.stl', '1f33d00e366b2f51a440b5b0d5f8e3795ecec2deb5a338c90dc17d209fde0004')
pin('public/workshop/lean.webp', '680da1d28bf29fcee42209549cc2158a5b66cf2acfb82b097f9875bf5a604048')
pin('public/workshop/swirl.stl', '4ed9228f6547df30db2a9e5dc624df581d997df347f4b98ede7aa7f126859dd4')
pin('public/workshop/swirl.webp', '228ccf9c116ce266ffeb3771f80fbb7b727141bcd473148c91c72d6c39502df9')
// Original Printroom mascot. A UI illustration only, with no printable counterpart.
pin('public/workshop/printmark.webp', 'be97976aacc213463b535ac516c498a0e3834f71d52f4be88f5be8224d5dac2f')
allow.add('src/ui/PrinterViewIcons.jsx')
allow.add('src/chat/AttachmentPromptBar.jsx')
allow.add('src/chat/AttachmentPromptBar.css')
allow.add('src/chat/AssistantAvatar.stills.js')
allow.add('src/chat/draft.mjs')
allow.add('src/chat/model-search.mjs')
allow.add('src/chat/preview-color.mjs')

function registry(name, expected, count, rule) {
  const base = 'src/upstream/' + name + '/'
  const key = base + 'manifest.json'
  const bytes = readFileSync(join(root, key))
  if (digest(bytes) !== expected) throw Error('先复核第三方清单变更 ' + key)
  pin(key, expected)
  const manifest = JSON.parse(bytes)
  const files = manifest.files ?? manifest.items.flatMap((item) => item.files)
  if (files.length !== count) throw Error('来源文件数不匹配 ' + key)
  for (const f of files) {
    if (!rule.test(f.path)) throw Error('组件路径未核准 ' + key)
    pin(base + f.path, f.sha256)
  }
  if (manifest.license?.path === 'LICENSE') pin(base + 'LICENSE', manifest.license.sha256)
}
registry(
  'login',
  '69573a26f90127257fe184797d0d47f62552c701d20182bbe589babd3eeeb386',
  3,
  /^(?:LICENSE\.(?:primer|shadcn)|README\.md)$/,
)
registry(
  'beautiful',
  '57c3b68b558a18cbd471aa478fc9fa3d6f92a1315c7263dc0a36b81f3963ae3d',
  39,
  /^raw\/(?:components\/(?:atoms|primitives)\/[A-Za-z]+\.tsx|app\/beautifui\/[a-z-]+\.css)$/,
)
registry(
  'coss',
  '932d5a7a7672a97785e512ec02e62551cc7aec1d769521553024de8407a0e06c',
  65,
  /^(?:(?:ui|lib|hooks)\/[a-z-]+\.tsx?|theme\.css)$/,
)
for (const name of [
  'Welcome',
  'Sidebar',
  'Thread',
  'Composer',
  'History',
  'Toolbar',
  'Uploads',
  'AssistantAvatar',
]) {
  allow.add('src/chat/' + name + '.jsx')
  allow.add('src/chat/' + name + '.css')
}
for (const name of 'badge button dropdown-menu empty-state icon-button kbd message-actions notification-stack otp-input segmented-control skeleton spinner switch text-area text-field'.split(
  ' ',
)) {
  allow.add('src/upstream/affect/' + name + '.tsx')
}
for (const name of 'animated-counter file-dropzone gauge password-strength progress sparkline status-dot'.split(
  ' ',
)) {
  allow.add('src/upstream/arc/' + name + '.tsx')
  allow.add('src/upstream/arc/' + name + '.module.css')
}
allow.add('src/upstream/arc/motion-tokens.ts')
allow.add('src/upstream/arc/use-copy-feedback.ts')
allow.add('src/upstream/assistant/thread-shortcuts.ts')
allow.add('src/upstream/assistant/useStartOfToday.ts')

const risks = [
  /(?:^|[\s"'(=])(?:\/Users\/[^/\s]+\/|\/home\/[^/\s]+\/|[A-Z]:\\Users\\)/m,
  /[\w.+%-]+@(?!example\.(?:test|org|com|net)\b)[\w.-]+\.[a-z]{2,}/i,
  /-----BEGIN [A-Z ]*PRIVATE KEY-----|(?:gh[pousr]_|github_pat_|sk-(?:proj-)?|npm_)[A-Za-z0-9_-]{20,}/,
  /(?:password|api[_-]?key|access[_-]?token|secret)\s*[:=]\s*["'][A-Za-z0-9+_\/=-]{20,}["']/i,
  /(?:https?|ssh):\/\/[^/\s@]+:[^/\s@]+@|op:\/\/[^\s/]+\/|codex:\/\/threads\//i,
  /\b(?:10\.\d+|192\.168|172\.(?:1[6-9]|2\d|3[01]))\.\d+\.\d+\b/,
  /"(?:rolls|orders|prints|adjustments)"\s*:\s*\[\s*\{/,
]
export function checkFile(name, bytes, blocked = []) {
  if (!allow.has(name)) throw Error('路径未纳入公开许可清单，请独立审阅')
  if (pinned.has(name) && pinned.get(name) !== digest(bytes))
    throw Error('上游文件与已核准版本不一致 ' + name)
  const binary = /\.(png|webp|glb|stl)$/.test(name)
  if (binary) {
    const ok = name.endsWith('.png')
      ? bytes.subarray(0, 8).toString('hex') === '89504e470d0a1a0a'
      : name.endsWith('.webp')
        ? bytes.toString('ascii', 0, 4) === 'RIFF' &&
          bytes.toString('ascii', 8, 12) === 'WEBP' &&
          bytes.readUInt32LE(4) === bytes.length - 8
        : name.endsWith('.stl')
          ? bytes.length > 84 &&
            // Original STL headers are either empty or credit Grab3D.
            // The complete file is already pinned to its reviewed SHA-256 above.
            (bytes.subarray(0, 80).equals(Buffer.alloc(80)) ||
              (pinned.has(name) &&
                /^grab3d\.com [a-z0-9-]+ CC0\x00+$/.test(bytes.subarray(0, 80).toString('latin1')))) &&
            bytes.length === 84 + 50 * bytes.readUInt32LE(80)
          : bytes.toString('ascii', 0, 4) === 'glTF'
    if (!ok) throw Error('非预期资产格式 ' + name)
  }
  const text = binary ? bytes.toString('latin1') : new TextDecoder('utf-8', { fatal: true }).decode(bytes)
  if (name === '.env.example') {
    const assigned = text
      .split(/\r?\n/)
      .some((line) =>
        /^\s*#?\s*\w*(?:PASSWORD|_KEY|_PASS|SECRET|TOKEN|_USER|_CLIENT_ID)\s*=\s*\S/i.test(line),
      )
    if (assigned) throw Error('示例配置中不得写入登录或凭据字段值')
  }
  // The unmodified upstream example declares a synthetic signing secret. Only
  // this exact verified blob can hide this one assignment from heuristic scans.
  // The operator's block list still checks every byte of the original file.
  const inspected =
    pinned.get(name) === '19c83bcb33416fb22b8f02bda43e17cfade6feb1ba9cf2acedcc820fe9de7ad3'
      ? text.replace(/^const DEMO_SECRET = "[a-f0-9]{32}";$/m, '')
      : text
  const lower = text.toLowerCase()
  if (
    (!binary && text.includes('\0')) ||
    risks.some((pattern) => pattern.test(inspected)) ||
    blocked.some((term) => bytes.includes(Buffer.from(term)) || lower.includes(term.toLowerCase()))
  )
    throw Error('内容需人工检查 ' + name + '。已隐藏命中值')
}

// Read staged content by object ID. Blob boundaries use the byte count, never a text delimiter.
export function readBlobs(cwd, ids) {
  if (ids.length === 0) return []
  if (ids.some((id) => !/^(?:[a-f0-9]{40}|[a-f0-9]{64})$/.test(id))) throw Error('索引对象 ID 格式错误')
  let output
  try {
    output = git(cwd, ['cat-file', '--batch'], ids.join('\n') + '\n')
  } catch (error) {
    if (error.code !== 'ENOBUFS' || ids.length < 2) throw error
    const half = Math.floor(ids.length / 2)
    return [...readBlobs(cwd, ids.slice(0, half)), ...readBlobs(cwd, ids.slice(half))]
  }
  let offset = 0
  const blobs = ids.map((id) => {
    const end = output.indexOf(10, offset)
    const header = end < 0 ? null : /^([a-f0-9]+) blob (\d+)$/.exec(output.toString('ascii', offset, end))
    if (!header || header[1] !== id) throw Error('无法读取索引中的普通文件')
    const next = end + 1 + Number(header[2])
    if (output[next] !== 10) throw Error('索引文件长度不符')
    offset = next + 1
    return output.subarray(end + 1, next)
  })
  if (offset !== output.length) throw Error('索引快照长度不符')
  return blobs
}

function snapshot(blocked) {
  const paths = git(root, ['ls-files', '--stage', '-z']).toString().split('\0').filter(Boolean)
  const files = paths.map((line, index) => {
    const match = /^(100644|100755) ([a-f0-9]+) 0\t(.+)$/.exec(line)
    if (!match) throw Error('索引有冲突、链接或非常规文件')
    const [, mode, id, path] = match
    if (!allow.has(path))
      throw Error('发现未审核的暂存路径，请检查 git ls-files 中编号 ' + (index + 1) + ' 的文件')
    return { path, id, mode: mode === '100755' ? 0o755 : 0o644 }
  })
  const entries = new Map()
  for (let i = 0; i < files.length; i += 64) {
    const batch = files.slice(i, i + 64)
    const blobs = readBlobs(
      root,
      batch.map((f) => f.id),
    )
    batch.forEach(({ path, mode }, index) => {
      const bytes = blobs[index]
      checkFile(path, bytes, blocked)
      entries.set(path, { bytes, mode })
    })
  }
  for (const key of [
    'LICENSE',
    ...projectDocs,
    'package.json',
    'src/App.jsx',
    'server/app.mjs',
    'scripts/bundle.mjs',
  ]) {
    if (!entries.has(key)) throw Error('快照缺少 ' + key)
  }
  if (!entries.get('LICENSE').bytes.toString().startsWith('MIT License')) throw Error('需核实许可证')
  for (const key of pinned.keys()) {
    if (!entries.has(key)) throw Error('上游快照不完整 ' + key)
  }
  for (const file of ['coss', 'assistant-ui', 'beautiful-ui', 'affect', 'arc']) {
    const license = entries.get('src/ui/LICENSE.' + file)?.bytes.toString()
    if (!license?.includes('MIT License') || !license.includes('Copyright'))
      throw Error('请保留原作者许可 ' + file)
  }
  return entries
}

function files(dir, prefix = '') {
  const found = []
  for (const item of readdirSync(dir, { withFileTypes: true })) {
    if (!prefix && item.name === '.git' && item.isDirectory()) continue
    const key = prefix + item.name
    if (item.isDirectory()) found.push(...files(join(dir, item.name), key + '/'))
    else if (item.isFile()) found.push(key)
    else throw Error('目标中包含非常规文件或链接')
  }
  return found
}

function matchesMode(file, mode) {
  // Git tracks the owner's executable bit. A restrictive umask may yield 0700 for 100755.
  // Non-executable sources, including models, must have no executable bits at all.
  const actual = lstatSync(file).mode
  return mode & 0o100 ? Boolean(actual & 0o100) : (actual & 0o111) === 0
}

export function syncSnapshot(dest, entries, apply = false) {
  if (!isAbsolute(dest)) throw Error('目标必须是绝对路径')
  dest = resolve(dest)
  if (existsSync(dest) && lstatSync(dest).isSymbolicLink()) throw Error('目标不能是符号链接')
  const real = existsSync(dest)
    ? realpathSync(dest)
    : join(realpathSync(dirname(dest)), dest.slice(dirname(dest).length))
  if ((real + sep).startsWith(root + sep) || (root + sep).startsWith(real + sep))
    throw Error('源和目标必须相互独立')
  const prior = existsSync(dest) ? files(dest) : []
  if (existsSync(join(dest, '.git'))) {
    if (git(dest, ['status', '--porcelain', '--untracked-files=all']).length)
      throw Error('目标工作区存在未提交修改')
  } else if (prior.length) throw Error('首次导出需要空目录')
  if (prior.some((key) => !entries.has(key))) throw Error('目标存在过期或额外文件，请人工审阅并单独处理')
  const manifest = []
  for (const [path, { bytes, mode }] of entries) {
    if (!allow.has(path)) throw Error('路径不在清单')
    if (path.startsWith('public/workshop/') && mode !== 0o644) throw Error('工坊模型和封面不能是可执行文件')
    const file = join(dest, path)
    const hash = digest(bytes)
    if (pinned.has(path) && pinned.get(path) !== hash) throw Error('导出摘要不匹配 ' + path)
    const action = !existsSync(file)
      ? 'add'
      : hash === digest(readFileSync(file)) && matchesMode(file, mode)
        ? 'same'
        : 'update'
    manifest.push({ path, action, sha256: hash, bytes: bytes.length })
  }
  if (apply)
    for (const { path, action } of manifest) {
      if (action === 'same') continue
      const file = join(dest, path)
      mkdirSync(dirname(file), { recursive: true })
      const { bytes, mode } = entries.get(path)
      writeFileSync(file + '.publishing', bytes, { flag: 'wx', mode })
      renameSync(file + '.publishing', file)
    }
  return { apply, changed: manifest.filter((m) => m.action !== 'same').length, manifest }
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const [target, flag, ...extra] = process.argv.slice(2)
  if (!target || extra.length || (flag && flag !== '--apply'))
    throw Error('node scripts/export-public.mjs /absolute/target [--apply]')
  const file = process.env.PRINTROOM_DENY_FILE
  if (file && realpathSync(file).startsWith(root + sep)) throw Error('拒绝词文件必须留在开发仓库外')
  const blocked = file
    ? readFileSync(file, 'utf8')
        .split(/\r?\n/)
        .map((s) => s.trim())
        .filter(Boolean)
    : []
  console.log(JSON.stringify(syncSnapshot(target, snapshot(blocked), flag === '--apply'), null, 2))
}
