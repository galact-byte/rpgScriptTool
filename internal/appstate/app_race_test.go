package appstate

import (
	"os"
	"path/filepath"
	"sync"
	"testing"
	"time"

	"rpgScriptTool/internal/config"
	"rpgScriptTool/internal/index"
	"rpgScriptTool/internal/project"
	"rpgScriptTool/internal/scan"
	"rpgScriptTool/internal/storedb"
	"rpgScriptTool/internal/watch"
)

// newTestApp 构造一个不依赖 Wails、DB 落在临时目录的 App，用于并发/隔离测试。
// 复刻 New() 的装配，仅把默认 %AppData% 的 DB 换成临时路径，避免污染真实数据库。
func newTestApp(t *testing.T) *App {
	t.Helper()
	cfg := config.New(filepath.Join(t.TempDir(), "config.json"))
	db, err := storedb.Open(filepath.Join(t.TempDir(), "data.db"))
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() { _ = db.Close() })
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

// makeProject 生成一个最小可校验的 RPG Maker 工程目录。
func makeProject(t *testing.T) *project.Info {
	t.Helper()
	root := t.TempDir()
	for _, dir := range []string{"data", "js"} {
		if err := os.MkdirAll(filepath.Join(root, dir), 0o755); err != nil {
			t.Fatal(err)
		}
	}
	if err := os.WriteFile(filepath.Join(root, "data", "MapInfos.json"), []byte("[]"), 0o644); err != nil {
		t.Fatal(err)
	}
	if err := os.WriteFile(filepath.Join(root, "data", "CommonEvents.json"), []byte("[]"), 0o644); err != nil {
		t.Fatal(err)
	}
	info, err := project.Validate(root)
	if err != nil {
		t.Fatal(err)
	}
	return info
}

// waitScanIdle 轮询等待扫描落定，避免异步扫描 goroutine 拖到断言/清理之后。
func waitScanIdle(a *App) {
	deadline := time.Now().Add(3 * time.Second)
	for time.Now().Before(deadline) {
		if !a.Scanner.IsScanning() {
			return
		}
		time.Sleep(5 * time.Millisecond)
	}
}

// TestConcurrentProjectSwitchIsolation 在 -race 下压项目切换 vs 扫描 vs 监听的并发编排：
//   - scanMu + IsScanning 必须让切换与扫描互斥，OpenProject 要么成功要么明确报错，绝不静默污染；
//   - App.Project 与 Store 的 projectRoot 在落定后必须一致（不出现张冠李戴的跨项目串用）。
// 该测试的首要目的是让 race detector 检查共享字段的数据竞争。
func TestConcurrentProjectSwitchIsolation(t *testing.T) {
	a := newTestApp(t)
	p1 := makeProject(t)
	p2 := makeProject(t)
	defer func() {
		waitScanIdle(a)
		a.StopWatch()
	}()

	// 先确保至少成功打开过一次，作为一致性基线。
	if err := a.OpenProject(p1); err != nil {
		t.Fatalf("初次 OpenProject 失败: %v", err)
	}

	var wg sync.WaitGroup
	const rounds = 200

	// 两个 writer 争抢切换到不同项目；扫描进行中时 OpenProject 只应返回错误，不应崩溃或串数据。
	for _, p := range []*project.Info{p1, p2} {
		wg.Add(1)
		go func(target *project.Info) {
			defer wg.Done()
			for i := 0; i < rounds; i++ {
				if err := a.OpenProject(target); err != nil {
					// “扫描正在进行中”是合法拒绝，不是失败。
					continue
				}
			}
		}(p)
	}

	// 并发触发全量扫描（多数会因已在扫描而被拒绝）。
	wg.Add(1)
	go func() {
		defer wg.Done()
		for i := 0; i < rounds; i++ {
			_ = a.StartFullScan()
		}
	}()

	// 并发读取共享状态，制造读写竞争让 race detector 检查。
	wg.Add(1)
	go func() {
		defer wg.Done()
		for i := 0; i < rounds*2; i++ {
			_ = a.GetProject()
			_ = a.IsWatching()
			_ = a.Store.ProjectRoot()
		}
	}()

	// 并发停/启监听。
	wg.Add(1)
	go func() {
		defer wg.Done()
		for i := 0; i < rounds; i++ {
			a.StopWatch()
			_ = a.StartWatch()
		}
	}()

	wg.Wait()
	waitScanIdle(a)

	// 落定后一致性：当前项目必须是 p1/p2 之一，且 Store 的 projectRoot 与之匹配。
	cur := a.GetProject()
	if cur == nil {
		t.Fatal("落定后 App.Project 不应为空")
	}
	got := filepath.Clean(cur.Root)
	if got != filepath.Clean(p1.Root) && got != filepath.Clean(p2.Root) {
		t.Fatalf("当前项目既不是 p1 也不是 p2: %s", got)
	}
	if storeRoot := filepath.Clean(a.Store.ProjectRoot()); storeRoot != got {
		t.Fatalf("App.Project(%s) 与 Store.projectRoot(%s) 不一致，存在跨项目串用", got, storeRoot)
	}
}
