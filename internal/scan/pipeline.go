package scan

import (
	"fmt"
	"os"
	"path/filepath"
	"runtime"
	"strings"
	"sync"
	"sync/atomic"
	"time"

	"rpgScriptTool/internal/hash"
	"rpgScriptTool/internal/index"
	"rpgScriptTool/internal/model"
	"rpgScriptTool/internal/parse"
	"rpgScriptTool/internal/project"
)

// ProgressFunc 进度回调。
type ProgressFunc func(ev model.ScanProgressEvent)

// DoneFunc 完成回调。
type DoneFunc func(ev model.ScanDoneEvent)

// Engine 扫描引擎。
type Engine struct {
	store *index.Store

	mu          sync.Mutex
	scanning    atomic.Bool
	status      model.ScanStatus
	projectRoot string
}

// New 创建引擎。
func New(store *index.Store) *Engine {
	return &Engine{store: store}
}

// Status 当前状态快照。
func (e *Engine) Status() model.ScanStatus {
	e.mu.Lock()
	defer e.mu.Unlock()
	st := e.status
	st.Scanning = e.scanning.Load()
	return st
}

// IsScanning 是否扫描中。
func (e *Engine) IsScanning() bool {
	return e.scanning.Load()
}

// SetProjectRoot 设置当前允许写入索引的项目根目录。
func (e *Engine) SetProjectRoot(root string) {
	e.mu.Lock()
	defer e.mu.Unlock()
	e.projectRoot = filepath.Clean(root)
}

func (e *Engine) isCurrentProject(info *project.Info) bool {
	e.mu.Lock()
	defer e.mu.Unlock()
	return info != nil && e.projectRoot != "" && filepath.Clean(info.Root) == e.projectRoot
}

// FullScan 全量扫描项目。
func (e *Engine) FullScan(info *project.Info, jsExclude []string, onProgress ProgressFunc, onDone DoneFunc) error {
	if !e.isCurrentProject(info) {
		return fmt.Errorf("项目已切换，无法启动扫描")
	}
	if !e.scanning.CompareAndSwap(false, true) {
		return fmt.Errorf("扫描正在进行中")
	}
	start := time.Now()
	e.setStatus(func(s *model.ScanStatus) {
		s.Scanning = true
		s.Scanned = 0
		s.Total = 0
		s.CurrentFile = ""
		s.LastError = ""
	})

	go func() {
		defer e.scanning.Store(false)
		err := e.run(info, jsExclude, true, nil, onProgress)
		dur := time.Since(start).Milliseconds()
		now := time.Now().Format("2006-01-02 15:04:05")
		e.store.SetLastScan(now)
		vars, calls := e.store.Stats()
		e.setStatus(func(s *model.ScanStatus) {
			s.Scanning = false
			s.LastScanAt = now
			s.DurationMs = dur
			if err != nil {
				s.LastError = err.Error()
			}
		})
		if onDone != nil {
			msg := ""
			if err != nil {
				msg = err.Error()
			}
			onDone(model.ScanDoneEvent{
				VariableCount: vars,
				FileCount:     e.store.FileCount(),
				CallCount:     calls,
				DurationMs:    dur,
				Error:         msg,
			})
		}
	}()
	return nil
}

// IncrementalScan 仅扫描给定文件列表（绝对路径）。
func (e *Engine) IncrementalScan(info *project.Info, jsExclude []string, files []string, onProgress ProgressFunc, onDone DoneFunc) error {
	if !e.isCurrentProject(info) {
		return fmt.Errorf("项目已切换，无法启动扫描")
	}
	files = filterIncrementalFiles(info, jsExclude, files)
	if len(files) == 0 {
		return nil
	}
	if !e.scanning.CompareAndSwap(false, true) {
		// 扫描中则忽略本轮增量，避免堆积
		return nil
	}
	start := time.Now()
	e.setStatus(func(s *model.ScanStatus) {
		s.Scanning = true
		s.Scanned = 0
		s.Total = len(files)
		s.CurrentFile = ""
		s.LastError = ""
	})
	go func() {
		defer e.scanning.Store(false)
		err := e.run(info, jsExclude, false, files, onProgress)
		dur := time.Since(start).Milliseconds()
		now := time.Now().Format("2006-01-02 15:04:05")
		e.store.SetLastScan(now)
		vars, calls := e.store.Stats()
		e.setStatus(func(s *model.ScanStatus) {
			s.Scanning = false
			s.LastScanAt = now
			s.DurationMs = dur
			if err != nil {
				s.LastError = err.Error()
			}
		})
		if onDone != nil {
			msg := ""
			if err != nil {
				msg = err.Error()
			}
			onDone(model.ScanDoneEvent{
				VariableCount: vars,
				FileCount:     e.store.FileCount(),
				CallCount:     calls,
				DurationMs:    dur,
				Error:         msg,
			})
		}
	}()
	return nil
}

