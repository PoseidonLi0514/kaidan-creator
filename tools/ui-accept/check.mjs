#!/usr/bin/env node
/**
 * UI 验收：用系统 Edge 的 CDP 端口跑一遍路由，收集 console 错误、截图、并检查 /map 刷新一致性。
 *
 * 约束（来自任务）：
 *   - 只用 Node 内置模块 + 系统 Edge 的 CDP 端口，不装 puppeteer 等任何依赖
 *   - 一条命令跑完：node tools/ui-accept/check.mjs --base <地址> --routes /,/archive,/map,/graph,/data,/settings
 *   - 输出：每条路由的 console 错误与页面标题、1280x900 与 390x844 截图路径、/map 刷新前后截图 SHA256 是否一致
 *   - 任一路由白屏或 console 有 error -> 退出码非 0
 *
 * 实现要点：
 *   - 复用已在跑的 CDP 端口（默认 9222）；没有就自己拉起 headless Edge，
 *     用独立 --user-data-dir，不碰你日常的浏览器配置。
 *   - 直连 CDP：Target.createTarget -> Target.attachToTarget(flatten) -> 页面级命令，
 *     WebSocket 用 Node 内置的全局 WebSocket（Node 22+）。
 *   - 前端是 HashRouter，路由拼成 <base>/#<route>。
 *   - 白屏判定：#root 没有子元素，或渲染出来的可见文字长度为 0。
 */

import { spawn, spawnSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import fs from 'node:fs'
import path from 'node:path'
import process from 'node:process'

/* ------------------------------------------------------------------ *
 * 常量与参数
 * ------------------------------------------------------------------ */

const VIEWPORTS = [
  { name: '1280x900', width: 1280, height: 900, mobile: false },
  { name: '390x844', width: 390, height: 844, mobile: true },
]

const MAP_ROUTE = '/map'

const EDGE_CANDIDATES = [
  process.env.EDGE_PATH,
  'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe',
  'C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe',
  process.env.LOCALAPPDATA
    ? path.join(process.env.LOCALAPPDATA, 'Microsoft', 'Edge', 'Application', 'msedge.exe')
    : null,
  '/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge',
  '/usr/bin/microsoft-edge',
  '/usr/bin/microsoft-edge-stable',
].filter(Boolean)

const sleep = (ms) => new Promise((r) => setTimeout(r, ms))

function parseArgs(argv) {
  const opts = {
    base: 'http://127.0.0.1:5173',
    routes: ['/'],
    out: 'tmp/ui-accept',
    cdpPort: 9222,
    timeoutMs: 30000,
    headed: false,
    keepOpen: false,
    help: false,
  }
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i]
    const next = () => {
      const v = argv[i + 1]
      if (v === undefined || v.startsWith('--')) throw new Error(arg + ' 缺少取值')
      i += 1
      return v
    }
    switch (arg) {
      case '--base':
        opts.base = next()
        break
      case '--routes':
        opts.routes = next()
          .split(',')
          .map((s) => normalizeRoute(s))
          .filter(Boolean)
        break
      case '--out':
        opts.out = next()
        break
      case '--cdp-port':
        opts.cdpPort = Number(next())
        break
      case '--timeout':
        opts.timeoutMs = Number(next())
        break
      case '--headed':
        opts.headed = true
        break
      case '--keep-open':
        opts.keepOpen = true
        break
      case '-h':
      case '--help':
        opts.help = true
        break
      default:
        throw new Error('未知参数：' + arg)
    }
  }
  if (!opts.routes.length) throw new Error('--routes 不能为空')
  return opts
}

const USAGE = [
  '用法：',
  '  node tools/ui-accept/check.mjs --base <地址> --routes /,/archive,/map,/graph,/data,/settings',
  '',
  '可选：',
  '  --out <目录>      截图与 report.json 输出目录（默认 tmp/ui-accept，已被 .gitignore 忽略）',
  '  --cdp-port <端口> CDP 端口（默认 9222）；该端口已有浏览器时直接复用',
  '  --timeout <毫秒>  单次页面操作超时（默认 30000）',
  '  --headed          显示浏览器窗口（默认 headless）',
  '  --keep-open       跑完不关闭自启动的浏览器（调试用）',
  '',
  '环境变量：',
  '  EDGE_PATH         指定 msedge 可执行文件路径（自动探测失败时用）',
  '',
  '退出码：0 = 全部通过；1 = 有白屏 / console error / 致命错误；2 = 参数错误',
].join('\n')

