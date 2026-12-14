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

![RPG Script Tool 扫描样例工程后的变量列表、引用次数与调用类型分布](docs/images/dashboard.png)

## 快速上手

1. 在 [Releases](https://github.com/galact-byte/rpgScriptTool/releases/latest) 下载 `RPGScriptTool-windows-x64.zip`，解压到可写目录，运行 `RPGScriptTool.exe`。程序使用 Microsoft Edge WebView2 运行时。
2. 点击 **打开项目**，选择包含 `data/MapInfos.json` 和 `js/` 的工程根目录。想先试用，可以直接选择压缩包里的 `sample_project`。
3. 扫描完成后，搜索 **大冒险出现**，点击变量卡片，打开 **调用溯源**。在样例中可以看到 `MyQuest.js` 对它的三次操作：赋值、读取和累加。

## 从变量找到事件

| 想做什么 | 在哪里操作 |
| --- | --- |
| 找出谁改了变量 | 在变量卡片中查看 `$hypmod.set`、`get`、`add`、条件分支和 `\TE{\hyp[...]}` 开关引用，双击记录复制位置。 |
| 调整地图事件 | 打开 **事件管理**，按地图选择事件，编辑事件页的条件、触发方式和指令。 |
| 把脚本带回 RPG Maker | 复制纯文本脚本，或在 Windows 上复制 MZ 事件命令块，再到事件编辑器中按 `Ctrl+V`。 |
| 跟进外部修改 | 保持文件监听开启，保存工程后查看更新结果。可在 **设置** 中排除不需要扫描的 JS 目录，默认排除 `js/libs`。 |

> [!IMPORTANT]
> 本工具面向使用 `$hypmod` 和 TE 语法的工程，不会把所有 RPG Maker 原生变量都列为自定义变量。**重命名变量**和**保存到工程**会改写源文件。首次操作请使用工程副本，并保留写入前快照。

## 源码构建

<details>
<summary>Windows · Go 1.25+、Node.js 22.12+、npm</summary>

在仓库根目录运行：

```powershell
npm --prefix frontend ci
npm --prefix frontend run build
go build -trimpath -ldflags="-s -w -H windowsgui" -o RPGScriptTool.exe .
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
