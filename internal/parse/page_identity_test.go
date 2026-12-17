package parse_test

import (
	"encoding/json"
	"os"
	"path/filepath"
	"testing"

	"rpgScriptTool/internal/model"
	"rpgScriptTool/internal/parse"
)

func TestPageSourceSurvivesDeleteCopyAndAppend(t *testing.T) {
	a, b := parse.DefaultPageRaw(), parse.DefaultPageRaw()
	a["moveSpeed"], b["moveSpeed"] = 1, 5
	b["image"] = map[string]any{"characterName": "B"}
	b["extension"] = "保留"
	b["conditions"].(map[string]any)["pluginFlag"] = true
	var d model.EventDetail
	if err := json.Unmarshal([]byte(`{"pages":[{"sourcePage":2},{"sourcePage":0},{"sourcePage":2}]}`), &d); err != nil {
		t.Fatal(err)
	}
	pages := parse.EventDetailToRaw(d, map[string]any{"pages": []any{a, b}})["pages"].([]any)
	for _, i := range []int{0, 2} {
		p := pages[i].(map[string]any)
		if p["moveSpeed"] != 5 || p["extension"] != "保留" || p["image"].(map[string]any)["characterName"] != "B" || p["conditions"].(map[string]any)["pluginFlag"] != true {
			t.Errorf("第 %d 页未保留原页属性", i+1)
		}
	}
	if pages[1].(map[string]any)["extension"] != nil {
		t.Error("新页继承了已删除页的属性")
	}
}

func TestFullMapSaveRejectsChangedFile(t *testing.T) {
	path := filepath.Join(t.TempDir(), "Map001.json")
	if err := os.WriteFile(path, []byte(`{"events":[]}`), 0600); err != nil {
		t.Fatal(err)
	}
	m, err := parse.LoadFullMap(path, 1)
	if err != nil {
		t.Fatal(err)
	}
	const external = `{"events":[null],"displayName":"外部修改"}`
	if err := os.WriteFile(path, []byte(external), 0600); err != nil {
		t.Fatal(err)
	}
	if err := m.Save(); err == nil {
		t.Error("没有拒绝过期写入")
	}
	if got, err := os.ReadFile(path); err != nil || string(got) != external {
		t.Fatal("外部改动被覆盖")
	}
}
