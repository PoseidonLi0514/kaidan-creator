import { TitleBar } from '@react95/core'

/**
 * 标题栏右侧的三个控制按钮。
 *
 * 不用 TitleBar.Close / Minimize / Maximize：它们渲染的是包内固定颜色的 SVG，
 * 在暗色标题栏上会变成黑块。这里用 TitleBar.Option + 文字字形，
 * 样式在 retro.css 的 .kc-ctl 里压成 18×18 的凹凸方块。
 *
 * 这三个按钮是窗口外观的一部分，本批不接任何行为（没有最小化 / 最大化 / 关闭可做），
 * 所以只给 aria-label，不挂 onClick。
 */
export default function TitleBarControls() {
  return (
    <TitleBar.OptionsBox className="kc-titlebar-options">
      <TitleBar.Option type="button" className="kc-ctl" aria-label="最小化">
        _
      </TitleBar.Option>
      <TitleBar.Option type="button" className="kc-ctl" aria-label="最大化">
        □
      </TitleBar.Option>
      <TitleBar.Option type="button" className="kc-ctl" aria-label="关闭">
        ×
      </TitleBar.Option>
    </TitleBar.OptionsBox>
  )
}
