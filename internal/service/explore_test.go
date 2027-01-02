package service

import (
	"os"
	"path/filepath"
	"rpgScriptTool/internal/appstate"
	"rpgScriptTool/internal/project"
	"strings"
	"testing"
)

func BenchmarkExploreProject(b *testing.B) {
	root := os.Getenv("RPG_DIALOGUE_FIXTURE")
	if root == "" {
		b.Skip("未指定工程副本")
	}
	s := NewEventService(&appstate.App{Project: &project.Info{Root: root}})
	for b.Loop() {
		result, err := s.ExploreLinks(root)
		if err != nil {
			b.Fatal(err)
		}
		b.ReportMetric(float64(len(result)), "bytes/result")
		b.ReportMetric(float64(strings.Count(result, `"Map":`)), "links/result")
	}
}

func TestExploreReadOnly(t *testing.T) {
	root := t.TempDir()
	data := filepath.Join(root, "data")
	if err := os.Mkdir(data, 0700); err != nil {
		t.Fatal(err)
	}
	put := func(f, v string) {
		t.Helper()
		if err := os.WriteFile(filepath.Join(data, f+".json"), []byte(v), 0600); err != nil {
			t.Fatal(err)
		}
	}
	put("MapInfos", `[null,{"id":1,"name":"镇"},{"id":2,"name":"洞"}]`)
	put("Map001", `{"width":1,"height":1,"data":[0,0,0,0,0,0],"events":[null,{"id":1,"pages":[{"list":[{"code":117,"parameters":[1]},{"code":401,"parameters":["旅人寻找钥匙"]}]}]}]}`)
	put("CommonEvents", `[null,{"id":1,"name":"回环","list":[{"code":117,"parameters":[1]},{"code":126,"parameters":[3,0,0,1]}]}]`)
	s := NewEventService(&appstate.App{Project: &project.Info{Root: root}})
	if _, err := s.ExploreMap(root, 1); err != nil {
		t.Fatal(err)
	}
	if _, err := s.ExploreMap("other", 1); err == nil {
		t.Fatal("工程不匹配")
	}
	for _, n := range []string{"../Map001", "x:y", "a/b", `a\b`, ""} {
		if _, err := s.ExploreImage(root, "faces", n); err == nil {
			t.Fatal(n)
		}
	}
	result, err := s.ExploreLinks(root)
	if err != nil || !strings.Contains(result, "旅人寻找钥匙") || !strings.Contains(result, "回环") || !strings.Contains(result, "Map002") || !strings.Contains(result, `"code":126`) {
		t.Fatal(result, err)
	}
	put("Map001", `{"events":[null,{"id":1,"name":"村民A","pages":[]}]}`)
	if got, err := s.ExploreMap(root, 1); err != nil || !strings.Contains(got, "村民A") {
		t.Fatal("无尺寸时应保留事件列表", err)
	}
	put("Map001", `{"width":9999999,"height":1}`)
	if _, err := s.ExploreMap(root, 1); err == nil {
		t.Fatal("超限地图")
	}
}