/* ------------------------------------------------------------------ *
 * 最小 CDP 客户端（Node 内置 WebSocket）
 * ------------------------------------------------------------------ */

class CdpError extends Error {}

class Cdp {
  #ws
  #nextId = 1
  #pending = new Map()
  #listeners = new Map()
  #closed = false

  static connect(url, timeoutMs) {
    return new Promise((resolve, reject) => {
      let ws
      try {
        ws = new WebSocket(url)
      } catch (err) {
        reject(new CdpError('无法创建 WebSocket：' + err.message))
        return
      }
      const timer = setTimeout(() => {
        try {
          ws.close()
        } catch {
          /* 忽略 */
        }
        reject(new CdpError('连接 CDP 超时（' + timeoutMs + 'ms）：' + url))
      }, timeoutMs)
      ws.addEventListener(
        'open',
        () => {
          clearTimeout(timer)
          resolve(new Cdp(ws))
        },
        { once: true },
      )
      ws.addEventListener(
        'error',
        () => {
          clearTimeout(timer)
          reject(new CdpError('连接 CDP 失败：' + url))
        },
        { once: true },
      )
    })
  }

  constructor(ws) {
    this.#ws = ws
    ws.addEventListener('message', (ev) => this.#onMessage(ev))
    ws.addEventListener('close', () => {
      this.#closed = true
      for (const [, p] of this.#pending) p.reject(new CdpError('CDP 连接已关闭'))
      this.#pending.clear()
    })
  }

  get closed() {
    return this.#closed
  }

  #onMessage(ev) {
    let msg
    try {
      msg = JSON.parse(typeof ev.data === 'string' ? ev.data : String(ev.data))
    } catch {
      return
    }
    if (msg.id !== undefined && this.#pending.has(msg.id)) {
      const p = this.#pending.get(msg.id)
      this.#pending.delete(msg.id)
      if (msg.error) p.reject(new CdpError(msg.error.message + (msg.error.data ? ' / ' + msg.error.data : '')))
      else p.resolve(msg.result)
      return
    }
    if (!msg.method) return
    const key = (msg.sessionId || '') + '|' + msg.method
    const fns = this.#listeners.get(key)
    if (fns) for (const fn of [...fns]) fn(msg.params)
  }

  send(method, params = {}, sessionId) {
    if (this.#closed) return Promise.reject(new CdpError('CDP 连接已关闭，无法发送 ' + method))
    const id = this.#nextId++
    const payload = { id, method, params }
    if (sessionId) payload.sessionId = sessionId
    return new Promise((resolve, reject) => {
      this.#pending.set(id, { resolve, reject })
      try {
        this.#ws.send(JSON.stringify(payload))
      } catch (err) {
        this.#pending.delete(id)
        reject(new CdpError('发送 ' + method + ' 失败：' + err.message))
      }
    })
  }

  on(method, fn, sessionId) {
    const key = (sessionId || '') + '|' + method
    if (!this.#listeners.has(key)) this.#listeners.set(key, new Set())
    this.#listeners.get(key).add(fn)
    return () => {
      const set = this.#listeners.get(key)
      if (set) set.delete(fn)
    }
  }

  close() {
    try {
      this.#ws.close()
    } catch {
      /* 忽略 */
    }
  }
}
/* ------------------------------------------------------------------ *
 * 页面会话
 * ------------------------------------------------------------------ */

class PageSession {
  constructor(cdp, sessionId, targetId) {
    this.cdp = cdp
    this.sessionId = sessionId
    this.targetId = targetId
    this.consoleErrors = []
    this.networkFailures = []
    this.inflight = new Set()
    this.lastActivity = Date.now()
    this.#bind()
  }

  #pushError(entry) {
    const key = entry.kind + '\u0000' + entry.text
    if (this.consoleErrors.some((e) => e.key === key)) return
    this.consoleErrors.push({ ...entry, key })
  }

  #bind() {
    const sid = this.sessionId

    // console.error(...)
    this.cdp.on(
      'Runtime.consoleAPICalled',
      (p) => {
        if (p.type !== 'error') return
        const text = (p.args || [])
          .map((a) => {
            if (a.value !== undefined) return typeof a.value === 'string' ? a.value : JSON.stringify(a.value)
            if (a.unserializableValue !== undefined) return String(a.unserializableValue)
            if (a.description) return a.description
            return a.type || ''
          })
          .join(' ')
          .trim()
        const frame = (p.stackTrace && p.stackTrace.callFrames && p.stackTrace.callFrames[0]) || null
        this.#pushError({ kind: 'console.error', text: text || '(空)', url: frame ? frame.url : '' })
      },
      sid,
    )

    // 未捕获异常
    this.cdp.on(
      'Runtime.exceptionThrown',
      (p) => {
        const d = p.exceptionDetails || {}
        const ex = d.exception || {}
        const raw = ex.description || d.text || '未捕获异常'
        const frame = (d.stackTrace && d.stackTrace.callFrames && d.stackTrace.callFrames[0]) || null
        this.#pushError({
          kind: 'uncaught',
          text: String(raw).split('\n')[0],
          url: d.url || (frame ? frame.url : ''),
        })
      },
      sid,
    )

