# 数据管理页 验收记录

只做一件事：`/data` 数据管理页（导出 / 导入 / 清空）+ 导航入口。
没有改任何已有页面、没有改后端、没有改存储结构 —— 数据读写全部走现有
`StoryRepository`，实现在新文件 `frontend/src/data/backup.ts`。

- 数据：后端模式（`VITE_DATA_MODE=backend`），库内 8 篇怪谈 / 3 条元素 / 7 条关系
- 截图：`docs/screenshots/stage-c-data.png`（1280×900）

## 导出

- 产物是自描述 JSON：`kind: "kaidan-creator-backup"`、`version: 1`、
  `exportedAt`（ISO 时间）、四组数据（stories / elements / relations / mapPositions）
  与 counts 摘要。
- 文件名 `kaidan-backup-YYYYMMDD-HHmmss.json`，浏览器直接下载。
- 实测导出 8 怪谈 / 3 元素 / 7 关系 / 8 坐标，界面显示「已下载 …（版本 1）」。
- 原文原样导出，不做任何改写。

## 导入：先校验，后执行

1. **整份校验**（`validateBackup`）：kind 与 version 不对直接拒；逐条检查
   id 唯一、标题/正文非空、tags 是字符串数组、枚举字段（来源类型 / 元素类型 /
   关系类型 / 状态 / 来源）取值合法、元素和关系的引用必须指向文件内的怪谈、
   禁止自关联、坐标必须是数字。任何一处不合法 → 整份不导入，列出问题清单
   （最多显示 20 条，其余计数）。
2. **版本校验**：`version !== 1` 时不导入，提示明确到
   「备份版本 99，本程序支持 1。版本不一致时不导入，避免旧字段被错误解读」。
3. **冲突处理**：本机已有同 id 记录时，由用户选
   - **跳过**（默认）：保留本机记录，文件里同 id 的那条不导入；
   - **覆盖**：删除本机同 id 记录，按文件内容重建。这一选择写在界面上：
     覆盖会重建记录、怪谈的 id 会变、指向它的元素 / 关系 / 坐标跟着重映射、
     重建的记录时间戳按导入时刻记。
4. **执行报告**：每类记录的新建 / 覆盖 / 跳过数量 + 恢复的坐标数。

实测记录：

| 场景 | 结果 |
| --- | --- |
| 手工构造的坏文件（kind 错、version=99） | 拒导，4 处问题，含版本不一致说明 |
| 后端线格式（snake_case）文件 | 拒导，75 处问题（备份格式是前端域格式 camelCase，不混用） |
| 覆盖导入 8/3/7 | 新建 0 / 覆盖 8；元素 3、关系 7 全部重建并重映射；报告附说明 |
| 同批 id 再跳过导入 | 新建 0 / 跳过 16；本机数据不动 |
| 清空后导入 8/3/7 | 新建 8，API 核对 8 篇怪谈标题齐全、3 元素、7 关系 |

## 清空

两步确认：点「清空…」→ 红框警告
「删除后无法从系统里找回；只有导出过的 JSON 备份能恢复内容」
→ 勾选「我知道这一步不可恢复」→「确认清空」才执行。
执行后逐个 `deleteStory`（元素与关系随级联删除）+ `clearMapPositions`。
清空后实测：库为空；再导入备份文件可完整恢复（见上表最后一行）。

## 设计取舍（如实说明）

repository 的 `createStory` 自己生成 id 与时间戳，所以「覆盖」用删除 + 重建实现，
story 的 id 会变；指向它的引用按导出文件重映射，数据内容不丢。
代价：重建的 story createdAt 是导入时刻；地图坐标按重映射后的 id 恢复。
这些限制写在 `backup.ts` 文件头与界面选项文案里，不藏在代码注释里。

## 构建

```
$ npm run build
✓ 69 modules transformed.
dist/index.html                       0.53 kB │ gzip:   0.35 kB
dist/assets/GraphPage-bSyOAvy0.css   15.99 kB │ gzip:   2.70 kB
dist/assets/index-B0o2Mv9n.css       30.18 kB │ gzip:   6.46 kB
dist/assets/GraphPage-Ik5jcFdG.js   257.97 kB │ gzip:  88.44 kB
dist/assets/index-DMcQM755.js       360.20 kB │ gzip: 111.28 kB
✓ built in 188ms
```

（`[MODULE_LEVEL_DIRECTIVE]` 来自依赖 react-compiler-runtime，无害。）
`npx tsc -b --force` 零错误；`npm run lint` 0 警告 0 错误（29 个文件）。

## 改动清单

| 文件 | 说明 |
| --- | --- |
| `frontend/src/data/backup.ts` | 新增：buildBackup / downloadBackup / validateBackup / applyBackup |
| `frontend/src/pages/DataPage.tsx` | 新增：数据管理页三个区块 |
| `frontend/src/App.tsx` | 加 `/data` 路由与导航「数据管理」 |
| `README.md` | 当前阶段勾选、目录树、验收记录链接 |
