package watch

import (
	"os"
	"path/filepath"
	"testing"
	"time"

	"rpgScriptTool/internal/project"
)

func testProject(t *testing.T) *project.Info {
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
	info, err := project.Validate(root)
	if err != nil {
		t.Fatal(err)
	}
	return info
}

func TestStopStartDoesNotLeakPreviousWatcherLoop(t *testing.T) {
	info := testProject(t)
	changes := make(chan []string, 2)
	w := New(func(_ string, paths []string) { changes <- paths })
	w.debounce = 10 * time.Millisecond
	for i := 0; i < 20; i++ {
		if err := w.Start(info); err != nil {
			t.Fatal(err)
		}
		w.Stop()
	}
	if err := w.Start(info); err != nil {
		t.Fatal(err)
	}
	defer w.Stop()

	path := filepath.Join(info.JSDir, "live.js")
	if err := os.WriteFile(path, []byte("// changed"), 0o644); err != nil {
		t.Fatal(err)
	}
	select {
	case got := <-changes:
		if len(got) == 0 {
			t.Fatal("empty change batch")
		}
	case <-time.After(2 * time.Second):
		t.Fatal("new watcher did not receive file change")
	}
}
