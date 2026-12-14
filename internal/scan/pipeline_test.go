package scan_test

import (
	"path/filepath"
	"runtime"
	"testing"
	"time"

	"rpgScriptTool/internal/index"
	"rpgScriptTool/internal/model"
	"rpgScriptTool/internal/project"
	"rpgScriptTool/internal/scan"
)

func fixtureRoot(t *testing.T) string {
	t.Helper()
	_, file, _, ok := runtime.Caller(0)
	if !ok {
		t.Fatal("caller")
	}
	return filepath.Clean(filepath.Join(filepath.Dir(file), "..", "..", "testdata", "sample_project"))
}

func TestScanRejectsStaleProject(t *testing.T) {
	info, err := project.Validate(fixtureRoot(t))
	if err != nil {
		t.Fatal(err)
	}
	eng := scan.New(index.New(nil))
	eng.SetProjectRoot(filepath.Join(t.TempDir(), "other-project"))
	if err := eng.FullScan(info, nil, nil, nil); err == nil {
		t.Fatal("stale project scan must be rejected")
	}
}

func TestIncrementalScanSkipsExcludedJavaScript(t *testing.T) {
	root := fixtureRoot(t)
	info, err := project.Validate(root)
	if err != nil {
		t.Fatal(err)
	}
	store := index.New(nil)
	eng := scan.New(store)
	eng.SetProjectRoot(info.Root)
	if err := eng.IncrementalScan(info, []string{"js/libs"}, []string{filepath.Join(info.JSDir, "libs", "vendor.js")}, nil, nil); err != nil {
		t.Fatal(err)
	}
	if eng.IsScanning() {
		t.Fatal("排除路径不应启动增量扫描")
	}
	if got := len(store.GetTraces("libs_should_exclude")); got != 0 {
		t.Fatalf("excluded JS must not be incrementally scanned, got %d traces", got)
	}
}

func TestFullScanFixture(t *testing.T) {
	root := fixtureRoot(t)
	info, err := project.Validate(root)
	if err != nil {
		t.Fatal(err)
	}
	store := index.New(nil)
	eng := scan.New(store)
	eng.SetProjectRoot(info.Root)
	done := make(chan model.ScanDoneEvent, 1)
	if err := eng.FullScan(info, []string{"js/libs"}, nil, func(ev model.ScanDoneEvent) {
		done <- ev
	}); err != nil {
		t.Fatal(err)
	}
	select {
	case ev := <-done:
		if ev.Error != "" {
			t.Fatal(ev.Error)
		}
		if ev.VariableCount < 4 {
			t.Fatalf("expected >=4 vars, got %d (calls=%d files=%d)", ev.VariableCount, ev.CallCount, ev.FileCount)
		}
	case <-time.After(5 * time.Second):
		t.Fatal("timeout")
	}

	// libs excluded
	if len(store.GetTraces("libs_should_exclude")) != 0 {
		t.Fatal("libs should be excluded")
	}
	// comment ignored
	if len(store.GetTraces("should_ignore")) != 0 || len(store.GetTraces("block_ignore")) != 0 {
		t.Fatal("comment matches should be ignored")
	}
	// expected vars
	for _, name := range []string{"校长约谈", "校长室进入允许", "cmOK", "准备夜袭演讲会", "奇怪的演讲会", "大冒险出现"} {
		if len(store.GetTraces(name)) == 0 {
			t.Fatalf("missing var %s", name)
		}
	}
	// map name resolved
	traces := store.GetTraces("校长约谈")
	if traces[0].MapName != "主城" {
		t.Fatalf("map name = %q", traces[0].MapName)
	}
}
