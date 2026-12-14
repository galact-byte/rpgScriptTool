package parse_test

import (
	"testing"

	"rpgScriptTool/internal/model"
	"rpgScriptTool/internal/parse"
)

func TestMatchHypmod(t *testing.T) {
	text := `$hypmod.set("校长约谈",2); $hypmod.get('cmOK'); $hypmod.add("x", 1)`
	ms := parse.MatchHypmodInText(text)
	if len(ms) != 3 {
		t.Fatalf("expected 3 matches, got %d", len(ms))
	}
	if ms[0].Op != "set" || ms[0].Name != "校长约谈" || ms[0].Value != "2" {
		t.Fatalf("set mismatch: %+v", ms[0])
	}
	if ms[1].Op != "get" || ms[1].Name != "cmOK" {
		t.Fatalf("get mismatch: %+v", ms[1])
	}
	if ms[2].Op != "add" || ms[2].Name != "x" {
		t.Fatalf("add mismatch: %+v", ms[2])
	}
}

func TestMatchCondition(t *testing.T) {
	text := `$hypmod.get("大冒险出现") >= 5`
	ms := parse.MatchConditionInText(text)
	if len(ms) != 1 {
		t.Fatalf("expected 1, got %d", len(ms))
	}
	if ms[0].Name != "大冒险出现" || ms[0].Operator != ">=" || ms[0].Value != "5" {
		t.Fatalf("mismatch: %+v", ms[0])
	}
}

func TestMatchTE(t *testing.T) {
	// 反序列化后的注释文本
	text := `\TE{\hyp[准备夜袭演讲会] == 1}`
	ms := parse.MatchTEInText(text)
	if len(ms) != 1 {
		t.Fatalf("expected 1, got %d: %v", len(ms), ms)
	}
	if ms[0].Name != "准备夜袭演讲会" || ms[0].Operator != "==" || ms[0].Value != "1" {
		t.Fatalf("mismatch: %+v", ms[0])
	}
}

func TestKindFromOp(t *testing.T) {
	if parse.KindFromOp("set") != model.CallScriptSet {
		t.Fatal("set")
	}
	if parse.KindFromOp("get") != model.CallScriptGet {
		t.Fatal("get")
	}
}

func TestValidateEventPosition(t *testing.T) {
	m := &parse.FullMap{
		Width:  2,
		Height: 2,
		Events: []interface{}{map[string]interface{}{"id": 1, "x": 0, "y": 0}},
	}
	if err := m.ValidateEventPosition(2, 0, 0); err == nil {
		t.Fatal("地图外坐标应被拒绝")
	}
	if err := m.ValidateEventPosition(0, 0, 0); err == nil {
		t.Fatal("被占用格子应被拒绝")
	}
	if err := m.ValidateEventPosition(0, 0, 1); err != nil {
		t.Fatalf("更新自身位置应允许: %v", err)
	}
	if err := m.ValidateEventPosition(1, 1, 0); err != nil {
		t.Fatalf("空闲格子应允许: %v", err)
	}
}

func TestPageDetailToRawAppendsTerminator(t *testing.T) {
	raw := parse.PageDetailToRaw(model.EventPageDetail{
		List: []model.EventCommandDTO{{Code: 355, Indent: 0, Parameters: []interface{}{"$gameVariables.setValue(1, 2)"}}},
	}, nil)
	list, ok := raw["list"].([]interface{})
	if !ok || len(list) != 2 {
		t.Fatalf("list=%#v", raw["list"])
	}
	last, ok := list[len(list)-1].(map[string]interface{})
	if !ok || last["code"] != 0 {
		t.Fatalf("last command=%#v, want code 0", list[len(list)-1])
	}
}

func baseEventWith3Pages() map[string]interface{} {
	mkPage := func(trigger int) map[string]interface{} {
		return map[string]interface{}{
			"trigger": trigger,
			"list": []interface{}{
				map[string]interface{}{"code": 0, "indent": 0, "parameters": []interface{}{}},
			},
		}
	}
	return map[string]interface{}{
		"id": 1, "name": "e", "note": "", "x": 0, "y": 0,
		"pages": []interface{}{mkPage(0), mkPage(1), mkPage(2)},
	}
}

func TestEventDetailToRawKeepsPages(t *testing.T) {
	base := baseEventWith3Pages()

	// 传入 2 页：以传入为准，输出 2 页
	d2 := model.EventDetail{EventID: 1, Name: "e", Pages: []model.EventPageDetail{{}, {}}}
	raw2 := parse.EventDetailToRaw(d2, base)
	pages2, _ := raw2["pages"].([]interface{})
	if len(pages2) != 2 {
		t.Fatalf("传入2页应输出2页, got %d", len(pages2))
	}

	// 传入 0 页（空提交）：不应清空事件，保留 base 的 3 页
	d0 := model.EventDetail{EventID: 1, Name: "e"}
	raw0 := parse.EventDetailToRaw(d0, base)
	pages0, _ := raw0["pages"].([]interface{})
	if len(pages0) != 3 {
		t.Fatalf("空提交应保留原有3页, got %d", len(pages0))
	}
}
