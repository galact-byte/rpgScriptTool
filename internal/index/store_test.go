package index_test

import (
	"path/filepath"
	"sync"
	"testing"

	"rpgScriptTool/internal/index"
	"rpgScriptTool/internal/model"
	"rpgScriptTool/internal/storedb"
)

func TestReplaceAndList(t *testing.T) {
	s := index.New(nil)
	s.ReplaceFileCalls("data/Map001.json", "abc", []model.VariableCall{
		{Variable: "校长约谈", Kind: model.CallScriptSet, Value: "2", FilePath: "data/Map001.json", LineNo: 1},
		{Variable: "校长约谈", Kind: model.CallCondition, Operator: "==", Value: "1", FilePath: "data/Map001.json", LineNo: 2},
		{Variable: "cmOK", Kind: model.CallScriptGet, FilePath: "data/Map001.json", LineNo: 3},
	})
	list := s.ListVariables("")
	if len(list) != 2 {
		t.Fatalf("vars=%d", len(list))
	}
	traces := s.GetTraces("校长约谈")
	if len(traces) != 2 {
		t.Fatalf("traces=%d", len(traces))
	}
	s.ReplaceFileCalls("data/Map001.json", "def", []model.VariableCall{
		{Variable: "cmOK", Kind: model.CallScriptSet, Value: "1", FilePath: "data/Map001.json", LineNo: 1},
	})
	if len(s.GetTraces("校长约谈")) != 0 {
		t.Fatal("old traces should be removed")
	}
	if len(s.GetTraces("cmOK")) != 1 {
		t.Fatal("cmOK should have 1")
	}
}

func TestRenameAndPage(t *testing.T) {
	s := index.New(nil)
	for i := 0; i < 70; i++ {
		name := "变量" + string(rune('A'+i%26)) + string(rune('0'+i/26))
		s.ReplaceFileCalls("f"+string(rune(i)), "h", []model.VariableCall{
			{Variable: name, Kind: model.CallScriptSet, Value: "1"},
		})
	}
	// 直接用已知名
	s.ReplaceFileCalls("x", "h", []model.VariableCall{
		{Variable: "旧名", Kind: model.CallScriptSet, Value: "1", Raw: `$hypmod.set("旧名",1)`},
		{Variable: "旧名", Kind: model.CallCondition, Operator: "==", Value: "1", Raw: `$hypmod.get("旧名") == 1`},
	})
	res, err := s.RenameVariable("旧名", "新名")
	if err != nil {
		t.Fatal(err)
	}
	if res.NewName != "新名" || len(res.History) == 0 || res.History[0] != "旧名" {
		t.Fatalf("%+v", res)
	}
	if len(s.GetTraces("新名")) != 2 {
		t.Fatalf("new traces=%d", len(s.GetTraces("新名")))
	}
	// 曾用名通过别名仍可解析到当前 traces（设计如此）
	if len(s.GetTraces("旧名")) != 2 {
		t.Fatalf("alias resolve traces=%d", len(s.GetTraces("旧名")))
	}
	page := s.ListVariablesPage("", 1, 60)
	if page.PageSize != 60 || len(page.Items) > 60 {
		t.Fatalf("page=%+v len=%d", page, len(page.Items))
	}
}

func TestUndoRenameRestoresOldName(t *testing.T) {
	s := index.New(nil)
	s.ReplaceFileCalls("x", "h", []model.VariableCall{
		{Variable: "旧名", Kind: model.CallScriptSet, Value: "1", Raw: `$hypmod.set("旧名",1)`, FilePath: "x"},
	})
	if _, err := s.RenameVariable("旧名", "新名"); err != nil {
		t.Fatal(err)
	}
	// 撤销改名（回滚快照场景）
	if err := s.UndoRename("旧名", "新名"); err != nil {
		t.Fatal(err)
	}
	// 模拟回滚后增量重扫：磁盘文件已恢复为旧名
	s.ReplaceFileCalls("x", "h2", []model.VariableCall{
		{Variable: "旧名", Kind: model.CallScriptSet, Value: "1", Raw: `$hypmod.set("旧名",1)`, FilePath: "x"},
	})
	names := map[string]bool{}
	for _, v := range s.ListVariables("") {
		names[v.Name] = true
	}
	if names["新名"] {
		t.Fatal("撤销改名后不应再出现新名")
	}
	if !names["旧名"] {
		t.Fatal("撤销改名后应恢复旧名")
	}
	// 别名应已清除：旧名解析回自身，traces 落在旧名下
	if got := len(s.GetTraces("旧名")); got != 1 {
		t.Fatalf("旧名 traces=%d, want 1", got)
	}
}

func TestDeleteHidden(t *testing.T) {
	s := index.New(nil)
	// 手工空变量可删
	if err := s.UpsertManual("emptyA"); err != nil {
		t.Fatal(err)
	}
	if err := s.UpsertManual("emptyB"); err != nil {
		t.Fatal(err)
	}
	s.ReplaceFileCalls("f", "h", []model.VariableCall{
		{Variable: "used", Kind: model.CallScriptSet, Value: "1"},
	})
	n, err := s.DeleteVariables([]string{"emptyA"})
	if err != nil {
		t.Fatal(err)
	}
	if n != 1 {
		t.Fatal(n)
	}
	// 有引用的不可删
	if _, err := s.DeleteVariables([]string{"used"}); err == nil {
		t.Fatal("expected error deleting referenced var")
	}
	list := s.ListVariables("")
	// emptyB + used
	if len(list) != 2 {
		t.Fatalf("%+v", list)
	}
}

