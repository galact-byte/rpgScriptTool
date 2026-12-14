package config

import (
	"encoding/json"
	"os"
	"path/filepath"
	"sync"
	"testing"
)

func TestConcurrentUpdatesPersistAllFields(t *testing.T) {
	path := filepath.Join(t.TempDir(), "nested", "config.json")
	m := New(path)
	var wg sync.WaitGroup
	wg.Add(2)
	go func() {
		defer wg.Done()
		if err := m.SetProjectPath("D:/game"); err != nil {
			t.Error(err)
		}
	}()
	go func() {
		defer wg.Done()
		if err := m.SetJSExclude([]string{"js/vendor"}); err != nil {
			t.Error(err)
		}
	}()
	wg.Wait()

	data, err := os.ReadFile(path)
	if err != nil {
		t.Fatal(err)
	}
	var persisted map[string]interface{}
	if err := json.Unmarshal(data, &persisted); err != nil {
		t.Fatalf("配置文件必须始终是完整 JSON: %v", err)
	}
	cfg := m.Get()
	if cfg.ProjectPath != "D:/game" {
		t.Fatalf("projectPath=%q", cfg.ProjectPath)
	}
	if len(cfg.JSExclude) != 1 || cfg.JSExclude[0] != "js/vendor" {
		t.Fatalf("jsExclude=%v", cfg.JSExclude)
	}
}
