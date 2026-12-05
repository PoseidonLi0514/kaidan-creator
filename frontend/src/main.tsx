import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { HashRouter } from 'react-router-dom'

/*
 * 样式引入顺序不能乱，而且必须排在 `import App` 之前：
 *
 *   1. layers.css  —— 先把 cascade layer 顺序定死（theme, base, react95, components, utilities）
 *   2. index.css   —— Tailwind。preflight 在 base layer
 *   3. win95.css   —— React95 主题变量，随后被 retro.css 覆盖成暗色 token
 *   4. retro.css   —— token、--r95-color-* 覆盖、壳与组件类。无 layer，压过上面所有 layer
 *
 * 为什么必须在 import App 之前：
 * React95 v10 的组件样式是按需 import 的 CSS，而 App → components/retro/* → @react95/core
 * 会把这些 CSS 提前拉进来。它们自带 `@layer react95;` 声明，
 * 而浏览器按「第一次出现的 layer 顺序」决定优先级：
 * 如果 React95 的 CSS 先落地，react95 就排在 base 之前，
 * Tailwind preflight 的 `background-color: transparent`、`border: 0 solid` 就会压过
 * React95 的输入框与按钮样式（实测 input 底色变成透明、边框宽度变 0）。
 * 所以先把 layers.css 打头，react95 才会稳定落在 base 之后、utilities 之前。
 *
 * /prototype 不再自己引入 win95.css 与 token，跟全站共用这一份。
 */
import './styles/layers.css'
import './index.css'
import '@react95/core/themes/win95.css'
import './styles/retro.css'

import App from './App.tsx'

// GitHub Pages 只托管静态文件，无法做服务端重写，所以统一用 HashRouter。
createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <HashRouter>
      <App />
    </HashRouter>
  </StrictMode>,
)
