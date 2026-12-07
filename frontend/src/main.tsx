import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { HashRouter } from 'react-router-dom'

import './styles/layers.css'
import './index.css'
import './styles/retro.css'

import App from './App.tsx'
import { ThemeProvider } from './features/theme/ThemeContext'

// GitHub Pages 只托管静态文件，无法做服务端重写，所以统一用 HashRouter。
createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <ThemeProvider>
      <HashRouter>
        <App />
      </HashRouter>
    </ThemeProvider>
  </StrictMode>,
)
