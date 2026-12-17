package config

import (
	"os"
	"path/filepath"
	"reflect"
	"testing"
)

func TestLegacyWorkspaceUpgrade(t *testing.T) {
	for _, format := range []string{"mv", ""} {
		t.Run("format_"+format, func(t *testing.T) {
			path := filepath.Join(t.TempDir(), "config.json")
			old := `{"projectPath":"D:/游戏/样例","jsExclude":["js/自定义"],"clipboardFormat":"` + format + `"}`
			if err := os.WriteFile(path, []byte(old), 0600); err != nil {
				t.Fatal(err)
			}
			m := New(path)
			cfg := m.Get()
			want := format
			if want == "" {
				want = "mz"
			}
			if cfg.ProjectPath != "D:/游戏/样例" || cfg.ClipboardFormat != want || cfg.InjectMode != "auto" || !reflect.DeepEqual(cfg.JSExclude, []string{"js/自定义"}) {
				t.Fatal(cfg)
			}
			if err := m.Save(); err != nil {
				t.Fatal(err)
			}
			if !reflect.DeepEqual(cfg, New(path).Get()) {
				t.Fatal("配置重开后与升级结果不同")
			}
		})
	}
}
