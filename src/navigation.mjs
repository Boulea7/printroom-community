import { useCallback, useState } from 'react'
import {
  BookOpen,
  Box,
  ChartNoAxesColumn,
  Compass,
  FileUp,
  House,
  Layers,
  ListOrdered,
  MessagesSquare,
} from 'lucide-react'
import { useMediaQuery } from './upstream/coss/hooks/use-media-query'

// The same destinations feed the command palette, Lobe UI lists and icon rails.
export const tools = [
  ['home', '工作台', House, '主页 打印机 状态'],
  ['chat', '对话', MessagesSquare, '助手 提问 设计 建模 ChatGPT Codex Claude'],
  [
    'workshop',
    '创意工坊',
    Compass,
    '模型市场 创意工场 创意工坊 MakerWorld MakerWord 发现 作品 搜索 收藏 模板',
  ],
  ['submit', '提交打印', FileUp, '新建任务 上传模型 提交 打印 STL 3MF OBJ'],
  ['models', '模型库', Box, '文件 下载 我的模型'],
]
export const management = [
  ['queue', '打印队列', ListOrdered, '排队 进度 历史 任务'],
  ['materials', '耗材库', Layers, '材料 库存 颜色 工具 PLA PETG TPU AMS 料槽 装料'],
  ['metrics', '打印统计', ChartNoAxesColumn, '时间 成本 费用'],
  ['guide', '使用指南', BookOpen, '新手 教程 入门 帮助'],
]

// Match coss SidebarProvider's open preference. Never save an automatic resize.
const key = 'printroom:sidebar'
function readPreference() {
  try {
    const value = localStorage.getItem(key)
    if (value === 'true' || value === 'false') return value === 'false'
  } catch {
    // Use the viewport default when storage is unavailable.
  }
}
export function useRailCollapsed() {
  const wide = useMediaQuery('(min-width: 1160px)')
  const [preference, setPreference] = useState(readPreference)
  const setCollapsed = useCallback((collapsed) => {
    setPreference(collapsed)
    try {
      localStorage.setItem(key, String(!collapsed))
    } catch {
      // The current page still honors the choice.
    }
  }, [])
  return [preference ?? !wide, setCollapsed]
}
