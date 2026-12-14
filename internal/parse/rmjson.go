package parse

import (
	"fmt"
	"io"
	"os"
	"path/filepath"
	"strconv"
	"strings"

	jsoniter "github.com/json-iterator/go"

	"rpgScriptTool/internal/model"
)

var json = jsoniter.ConfigCompatibleWithStandardLibrary

// EventCommand RPG Maker 事件指令。
type EventCommand struct {
	Code       int           `json:"code"`
	Indent     int           `json:"indent"`
	Parameters []interface{} `json:"parameters"`
}

// MapEvent 地图事件。
type MapEvent struct {
	ID    int        `json:"id"`
	Name  string     `json:"name"`
	Pages []EventPage `json:"pages"`
}

// EventPage 事件页。
type EventPage struct {
	List []EventCommand `json:"list"`
}

// CommonEvent 公共事件。
type CommonEvent struct {
	ID   int            `json:"id"`
	Name string         `json:"name"`
	List []EventCommand `json:"list"`
}

// LoadMapInfos 读取 MapInfos.json，返回 id->name。
// MapInfos 通常是数组，下标/对象 id 对应地图 ID，null 元素忽略。
func LoadMapInfos(path string) (map[int]string, error) {
	data, err := os.ReadFile(path)
	if err != nil {
		return nil, err
	}
	var raw []interface{}
	if err := json.Unmarshal(data, &raw); err != nil {
		return nil, err
	}
	out := make(map[int]string)
	for _, item := range raw {
		if item == nil {
			continue
		}
		m, ok := item.(map[string]interface{})
		if !ok {
			continue
		}
		id := toInt(m["id"])
		name, _ := m["name"].(string)
		if id > 0 {
			out[id] = name
		}
	}
	return out, nil
}

// ParseMapFile 解析 MapXXX.json。
// 采用 jsoniter 流式解析：从文件流逐字段读取，跳过庞大的 data 瓦片等无关字段，
// 仅对 events 数组逐个事件解码后处理并释放，避免整张地图 JSON 全量载入内存。
func ParseMapFile(path, relPath string, mapID int, mapName string) ([]model.VariableCall, error) {
	f, err := os.Open(path)
	if err != nil {
		return nil, err
	}
	defer f.Close()

	iter := jsoniter.Parse(json, f, 64*1024)
	var calls []model.VariableCall
	for field := iter.ReadObject(); field != ""; field = iter.ReadObject() {
		if field != "events" {
			// 跳过 data / 图块等大字段，不materialize。
			iter.Skip()
			continue
		}
		// 逐个事件流式解码；null 元素解为 nil 指针，与原 []*MapEvent 语义一致。
		for iter.ReadArray() {
			var ev *MapEvent
			iter.ReadVal(&ev)
			if ev == nil {
				continue
			}
			for pi, page := range ev.Pages {
				cs := parseCommandList(page.List, model.VariableCall{
					SourceType: "map",
					MapID:      mapID,
					MapName:    mapName,
					EventID:    ev.ID,
					EventName:  ev.Name,
					PageIndex:  pi,
					FilePath:   relPath,
				})
				calls = append(calls, cs...)
			}
		}
	}
	if iter.Error != nil && iter.Error != io.EOF {
		return nil, iter.Error
	}
	return calls, nil
}

// ParseCommonEvents 解析 CommonEvents.json。
func ParseCommonEvents(path, relPath string) ([]model.VariableCall, error) {
	data, err := os.ReadFile(path)
	if err != nil {
		return nil, err
	}
	var raw []interface{}
	if err := json.Unmarshal(data, &raw); err != nil {
		return nil, err
	}
	var calls []model.VariableCall
	for _, item := range raw {
		if item == nil {
			continue
		}
		// 重新编码再解到结构，避免类型麻烦
		b, err := json.Marshal(item)
		if err != nil {
			continue
		}
		var ev CommonEvent
		if err := json.Unmarshal(b, &ev); err != nil {
			continue
		}
		if ev.ID == 0 && ev.Name == "" && len(ev.List) == 0 {
			continue
		}
		cs := parseCommandList(ev.List, model.VariableCall{
			SourceType: "common",
			EventID:    ev.ID,
			EventName:  ev.Name,
			PageIndex:  0,
			FilePath:   relPath,
		})
		calls = append(calls, cs...)
	}
	return calls, nil
}

// ParseMapIDFromFilename 从 Map001.json 提取 ID。
func ParseMapIDFromFilename(name string) (int, error) {
	base := filepath.Base(name)
	base = strings.TrimSuffix(base, filepath.Ext(base))
	if !strings.HasPrefix(base, "Map") {
		return 0, fmt.Errorf("not a map file: %s", name)
	}
	num := strings.TrimPrefix(base, "Map")
	id, err := strconv.Atoi(num)
	if err != nil {
		return 0, err
	}
	return id, nil
}

func parseCommandList(list []EventCommand, base model.VariableCall) []model.VariableCall {
	var calls []model.VariableCall
	for i, cmd := range list {
		lineNo := i + 1
		switch cmd.Code {
		case 355, 655: // 脚本 / 脚本续行
			text := firstStringParam(cmd.Parameters)
			if text == "" {
				continue
			}
			for _, m := range MatchHypmodInText(text) {
				c := base
				c.Variable = m.Name
				c.Kind = KindFromOp(m.Op)
				c.Operator = m.Op
				c.Value = m.Value
				c.LineNo = lineNo
				c.Raw = m.Raw
				calls = append(calls, c)
			}
		case 111: // 条件分支
			if !isScriptCondition(cmd.Parameters) {
				continue
			}
			text := secondStringParam(cmd.Parameters)
			if text == "" {
				continue
			}
			// 优先完整比较式；否则仅 get 调用
			conds := MatchConditionInText(text)
			if len(conds) > 0 {
				for _, m := range conds {
					c := base
					c.Variable = m.Name
					c.Kind = model.CallCondition
					c.Operator = m.Operator
					c.Value = m.Value
					c.LineNo = lineNo
					c.Raw = m.Raw
					calls = append(calls, c)
				}
			} else {
				for _, m := range MatchHypmodInText(text) {
					c := base
					c.Variable = m.Name
					c.Kind = model.CallCondition
					c.Operator = m.Op
					c.Value = m.Value
					c.LineNo = lineNo
					c.Raw = m.Raw
					calls = append(calls, c)
				}
			}
		case 108, 408: // 注释 / 注释续行
			text := firstStringParam(cmd.Parameters)
			if text == "" {
				continue
			}
			for _, m := range MatchTEInText(text) {
				c := base
				c.Variable = m.Name
				c.Kind = model.CallTESwitch
				c.Operator = m.Operator
				c.Value = m.Value
				c.LineNo = lineNo
				c.Raw = m.Raw
				calls = append(calls, c)
			}
		}
	}
	return calls
}

func isScriptCondition(params []interface{}) bool {
	if len(params) < 2 {
		return false
	}
	return toInt(params[0]) == 12
}

func firstStringParam(params []interface{}) string {
	if len(params) == 0 {
		return ""
	}
	s, _ := params[0].(string)
	return s
}

func secondStringParam(params []interface{}) string {
	if len(params) < 2 {
		return ""
	}
	s, _ := params[1].(string)
	return s
}

func toInt(v interface{}) int {
	switch n := v.(type) {
	case float64:
		return int(n)
	case int:
		return n
	case int64:
		return int(n)
	case jsoniter.Number:
		i, _ := n.Int64()
		return int(i)
	case string:
		i, _ := strconv.Atoi(n)
		return i
	default:
		return 0
	}
}
