package appstate

import (
	"fmt"
	"path/filepath"
	"sync"

	"github.com/wailsapp/wails/v3/pkg/application"

	"rpgScriptTool/internal/config"
	"rpgScriptTool/internal/index"
	"rpgScriptTool/internal/model"
	"rpgScriptTool/internal/project"
	"rpgScriptTool/internal/scan"
	"rpgScriptTool/internal/storedb"
	"rpgScriptTool/internal/watch"
)

// App 全局应用状态，供各 Service 共享。
type App struct {
	mu      sync.RWMutex
	scanMu  sync.Mutex
	Config  *config.Manager
	Store   *index.Store
	DB      *storedb.DB
	Scanner *scan.Engine
	Watcher *watch.Watcher
	Project *project.Info
	Wails   *application.App
}

// New 创建应用状态。
func New(cfg *config.Manager) *App {
	db, err := storedb.Open("")
	if err != nil {
		// DB 失败不阻断启动，退化为纯内存
		db = nil
	}
	store := index.New(db)
	a := &App{
		Config:  cfg,
		Store:   store,
		DB:      db,
		Scanner: scan.New(store),
	}
	a.Watcher = watch.New(a.onFilesChanged)
	return a
}

// SetWails 绑定 wails app 用于发事件。
func (a *App) SetWails(app *application.App) {
	a.mu.Lock()
	defer a.mu.Unlock()
	a.Wails = app
}

// WailsApp 返回 Wails 应用实例。
func (a *App) WailsApp() *application.App {
	a.mu.RLock()
	defer a.mu.RUnlock()
	return a.Wails
}

// GetProject 当前项目。
func (a *App) GetProject() *project.Info {
	a.mu.RLock()
	defer a.mu.RUnlock()
	return a.Project
}

// SetProject 设置当前项目。调用方必须先确保没有进行中的扫描。
func (a *App) SetProject(info *project.Info) {
	a.mu.Lock()
	a.Project = info
	a.mu.Unlock()

	root := ""
	if info != nil {
		root = info.Root
	}
	a.Store.SetProjectRoot(root)
	a.Scanner.SetProjectRoot(root)
}

// OpenProject 切换项目并启动首次扫描和监听。扫描期间拒绝切换，避免旧扫描污染新索引。
func (a *App) OpenProject(info *project.Info) error {
	if info == nil {
		return errNoProject
	}
	a.scanMu.Lock()
	defer a.scanMu.Unlock()
	if a.Scanner.IsScanning() {
		return fmt.Errorf("扫描正在进行中，请等待完成后再切换项目")
	}
	// 旧版元数据没有 project_root，只能安全归属到其原先记录的项目。
	// 新选项目与旧配置不一致时宁可保留旧表，也绝不把数据串到新项目。
	if a.DB != nil && filepath.Clean(a.Config.Get().ProjectPath) == filepath.Clean(info.Root) {
		if err := a.DB.MigrateLegacyVariableMeta(info.Root); err != nil {
			return fmt.Errorf("迁移旧变量元数据失败: %w", err)
		}
	}
	a.StopWatch()
	a.SetProject(info)
	if err := a.Config.SetProjectPath(info.Root); err != nil {
		return err
	}
	if err := a.startFullScan(info); err != nil {
		return err
	}
	if err := a.Watcher.Start(info); err != nil {
		return err
	}
	return nil
}

// Emit 向前端发事件。
func (a *App) Emit(name string, data interface{}) {
	a.mu.RLock()
	app := a.Wails
	a.mu.RUnlock()
	if app != nil {
		app.Event.Emit(name, data)
	}
}

// IsWatching 是否监听中。
func (a *App) IsWatching() bool {
	return a.Watcher != nil && a.Watcher.Running()
}

// StartFullScan 启动全量扫描并推送事件。
func (a *App) StartFullScan() error {
	a.scanMu.Lock()
	defer a.scanMu.Unlock()
	info := a.GetProject()
	if info == nil {
		return errNoProject
	}
	return a.startFullScan(info)
}

func (a *App) startFullScan(info *project.Info) error {
	cfg := a.Config.Get()
	return a.Scanner.FullScan(info, cfg.JSExclude, a.onProgressFor(info), a.onDoneFor(info))
}

// StartWatch 启动文件监听。
func (a *App) StartWatch() error {
	a.scanMu.Lock()
	defer a.scanMu.Unlock()
	info := a.GetProject()
	if info == nil {
		return errNoProject
	}
	if err := a.Watcher.Start(info); err != nil {
		return err
	}
	return nil
}

// StopWatch 停止监听。
func (a *App) StopWatch() {
	if a.Watcher != nil {
		a.Watcher.Stop()
	}
}

// StartIncrementalScan 启动当前项目的增量扫描，并把完成回调绑定到本次项目。
func (a *App) StartIncrementalScan(info *project.Info, paths []string, afterDone func(model.ScanDoneEvent)) error {
	a.scanMu.Lock()
	defer a.scanMu.Unlock()
	current := a.GetProject()
	if info == nil || current == nil || filepath.Clean(info.Root) != filepath.Clean(current.Root) {
		return fmt.Errorf("项目已切换，无法启动扫描")
	}
	cfg := a.Config.Get()
	done := a.onDoneFor(info)
	return a.Scanner.IncrementalScan(info, cfg.JSExclude, paths, a.onProgressFor(info), func(ev model.ScanDoneEvent) {
		done(ev)
		if afterDone != nil && a.isCurrentProject(filepath.Clean(info.Root)) {
			afterDone(ev)
		}
	})
}

func (a *App) onFilesChanged(projectRoot string, paths []string) {
	info := a.GetProject()
	if info == nil || filepath.Clean(info.Root) != filepath.Clean(projectRoot) {
		return
	}
	if err := a.StartIncrementalScan(info, paths, nil); err != nil {
		a.Emit("scan:done", model.ScanDoneEvent{Error: err.Error()})
	}
}

func (a *App) onProgressFor(info *project.Info) func(model.ScanProgressEvent) {
	root := filepath.Clean(info.Root)
	return func(ev model.ScanProgressEvent) {
		if a.isCurrentProject(root) {
			a.Emit("scan:progress", ev)
		}
	}
}

func (a *App) onDoneFor(info *project.Info) func(model.ScanDoneEvent) {
	root := filepath.Clean(info.Root)
	return func(ev model.ScanDoneEvent) {
		if !a.isCurrentProject(root) {
			return
		}
		_ = a.Config.SetLastScanAt(a.Store.LastScan())
		if a.DB != nil {
			_ = a.DB.SetLastScan(root, a.Store.LastScan())
		}
		a.Store.ApplyManualFromDB()
		a.Emit("scan:done", ev)
		a.Emit("index:updated", map[string]interface{}{
			"variableCount": ev.VariableCount,
			"fileCount":     ev.FileCount,
			"callCount":     ev.CallCount,
		})
	}
}

func (a *App) isCurrentProject(root string) bool {
	a.mu.RLock()
	defer a.mu.RUnlock()
	return a.Project != nil && filepath.Clean(a.Project.Root) == root
}

type simpleError string

func (e simpleError) Error() string { return string(e) }

const errNoProject = simpleError("尚未打开 RPG Maker 项目")
