package eventview

import (
	"strings"
	"testing"

	"rpgScriptTool/internal/model"
)

func TestRenderXML_TextMerge(t *testing.T) {
	list := []model.EventCommandDTO{
		{Code: 101, Indent: 0, Parameters: []interface{}{"", 0.0, 0.0, 2.0, "NPC"}},
		{Code: 401, Indent: 0, Parameters: []interface{}{"你好"}},
		{Code: 401, Indent: 0, Parameters: []interface{}{"世界"}},
		{Code: 108, Indent: 0, Parameters: []interface{}{`\TE{\hyp[准备] == 1}`}},
		{Code: 355, Indent: 0, Parameters: []interface{}{`$hypmod.set("x",1);`}},
		{Code: 0, Indent: 0, Parameters: []interface{}{}},
	}
	xml := RenderXML(list)
	if !strings.Contains(xml, "code101:显示文字") {
		t.Fatal(xml)
	}
	if !strings.Contains(xml, "你好") || !strings.Contains(xml, "世界") {
		t.Fatal("text not merged", xml)
	}
	if !strings.Contains(xml, "code108:注释") {
		t.Fatal(xml)
	}
	if !strings.Contains(xml, "code355:脚本") {
		t.Fatal(xml)
	}
}

func TestRenderXML_ConditionTree(t *testing.T) {
	list := []model.EventCommandDTO{
		{Code: 111, Indent: 0, Parameters: []interface{}{12.0, `$hypmod.get("a") == 1`}},
		{Code: 101, Indent: 1, Parameters: []interface{}{"", 0.0, 0.0, 2.0, ""}},
		{Code: 401, Indent: 1, Parameters: []interface{}{"true branch"}},
		{Code: 411, Indent: 0, Parameters: []interface{}{}},
		{Code: 101, Indent: 1, Parameters: []interface{}{"", 0.0, 0.0, 2.0, ""}},
		{Code: 401, Indent: 1, Parameters: []interface{}{"else branch"}},
		{Code: 412, Indent: 0, Parameters: []interface{}{}},
	}
	xml := RenderXML(list)
	if !strings.Contains(xml, "条件分歧") {
		t.Fatal(xml)
	}
	if !strings.Contains(xml, "true branch") || !strings.Contains(xml, "else branch") {
		t.Fatal(xml)
	}
}

func TestRenderXML_MoveRoute505(t *testing.T) {
	// 真实 Map 数据：205 + 若干 505 续行；505 参数是 ROUTE 子指令对象
	list := []model.EventCommandDTO{
		{
			Code: 205, Indent: 0,
			Parameters: []interface{}{
				float64(-1),
				map[string]interface{}{
					"list": []interface{}{
						map[string]interface{}{"code": float64(29), "indent": nil, "parameters": []interface{}{float64(3)}},
						map[string]interface{}{"code": float64(4), "indent": nil},
						map[string]interface{}{"code": float64(0)},
					},
					"repeat": false, "skippable": false, "wait": false,
				},
			},
		},
		{Code: 505, Indent: 0, Parameters: []interface{}{
			map[string]interface{}{"code": float64(29), "indent": nil, "parameters": []interface{}{float64(3)}},
		}},
		{Code: 505, Indent: 0, Parameters: []interface{}{
			map[string]interface{}{"code": float64(4), "indent": nil},
		}},
		{Code: 505, Indent: 0, Parameters: []interface{}{
			map[string]interface{}{"code": float64(19), "indent": nil},
		}},
		{Code: 0, Indent: 0, Parameters: []interface{}{}},
	}
	xml := RenderXML(list)
	if strings.Contains(xml, "未知指令") {
		t.Fatal("should not show 未知指令 for 505:", xml)
	}
	if !strings.Contains(xml, "设置移动路线") && !strings.Contains(xml, "code205") {
		t.Fatal("missing 205:", xml)
	}
	if !strings.Contains(xml, "更改移动速度") && !strings.Contains(xml, "向上移动") {
		t.Fatal("route steps not parsed:", xml)
	}
	// 505 应被吞并进 205，不应作为独立未知块出现
	if strings.Count(xml, "code505") > 0 && strings.Contains(xml, "未知") {
		t.Fatal(xml)
	}
}