    // 浏览器自身日志（含资源加载失败、网络层错误）
    this.cdp.on(
      'Log.entryAdded',
      (p) => {
        const e = p.entry || {}
        if (e.level !== 'error') return
        this.#pushError({ kind: 'log:' + (e.source || 'unknown'), text: e.text || '(空)', url: e.url || '' })
      },
      sid,
    )

    // 网络活动计数，用于等待「网络安静」
    this.cdp.on(
      'Network.requestWillBeSent',
      (p) => {
        this.inflight.add(p.requestId)
        this.lastActivity = Date.now()
      },
      sid,
    )
    this.cdp.on(
      'Network.loadingFinished',
      (p) => {
        this.inflight.delete(p.requestId)
        this.lastActivity = Date.now()
      },
      sid,
    )
    this.cdp.on(
      'Network.loadingFailed',
      (p) => {
        this.inflight.delete(p.requestId)
        this.lastActivity = Date.now()
        if (p.canceled) return
        this.networkFailures.push({ errorText: p.errorText || '', blockedReason: p.blockedReason || '' })
      },
      sid,
    )
  }

  async init() {
    await this.cdp.send('Page.enable', {}, this.sessionId)
    await this.cdp.send('Runtime.enable', {}, this.sessionId)
    await this.cdp.send('Log.enable', {}, this.sessionId)
    await this.cdp.send('Network.enable', {}, this.sessionId)
  }

  resetCollectors() {
    this.consoleErrors = []
    this.networkFailures = []
  }

  async setViewport(vp) {
    await this.cdp.send(
      'Emulation.setDeviceMetricsOverride',
      {
        width: vp.width,
        height: vp.height,
        deviceScaleFactor: 1,
        mobile: vp.mobile,
        screenWidth: vp.width,
        screenHeight: vp.height,
      },
      this.sessionId,
    )
  }

  /**
   * 切换 prefers-reduced-motion。
   *
   * /map 进页面会播一次生长动画（scale + opacity，1.4 秒）。
   * 动画期间截图必然和终态不同，所以「刷新前后逐字节一致」这项验收
   * 必须在 reduce 下做：用户要求减少动效时没有动画，直接就是终态。
   */
  async setReducedMotion(reduce) {
    await this.cdp.send(
      'Emulation.setEmulatedMedia',
      {
        features: [
          { name: 'prefers-reduced-motion', value: reduce ? 'reduce' : 'no-preference' },
        ],
      },
      this.sessionId,
    )
  }

  /** 等 load 事件；超时不算致命，后面还有 DOM 稳定性兜底。 */
  waitForLoad(timeoutMs) {
    return new Promise((resolve) => {
      let done = false
      const finish = () => {
        if (done) return
        done = true
        off()
        clearTimeout(timer)
        resolve()
      }
      const off = this.cdp.on('Page.loadEventFired', finish, this.sessionId)
      const timer = setTimeout(finish, timeoutMs)
    })
  }

  async navigate(url, timeoutMs) {
    this.inflight.clear()
    this.lastActivity = Date.now()
    const loaded = this.waitForLoad(timeoutMs)
    const result = await this.cdp.send('Page.navigate', { url }, this.sessionId)
    if (result.errorText) throw new CdpError('导航失败：' + result.errorText + '（' + url + '）')
    await loaded
    await this.waitNetworkIdle(timeoutMs)
    await this.waitDomStable(timeoutMs)
  }

  async reload(timeoutMs) {
    this.inflight.clear()
    this.lastActivity = Date.now()
    const loaded = this.waitForLoad(timeoutMs)
    await this.cdp.send('Page.reload', { ignoreCache: false }, this.sessionId)
    await loaded
    await this.waitNetworkIdle(timeoutMs)
    await this.waitDomStable(timeoutMs)
  }

  /** 连续 quietMs 没有新请求、且没有在飞的请求 → 认为网络安静。 */
  async waitNetworkIdle(timeoutMs, quietMs = 500) {
    const start = Date.now()
    while (Date.now() - start < timeoutMs) {
      if (this.inflight.size === 0 && Date.now() - this.lastActivity >= quietMs) return true
      await sleep(50)
    }
    return false
  }

  /**
   * DOM 内容指纹保持不变达 holdMs → 认为渲染稳定（对付 React 分批渲染与 lazy chunk）。
   *
   * 早先只要求"连续两次相同"，实测会漏：页面先渲染出一帧稳定的中间态
   * （例如列表还在「读取中…」），指纹稳定了但数据还没到，截图就拍到半成品，
   * 刷新前后自然对不上。改成要求同一指纹持续 holdMs，中间任何变化都重置计时。
   */
  async waitDomStable(timeoutMs, intervalMs = 150, holdMs = 900) {
    const start = Date.now()
    let prev = null
    let stableSince = 0
    while (Date.now() - start < timeoutMs) {
      const probe = await this.probe()
      const fp = probe.rootChildren + '|' + probe.textLength + '|' + probe.bodyLength
      if (fp !== prev) {
        prev = fp
        stableSince = Date.now()
      } else if (probe.textLength > 0 && Date.now() - stableSince >= holdMs) {
        return true
      }
      await sleep(intervalMs)
    }
    return false
  }

  async evaluate(expression) {
    const res = await this.cdp.send(
      'Runtime.evaluate',
      { expression, returnByValue: true, awaitPromise: true },
      this.sessionId,
    )
    if (res.exceptionDetails) {
      const d = res.exceptionDetails
      throw new CdpError((d.exception && d.exception.description) || d.text || '页面脚本执行失败')
    }
    return res.result ? res.result.value : undefined
  }

  /** 页面状态探针：标题、#root 子元素数、可见文字长度、当前 URL。 */
  probe() {
    return this.evaluate(`(() => {
      const root = document.getElementById('root');
      const rootText = root ? (root.innerText || '') : '';
      const bodyText = document.body ? (document.body.innerText || '') : '';
      return {
        title: document.title || '',
        readyState: document.readyState,
        rootChildren: root ? root.childElementCount : -1,
        textLength: rootText.trim().length,
        bodyLength: bodyText.trim().length,
        href: location.href
      };
    })()`)
  }

  async screenshot() {
    const res = await this.cdp.send(
      'Page.captureScreenshot',
      { format: 'png', fromSurface: true, captureBeyondViewport: false },
      this.sessionId,
    )
    return Buffer.from(res.data, 'base64')
  }

  async close() {
    try {
      await this.cdp.send('Target.closeTarget', { targetId: this.targetId })
    } catch {
      /* 浏览器可能已退出 */
    }
  }
}
/* ------------------------------------------------------------------ *
 * 浏览器进程
 * ------------------------------------------------------------------ */