func (e *Engine) run(info *project.Info, jsExclude []string, full bool, only []string, onProgress ProgressFunc) error {
	if !e.isCurrentProject(info) {
		return fmt.Errorf("项目已切换，扫描已取消")
	}
	// 地图名
	mapNames, err := parse.LoadMapInfos(info.MapInfos)
	if err != nil {
		return fmt.Errorf("读取 MapInfos: %w", err)
	}
	e.store.SetMapNames(mapNames)

	var tasks []string
	if full {
		e.store.ResetAll()
		e.store.LoadHashesFromDB(info.Root)
		tasks, err = collectFiles(info, jsExclude)
		if err != nil {
			return err
		}
	} else {
		tasks = filterIncrementalFiles(info, jsExclude, only)
	}

	// 过滤：哈希未变跳过
	type job struct {
		path string
		md5  string
	}
	var jobs []job
	for _, p := range tasks {
		// 删除文件：从索引移除
		if st, err := os.Stat(p); err != nil || st.IsDir() {
			e.store.RemoveFile(p)
			continue
		}
		sum, err := hash.FileMD5(p)
		if err != nil {
			continue
		}
		// 全量：哈希缓存已被 ResetAll 清空，始终解析。
		// 增量：仅重解析哈希发生变化的脏文件。
		if full {
			jobs = append(jobs, job{path: p, md5: sum})
			continue
		}
		if old, ok := e.store.GetHash(p); !ok || old != sum {
			jobs = append(jobs, job{path: p, md5: sum})
		}
	}

	total := len(jobs)
	e.setStatus(func(s *model.ScanStatus) {
		s.Total = total
		s.Scanned = 0
	})

	if total == 0 {
		// 仍然更新文件计数
		if full {
			all, _ := collectFiles(info, jsExclude)
			e.store.SetFileCount(len(all))
		}
		if onProgress != nil {
			onProgress(model.ScanProgressEvent{Scanned: 0, Total: 0})
		}
		return nil
	}

	workers := runtime.NumCPU()
	if workers < 2 {
		workers = 2
	}
	if workers > total {
		workers = total
	}

	taskCh := make(chan job, total)
	resCh := make(chan model.FileScanResult, total)

	var wg sync.WaitGroup
	for i := 0; i < workers; i++ {
		wg.Add(1)
		go func() {
			defer wg.Done()
			for j := range taskCh {
				calls, err := parseFile(info, j.path, mapNames)
				resCh <- model.FileScanResult{
					FilePath: j.path,
					MD5:      j.md5,
					Calls:    calls,
					Err:      err,
				}
			}
		}()
	}

	for _, j := range jobs {
		taskCh <- j
	}
	close(taskCh)

	go func() {
		wg.Wait()
		close(resCh)
	}()

	scanned := 0
	var firstErr error
	for res := range resCh {
		scanned++
		if res.Err != nil && firstErr == nil {
			firstErr = res.Err
		}
		if res.Err == nil {
			e.store.ReplaceFileCalls(res.FilePath, res.MD5, res.Calls)
			e.store.PersistHash(info.Root, res.FilePath, res.MD5)
		}
		rel := project.Rel(info.Root, res.FilePath)
		e.setStatus(func(s *model.ScanStatus) {
			s.Scanned = scanned
			s.Total = total
			s.CurrentFile = rel
		})
		if onProgress != nil {
			onProgress(model.ScanProgressEvent{
				Scanned:     scanned,
				Total:       total,
				CurrentFile: rel,
			})
		}
	}

	all, _ := collectFiles(info, jsExclude)
	e.store.SetFileCount(len(all))
	return firstErr
}

