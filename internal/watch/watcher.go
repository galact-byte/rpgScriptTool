package watch

import (
	"os"
	"path/filepath"
	"strings"
	"sync"
	"time"

	"github.com/fsnotify/fsnotify"

	"rpgScriptTool/internal/project"
)

// ChangeHandler 文件变更批处理回调（项目根目录、绝对路径列表）。
type ChangeHandler func(projectRoot string, paths []string)

// Watcher 目录监听（防抖）。每次 Start 创建独立会话，旧 loop 只持有自己的
// fsnotify watcher 与停止信号，避免快速 Stop/Start 后读取新会话的共享字段。
type Watcher struct {
	mu        sync.Mutex
	lifecycle sync.Mutex
	handler   ChangeHandler
	debounce  time.Duration
	session   *watchSession
}

type watchSession struct {
	root    string
	w       *fsnotify.Watcher
	stopCh  chan struct{}
	doneCh  chan struct{}
	pending map[string]struct{}
	timer   *time.Timer
	stopped bool
}

// New 创建监听器。
func New(handler ChangeHandler) *Watcher {
	return &Watcher{
		handler:  handler,
		debounce: 350 * time.Millisecond,
	}
}

// Start 开始监听 data/ 与 js/。
func (v *Watcher) Start(info *project.Info) error {
	v.lifecycle.Lock()
	defer v.lifecycle.Unlock()
	v.stopCurrent()

	w, err := fsnotify.NewWatcher()
	if err != nil {
		return err
	}
	if err := addRecursive(w, info.DataDir); err != nil {
		_ = w.Close()
		return err
	}
	if err := addRecursive(w, info.JSDir); err != nil {
		_ = w.Close()
		return err
	}

	s := &watchSession{
		root:    filepath.Clean(info.Root),
		w:       w,
		stopCh:  make(chan struct{}),
		doneCh:  make(chan struct{}),
		pending: make(map[string]struct{}),
	}
	v.mu.Lock()
	v.session = s
	v.mu.Unlock()
	go v.loop(s)
	return nil
}

// Stop 停止监听并等待当前 loop 退出，保证后续 Start 不会复用旧 loop。
func (v *Watcher) Stop() {
	v.lifecycle.Lock()
	defer v.lifecycle.Unlock()
	v.stopCurrent()
}

func (v *Watcher) stopCurrent() {
	v.mu.Lock()
	s := v.session
	if s == nil || s.stopped {
		v.mu.Unlock()
		return
	}
	s.stopped = true
	if s.timer != nil {
		s.timer.Stop()
		s.timer = nil
	}
	close(s.stopCh)
	v.mu.Unlock()

	_ = s.w.Close()
	<-s.doneCh

	v.mu.Lock()
	if v.session == s {
		v.session = nil
	}
	v.mu.Unlock()
}

// Running 是否运行中。
func (v *Watcher) Running() bool {
	v.mu.Lock()
	defer v.mu.Unlock()
	return v.session != nil && !v.session.stopped
}

func (v *Watcher) loop(s *watchSession) {
	defer close(s.doneCh)
	for {
		select {
		case <-s.stopCh:
			return
		case _, ok := <-s.w.Errors:
			if !ok {
				return
			}
		case ev, ok := <-s.w.Events:
			if !ok {
				return
			}
			v.handleEvent(s, ev)
		}
	}
}

func (v *Watcher) handleEvent(s *watchSession, ev fsnotify.Event) {
	if ev.Has(fsnotify.Create) {
		if st, err := os.Stat(ev.Name); err == nil && st.IsDir() {
			_ = s.w.Add(ev.Name)
		}
	}
	if !ev.Has(fsnotify.Write) && !ev.Has(fsnotify.Create) && !ev.Has(fsnotify.Remove) && !ev.Has(fsnotify.Rename) {
		return
	}
	if !isInteresting(ev.Name) {
		return
	}

	v.mu.Lock()
	defer v.mu.Unlock()
	if v.session != s || s.stopped {
		return
	}
	s.pending[ev.Name] = struct{}{}
	if s.timer != nil {
		s.timer.Stop()
	}
	s.timer = time.AfterFunc(v.debounce, func() { v.flush(s) })
}

func (v *Watcher) flush(s *watchSession) {
	v.mu.Lock()
	if v.session != s || s.stopped {
		v.mu.Unlock()
		return
	}
	paths := make([]string, 0, len(s.pending))
	for p := range s.pending {
		paths = append(paths, p)
	}
	s.pending = make(map[string]struct{})
	handler := v.handler
	v.mu.Unlock()
	if handler != nil && len(paths) > 0 {
		handler(s.root, paths)
	}
}

func isInteresting(path string) bool {
	base := filepath.Base(path)
	lower := strings.ToLower(base)
	if lower == "commonevents.json" || project.IsMapFile(base) {
		return true
	}
	if strings.HasSuffix(lower, ".js") {
		return true
	}
	if strings.EqualFold(base, "MapInfos.json") {
		return true
	}
	return false
}

func addRecursive(w *fsnotify.Watcher, root string) error {
	return filepath.WalkDir(root, func(path string, d os.DirEntry, err error) error {
		if err != nil {
			return nil
		}
		if d.IsDir() {
			return w.Add(path)
		}
		return nil
	})
}