function findEdge() {
  for (const candidate of EDGE_CANDIDATES) {
    try {
      if (fs.existsSync(candidate)) return candidate
    } catch {
      /* 忽略 */
    }
  }
  return null
}

async function probeCdp(port, timeoutMs = 1500) {
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), timeoutMs)
  try {
    const res = await fetch('http://127.0.0.1:' + port + '/json/version', { signal: controller.signal })
    if (!res.ok) return null
    const body = await res.json()
    if (!body.webSocketDebuggerUrl) return null
    return body
  } catch {
    return null
  } finally {
    clearTimeout(timer)
  }
}

async function waitForCdp(port, timeoutMs) {
  const start = Date.now()
  while (Date.now() - start < timeoutMs) {
    const info = await probeCdp(port)
    if (info) return info
    await sleep(200)
  }
  return null
}

function launchBrowser(executable, port, profileDir, headed) {
  const args = [
    '--remote-debugging-port=' + port,
    '--user-data-dir=' + profileDir,
    '--no-first-run',
    '--no-default-browser-check',
    '--disable-extensions',
    '--disable-background-networking',
    '--disable-sync',
    '--disable-features=Translate,MediaRouter,OptimizationHints',
    '--mute-audio',
    '--hide-scrollbars',
    '--window-size=1280,900',
    'about:blank',
  ]
  if (!headed) args.unshift('--headless=new')
  const child = spawn(executable, args, { stdio: 'ignore', detached: false })
  child.on('error', () => {
    /* 由 waitForCdp 超时统一报错 */
  })
  return child
}

