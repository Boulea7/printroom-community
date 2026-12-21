# Printroom 使用的 Lobe UI 源码

[Lobe UI 6.32.0](https://github.com/lobehub/lobe-ui/tree/27afdbfcd35a1537b792718391471e9cd5d545a2/src) 固定在提交 `27afdbfcd35a1537b792718391471e9cd5d545a2`。版权归 LobeHub 所有，© 2023。[MIT 许可](LICENSE) 由 Vite 原样分发至 `LICENSE.lobe.txt`，SHA-256 为 `e30877f436714ad1d95afeecd22ab7c0f08d963ec20eacf1540995854f63beb5`。

许可文件第二段保留 [CopilotKit 的 MIT 条款](https://github.com/CopilotKit/CopilotKit/blob/70914719ccbf94ebfda253d2a55eafe865bd58b7/LICENSE)（© Atai Barkai），本清单中，`ChipSelect`、`ComparisonTable`、`EntityCard`、`FollowUp`、`ProfileCard`、`ReceiptCard` 的上游文件明确标注了这项来源。两段原文的 SHA-256 分别为 `add9d7531d1b21646317a8958e38fc727506fa39d24bdecb44154d943c82753a` 和 `15a0e5343aea872c0573ad72feb6044b336f162d724cc1673c608e6b37ea071b`。

组件以源码形式适配到本地页面，沿用现有 React 依赖。LobeHub 应用仅作为交互参考，其应用代码和素材未纳入此许可或清单。

## 适配清单

摘要取自固定版本的原始文件。核对时先检查对应适配代码，再用项目及发布目录外的绝对路径设置 `PRINTROOM_UI_AUDIT_FILE` 并执行 `npm run build`。报告列出入口和按需分包保留的模块。样式、交互行为和具体适配范围需另行核对。

| 本地文件 | 上游文件 | 上游 SHA-256 |
| --- | --- | --- |
| `src/App.jsx` | `src/GlobalFocusRing/index.ts` | `4ad782d09f491459d0da213a0f2e6d6eab8cc602514449210753a5f00059ad02` |
| `src/Auth.css` | `src/FormKit/style.ts` | `ba17882b7286894adcd7c3ef37ca64fd408b0c31a41082e513ff3e7475aea834` |
| `src/Auth.css` | `src/GlobalFocusRing/style.ts` | `4b2c9342607694df1edefa3fc6b3bc225dff81251a3614ee72015b3e36e7e2af` |
| `src/Auth.css` | `src/Input/style.ts` | `83e2e5ee8b052796e6d792c69e6be203dd56aedea8c8e90155b1b43976e013da` |
| `src/Auth.jsx` | `src/Input/InputPassword.tsx` | `6b59ff61d8e7bcf4c01d039db455ba70214840a328cf83b1a8662925a7861057` |
| `src/Auth.jsx` | `src/Input/pressEnter.ts` | `5ea716ea72a34da2247f4d16dcfed02833bb44e0d25d844a271a66f8eb2188d6` |
| `src/Chat.jsx` | `src/chat/BackBottom/BackBottom.tsx` | `239fadae11939f7e09b44af6d369a135d8cdfc3130849c8ef6a655ec6128e183` |
| `src/Guide.css` | `src/GuideCard/style.ts` | `a3419ce58d57593bfcc5b91e3a17cc67ebacfd5f28eb0f2ee9868ba70f4b8812` |
| `src/Guide.jsx` | `src/GuideCard/GuideCard.tsx` | `3ba27dc7900f7964c6bfde9f47b754de423812fca5174d47f0494c4b41f4801e` |
| `src/Home.css` | `src/Accordion/style.ts` | `1a0c5ee61dcc4cac0b0023afd0cac18c3a964c9ca236e7f0d78e197db32a9d51` |
| `src/Home.css` | `src/EntityCard/style.ts` | `eb938cda670d8f59adf9dbba925a7999ba6b51759216890e984e291917d44188` |
| `src/Home.css` | `src/FollowUp/style.ts` | `6240db7df9c65c83320c2c278778776b96a87a49bb2fe735e893ab1d92ef59f2` |
| `src/Home.css` | `src/GuideCard/style.ts` | `a3419ce58d57593bfcc5b91e3a17cc67ebacfd5f28eb0f2ee9868ba70f4b8812` |
| `src/Home.jsx` | `src/Accordion/Accordion.tsx` | `5251400c2492602108abafb07ab0029576a8c508dabd9f02282508547a93a13f` |
| `src/Home.jsx` | `src/Accordion/atoms.tsx` | `0211bec307ee2f522e1892e75603065cd649ad77af8638749c82d53c740bbc47` |
| `src/Home.jsx` | `src/EntityCard/EntityCard.tsx` | `dc9f4d3acd4c83449cb60afe21815c0e4c6aa1aaa7a28e0644faa8dd11c0399d` |
| `src/Home.jsx` | `src/FollowUp/FollowUp.tsx` | `cac1426a32bba6e8794af012efa6e47503b2b3d470e7813e592d6b454ea8ad4d` |
| `src/Home.jsx` | `src/GuideCard/GuideCard.tsx` | `3ba27dc7900f7964c6bfde9f47b754de423812fca5174d47f0494c4b41f4801e` |
| `src/Materials.css` | `src/ChipSelect/style.ts` | `d095a430a5b5d588f6c2fdf62c74b695bda7825d865eef7c9086de2fd395f97b` |
| `src/Materials.css` | `src/ColorSwatches/style.ts` | `240d1d0ae9795fa021bc2dbea33521c25597b7b49f05fc1d92fffe3bf5726e26` |
| `src/Materials.jsx` | `src/ChipSelect/ChipSelect.tsx` | `00b065042988292352a0c9902c3b1ece79cc0c72d3f376fcd31728b0e15bb35e` |
| `src/Materials.jsx` | `src/ColorSwatches/ColorSwatches.tsx` | `fa5beb0a2502bab0ba475ebc92a89a854a8af2be3386e92f17948321c4d2e45b` |
| `src/Metrics.css` | `src/ComparisonTable/style.ts` | `e3c512e2b899042de775575551a843f158009061d20871e2003c0363bf15e9bb` |
| `src/Metrics.css` | `src/Descriptions/style.ts` | `024a33fae2cd9d57702363b800920b078e4588cf956c19e8709b381d8fcff3ee` |
| `src/Metrics.css` | `src/DiffStat/style.ts` | `cac417af17829437608a716a8559e2c2981d48b547b665a2eb5d7501f7c7ad90` |
| `src/Metrics.css` | `src/Statistic/style.ts` | `7631e68d6b39e730bd24421ada60f3019323cc9e8a02c4fecf5aa50a842144ac` |
| `src/Metrics.jsx` | `src/ComparisonTable/ComparisonTable.tsx` | `fe4fd9158389a0ead53d09b304be5a5e2cd5cc5248016ebe82fa349de754b8d5` |
| `src/Metrics.jsx` | `src/Descriptions/Descriptions.tsx` | `ff55459a92da17d0c7d94f1c8ad73cb1c0700ce565ee4a2bb901b192103b22da` |
| `src/Metrics.jsx` | `src/DiffStat/DiffStat.tsx` | `c4ca81d14260965192dec64ba5c65a0c1ba3076f8deb3f6003cc1c03c2608744` |
| `src/Metrics.jsx` | `src/Statistic/Statistic.tsx` | `118ac5379ca0d96438350bfadc8078d8e377f691ccdde211eb1a3b9a97711ab4` |
| `src/ModelViewer.jsx` | `src/ActionIconGroup/ActionIconGroup.tsx` | `70fd66c7d88b5e46c2a2490c7815379fd91f4a124334c70deda64d082de85ab6` |
| `src/Printer3D.css` | `src/ActionIconGroup/style.ts` | `d1c82e2c856c1649232fb49d9649d3468b880669b1870497296d6027e6e61c23` |
| `src/Printer3D.jsx` | `src/ActionIconGroup/ActionIconGroup.tsx` | `70fd66c7d88b5e46c2a2490c7815379fd91f4a124334c70deda64d082de85ab6` |
| `src/Printer3D.jsx` | `src/Icon/Icon.tsx` | `d6dcf4c549d606bb4e578ee1fa3e97664139dac817f291d8193e1d47dd67395d` |
| `src/Queue.css` | `src/Badge/style.ts` | `4f6ef5a7472157f3a5b1bd066e89fd3918d33d5a74e167ad9cc7bc474c5f6af5` |
| `src/Queue.css` | `src/Statistic/style.ts` | `7631e68d6b39e730bd24421ada60f3019323cc9e8a02c4fecf5aa50a842144ac` |
| `src/Queue.css` | `src/Steps/style.ts` | `dfee753ba20353803f98e87f42510812d3032dc64b4ff1996d4c115470e6bffa` |
| `src/Queue.jsx` | `src/Badge/Badge.tsx` | `bb42dbe3a50b55c1d55fb5880e4db93823851cd55ca7302bad657294e32544d6` |
| `src/Queue.jsx` | `src/Statistic/Statistic.tsx` | `118ac5379ca0d96438350bfadc8078d8e377f691ccdde211eb1a3b9a97711ab4` |
| `src/Queue.jsx` | `src/Steps/Steps.tsx` | `68c2728a5cb07aace402a4f6984dbaf3a9c8efa3f4efb35652a597bf29de827e` |
| `src/RoomShell.css` | `src/ActionIcon/style.ts` | `89e28d376f6bbfd7397375c5aa9a706843e4b489c456fc2340f386345d4b1b8b` |
| `src/RoomShell.css` | `src/Avatar/utils.ts` | `86b3ff401253fc3f9697ae5440067e940595657c7d5530e07697573f72739ade` |
| `src/RoomShell.css` | `src/Hotkey/style.ts` | `634a287838ad86e13b3a94001539866df2cccb7a6c0db5f03d964d878ae75564` |
| `src/RoomShell.css` | `src/SideNav/style.ts` | `445ee011c15940eea7bba7b541e8cf297d676764def9abf5fe1e90c8c18df297` |
| `src/RoomShell.jsx` | `src/ActionIcon/ActionIcon.tsx` | `41cdd3574894b63dd0a004ab7fb55961a9a5a99fc2b721deb4f1d00baf375061` |
| `src/RoomShell.jsx` | `src/ActionIcon/utils.ts` | `5c3a4ab6f0ee3c8af9d2cda803e451f01bfba9e19da3b0a35dc26489027fefbf` |
| `src/RoomShell.jsx` | `src/Avatar/utils.ts` | `86b3ff401253fc3f9697ae5440067e940595657c7d5530e07697573f72739ade` |
| `src/RoomShell.jsx` | `src/Hotkey/Hotkey.tsx` | `8084a5dcff2227c42c069995de91ddbb6c9864ae5e9ae63920ef8af6f65cfb86` |
| `src/RoomShell.jsx` | `src/Hotkey/utils.ts` | `06d2945438f992fbdf6a49db3b9fdfbbe6828b052da65b23a9396e53a3960b30` |
| `src/RoomShell.jsx` | `src/SideNav/SideNav.tsx` | `0aa854a4b26ca8650e3fd1e42fba0776575a171c9485c2384cdfe8e36d779aae` |
| `src/Settings.css` | `src/ProfileCard/style.ts` | `84557efb6dc747fc4eb4832a3bb8935836edbdc07c1b02c8caf3b8e5366d87ee` |
| `src/Settings.jsx` | `src/Empty/Empty.tsx` | `80d06aae5025532de8497bae3d14c2d1a279f8c440052fe4b235ddb8c7cf9f96` |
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
| `src/Submit.jsx` | `src/Descriptions/Descriptions.tsx` | `ff55459a92da17d0c7d94f1c8ad73cb1c0700ce565ee4a2bb901b192103b22da` |
| `src/Submit.jsx` | `src/FormKit/Field.tsx` | `5fc09e2124be3e79ee3619b14256f5aed1ffe2101cf4353e7a13b0486d145903` |
| `src/Submit.jsx` | `src/FormKit/SubmitFooter.tsx` | `1a67e3822ce67625552f04931fb2679e0922b427b8771198883d00b56c3b6cc4` |
| `src/Submit.jsx` | `src/ReceiptCard/ReceiptCard.tsx` | `7d4ed6fe5143b4b140a9255d749f9cdcf6b3709b356077c6bd9e4794c812faa9` |
| `src/Submit.jsx` | `src/Upload/Upload.tsx` | `4c609bab0c2ce1f2b6dc652a3322e938bb64ba9862bd7d00ae3eb89588dde87d` |
| `src/Submit.jsx` | `src/Upload/helpers.ts` | `2ac22f06cf8c965b712a2d99326403f28ea5814ff843216d6211d8b1e96daf87` |
| `src/base.css` | `src/GlobalFocusRing/style.ts` | `4b2c9342607694df1edefa3fc6b3bc225dff81251a3614ee72015b3e36e7e2af` |
| `src/base.css` | `src/Icon/components/utils.ts` | `b0aa1b0f05492ddce87654f06fa2162a9863f16ad5a5c339d6d6c933f1ea6dff` |
| `src/base.css` | `src/styles/theme/token/font.ts` | `aa5afbc37ca6d9d9d4b126b57ab64f05093eb82d419d3a57b1156e765675f8ec` |
| `src/base.css` | `src/styles/theme/token/static.ts` | `3702e5e7db1cfd8806f3bac58cfc6603e1219a0a4876b4dcb6e9aede1fd7c405` |
| `src/chat/AssistantAvatar.css` | `src/AgentAvatar/style.ts` | `db239e516a43a5cbc4743ace61f0333237e34d26782980af4f4df1e31f5d646d` |
| `src/chat/AssistantAvatar.jsx` | `src/AgentAvatar/AgentAvatar.tsx` | `649138f01a4cfec4d6ef09c5cb02c13c01f3247c6ea67976ca55be3835dad711` |
| `src/chat/AssistantAvatar.stills.js` | `src/AgentAvatar/eyes.ts` | `7fcfb4b33120bedca5885c1f271a5744eec7d8f2552018568c55c38391018d88` |
| `src/chat/AssistantAvatar.stills.js` | `src/AgentAvatar/look.ts` | `b9eb42ed34a98b514444aa64fef6bbc6a575c6c0d485ff9c3d7f4ddf38a83cdc` |
| `src/chat/AssistantAvatar.stills.js` | `src/AgentAvatar/shapes.ts` | `cc2f22220e3486b48641b45aa87dc0aaa7024b37f733d2e24e6974a913953414` |
| `src/chat/AssistantAvatar.stills.js` | `src/AgentAvatar/still.ts` | `0a83c2d609d57913148087eb5f2e0bcdd077f11a6580bc15cb3d43719f043d3a` |
| `src/chat/AssistantAvatar.stills.js` | `src/AgentAvatar/stills.generated.ts` | `4367d588e5e7b93c8b248211e0ba101f1c9f93563f59cbf26330b2679609960f` |
| `src/chat/AttachmentPromptBar.css` | `src/ActionIcon/style.ts` | `89e28d376f6bbfd7397375c5aa9a706843e4b489c456fc2340f386345d4b1b8b` |
| `src/chat/AttachmentPromptBar.css` | `src/ActionIconGroup/style.ts` | `d1c82e2c856c1649232fb49d9649d3468b880669b1870497296d6027e6e61c23` |
| `src/chat/AttachmentPromptBar.jsx` | `src/ActionIcon/ActionIcon.tsx` | `41cdd3574894b63dd0a004ab7fb55961a9a5a99fc2b721deb4f1d00baf375061` |
| `src/chat/AttachmentPromptBar.jsx` | `src/ActionIconGroup/ActionIconGroup.tsx` | `70fd66c7d88b5e46c2a2490c7815379fd91f4a124334c70deda64d082de85ab6` |
| `src/chat/AttachmentPromptBar.jsx` | `src/FileTypeIcon/FileTypeIcon.tsx` | `60fbf4da2fc5cf1a5d3c38cc494a20834819ae16b5a04cf2b0effdbfb344dcbd` |
| `src/chat/AttachmentPromptBar.jsx` | `src/FileTypeIcon/components/FileIcon.tsx` | `86606c8b85cf74fd7062cf16d381bfd5a0472ccbfb57eccfb307d0484d991391` |
| `src/chat/AttachmentPromptBar.jsx` | `src/Upload/Upload.tsx` | `4c609bab0c2ce1f2b6dc652a3322e938bb64ba9862bd7d00ae3eb89588dde87d` |
| `src/chat/AttachmentPromptBar.jsx` | `src/Upload/helpers.ts` | `2ac22f06cf8c965b712a2d99326403f28ea5814ff843216d6211d8b1e96daf87` |
| `src/chat/Composer.css` | `src/chat/ChatInputArea/style.ts` | `8d856a34bd9d86e98c8a7ff22408d53ae64bcb9f2401f3edd787cc642d23c210` |
| `src/chat/Composer.jsx` | `src/chat/ChatInputArea/components/ChatInputActionBar.tsx` | `d596cfe6b1d5260d0cd56640d7e2c418ec5f6e5f24f13ab98942e826d901a92a` |
| `src/chat/Composer.jsx` | `src/chat/ChatInputArea/components/ChatInputAreaInner.tsx` | `43ca9656e583b3dbe59bc36297e479596caaa17af3241d3c68d13b20125569d7` |
| `src/chat/History.jsx` | `src/EditableText/ControlInput.tsx` | `6c2eb985a750b7cce29f7324662ad26cca489427fe61d724bdfb02fac86e0ed8` |
| `src/chat/History.jsx` | `src/SearchBar/SearchBar.tsx` | `9fe116986b6542637442a4d4f39daa197191bcdeaa48d3b9ca2ded09bf195bfe` |
| `src/chat/Sidebar.css` | `src/List/style.ts` | `c3ad32f43ec11de8c3b6a486a414312a0276e0de13618f34ca9c0c83f5d8b6e4` |
| `src/chat/Sidebar.jsx` | `src/ContextMenu/ContextMenuTrigger.tsx` | `125f0577d2c65430ce97ff015ab5274d40c01446976d85c9f93b849206e9ea1e` |
| `src/chat/Sidebar.jsx` | `src/Hotkey/Hotkey.tsx` | `8084a5dcff2227c42c069995de91ddbb6c9864ae5e9ae63920ef8af6f65cfb86` |
| `src/chat/Sidebar.jsx` | `src/List/ListRow.tsx` | `08b100680d8d3e35d4083116bafb6f873baf7b7d9765dcb75169f8a3e5b66f3a` |
| `src/chat/Thread.css` | `src/FollowUp/style.ts` | `6240db7df9c65c83320c2c278778776b96a87a49bb2fe735e893ab1d92ef59f2` |
| `src/chat/Thread.css` | `src/Markdown/Typography.tsx` | `98e4ed21bb3f0ec7007ca77faf8cde5ea94cd8f9f62efaa8db465ae6f7b4816e` |
| `src/chat/Thread.jsx` | `src/ActionIconGroup/ActionIconGroup.tsx` | `70fd66c7d88b5e46c2a2490c7815379fd91f4a124334c70deda64d082de85ab6` |
| `src/chat/Thread.jsx` | `src/FollowUp/FollowUp.tsx` | `cac1426a32bba6e8794af012efa6e47503b2b3d470e7813e592d6b454ea8ad4d` |
| `src/chat/Thread.jsx` | `src/Markdown/Typography.tsx` | `98e4ed21bb3f0ec7007ca77faf8cde5ea94cd8f9f62efaa8db465ae6f7b4816e` |
| `src/chat/Thread.jsx` | `src/chat/ChatItem/ChatItem.tsx` | `02ee3447cbbb52b552d3e3c8f3f3fe2287602f95a34521428eb75ddd7d2e52c5` |
| `src/chat/Toolbar.css` | `src/Header/Header.tsx` | `1c1106d8655855411d00669ee1129a01149429ee9bfa64977690f790ba384fb0` |
| `src/chat/Toolbar.jsx` | `src/Header/Header.tsx` | `1c1106d8655855411d00669ee1129a01149429ee9bfa64977690f790ba384fb0` |
| `src/guides/SearchField.css` | `src/SearchBar/style.ts` | `72af79042976aa9f37da8f981e85bc7a7b0ed0bd14ba2a7620a54a9e59964f9d` |
| `src/guides/SearchField.jsx` | `src/SearchBar/SearchBar.tsx` | `9fe116986b6542637442a4d4f39daa197191bcdeaa48d3b9ca2ded09bf195bfe` |
| `src/preview-model.css` | `src/ActionIcon/style.ts` | `89e28d376f6bbfd7397375c5aa9a706843e4b489c456fc2340f386345d4b1b8b` |
| `src/preview-model.css` | `src/ActionIconGroup/style.ts` | `d1c82e2c856c1649232fb49d9649d3468b880669b1870497296d6027e6e61c23` |
| `src/ui/ModelLibrary.css` | `src/Grid/style.ts` | `8ff106b77baaf81a4b0f72dc4be1723a4eb1c27b22e6bc63f4c87d6c902232f3` |
| `src/ui/ModelLibrary.css` | `src/List/style.ts` | `c3ad32f43ec11de8c3b6a486a414312a0276e0de13618f34ca9c0c83f5d8b6e4` |
| `src/ui/ModelLibrary.css` | `src/ScrollArea/global.css` | `fc7aab48ec6f01fef3dee991fa261e29eccd8b02ec81756d019bddcd1865cf25` |
| `src/ui/ModelLibrary.css` | `src/SearchBar/style.ts` | `72af79042976aa9f37da8f981e85bc7a7b0ed0bd14ba2a7620a54a9e59964f9d` |
| `src/ui/ModelLibrary.jsx` | `src/FileTypeIcon/FileTypeIcon.tsx` | `60fbf4da2fc5cf1a5d3c38cc494a20834819ae16b5a04cf2b0effdbfb344dcbd` |
| `src/ui/ModelLibrary.jsx` | `src/FileTypeIcon/components/FileIcon.tsx` | `86606c8b85cf74fd7062cf16d381bfd5a0472ccbfb57eccfb307d0484d991391` |
| `src/ui/ModelLibrary.jsx` | `src/Grid/Grid.tsx` | `dbde51a84dcc086a0df953d477555e51b5a9929ebde8f8d6a7fb6c31c0c872c8` |
| `src/ui/ModelLibrary.jsx` | `src/List/ListRow.tsx` | `08b100680d8d3e35d4083116bafb6f873baf7b7d9765dcb75169f8a3e5b66f3a` |
| `src/ui/ModelLibrary.jsx` | `src/ScrollArea/ScrollArea.tsx` | `a9ffe1a1443445495e5f67aed09e74e77b1d264044e63c42e1b333dc2f338dbb` |
| `src/ui/ModelLibrary.jsx` | `src/SearchBar/SearchBar.tsx` | `9fe116986b6542637442a4d4f39daa197191bcdeaa48d3b9ca2ded09bf195bfe` |
