# 剧情脚本编辑器的导航与反馈

## 当前版本证据

- 使用 v0.1.0 本机发布包的独立副本和 `testdata/sample_project` 副本启动，Windows UI Automation 读取到 6 个变量、9 处引用、3 个文件。调用变量按钮“大冒险出现”后读取到“3 处引用 / 地图事件0 / 公共事件0 / 脚本 JS3 / 该分类下暂无调用”。`frontend/src/components/VariableDialog.tsx:33-42` 每次重置到地图；`:196-203` 复制位置依赖双击。样例可直接作为回归输入。
- `docs/images/dashboard.png` 的 1584×959 图中，变量区约从 y=560 才开始；`需求.md` 的卡片看板原为明确设计，当前需求改为重新设计。`初稿.md` 的核心是找出变量控制的剧情、回到事件使用。`参考图/事件编辑器.png` 以事件页、条件、长指令列表为主；`当前UI图/编辑器.png` 展示旧版弹窗，不能充当最新构建证据。
- `frontend/src/App.tsx:12-38` 在两个视图间卸载切换；`frontend/src/pages/Dashboard.tsx:65` 的查询状态会随卸载丢失。`frontend/src/components/event/EventEditorDialog.tsx:547-550` 默认回第 1 页。`frontend/src/components/VariableDialog.tsx:85` 脚本事件把 get 换成 set；`internal/clipboard/builder.go:234-244` 实际支持 get，属前端参数不一致，未进行真实粘贴验证。

## 开源编辑器对照

Star 为调研时 GitHub 仓库页面的 stargazerCount 快照。核对了各项目官方说明及配图，未运行这些项目。

| 项目 | 观察 | 适配取舍 |
|---|---|---|
| [GB Studio](https://github.com/chrismaltby/gb-studio) 9,487 · [项目编辑器](https://www.gbstudio.dev/docs/project-editor/) | 导航树、主视图、随选中对象变化的侧栏；单击场景或角色即更新属性 | 变量、地图事件有稳定目录，点选即读，编辑指令时再给参数面板空间；不复制游戏画面或图标 |
| [VS Code](https://github.com/microsoft/vscode) 195,570 · [Peek](https://code.visualstudio.com/docs/editing/editingevolved#_peek) | 先在当前位置查看引用，再选择打开某处 | 直接看来源、表达式与位置；进入事件后保留返回点。保留原有双击复制位置习惯，另设明确的定位入口 |
| [Godot](https://github.com/godotengine/godot) 122,081 · [检查器](https://docs.godotengine.org/en/stable/tutorials/editor/inspector_dock.html) | 属性按照对象分组，可折叠，提供导航历史 | 分开事件页条件、触发方式与指令参数，不照搬引擎庞大菜单体系 |

## 场景与操作的关系

手记原型 1280×800 的截图中，左侧约 54% 的区域是与样例工程无关的插画，手记、图鉴和星图都把指令压在同一张右页里。同一条引用同时给出行内原文和页脚原文，地图引用还要切页才能看前后文。`初稿.md` 的双向查询需求和 `参考图/地图列表+事件.png`、`参考图/事件编辑器.png` 的事件页结构比书本隐喻更适合作为设计依据。

- [GDevelop](https://github.com/4ian/GDevelop)（29,993 星）[事件文档及示例图](https://github.com/GDevelopApp/GDevelop-documentation/blob/main/docs/gdevelop5/events/index.md)：条件和动作可直接阅读。样例中只有 MyQuest.js 第 5、6 行能确认条件与动作的从属关系；地图上的连续引用不能仅凭顺序推断因果。
- [Dialogic](https://github.com/dialogic-godot/dialogic)（6,224 星）：README 配图右侧的事件段用缩进、类型图标和行内参数表达结构。借鉴可读指令和就地改值，不照搬引擎控件。只核对了公开配图，未运行插件。
- GB Studio 和 GDevelop 2D 编辑器截图的视觉中心均是正在处理的游戏内容。当前样例没有可还原的地图图块，用自绘像素小景区分来源，不伪造地图、对话、事件坐标或人物美术。

[ComfyUI 官方入门](https://docs.comfy.org/get_started/first_generation) 和完整工作流示例图展示了输入端、输出端、曲线连接及节点内参数。评审收敛后的关系图仍坚持初版 `C-1280` 方向：变量直连来源，操作不单独成节点；样例 `MyQuest.js` 的三次读写在图中只占一条线，详情在右侧检查器保留各自行号。事件列表采用紧凑单行横条与点选就地展开编辑，不给每条指令套厚卡片或满屏前置条件门。仅核对官方文档与截图，未运行 ComfyUI。

评审原型快照保留在同任务目录的 `workspace-prototype.html`（离线单文件，不随产品分发）。旧版视觉基准使用仓库图片，未将桌面截屏作为证据。
