// Lobe UI src/ConfigProvider/demos/config-provider.tsx (MIT). App already
// installs the focus ring and publishes data-theme on <html> for both portals
// and inline content. Use the zh-CN system font stack, without a CDN fetch.
import ConfigProvider from '@lobehub/ui/es/ConfigProvider/index'
import { zhCn } from '@lobehub/ui/i18n'
import '@lobehub/ui/theme.css'
import '@lobehub/ui/style.css'
import { MotionConfig, motion } from 'motion/react'

const config = { globalFocusRing: false }

export default function LobeRoot({ children }) {
  return (
    <MotionConfig reducedMotion="user">
      <ConfigProvider
        config={config}
        enableCustomFonts={false}
        locale="zh-CN"
        motion={motion}
        resources={zhCn}
      >
        {children}
      </ConfigProvider>
    </MotionConfig>
  )
}