func parseFile(info *project.Info, absPath string, mapNames map[int]string) ([]model.VariableCall, error) {
	rel := project.Rel(info.Root, absPath)
	base := filepath.Base(absPath)
	lower := strings.ToLower(absPath)

	// CommonEvents
	if strings.EqualFold(base, "CommonEvents.json") {
		return parse.ParseCommonEvents(absPath, rel)
	}
	// Map files
	if project.IsMapFile(base) {
		id, err := parse.ParseMapIDFromFilename(base)
		if err != nil {
			return nil, err
		}
		name := mapNames[id]
		if name == "" {
			name = fmt.Sprintf("Map%03d", id)
		}
		return parse.ParseMapFile(absPath, rel, id, name)
	}
	// JS
	if strings.HasSuffix(lower, ".js") {
		return parse.ParseJSFile(absPath, rel)
	}
	return nil, nil
}

func collectFiles(info *project.Info, jsExclude []string) ([]string, error) {
	var out []string

	// data: CommonEvents + MapXXX
	dataEntries, err := os.ReadDir(info.DataDir)
	if err != nil {
		return nil, err
	}
	for _, ent := range dataEntries {
		if ent.IsDir() {
			continue
		}
		name := ent.Name()
		if strings.EqualFold(name, "CommonEvents.json") || project.IsMapFile(name) {
			out = append(out, filepath.Join(info.DataDir, name))
		}
	}

	// js walk
	excludes := normalizeExcludes(jsExclude)
	err = filepath.WalkDir(info.JSDir, func(path string, d os.DirEntry, err error) error {
		if err != nil {
			return nil
		}
		rel, _ := filepath.Rel(info.Root, path)
		relSlash := filepath.ToSlash(rel)
		if d.IsDir() {
			// 跳过排除目录
			for _, ex := range excludes {
				if relSlash == ex || strings.HasPrefix(relSlash+"/", ex+"/") {
					return filepath.SkipDir
				}
			}
			return nil
		}
		if !strings.HasSuffix(strings.ToLower(d.Name()), ".js") {
			return nil
		}
		for _, ex := range excludes {
			if relSlash == ex || strings.HasPrefix(relSlash, ex+"/") {
				return nil
			}
		}
		out = append(out, path)
		return nil
	})
	if err != nil {
		return out, err
	}
	return out, nil
}

func filterIncrementalFiles(info *project.Info, jsExclude []string, files []string) []string {
	excludes := normalizeExcludes(jsExclude)
	out := make([]string, 0, len(files))
	for _, path := range files {
		rel, err := filepath.Rel(info.Root, path)
		if err != nil || rel == ".." || strings.HasPrefix(rel, ".."+string(filepath.Separator)) {
			continue
		}
		relSlash := filepath.ToSlash(rel)
		if strings.HasSuffix(strings.ToLower(relSlash), ".js") {
			excluded := false
			for _, ex := range excludes {
				if relSlash == ex || strings.HasPrefix(relSlash, ex+"/") {
					excluded = true
					break
				}
			}
			if excluded {
				continue
			}
		}
		out = append(out, path)
	}
	return out
}

func normalizeExcludes(list []string) []string {
	var out []string
	for _, e := range list {
		e = filepath.ToSlash(strings.TrimSpace(e))
		e = strings.TrimPrefix(e, "./")
		e = strings.TrimSuffix(e, "/")
		if e != "" {
			out = append(out, e)
		}
	}
	if len(out) == 0 {
		out = []string{"js/libs"}
	}
	return out
}

func (e *Engine) setStatus(fn func(*model.ScanStatus)) {
	e.mu.Lock()
	defer e.mu.Unlock()
	fn(&e.status)
}
