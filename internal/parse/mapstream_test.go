package parse

import (
	"os"
	"path/filepath"
	"strings"
	"testing"

	"rpgScriptTool/internal/model"
)

// buildMapJSON 造一个带大 data 瓦片字段 + 多页事件 + null 事件的真实形态地图文件。
// data 字段刻意放在 events 之前且很大，用于验证流式解析会跳过它而不受影响。
func buildMapJSON(t *testing.T) string {
	t.Helper()
	var big strings.Builder
	big.WriteString("[")
	for i := 0; i < 5000; i++ {
		if i > 0 {
			big.WriteString(",")
		}
		big.WriteString("0")
	}
	big.WriteString("]")

	content := `{
  "autoplayBgm": false,
  "width": 30,
  "height": 20,
  "data": ` + big.String() + `,
  "events": [
    null,
    {
      "id": 1,
      "name": "村民A",
      "pages": [
        {
          "list": [
            {"code": 355, "indent": 0, "parameters": ["$hypmod.set(\"校长约谈\",2);"]},
            {"code": 111, "indent": 0, "parameters": [12, "$hypmod.get('cmOK') == 1"]},
            {"code": 108, "indent": 0, "parameters": ["\\TE{\\hyp[准备夜袭] == 1}"]}
          ]
        },
        {
          "list": [
            {"code": 655, "indent": 0, "parameters": ["$hypmod.add(\"金币\",5);"]}
          ]
        }
      ]
    }
  ],
  "tilesetId": 3,
  "note": "events 后的尾随字段，验证流式循环仍能跳过"
}`
	path := filepath.Join(t.TempDir(), "Map001.json")
	if err := os.WriteFile(path, []byte(content), 0o644); err != nil {
		t.Fatal(err)
	}
	return path
}

// TestParseMapFileCharacterization 固定 ParseMapFile 的输出，作为流式解析重构的安全网。
func TestParseMapFileCharacterization(t *testing.T) {
	path := buildMapJSON(t)
	calls, err := ParseMapFile(path, "data/Map001.json", 1, "主城")
	if err != nil {
		t.Fatal(err)
	}
	if len(calls) != 4 {
		t.Fatalf("期望 4 条调用, got %d: %#v", len(calls), calls)
	}

	type want struct {
		variable  string
		kind      model.CallKind
		operator  string
		value     string
		lineNo    int
		pageIndex int
	}
	wants := []want{
		{"校长约谈", model.CallScriptSet, "set", "2", 1, 0},
		{"cmOK", model.CallCondition, "==", "1", 2, 0},
		{"准备夜袭", model.CallTESwitch, "==", "1", 3, 0},
		{"金币", model.CallScriptAdd, "add", "5", 1, 1},
	}
	for i, w := range wants {
		c := calls[i]
		if c.Variable != w.variable || c.Kind != w.kind || c.Operator != w.operator ||
			c.Value != w.value || c.LineNo != w.lineNo || c.PageIndex != w.pageIndex {
			t.Fatalf("第 %d 条不符\n  期望 %+v\n  实际 %+v", i, w, c)
		}
		// 事件级公共字段应一致填充
		if c.SourceType != "map" || c.MapID != 1 || c.MapName != "主城" || c.EventID != 1 || c.EventName != "村民A" {
			t.Fatalf("第 %d 条事件级字段不符: %#v", i, c)
		}
		if c.FilePath != "data/Map001.json" {
			t.Fatalf("第 %d 条 FilePath 不符: %q", i, c.FilePath)
		}
	}
}
