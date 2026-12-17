package index

import (
	"rpgScriptTool/internal/model"
	"testing"
)

func TestIncrementalRollbackDropsOnlyUnreferencedAutomaticVariables(t *testing.T) {
	s := New(nil)
	if err := s.UpsertManual("手工"); err != nil {
		t.Fatal(err)
	}
	s.ReplaceFileCalls("a", "1", []model.VariableCall{
		{Variable: "临时", FilePath: "a"}, {Variable: "手工", FilePath: "a"},
		{Variable: "共享", FilePath: "a"},
	})
	s.ReplaceFileCalls("b", "2", []model.VariableCall{{Variable: "共享", FilePath: "b"}})
	s.ReplaceFileCalls("a", "3", nil)
	if got := s.ListVariables(""); len(got) != 2 || got[0].Name != "共享" || got[0].CallCount != 1 || got[1].Name != "手工" || !got[1].Manual || got[1].CallCount != 0 {
		t.Fatalf("回滚后的变量列表错误: %+v", got)
	}
	s.RemoveFile("b")
	if got := s.ListVariables(""); len(got) != 1 || got[0].Name != "手工" {
		t.Fatalf("删除最后一个引用文件后: %+v", got)
	}
}

func TestRelationsOnlyContainObservedSources(t *testing.T) {
	s := New(nil)
	s.ReplaceFileCalls("Map001.json", "a", []model.VariableCall{
		{Variable: "a", SourceType: "map", MapID: 1, EventID: 1, LineNo: 1},
		{Variable: "a", SourceType: "map", MapID: 1, EventID: 1, LineNo: 2},
		{Variable: "b", SourceType: "map", MapID: 1, EventID: 1, LineNo: 3},
	})
	s.ReplaceFileCalls("test.js", "b", []model.VariableCall{{Variable: "a", SourceType: "js", FilePath: "test.js", LineNo: 2}})
	got := s.Relations()
	if len(got) != 3 {
		t.Fatalf("应为三条变量到来源的边: %+v", got)
	}
	for _, c := range got {
		if c.Variable == "a" && c.SourceType == "map" && c.LineNo != 1 {
			t.Error("未保留首处引用")
		}
	}
}
