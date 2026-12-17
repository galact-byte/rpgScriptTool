package index

import (
	"fmt"
	"rpgScriptTool/internal/model"
	"testing"
)

func TestRelationPage(t *testing.T) {
	s := New(nil)
	s.SetProjectRoot("project")
	query := func(group, variable string, page int) model.RelationPage {
		t.Helper()
		r, e := s.RelationPage("project", group, variable, page)
		if e != nil {
			t.Fatal(e)
		}
		return r
	}
	if r := query("", "", 0); r.Total != 0 || len(r.Calls) > 0 {
		t.Fatal(r)
	}
	var calls []model.VariableCall
	for i := 1; i <= 900; i++ {
		c := model.VariableCall{Variable: fmt.Sprint(i), SourceType: "map", MapID: 2, EventID: i, FilePath: "a", LineNo: 1}
		calls = append(calls, c)
		c.LineNo = 2
		calls = append(calls, c)
		c.Variable = "共用"
		calls = append(calls, c)
	}
	s.ReplaceFileCalls("a", "1", calls)
	s.ReplaceFileCalls("b", "2", []model.VariableCall{{Variable: "共用", SourceType: "common", EventID: 3, FilePath: "b"}, {Variable: "共用", SourceType: "js", FilePath: "c.js"}})
	root := query("", "", 0)
	if root.Total != 1802 || len(root.Groups) != 3 || len(root.Calls) != 0 {
		t.Fatalf("overview %d %d", root.Total, len(root.Groups))
	}
	seen := map[string]bool{}
	for _, g := range root.Groups {
		n := 0
		for page := 0; ; page++ {
			r := query(g.Key, "", page)
			nodes := map[string]bool{}
			for _, c := range r.Calls {
				k := fmt.Sprint(c.Variable, "/", c.FilePath, "/", c.EventID)
				if seen[k] || c.Variable != "共用" && c.LineNo != 1 {
					t.Fatal(k)
				}
				seen[k] = true
				nodes[c.Variable] = true
				nodes[fmt.Sprint("event", c.EventID)] = true
			}
			if len(r.Calls) > 400 || len(nodes) > 420 || len(r.Calls) == 0 {
				t.Fatal("page bounds")
			}
			n += len(r.Calls)
			if page+1 == r.Pages {
				break
			}
		}
		if n != g.Count {
			t.Fatal(n, g.Count)
		}
	}
	if len(seen) != len(s.Relations()) {
		t.Fatal(len(seen))
	}
	r := query("", "共用", 2)
	if r.Total != 902 || len(r.Calls) != 102 || r.Pages != 3 {
		t.Fatal(r.Total, r.Pages, len(r.Calls))
	}
	if _, err := s.RelationPage("other", "", "", 0); err == nil {
		t.Fatal("project mismatch")
	}
	if _, err := s.RelationPage("project", "", "共用", 3); err == nil {
		t.Fatal("invalid page")
	}
	s.RemoveFile("a")
	r = query("", "", 0)
	if len(r.Calls) != 2 || len(r.Groups) != 0 {
		t.Fatal("small graph")
	}
	s.ResetAll()
	if query("", "", 0).Total != 0 {
		t.Fatal("stale cache")
	}
}
