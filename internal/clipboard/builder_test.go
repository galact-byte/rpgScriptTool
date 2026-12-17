package clipboard

import (
	"bytes"
	"encoding/json"
	"reflect"
	"testing"
)

func TestMVCommandPayload(t *testing.T) {
	if eventFormatName(FormatMV) != "application/rpgmv-EventCommand" {
		t.Fatal("MV 剪贴板格式不匹配")
	}
	// 本机 MV 编辑器复制“跳出循环”时读取到的完整自定义格式字节。
	const native = `[{"code":113,"indent":0,"parameters":[]}]`
	if got := eventPayload(eventFormatName(FormatMV), native); string(got) != native {
		t.Fatalf("MV 原生载荷不匹配: %q", got)
	}
	for _, cmds := range [][]EventCommand{BuildScriptCommand(`$hypmod.set("校长约谈", 7)`), BuildTEComment("校长约谈", "==", "7"), BuildConditionCommand(`$hypmod.get("校长约谈") === 7`)} {
		s, err := CommandsToJSON(cmds)
		if err != nil {
			t.Fatal(err)
		}
		data := eventPayload(eventFormatName(FormatMV), s)
		if !json.Valid(data) {
			t.Fatalf("MV 必须是完整 JSON: %q", data)
		}
		mz, err := CommandsToJSONBytes(cmds)
		if err != nil || !bytes.Equal(mz, append([]byte(s), 0)) || !bytes.Equal(mz, eventPayload(eventFormatName(FormatMZ), s)) {
			t.Fatal("MZ 兼容性回归", err)
		}
		var parsed []EventCommand
		decoder := json.NewDecoder(bytes.NewReader(data))
		decoder.UseNumber()
		if err := decoder.Decode(&parsed); err != nil {
			t.Fatal(err)
		}
		encoded, err := json.Marshal(parsed)
		if err != nil || !bytes.Equal(data, encoded) {
			t.Fatal("命令往返不一致", err)
		}
		if cmds[0].Code == 111 && !reflect.DeepEqual([]int{cmds[0].Code, cmds[1].Code, cmds[2].Code, cmds[1].Indent}, []int{111, 0, 412, 1}) {
			t.Fatal("条件块层次不匹配")
		}
	}
}