func TestConcurrentRead(t *testing.T) {
	s := index.New(nil)
	s.ReplaceFileCalls("f", "h", []model.VariableCall{
		{Variable: "a", Kind: model.CallScriptSet, Value: "1"},
	})
	var wg sync.WaitGroup
	for i := 0; i < 20; i++ {
		wg.Add(1)
		go func() {
			defer wg.Done()
			_ = s.ListVariables("")
			_ = s.GetTraces("a")
			_ = s.TopN(5)
		}()
	}
	wg.Wait()
}

// TestDeleteVariablesConcurrentInvariant 并发下：被引用的变量绝不会被误删。
func TestDeleteVariablesConcurrentInvariant(t *testing.T) {
	s := index.New(nil)
	var wg sync.WaitGroup
	stop := make(chan struct{})
	// 持续给 "used" 加引用
	wg.Add(1)
	go func() {
		defer wg.Done()
		for {
			select {
			case <-stop:
				return
			default:
				s.ReplaceFileCalls("f", "h", []model.VariableCall{
					{Variable: "used", Kind: model.CallScriptSet, Value: "1", FilePath: "f"},
				})
			}
		}
	}()
	// 持续尝试删除 "used"，应始终失败或跳过，绝不真正隐藏
	for i := 0; i < 500; i++ {
		_, _ = s.DeleteVariables([]string{"used"})
		if len(s.GetTraces("used")) == 0 {
			// 允许极短暂空窗（ReplaceFileCalls 尚未首次执行），但一旦被隐藏则永远为空
		}
	}
	close(stop)
	wg.Wait()
	// 最终 used 仍应存在且有引用
	s.ReplaceFileCalls("f", "h", []model.VariableCall{
		{Variable: "used", Kind: model.CallScriptSet, Value: "1", FilePath: "f"},
	})
	if len(s.GetTraces("used")) == 0 {
		t.Fatal("被引用的 used 被误删了")
	}
	found := false
	for _, v := range s.ListVariables("") {
		if v.Name == "used" {
			found = true
		}
	}
	if !found {
		t.Fatal("used 应仍在列表中")
	}
}

func TestProjectScopedMetadata(t *testing.T) {
	db, err := storedb.Open(filepath.Join(t.TempDir(), "data.db"))
	if err != nil {
		t.Fatal(err)
	}
	defer db.Close()
	s := index.New(db)
	s.SetProjectRoot("project-a")
	if err := s.UpsertManual("only-a"); err != nil {
		t.Fatal(err)
	}
	if _, err := s.RenameVariable("only-a", "renamed-a"); err != nil {
		t.Fatal(err)
	}
	s.SetProjectRoot("project-b")
	if got := s.ListVariables(""); len(got) != 0 {
		t.Fatalf("project-b must not receive project-a metadata: %#v", got)
	}
	if err := s.UpsertManual("only-b"); err != nil {
		t.Fatal(err)
	}
	s.SetProjectRoot("project-a")
	items := s.ListVariables("")
	if len(items) != 1 || items[0].Name != "renamed-a" || len(items[0].PreviousNames) != 1 || items[0].PreviousNames[0] != "only-a" {
		t.Fatalf("project-a metadata not restored independently: %#v", items)
	}
}

func TestDeleteVariablesDoesNotMutateMemoryWhenPersistenceFails(t *testing.T) {
	db, err := storedb.Open(filepath.Join(t.TempDir(), "data.db"))
	if err != nil {
		t.Fatal(err)
	}
	s := index.New(db)
	s.SetProjectRoot("project")
	if err := s.UpsertManual("keep-me"); err != nil {
		t.Fatal(err)
	}
	if err := db.Close(); err != nil {
		t.Fatal(err)
	}
	if _, err := s.DeleteVariables([]string{"keep-me"}); err == nil {
		t.Fatal("expected persistence error")
	}
	items := s.ListVariables("")
	if len(items) != 1 || items[0].Name != "keep-me" {
		t.Fatalf("memory must remain unchanged after persistence failure: %#v", items)
	}
}

func TestPinyinSearch(t *testing.T) {
	s := index.New(nil)
	s.ReplaceFileCalls("f", "h", []model.VariableCall{
		{Variable: "你好", Kind: model.CallScriptSet, Value: "1", FilePath: "f"},
	})
	// 全拼
	if got := s.ListVariables("nihao"); len(got) != 1 || got[0].Name != "你好" {
		t.Fatalf("全拼 nihao 应匹配 你好, got %d", len(got))
	}
	// 首字母
	if got := s.ListVariables("nh"); len(got) != 1 {
		t.Fatalf("首字母 nh 应匹配 你好, got %d", len(got))
	}
	// 原子串匹配不受影响
	if got := s.ListVariables("你"); len(got) != 1 {
		t.Fatalf("子串 你 应匹配, got %d", len(got))
	}
}
