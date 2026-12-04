# Kaidan Creator · 前端

React 19 + TypeScript + Vite 8 + Tailwind CSS v4 + Zustand + React Flow。

## 命令

```bash
npm install
npm run dev      # http://localhost:5173/kaidan-creator/
npm run build    # 产物 dist/
npm run preview  # 预览生产构建
npm run lint     # oxlint
```

## 关键约定

- `vite.config.ts` 的 `base` 固定为 `'/kaidan-creator/'`，与 GitHub Pages 子路径一致；改仓库名必须同步改这里。
- 路由使用 `HashRouter`（`src/main.tsx`），因为 Pages 无法做 SPA 回退重写。
- 开发期 `/api` 由 Vite 代理到 `http://127.0.0.1:8000`，生产环境走真实后端地址。
- 前端必须能脱离后端独立打开；后端不可用时 AI 功能显示「未连接」，不伪造结果。