function killTree(pid) {
  if (!pid) return
  if (process.platform === 'win32') {
    spawnSync('taskkill', ['/PID', String(pid), '/T', '/F'], { stdio: 'ignore' })
    return
  }
  try {
    process.kill(pid, 'SIGTERM')
  } catch {
    /* 已退出 */
  }
}

/* ------------------------------------------------------------------ *
 * 工具函数
 * ------------------------------------------------------------------ */

/**
 * 归一化路由。
 *
 * Git Bash（MSYS2）在把参数交给原生程序时会把看起来像路径的 `/x` 改写成
 * `D:/.../Git/x`（本机 MSYS 根是 D:/downloud/Git）。于是 --routes /,/map
 * 到了 Node 里变成 D:/downloud/Git/,D:/downloud/Git/map。
 * 这里先试 cygpath 反解（幂等：本来就是 /map 的原样返回），失败再按 MSYS 根前缀剥离。
 * 两条路都不成立时原样返回，不猜。
 */
function normalizeRoute(route) {
  const raw = String(route).trim();
  if (!raw) return raw;
  const looksConverted = /^[A-Za-z]:[\\/]/.test(raw);
  if (!looksConverted) return raw;

  // 首选：cygpath -u（Git Bash 自带，幂等）
  try {
    const res = spawnSync('cygpath', ['-u', raw], { encoding: 'utf8' });
    if (res.status === 0) {
      const out = (res.stdout || '').trim();
      if (out.startsWith('/')) return out;
    }
  } catch {
    /* 没有 cygpath，走下面的兜底 */
  }

  // 兜底：按 MSYS 根剥离。EXEPATH 形如 D:\\downloud\\Git\\bin，上两级就是 MSYS 根。
  const exePath = process.env.EXEPATH;
  if (exePath) {
    const root = path.win32.dirname(path.win32.dirname(exePath)).replace(/\\/g, '/');
    if (root && raw.toLowerCase().startsWith(root.toLowerCase())) {
      const rest = raw.slice(root.length);
      return rest.startsWith('/') ? rest : '/' + rest;
    }
  }
  return raw;
}

function routeSlug(route) {
  const cleaned = route.replace(/^\/+/, '').replace(/\/+$/, '')
  if (!cleaned) return 'index'
  return cleaned.replace(/[^a-zA-Z0-9_-]+/g, '_')
}

function routeUrl(base, route) {
  const trimmed = base.replace(/\/+$/, '')
  const r = route.startsWith('/') ? route : '/' + route
  if (trimmed.includes('#')) return trimmed + r
  return trimmed + '/#' + r
}

function sha256(buf) {
  return createHash('sha256').update(buf).digest('hex')
}

const WIDE_RE = /[\u1100-\u115F\u2E80-\uA4CF\uAC00-\uD7A3\uF900-\uFAFF\uFE30-\uFE6F\uFF00-\uFF60\uFFE0-\uFFE6]/

function displayWidth(text) {
  let w = 0
  for (const ch of String(text)) w += WIDE_RE.test(ch) ? 2 : 1
  return w
}

