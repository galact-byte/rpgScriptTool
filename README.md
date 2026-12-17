<p align="center">
  <img src="docs/images/logo.svg" width="112" height="112" alt="RPG Script Tool">
</p>

<h1 align="center">RPG Script Tool</h1>

<p align="center">在 RPG Maker 工程里查找 <code>$hypmod</code> 变量的每一次读写，定位事件页，编辑事件指令。</p>

<p align="center">
  <a href="https://github.com/galact-byte/rpgScriptTool/releases/latest"><strong>下载 Windows x64 版</strong></a> ·
  <a href="#快速上手">快速上手</a> ·
  <a href="#源码构建">源码构建</a> ·
  <a href="https://github.com/galact-byte/rpgScriptTool/issues">反馈问题</a>
</p>

![星笺工作区：样例工程中主城村民 A 的事件指令与脚本原文](docs/images/workspace.png)

下文介绍仓库中的星笺工作区。使用已发布的旧版时，入口名称可能不同。

## 快速上手

1. 在 [Releases](https://github.com/galact-byte/rpgScriptTool/releases/latest) 下载 `RPGScriptTool-windows-x64.zip`，解压到可写目录，运行 `RPGScriptTool.exe`。程序使用 Microsoft Edge WebView2 运行时。
2. 点击 **添加工程**，选择包含 `data/MapInfos.json` 和 `js/` 的工程根目录。想先试用，可以选择压缩包里的 `sample_project`。点左上角工程名可切换工程。
3. 在 **事件编辑** 中选择 **主城 → 村民A**，选中第一行查看脚本原文。这里的「设为 2」是指令内容，不是游戏存档中的当前值。
4. 打开 **变量索引**，搜索 **校长约谈**，展开查看引用。点击地图引用可直接回到相应指令。

## 从变量找到事件

| 想做什么 | 在哪里操作 |
| --- | --- |
| 找出谁改了变量 | 在 **变量索引** 筛选写入、判断或读取；在 **关系图谱** 查看共同引用来源。大工程可搜索地图、公共事件、脚本文件或变量，展开局部图；点击变量查看跨来源关系，使用左右箭头翻页。 |
| 调整地图事件 | 按 `Ctrl+P` 搜索事件名、对白或选项。双击指令修改参数，点 **应用到草稿**，核对后再点 **保存到工程**。 |
| 把脚本带回 RPG Maker | 展开变量，点 **生成指令与管理**，复制纯文本脚本或事件命令块。命令块格式应与目标编辑器一致。 |
| 跟进外部修改 | 保持文件监听开启，保存工程后查看更新结果。可在 **工程概览 → 设置** 中排除不需要扫描的 JS 目录，默认排除 `js/libs`。 |

已应用的修改会在停顿后自动暂存到本机。离开前请确认显示「已暂存」；尚未应用的参数不在暂存范围内。暂存不修改工程，也不能代替备份。

> [!IMPORTANT]
> 本工具面向使用 `$hypmod` 和 TE 语法的工程，不会把所有 RPG Maker 原生变量都列为自定义变量。**重命名变量**和**保存到工程**会改写源文件。首次操作请使用工程副本，并保留写入前快照。

## 源码构建

<details>
<summary>Windows · Go 1.25+、Node.js 22.12+、npm</summary>

在仓库根目录运行：

```powershell
npm --prefix frontend ci
npm --prefix frontend run build
go build -tags production -trimpath -ldflags="-s -w -H windowsgui" -o RPGScriptTool.exe .
```

前端使用 React、TypeScript 和 Vite，构建结果由 Go 嵌入可执行文件。仓库已包含 Wails 3 绑定，普通构建无需安装 Wails CLI。

修改 Go 服务接口后，使用与 `go.mod` 匹配的 Wails 3 CLI 重新生成绑定，再执行上面的构建命令：

```powershell
wails3 generate bindings -ts -d frontend/bindings ./...
```

运行后端测试：

```powershell
go test ./internal/...
```

</details>
