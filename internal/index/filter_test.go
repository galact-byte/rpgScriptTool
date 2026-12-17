package index

import (
	"rpgScriptTool/internal/model"
	"testing"
)

func TestFilterReferencesSameCall(t *testing.T) {
	s := New(nil)
	s.ReplaceFileCalls("a", "1", []model.VariableCall{{Variable: "A", SourceType: "js", Kind: model.CallScriptSet}, {Variable: "A", SourceType: "js", Kind: model.CallScriptAdd}, {Variable: "B", SourceType: "js", Kind: model.CallScriptSet}, {Variable: "B", SourceType: "map", Kind: model.CallScriptAdd}})
	got := s.FilterReferences([]string{"script_add"}, "js")
	if len(got) != 1 || got[0] != "A" {
		t.Fatal(got)
	}
	if len(s.FilterReferences(nil, "js")) != 2 || len(s.FilterReferences([]string{"script_set", "script_add"}, "")) != 2 {
		t.Fatal("来源或操作筛选错误")
	}
}