function pad(text, width) {
  const s = String(text)
  const w = displayWidth(s)
  return w >= width ? s : s + ' '.repeat(width - w)
}

function writeFileSafe(filePath, buf) {
  fs.mkdirSync(path.dirname(filePath), { recursive: true })
  fs.writeFileSync(filePath, buf)
}

function slash(p) {
  return p.replace(/\\/g, '/')
}
/* ------------------------------------------------------------------ *
 * 单路由与刷新一致性
 * ------------------------------------------------------------------ */

async function runOneRoute(page, opts, route, vp) {
  const url = routeUrl(opts.base, route)
  const slug = routeSlug(route)
  const shotPath = path.join(opts.out, vp.name, slug + '.png')

  page.resetCollectors()
  await page.setViewport(vp)
  await page.navigate(url, opts.timeoutMs)
  // 视口变化会触发重排，再等一次稳定
  await page.waitDomStable(opts.timeoutMs)

  const probe = await page.probe()
  const png = await page.screenshot()
  writeFileSafe(shotPath, png)

  const whiteScreen = probe.rootChildren === 0 || probe.textLength === 0
  return {
    route,
    viewport: vp.name,
    url,
    title: probe.title,
    href: probe.href,
    rootChildren: probe.rootChildren,
    textLength: probe.textLength,
    whiteScreen,
    screenshot: slash(shotPath),
    sha256: sha256(png),
    bytes: png.length,
    consoleErrors: page.consoleErrors.map((e) => ({ kind: e.kind, text: e.text, url: e.url })),
    networkFailures: page.networkFailures.slice(),
  }
}

/**
 * 等画布画完再截图。
 *
 * 地图是 Canvas 绘制的，首帧在 requestAnimationFrame 里，DOM 稳定不代表画布已经画好。
 * 之前出现过一次「首次截图比刷新后小 5KB」，就是拍到了画布首帧之前的状态，
 * 属于抓帧时机问题，不是渲染不确定。这里连续抓两帧，直到两帧字节相同再返回。
 * 若 3 秒内始终不稳定，返回最后一帧，让比对自然失败，不掩盖真问题。
 */
async function settleCanvas(page, timeoutMs = 3000) {
  const deadline = Date.now() + timeoutMs
  let prev = null
  while (Date.now() < deadline) {
    const shot = await page.screenshot()
    if (prev && shot.length === prev.length && shot.equals(prev)) return shot
    prev = shot
    await new Promise((r) => setTimeout(r, 120))
  }
  return prev
}

async function checkMapRefresh(page, opts, vp) {
  const url = routeUrl(opts.base, MAP_ROUTE)
  const slug = routeSlug(MAP_ROUTE)
  const firstPath = path.join(opts.out, vp.name, slug + '__refresh-before.png')
  const secondPath = path.join(opts.out, vp.name, slug + '__refresh-after.png')

  page.resetCollectors()
  await page.setViewport(vp)
  // 生长动画会让中途帧与终态不同，这项比对照例必须在 reduce 下做
  await page.setReducedMotion(true)
  await page.navigate(url, opts.timeoutMs)
  await page.waitDomStable(opts.timeoutMs)
  const before = await settleCanvas(page)
  writeFileSafe(firstPath, before)
  const beforeProbe = await page.probe()

  await page.reload(opts.timeoutMs)
  await page.waitDomStable(opts.timeoutMs)
  const after = await settleCanvas(page)
  writeFileSafe(secondPath, after)
  const afterProbe = await page.probe()
  await page.setReducedMotion(false)

  const beforeSha = sha256(before)
  const afterSha = sha256(after)
  return {
    route: MAP_ROUTE,
    viewport: vp.name,
    url,
    beforePath: slash(firstPath),
    afterPath: slash(secondPath),
    beforeSha,
    afterSha,
    identical: beforeSha === afterSha,
    beforeTitle: beforeProbe.title,
    afterTitle: afterProbe.title,
    beforeTextLength: beforeProbe.textLength,
    afterTextLength: afterProbe.textLength,
    beforeBytes: before.length,
    afterBytes: after.length,
    consoleErrors: page.consoleErrors.map((e) => ({ kind: e.kind, text: e.text, url: e.url })),
  }
}

