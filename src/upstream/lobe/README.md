# Printroom 使用的 Lobe UI 源码

[Lobe UI 6.32.0](https://github.com/lobehub/lobe-ui/tree/27afdbfcd35a1537b792718391471e9cd5d545a2/src) 固定在提交 `27afdbfcd35a1537b792718391471e9cd5d545a2`。版权归 LobeHub 所有，© 2023。[MIT 许可](LICENSE) 由 Vite 原样分发至 `LICENSE.lobe.txt`，SHA-256 为 `e30877f436714ad1d95afeecd22ab7c0f08d963ec20eacf1540995854f63beb5`。

许可文件第二段保留 [CopilotKit 的 MIT 条款](https://github.com/CopilotKit/CopilotKit/blob/70914719ccbf94ebfda253d2a55eafe865bd58b7/LICENSE)（© Atai Barkai），本清单中，`ChipSelect`、`ComparisonTable`、`EntityCard`、`FollowUp`、`ProfileCard`、`ReceiptCard` 的上游文件明确标注了这项来源。两段原文的 SHA-256 分别为 `add9d7531d1b21646317a8958e38fc727506fa39d24bdecb44154d943c82753a` 和 `15a0e5343aea872c0573ad72feb6044b336f162d724cc1673c608e6b37ea071b`。

## 直接导入

[项目锁文件](../../../package-lock.json)固定 `@lobehub/ui@6.32.0`、`@lobehub/icons@6.21.0` 与 `@lobehub/fluent-emoji@5.0.1`。三者属于构建依赖。下表按源码文件列出页面直接引用的 UI 包子路径。图标和表情依赖的安装记录不代表页面直接调用。各路径以 `@lobehub/ui/` 为起点，`es/` 下的发布模块可按目录对应到上游 `src/`，入口可能再导出其他组件。

[主应用](https://github.com/lobehub/lobehub/blob/7fe5e4ac83e42010ce5de657ac4c28c0aaeb7762/LICENSE)使用独立的社区许可。此处记录的是 MIT 组件库。主应用的界面仅供对照。渲染覆盖范围、消息替换与工坊资源许可见[组件说明](../../../docs/components.md#lobe-ui-页面适配)。

| 调用点（相对 src） | 直接导入的包内路径 |
| --- | --- |
| [Chat.jsx](../../Chat.jsx) | `es/ComparisonTable/ComparisonTable`、`es/Flex/index` |
| [Guide.jsx](../../Guide.jsx) | `es/ActionIcon/ActionIcon`、`es/GuideCard/GuideCard` |
| [Home.jsx](../../Home.jsx) | `es/Button/Button`、`es/EntityCard/EntityCard`、`es/Flex/index`、`es/FollowUp/FollowUp`、`es/Grid/Grid`、`es/GuideCard/GuideCard` |
| [Materials.jsx](../../Materials.jsx) | `es/ActionIcon/ActionIcon`、`es/Empty/Empty`、`es/Segmented/Segmented` |
| [Metrics.jsx](../../Metrics.jsx) | `es/Empty/Empty`、`es/Statistic/Statistic` |
| [Queue.jsx](../../Queue.jsx) | `es/Badge/Badge`、`es/Statistic/Statistic` |
| [RoomShell.jsx](../../RoomShell.jsx) | `es/ActionIcon/ActionIcon`、`es/Avatar/Avatar`、`es/Hotkey/Hotkey`、`es/List/List`、`es/SideNav/SideNav` |
| [Settings.jsx](../../Settings.jsx) | `es/Alert/Alert`、`es/Avatar/Avatar`、`es/Empty/Empty` |
| [Submit.jsx](../../Submit.jsx) | `es/ActionIcon/ActionIcon`、`es/Button/Button`、`es/Descriptions/Descriptions` |
| [Workshop.jsx](../../Workshop.jsx) | `es/ActionIcon/index`、`es/Block/index`、`es/Button/Button`、`es/EntityCard/index`、`es/Grid/index`、`es/SearchBar/index`、`es/Steps/index`、`es/Tabs/index` |
| [chat/AssistantAvatar.jsx](../../chat/AssistantAvatar.jsx) | `es/AgentAvatar/AgentAvatar` |
| [chat/AttachmentPromptBar.jsx](../../chat/AttachmentPromptBar.jsx) | `es/ActionIcon/ActionIcon`、`es/Button/Button`、`es/FileTypeIcon/FileTypeIcon`、`es/Tooltip/TooltipGroup` |
| [chat/Composer.jsx](../../chat/Composer.jsx) | `es/Button/Button`、`es/chat/ChatInputArea/components/ChatInputActionBar`、`es/chat/ChatInputArea/components/ChatInputAreaInner` |
| [chat/ConversationSync.jsx](../../chat/ConversationSync.jsx) | `es/List/ListRow` |
| [chat/History.jsx](../../chat/History.jsx) | `es/EntityCard/EntityCard`、`es/SearchBar/SearchBar` |
| [chat/SharedConversation.jsx](../../chat/SharedConversation.jsx) | `es/Flex/FlexBasic`、`es/Text/Text` |
| [chat/Sidebar.jsx](../../chat/Sidebar.jsx) | `es/ActionIcon/index`、`es/Avatar/Avatar`、`es/Hotkey/Hotkey`、`es/Layout/components/LayoutSidebar`、`es/Layout/components/LayoutSidebarInner`、`es/List/ListRow`、`es/List/index` |
| [chat/Thread.jsx](../../chat/Thread.jsx) | `es/ActionIcon/ActionIcon`、`es/Button/Button`、`es/ComparisonTable/ComparisonTable`、`es/FollowUp/FollowUp`、`es/Input/TextArea`、`es/Modal/Modal`、`es/Tooltip/TooltipGroup`、`es/chat/ChatItem/ChatItem`、`es/chat/LoadingDots/LoadingDots` |
| [chat/Toolbar.jsx](../../chat/Toolbar.jsx) | `es/ActionIcon/ActionIcon`、`es/Flex/FlexBasic`、`es/Segmented/Segmented`、`es/Text/Text`、`es/chat/ChatHeader/ChatHeader`、`es/chat/ChatHeader/ChatHeaderTitle` |
| [chat/Uploads.jsx](../../chat/Uploads.jsx) | `es/ActionIcon/ActionIcon`、`es/SearchBar/SearchBar`、`es/Upload/Upload` |
| [chat/Welcome.jsx](../../chat/Welcome.jsx) | `es/ActionIcon/ActionIcon`、`es/Button/Button`、`es/ConfigProvider/index`、`es/Flex/index`、`es/List/List`、`es/Tabs/Tabs`、`es/Text/Text` |
| [ui/ChatParts.jsx](../../ui/ChatParts.jsx) | `es/ActionIcon/ActionIcon`、`es/Block/Block`、`es/Button/Button`、`es/EntityCard/EntityCard`、`es/Layout/components/LayoutToc`、`es/ScrollArea/ScrollArea`、`es/Tag/Tag`、`es/chat/ChatHeader/ChatHeader`、`es/chat/ChatItem/ChatItem` |
| [ui/LobeRoot.jsx](../../ui/LobeRoot.jsx) | `es/ConfigProvider/index`、`i18n`、`style.css`、`theme.css` |
| [ui/ModelLibrary.jsx](../../ui/ModelLibrary.jsx) | `es/ActionIcon/ActionIcon`、`es/Button/Button`、`es/EntityCard/index`、`es/FileTypeIcon/FileTypeIcon`、`es/Grid/Grid`、`es/ScrollArea/ScrollArea`、`es/Tag/Tag`、`es/mobile/ChatHeader/ChatHeader` |
| [ui/PrintMark.jsx](../../ui/PrintMark.jsx) | `es/AgentAvatar/AgentAvatar` |
| [workshop/OpenCatalog.jsx](../../workshop/OpenCatalog.jsx) | `es/Block/index`、`es/Button/Button`、`es/EntityCard/index`、`es/Grid/index` |
| [workshop/SourceDetails.jsx](../../workshop/SourceDetails.jsx) | `es/Tag/Tag` |

编辑问题时按需载入 `Modal`。放大窗口参考 [MessageModal](https://github.com/lobehub/lobe-ui/blob/27afdbfcd35a1537b792718391471e9cd5d545a2/src/chat/MessageModal/MessageModal.tsx)，直接使用包内的 `Modal`、`TextArea` 和 `Button`。两处编辑区共用同一段文字。窄屏也由用户主动放大，关闭窗口只回到行内编辑。这里未引入代码编辑器，也不在放大窗口内发送消息。

在工作树执行 `rg -n "@lobehub/ui/" src -g '*.jsx'` 可复核导入。打包报告中的 `packages` 将同包代码合并，无法逐项证明控件已经显示。运行验收还需要进入对应页面并触发编辑、预览或上传等状态。

## 发送按钮与图标

[Composer.jsx](../../chat/Composer.jsx) 和 [Composer.css](../../chat/Composer.css) 局部移植 [Lobe Editor 7.4.1](https://github.com/lobehub/lobe-editor/tree/e6f7a0e96e503caa1c6bafb926ccb0a18b82db2e/src/react/SendButton) 的圆形按钮、发送与停止图标。本站用 Lobe UI Button 承载图标，由 assistant-ui 处理发送和取消。未加载 Lobe Editor 运行时。独立的 [MIT 许可](../../chat/Composer.Editor.LICENSE) 由 Vite 原样分发至 `LICENSE.lobe-editor.txt`，SHA-256 为 `854eb89325647c694b9d7933b253d7ad42e898cf4b083c00f6a84da6bf309a36`。

| Lobe Editor 上游文件 | 上游 SHA-256 |
| --- | --- |
| `src/react/SendButton/SendButton.tsx` | `acf87a2e9e5131b129300d7be122561056118d7f829af2cff694a1db9efe9284` |
| `src/react/SendButton/components/SendIcon.tsx` | `183260a02dd2522423f37fd6a209e4144d1453467fc18b0e5794d81bd50695d9` |
| `src/react/SendButton/components/StopIcon.tsx` | `c7e5077902d12fafc8396722fa68cfc8c66e81cd6fa8bac5b19bc000f3514430` |

## 适配清单

下表仅列出源码注释中可定位到具体文件的 Lobe UI 适配、生成素材和样式参考，排除上表中直接导入的同名路径。摘要对应固定提交的上游原件，可用来核对参考版本。它不代表本地实现与原件字节一致，表行数也不能当成界面中的控件数。

| 本地文件 | 上游文件 | 上游 SHA-256 |
| --- | --- | --- |
| `src/App.jsx` | `src/GlobalFocusRing/index.ts` | `4ad782d09f491459d0da213a0f2e6d6eab8cc602514449210753a5f00059ad02` |
| `src/Auth.css` | `src/FormKit/style.ts` | `ba17882b7286894adcd7c3ef37ca64fd408b0c31a41082e513ff3e7475aea834` |
| `src/Auth.css` | `src/GlobalFocusRing/style.ts` | `4b2c9342607694df1edefa3fc6b3bc225dff81251a3614ee72015b3e36e7e2af` |
| `src/Auth.css` | `src/Input/style.ts` | `83e2e5ee8b052796e6d792c69e6be203dd56aedea8c8e90155b1b43976e013da` |
| `src/Auth.jsx` | `src/Input/InputPassword.tsx` | `6b59ff61d8e7bcf4c01d039db455ba70214840a328cf83b1a8662925a7861057` |
| `src/Auth.jsx` | `src/Input/pressEnter.ts` | `5ea716ea72a34da2247f4d16dcfed02833bb44e0d25d844a271a66f8eb2188d6` |
| `src/Auth.jsx` | `src/internal/MobileSheet/useKeyboardArea.ts` | `3ddf4e62bda1a50e2c77c0f451a0c6ec40fe51e6ae0698c3029a7947b97efeca` |
| `src/Chat.jsx` | `src/chat/BackBottom/BackBottom.tsx` | `239fadae11939f7e09b44af6d369a135d8cdfc3130849c8ef6a655ec6128e183` |
| `src/Guide.css` | `src/GuideCard/style.ts` | `a3419ce58d57593bfcc5b91e3a17cc67ebacfd5f28eb0f2ee9868ba70f4b8812` |
| `src/Home.css` | `src/Accordion/style.ts` | `1a0c5ee61dcc4cac0b0023afd0cac18c3a964c9ca236e7f0d78e197db32a9d51` |
| `src/Home.css` | `src/EntityCard/style.ts` | `eb938cda670d8f59adf9dbba925a7999ba6b51759216890e984e291917d44188` |
| `src/Home.css` | `src/FollowUp/style.ts` | `6240db7df9c65c83320c2c278778776b96a87a49bb2fe735e893ab1d92ef59f2` |
| `src/Home.css` | `src/GuideCard/style.ts` | `a3419ce58d57593bfcc5b91e3a17cc67ebacfd5f28eb0f2ee9868ba70f4b8812` |
| `src/Home.jsx` | `src/Accordion/Accordion.tsx` | `5251400c2492602108abafb07ab0029576a8c508dabd9f02282508547a93a13f` |
| `src/Home.jsx` | `src/Accordion/atoms.tsx` | `0211bec307ee2f522e1892e75603065cd649ad77af8638749c82d53c740bbc47` |
| `src/Materials.css` | `src/ChipSelect/style.ts` | `d095a430a5b5d588f6c2fdf62c74b695bda7825d865eef7c9086de2fd395f97b` |
| `src/Materials.css` | `src/ColorSwatches/style.ts` | `240d1d0ae9795fa021bc2dbea33521c25597b7b49f05fc1d92fffe3bf5726e26` |
| `src/Materials.jsx` | `src/ChipSelect/ChipSelect.tsx` | `00b065042988292352a0c9902c3b1ece79cc0c72d3f376fcd31728b0e15bb35e` |
| `src/Materials.jsx` | `src/ColorSwatches/ColorSwatches.tsx` | `fa5beb0a2502bab0ba475ebc92a89a854a8af2be3386e92f17948321c4d2e45b` |
| `src/Metrics.css` | `src/ComparisonTable/style.ts` | `e3c512e2b899042de775575551a843f158009061d20871e2003c0363bf15e9bb` |
| `src/Metrics.css` | `src/Descriptions/style.ts` | `024a33fae2cd9d57702363b800920b078e4588cf956c19e8709b381d8fcff3ee` |
| `src/Metrics.css` | `src/DiffStat/style.ts` | `cac417af17829437608a716a8559e2c2981d48b547b665a2eb5d7501f7c7ad90` |
| `src/Metrics.css` | `src/Empty/style.ts` | `c48b7165823070b952f64e8ebb6e405ab121f221076e8389da3c7e2e3fc5dd63` |
| `src/Metrics.css` | `src/Statistic/style.ts` | `7631e68d6b39e730bd24421ada60f3019323cc9e8a02c4fecf5aa50a842144ac` |
| `src/Metrics.jsx` | `src/ComparisonTable/ComparisonTable.tsx` | `fe4fd9158389a0ead53d09b304be5a5e2cd5cc5248016ebe82fa349de754b8d5` |
| `src/Metrics.jsx` | `src/Descriptions/Descriptions.tsx` | `ff55459a92da17d0c7d94f1c8ad73cb1c0700ce565ee4a2bb901b192103b22da` |
| `src/Metrics.jsx` | `src/DiffStat/DiffStat.tsx` | `c4ca81d14260965192dec64ba5c65a0c1ba3076f8deb3f6003cc1c03c2608744` |
| `src/ModelViewer.jsx` | `src/ActionIconGroup/ActionIconGroup.tsx` | `70fd66c7d88b5e46c2a2490c7815379fd91f4a124334c70deda64d082de85ab6` |
| `src/Printer3D.css` | `src/ActionIconGroup/style.ts` | `d1c82e2c856c1649232fb49d9649d3468b880669b1870497296d6027e6e61c23` |
| `src/Printer3D.jsx` | `src/ActionIconGroup/ActionIconGroup.tsx` | `70fd66c7d88b5e46c2a2490c7815379fd91f4a124334c70deda64d082de85ab6` |
| `src/Printer3D.jsx` | `src/Icon/Icon.tsx` | `d6dcf4c549d606bb4e578ee1fa3e97664139dac817f291d8193e1d47dd67395d` |
| `src/Queue.css` | `src/Badge/style.ts` | `4f6ef5a7472157f3a5b1bd066e89fd3918d33d5a74e167ad9cc7bc474c5f6af5` |
| `src/Queue.css` | `src/Statistic/style.ts` | `7631e68d6b39e730bd24421ada60f3019323cc9e8a02c4fecf5aa50a842144ac` |
| `src/Queue.css` | `src/Steps/style.ts` | `dfee753ba20353803f98e87f42510812d3032dc64b4ff1996d4c115470e6bffa` |
| `src/Queue.jsx` | `src/Steps/Steps.tsx` | `68c2728a5cb07aace402a4f6984dbaf3a9c8efa3f4efb35652a597bf29de827e` |
| `src/Settings.css` | `src/Alert/Alert.tsx` | `9b0005480303b4db4e3a3b6b265e2626832365a0aaea76205ef6e09b710c2bdb` |
| `src/Settings.css` | `src/ProfileCard/style.ts` | `84557efb6dc747fc4eb4832a3bb8935836edbdc07c1b02c8caf3b8e5366d87ee` |
| `src/Settings.jsx` | `src/FormKit/Field.tsx` | `5fc09e2124be3e79ee3619b14256f5aed1ffe2101cf4353e7a13b0486d145903` |
| `src/Settings.jsx` | `src/FormKit/SubmitFooter.tsx` | `1a67e3822ce67625552f04931fb2679e0922b427b8771198883d00b56c3b6cc4` |
| `src/Settings.jsx` | `src/List/ListRow.tsx` | `08b100680d8d3e35d4083116bafb6f873baf7b7d9765dcb75169f8a3e5b66f3a` |
| `src/Settings.jsx` | `src/ProfileCard/ProfileCard.tsx` | `3891a98b088875143ab1cf8e900276bc29610c6db72be66abc3931cc39e0208e` |
| `src/Settings.jsx` | `src/Tabs/Tabs.tsx` | `e8f2eef36b4b6d2eb408164b64967537eb937ba368ff2b9935c5bb8b63386811` |
| `src/StudioReceipt.css` | `src/ReceiptCard/style.ts` | `7487caf3f8b72770e14a5a0a7ee6b45bbaeb49aa2b375347c098c0b86d1ae866` |
| `src/StudioReceipt.jsx` | `src/ReceiptCard/ReceiptCard.tsx` | `7d4ed6fe5143b4b140a9255d749f9cdcf6b3709b356077c6bd9e4794c812faa9` |
| `src/Submit.css` | `src/Descriptions/style.ts` | `024a33fae2cd9d57702363b800920b078e4588cf956c19e8709b381d8fcff3ee` |
| `src/Submit.css` | `src/FormKit/style.ts` | `ba17882b7286894adcd7c3ef37ca64fd408b0c31a41082e513ff3e7475aea834` |
| `src/Submit.css` | `src/ReceiptCard/style.ts` | `7487caf3f8b72770e14a5a0a7ee6b45bbaeb49aa2b375347c098c0b86d1ae866` |
| `src/Submit.css` | `src/Upload/style.ts` | `4bc428ae9064a86172f550c32820d05874f4b10c98c1aaabe8b867ac135b8bab` |
| `src/Submit.jsx` | `src/FormKit/SubmitFooter.tsx` | `1a67e3822ce67625552f04931fb2679e0922b427b8771198883d00b56c3b6cc4` |
| `src/Submit.jsx` | `src/ReceiptCard/ReceiptCard.tsx` | `7d4ed6fe5143b4b140a9255d749f9cdcf6b3709b356077c6bd9e4794c812faa9` |
| `src/Submit.jsx` | `src/Upload/Upload.tsx` | `4c609bab0c2ce1f2b6dc652a3322e938bb64ba9862bd7d00ae3eb89588dde87d` |
| `src/Submit.jsx` | `src/Upload/helpers.ts` | `2ac22f06cf8c965b712a2d99326403f28ea5814ff843216d6211d8b1e96daf87` |
| `src/base.css` | `src/GlobalFocusRing/style.ts` | `4b2c9342607694df1edefa3fc6b3bc225dff81251a3614ee72015b3e36e7e2af` |
| `src/base.css` | `src/Icon/components/utils.ts` | `b0aa1b0f05492ddce87654f06fa2162a9863f16ad5a5c339d6d6c933f1ea6dff` |
| `src/base.css` | `src/styles/theme/token/font.ts` | `aa5afbc37ca6d9d9d4b126b57ab64f05093eb82d419d3a57b1156e765675f8ec` |
| `src/base.css` | `src/styles/theme/token/static.ts` | `3702e5e7db1cfd8806f3bac58cfc6603e1219a0a4876b4dcb6e9aede1fd7c405` |
| `src/chat/AssistantAvatar.stills.js` | `src/AgentAvatar/eyes.ts` | `7fcfb4b33120bedca5885c1f271a5744eec7d8f2552018568c55c38391018d88` |
| `src/chat/AssistantAvatar.stills.js` | `src/AgentAvatar/look.ts` | `b9eb42ed34a98b514444aa64fef6bbc6a575c6c0d485ff9c3d7f4ddf38a83cdc` |
| `src/chat/AssistantAvatar.stills.js` | `src/AgentAvatar/shapes.ts` | `cc2f22220e3486b48641b45aa87dc0aaa7024b37f733d2e24e6974a913953414` |
| `src/chat/AssistantAvatar.stills.js` | `src/AgentAvatar/still.ts` | `0a83c2d609d57913148087eb5f2e0bcdd077f11a6580bc15cb3d43719f043d3a` |
| `src/chat/AssistantAvatar.stills.js` | `src/AgentAvatar/stills.generated.ts` | `4367d588e5e7b93c8b248211e0ba101f1c9f93563f59cbf26330b2679609960f` |
| `src/chat/AttachmentPromptBar.jsx` | `src/Upload/Upload.tsx` | `4c609bab0c2ce1f2b6dc652a3322e938bb64ba9862bd7d00ae3eb89588dde87d` |
| `src/chat/AttachmentPromptBar.jsx` | `src/Upload/helpers.ts` | `2ac22f06cf8c965b712a2d99326403f28ea5814ff843216d6211d8b1e96daf87` |
| `src/chat/Composer.css` | `src/chat/ChatInputArea/style.ts` | `8d856a34bd9d86e98c8a7ff22408d53ae64bcb9f2401f3edd787cc642d23c210` |
| `src/chat/Composer.jsx` | `src/chat/ChatInputArea/ChatInputArea.tsx` | `a4efd5c510960cf10728b7fcb7319ad506b4ea15305e9742ce3d1d97fcf80ee4` |
| `src/chat/History.jsx` | `src/EditableText/ControlInput.tsx` | `6c2eb985a750b7cce29f7324662ad26cca489427fe61d724bdfb02fac86e0ed8` |
| `src/chat/Sidebar.jsx` | `src/ContextMenu/ContextMenuTrigger.tsx` | `125f0577d2c65430ce97ff015ab5274d40c01446976d85c9f93b849206e9ea1e` |
| `src/chat/Sidebar.jsx` | `src/Hotkey/Hotkey.tsx` | `8084a5dcff2227c42c069995de91ddbb6c9864ae5e9ae63920ef8af6f65cfb86` |
| `src/chat/Thread.css` | `src/FollowUp/style.ts` | `6240db7df9c65c83320c2c278778776b96a87a49bb2fe735e893ab1d92ef59f2` |
| `src/chat/Thread.css` | `src/Markdown/Typography.tsx` | `98e4ed21bb3f0ec7007ca77faf8cde5ea94cd8f9f62efaa8db465ae6f7b4816e` |
| `src/chat/Thread.jsx` | `src/ActionIconGroup/ActionIconGroup.tsx` | `70fd66c7d88b5e46c2a2490c7815379fd91f4a124334c70deda64d082de85ab6` |
| `src/chat/Thread.jsx` | `src/Markdown/Typography.tsx` | `98e4ed21bb3f0ec7007ca77faf8cde5ea94cd8f9f62efaa8db465ae6f7b4816e` |
| `src/chat/Thread.jsx` | `src/chat/ChatItem/components/Title.tsx` | `e352a48021c178476c241275363c658b031a2462b5a3d8c25354ffb477ee39e7` |
| `src/chat/Thread.jsx` | `src/chat/MessageInput/MessageInput.tsx` | `bedc4dada3fed0a8f559f1063b34c394f5ab36f15364c66bbf1166d888772347` |
| `src/guides/SearchField.css` | `src/SearchBar/style.ts` | `72af79042976aa9f37da8f981e85bc7a7b0ed0bd14ba2a7620a54a9e59964f9d` |
| `src/guides/SearchField.jsx` | `src/SearchBar/SearchBar.tsx` | `9fe116986b6542637442a4d4f39daa197191bcdeaa48d3b9ca2ded09bf195bfe` |
| `src/preview-model.css` | `src/ActionIcon/style.ts` | `89e28d376f6bbfd7397375c5aa9a706843e4b489c456fc2340f386345d4b1b8b` |
| `src/preview-model.css` | `src/ActionIconGroup/style.ts` | `d1c82e2c856c1649232fb49d9649d3468b880669b1870497296d6027e6e61c23` |
| `src/ui/ChatParts.css` | `src/chat/ChatItem/style.ts` | `24bdb8c887b0c67e0be5d08c4112a39f94698f27fc1ce7d7a0213d590e64e4c1` |
| `src/ui/ChatParts.jsx` | `src/Layout/Layout.tsx` | `98e2ef4a64b075eafd83cf3e9c45e7dc1ba5ddd18d922342ab5fb4f6bd302c0c` |
| `src/ui/LobeRoot.jsx` | `src/ConfigProvider/demos/config-provider.tsx` | `8a58b65a6f81f37e1ac7d6e4e5720ff2bb118880c46945c91305be8e7b1e6e04` |
| `src/ui/ModelLibrary.css` | `src/List/style.ts` | `c3ad32f43ec11de8c3b6a486a414312a0276e0de13618f34ca9c0c83f5d8b6e4` |
| `src/ui/ModelLibrary.css` | `src/ScrollArea/global.css` | `fc7aab48ec6f01fef3dee991fa261e29eccd8b02ec81756d019bddcd1865cf25` |
| `src/ui/ModelLibrary.css` | `src/SearchBar/style.ts` | `72af79042976aa9f37da8f981e85bc7a7b0ed0bd14ba2a7620a54a9e59964f9d` |
| `src/ui/ModelLibrary.css` | `src/mobile/ChatHeader/style.ts` | `0df1d889fd0e37382efe4c4c80893a9ddce263419a441b28a9c849756d5c536b` |
| `src/ui/ModelLibrary.jsx` | `src/List/ListRow.tsx` | `08b100680d8d3e35d4083116bafb6f873baf7b7d9765dcb75169f8a3e5b66f3a` |
| `src/ui/ModelLibrary.jsx` | `src/hooks/useIsXs.ts` | `30f1a942abd054147986cca1b19e91f75d8e51692ae66de9d497ef4bcf7cec6d` |
