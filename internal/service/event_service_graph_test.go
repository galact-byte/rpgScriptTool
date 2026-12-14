package service

import (
	"path/filepath"
	"testing"

	"rpgScriptTool/internal/appstate"
	"rpgScriptTool/internal/model"
	"rpgScriptTool/internal/project"
	"rpgScriptTool/internal/storedb"
)

func TestSaveAndLoadGraphPreservesGroupLinks(t *testing.T) {
	db, err := storedb.Open(filepath.Join(t.TempDir(), "data.db"))
	if err != nil {
		t.Fatalf("打开测试数据库失败: %v", err)
	}
	defer db.Close()

	service := NewEventService(&appstate.App{
		DB:      db,
		Project: &project.Info{Root: "test-project"},
	})
	want := model.GraphDocument{
		TabID: "main",
		Title: "画布1",
		Nodes: []model.GraphNode{{
			ID:        "m1_e1",
			MapID:     1,
			EventID:   1,
			MapName:   "测试地图",
			EventName: "测试事件",
			X:         120,
			Y:         80,
			ParentID:  "group_1",
		}},
		Edges: []model.GraphEdge{},
		Groups: []model.GraphGroup{{
			ID:       "group_1",
			Label:    "测试分组",
			X:        60,
			Y:        40,
			Width:    320,
			Height:   200,
			ChildIDs: []string{"m1_e1"},
		}},
	}

	if err := service.SaveGraph(want); err != nil {
		t.Fatalf("保存画布失败: %v", err)
	}
	got, err := service.LoadGraph(want.TabID)
	if err != nil {
		t.Fatalf("加载画布失败: %v", err)
	}
	if len(got.Nodes) != 1 || got.Nodes[0].ParentID != "group_1" {
		t.Fatalf("节点 parentId 未往返保存: %#v", got.Nodes)
	}
	if len(got.Groups) != 1 || len(got.Groups[0].ChildIDs) != 1 || got.Groups[0].ChildIDs[0] != "m1_e1" {
		t.Fatalf("分组 childIds 未往返保存: %#v", got.Groups)
	}
}