function printTable(rows) {
  const headers = ['路由', '视口', '页面标题', 'console 错误', '截图']
  const widths = headers.map((h) => displayWidth(h) + 2)
  const body = rows.map((r) => [
    r.route,
    r.viewport,
    r.title || '(空)',
    String(r.consoleErrors.length),
    r.screenshot,
  ])
  for (const cells of body) {
    cells.forEach((c, i) => {
      widths[i] = Math.max(widths[i], Math.min(displayWidth(c), 70))
    })
  }
  const line = (cells) => cells.map((c, i) => pad(c, widths[i])).join('  ')
  console.log(line(headers))
  console.log(widths.map((w) => '-'.repeat(w)).join('  '))
  for (const cells of body) console.log(line(cells))
}
/* ------------------------------------------------------------------ *
 * 主流程
 * ------------------------------------------------------------------ */

async function main() {
  let opts
  try {
    opts = parseArgs(process.argv.slice(2))
  } catch (err) {
    console.error('参数错误：' + err.message + '\n\n' + USAGE)
    return 2
  }
  if (opts.help) {
    console.log(USAGE)
    return 0
  }

  const outDir = path.resolve(opts.out)
  fs.mkdirSync(outDir, { recursive: true })

  const startedAt = new Date()
  console.log('='.repeat(78))
  console.log('UI 验收 | base=' + opts.base + ' | 路由=' + opts.routes.join(','))
  console.log('输出目录：' + slash(outDir))
  console.log('='.repeat(78))

  /* --- 浏览器 --- */
  let browserInfo = await probeCdp(opts.cdpPort)
  let spawned = null
  const reused = Boolean(browserInfo)

  if (!browserInfo) {
    const executable = findEdge()
    if (!executable) {
      console.error(
        '找不到 Microsoft Edge。请确认已安装，或设置环境变量 EDGE_PATH 指向 msedge 可执行文件。\n' +
          '已尝试：\n' +
          EDGE_CANDIDATES.map((c) => '  - ' + c).join('\n'),
      )
      return 1
    }
    const profileDir = path.join(outDir, '.browser-profile')
    fs.mkdirSync(profileDir, { recursive: true })
    console.log('启动浏览器：' + executable)
    console.log('  CDP 端口 ' + opts.cdpPort + ' | profile ' + slash(profileDir) + ' | ' + (opts.headed ? 'headed' : 'headless'))
    spawned = launchBrowser(executable, opts.cdpPort, profileDir, opts.headed)
    browserInfo = await waitForCdp(opts.cdpPort, 20000)
    if (!browserInfo) {
      console.error('浏览器已启动但 CDP 端口无响应（20s 超时）。')
      killTree(spawned ? spawned.pid : null)
      return 1
    }
  } else {
    console.log('复用已在运行的浏览器：CDP ' + opts.cdpPort + ' | ' + (browserInfo.Browser || 'unknown'))
  }

  const results = []
  const refreshChecks = []
  let fatal = null
  let cdp = null

  try {
    cdp = await Cdp.connect(browserInfo.webSocketDebuggerUrl, opts.timeoutMs)
    const created = await cdp.send('Target.createTarget', { url: 'about:blank' })
    const attached = await cdp.send('Target.attachToTarget', { targetId: created.targetId, flatten: true })
    const page = new PageSession(cdp, attached.sessionId, created.targetId)
    await page.init()
    console.log('')

    for (const route of opts.routes) {
      for (const vp of VIEWPORTS) {
        process.stdout.write('跑 ' + route + ' @ ' + vp.name + ' ... ')
        const row = await runOneRoute(page, opts, route, vp)
        results.push(row)
        const flags = []
        if (row.whiteScreen) flags.push('白屏')
        if (row.consoleErrors.length) flags.push(row.consoleErrors.length + ' 个 console error')
        console.log(flags.length ? '失败（' + flags.join('，') + '）' : 'ok')
      }
    }

    // /map 刷新一致性：只在路由清单包含 /map 时跑
    if (opts.routes.includes(MAP_ROUTE)) {
      for (const vp of VIEWPORTS) {
        process.stdout.write('跑 /map 刷新一致性 @ ' + vp.name + ' ... ')
        const check = await checkMapRefresh(page, opts, vp)
        refreshChecks.push(check)
        console.log(check.identical ? '一致' : '不一致')
      }
    }

    await page.close()
  } catch (err) {
    fatal = err
    console.error('\n执行中断：' + (err && err.message ? err.message : String(err)))
  } finally {
    if (cdp) cdp.close()
    if (spawned && !opts.keepOpen) killTree(spawned.pid)
  }

  /* --- 报告 --- */
  console.log('')
  console.log('='.repeat(78))
  console.log('路由结果')
  console.log('='.repeat(78))
  printTable(results)

  if (results.some((r) => r.consoleErrors.length)) {
    console.log('')
    console.log('console 错误明细')
    console.log('-'.repeat(78))
    for (const r of results) {
      if (!r.consoleErrors.length) continue
      console.log('[' + r.route + ' @ ' + r.viewport + ']')
      for (const e of r.consoleErrors) {
        console.log('  - (' + e.kind + ') ' + e.text)
        if (e.url) console.log('    @ ' + e.url)
      }
    }
  }

  if (results.some((r) => r.networkFailures.length)) {
    console.log('')
    console.log('网络请求失败（不计入退出码，供排查）')
    console.log('-'.repeat(78))
    for (const r of results) {
      for (const f of r.networkFailures) {
        console.log('  - [' + r.route + ' @ ' + r.viewport + '] ' + f.errorText + (f.blockedReason ? ' (' + f.blockedReason + ')' : ''))
      }
    }
  }

  if (refreshChecks.length) {
    console.log('')
    console.log('='.repeat(78))
    console.log('/map 刷新前后截图一致性')
    console.log('='.repeat(78))
    for (const c of refreshChecks) {
      console.log('视口 ' + c.viewport)
      console.log('  刷新前 ' + c.beforeSha + '  ' + c.beforePath)
      console.log('  刷新后 ' + c.afterSha + '  ' + c.afterPath)
      console.log('  结论   ' + (c.identical ? '一致' : '不一致'))
      if (!c.identical) {
        console.log('  文字长度 ' + c.beforeTextLength + ' -> ' + c.afterTextLength + ' | 字节 ' + c.beforeBytes + ' -> ' + c.afterBytes)
      }
    }
  }

  const whiteScreens = results.filter((r) => r.whiteScreen)
  const errorRoutes = results.filter((r) => r.consoleErrors.length)

  console.log('')
  console.log('='.repeat(78))
  console.log('汇总')
  console.log('='.repeat(78))
  console.log('路由 × 视口：' + results.length + ' 个组合')
  console.log('白屏：' + whiteScreens.length)
  console.log('含 console error：' + errorRoutes.length)
  if (refreshChecks.length) {
    console.log('/map 刷新一致：' + refreshChecks.filter((c) => c.identical).length + '/' + refreshChecks.length)
  }
  if (fatal) console.log('致命错误：' + (fatal.message || fatal))

  const report = {
    base: opts.base,
    routes: opts.routes,
    viewports: VIEWPORTS.map((v) => v.width + 'x' + v.height),
    startedAt: startedAt.toISOString(),
    finishedAt: new Date().toISOString(),
    reusedBrowser: reused,
    results,
    refreshChecks,
    fatal: fatal ? String(fatal.message || fatal) : null,
    verdict: {
      whiteScreens: whiteScreens.map((r) => r.route + '@' + r.viewport),
      consoleErrorRoutes: errorRoutes.map((r) => r.route + '@' + r.viewport),
      mapRefreshIdentical: refreshChecks.length ? refreshChecks.every((c) => c.identical) : null,
    },
  }
  const reportPath = path.join(outDir, 'report.json')
  fs.writeFileSync(reportPath, JSON.stringify(report, null, 2), 'utf8')
  console.log('报告：' + slash(reportPath))

  const failed = Boolean(fatal) || whiteScreens.length > 0 || errorRoutes.length > 0
  console.log('')
  console.log(failed ? '结论：不通过（退出码 1）' : '结论：通过（退出码 0）')
  return failed ? 1 : 0
}

main()
  .then((code) => {
    process.exitCode = code
  })
  .catch((err) => {
    console.error('未捕获错误：' + (err && err.stack ? err.stack : String(err)))
    process.exitCode = 1
  })