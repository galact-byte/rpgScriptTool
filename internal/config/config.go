package config

import (
	"encoding/json"
	"os"
	"path/filepath"
	"sync"

	"rpgScriptTool/internal/model"
)

// Manager 负责 config.json 的读写。
type Manager struct {
	mu   sync.RWMutex
	path string
	cfg  model.Config
}

// New 创建配置管理器。path 为空时使用可执行文件旁 config.json。
func New(path string) *Manager {
	if path == "" {
		path = defaultPath()
	}
	m := &Manager{
		path: path,
		cfg:  model.DefaultConfig(),
	}
	_ = m.Load()
	return m
}

// Path 返回配置文件路径。
func (m *Manager) Path() string {
	m.mu.RLock()
	defer m.mu.RUnlock()
	return m.path
}

// Get 返回配置副本。
func (m *Manager) Get() model.Config {
	m.mu.RLock()
	defer m.mu.RUnlock()
	cfg := m.cfg
	if cfg.JSExclude == nil {
		cfg.JSExclude = []string{}
	}
	// 拷贝切片，避免外部修改
	ex := make([]string, len(cfg.JSExclude))
	copy(ex, cfg.JSExclude)
	cfg.JSExclude = ex
	return cfg
}

// Load 从磁盘加载。
func (m *Manager) Load() error {
	m.mu.Lock()
	defer m.mu.Unlock()
	data, err := os.ReadFile(m.path)
	if err != nil {
		if os.IsNotExist(err) {
			m.cfg = model.DefaultConfig()
			return nil
		}
		return err
	}
	var cfg model.Config
	if err := json.Unmarshal(data, &cfg); err != nil {
		return err
	}
	if cfg.JSExclude == nil {
		cfg.JSExclude = []string{"js/libs"}
	}
	if cfg.ClipboardFormat == "" {
		cfg.ClipboardFormat = "mz"
	}
	if cfg.InjectMode == "" {
		cfg.InjectMode = "auto"
	}
	m.cfg = cfg
	return nil
}

// Save 写入磁盘。持有写锁直到原子替换完成，避免并发 Save/Update 以旧快照覆盖新配置。
func (m *Manager) Save() error {
	m.mu.Lock()
	defer m.mu.Unlock()
	return saveConfig(m.path, m.cfg)
}

// Update 以回调方式修改并保存。
func (m *Manager) Update(fn func(*model.Config)) error {
	m.mu.Lock()
	defer m.mu.Unlock()
	fn(&m.cfg)
	return saveConfig(m.path, m.cfg)
}

func defaultPath() string {
	exe, err := os.Executable()
	if err != nil {
		return "config.json"
	}
	return filepath.Join(filepath.Dir(exe), "config.json")
}

func saveConfig(path string, cfg model.Config) error {
	if dir := filepath.Dir(path); dir != "" && dir != "." {
		if err := os.MkdirAll(dir, 0o755); err != nil {
			return err
		}
	}
	data, err := json.MarshalIndent(cfg, "", "  ")
	if err != nil {
		return err
	}
	dir := filepath.Dir(path)
	tmp, err := os.CreateTemp(dir, filepath.Base(path)+".tmp-*")
	if err != nil {
		return err
	}
	tmpPath := tmp.Name()
	defer os.Remove(tmpPath)
	if err := tmp.Chmod(0o644); err != nil {
		_ = tmp.Close()
		return err
	}
	if _, err := tmp.Write(data); err != nil {
		_ = tmp.Close()
		return err
	}
	if err := tmp.Close(); err != nil {
		return err
	}
	return atomicReplace(tmpPath, path)
}

// SetProjectPath 设置项目路径。
func (m *Manager) SetProjectPath(p string) error {
	return m.Update(func(c *model.Config) {
		c.ProjectPath = p
	})
}

// SetJSExclude 设置 JS 排除路径。
func (m *Manager) SetJSExclude(paths []string) error {
	return m.Update(func(c *model.Config) {
		c.JSExclude = append([]string{}, paths...)
	})
}

// SetClipboardFormat 设置剪贴板格式。
func (m *Manager) SetClipboardFormat(fmt string) error {
	return m.Update(func(c *model.Config) {
		c.ClipboardFormat = fmt
	})
}

// SetInjectMode 设置注入模式 auto|perfect|fallback。
func (m *Manager) SetInjectMode(mode string) error {
	return m.Update(func(c *model.Config) {
		c.InjectMode = mode
	})
}

// SetLastScanAt 记录最近扫描时间。
func (m *Manager) SetLastScanAt(t string) error {
	return m.Update(func(c *model.Config) {
		c.LastScanAt = t
	})
}
