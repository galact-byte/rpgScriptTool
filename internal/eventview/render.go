package eventview

import (
	"encoding/json"
	"fmt"
	"strings"

	"rpgScriptTool/internal/model"
)

// RenderXML 将指令列表渲染为可读 XML 风格文本。
func RenderXML(list []model.EventCommandDTO) string {
	blocks := BuildBlocks(list)
	var b strings.Builder
	writeBlocks(&b, blocks, 0)
	return strings.TrimRight(b.String(), "\n")
}

// RenderPlain 纯文本缩进可读形式。
func RenderPlain(list []model.EventCommandDTO) string {
	blocks := BuildBlocks(list)
	var b strings.Builder
	writePlain(&b, blocks, 0)
	return strings.TrimRight(b.String(), "\n")
}

// Block 可读指令块（已合并续行，带 children）。
type Block struct {
	Code     int
	Label    string
	Indent   int
	Text     string
	Children []*Block
}

// BuildBlocks 合并续行并按 indent 建树。
func BuildBlocks(list []model.EventCommandDTO) []*Block {
	type raw struct {
		code   int
		indent int
		text   string
	}
	var flat []raw
	for i := 0; i < len(list); i++ {
		cmd := list[i]
		// 505 是 205 的续行，不应作为独立未知指令出现
		if cmd.Code == 505 {
			// 若落单（损坏数据），也尝试解析为移动路线步骤
			text := summarizeMoveRouteStep(cmd)
			flat = append(flat, raw{code: 505, indent: cmd.Indent, text: text})
			continue
		}
		text := summarize(cmd)
		// 吞并续行
		for i+1 < len(list) && isContOf(cmd.Code, list[i+1].Code) && list[i+1].Indent == cmd.Indent {
			i++
			extra := contText(cmd.Code, list[i])
			if text == "" {
				text = extra
			} else if extra != "" {
				// 205/505：路线步骤用 " · " 连接；其余用换行
				if cmd.Code == 205 {
					text = text + " · " + extra
				} else {
					text = text + "\n" + extra
				}
			}
		}
		flat = append(flat, raw{code: cmd.Code, indent: cmd.Indent, text: text})
	}

	var roots []*Block
	var stack []*Block
	for _, r := range flat {
		// 独立 505 显示为「移动路线步骤」
		label := CodeName(r.code)
		if r.code == 505 {
			label = "移动路线步骤"
		}
		blk := &Block{
			Code:   r.code,
			Label:  label,
			Indent: r.indent,
			Text:   r.text,
		}
		for len(stack) > 0 && stack[len(stack)-1].Indent >= r.indent {
			stack = stack[:len(stack)-1]
		}
		if len(stack) == 0 {
			roots = append(roots, blk)
		} else {
			parent := stack[len(stack)-1]
			parent.Children = append(parent.Children, blk)
		}
		if canHaveChildren(r.code) {
			stack = append(stack, blk)
		}
	}
	return roots
}

func canHaveChildren(code int) bool {
	switch code {
	case 102, 111, 112, 301, 601, 602, 603, 402, 403:
		return true
	}
	return false
}

func isContOf(head, next int) bool {
	switch head {
	case 101:
		return next == 401
	case 105:
		return next == 405
	case 108:
		return next == 408
	case 205:
		// 设置移动路线：后续 505 每条携带一步 ROUTE 指令
		return next == 505
	case 355:
		return next == 655
	case 357:
		return next == 657
	case 302:
		return next == 605
	}
	return false
}

func contText(head int, cont model.EventCommandDTO) string {
	switch head {
	case 205:
		return summarizeMoveRouteStep(cont)
	default:
		return paramString(cont, 0)
	}
}

func writeBlocks(b *strings.Builder, blocks []*Block, depth int) {
	pad := strings.Repeat("  ", depth)
	for _, blk := range blocks {
		tag := fmt.Sprintf("code%d:%s", blk.Code, blk.Label)
		tagSafe := strings.ReplaceAll(tag, " ", "")
		if len(blk.Children) == 0 {
			if blk.Text == "" {
				fmt.Fprintf(b, "%s<%s />\n", pad, tagSafe)
			} else if !strings.Contains(blk.Text, "\n") {
				fmt.Fprintf(b, "%s<%s>%s</%s>\n", pad, tagSafe, escapeXML(blk.Text), tagSafe)
			} else {
				fmt.Fprintf(b, "%s<%s>\n", pad, tagSafe)
				for _, line := range strings.Split(blk.Text, "\n") {
					fmt.Fprintf(b, "%s  %s\n", pad, escapeXML(line))
				}
				fmt.Fprintf(b, "%s</%s>\n", pad, tagSafe)
			}
			continue
		}
		fmt.Fprintf(b, "%s<%s", pad, tagSafe)
		if blk.Text != "" {
			fmt.Fprintf(b, " text=%q", blk.Text)
		}
		fmt.Fprintf(b, ">\n")
		writeBlocks(b, blk.Children, depth+1)
		fmt.Fprintf(b, "%s</%s>\n", pad, tagSafe)
	}
}

func writePlain(b *strings.Builder, blocks []*Block, depth int) {
	pad := strings.Repeat("  ", depth)
	for _, blk := range blocks {
		line := fmt.Sprintf("%s[%d] %s", pad, blk.Code, blk.Label)
		if blk.Text != "" {
			line += "  " + strings.ReplaceAll(blk.Text, "\n", " / ")
		}
		b.WriteString(line)
		b.WriteByte('\n')
		if len(blk.Children) > 0 {
			writePlain(b, blk.Children, depth+1)
		}
	}
}

func escapeXML(s string) string {
	s = strings.ReplaceAll(s, "&", "&amp;")
	s = strings.ReplaceAll(s, "<", "&lt;")
	s = strings.ReplaceAll(s, ">", "&gt;")
	return s
}

func summarize(cmd model.EventCommandDTO) string {
	switch cmd.Code {
	case 0:
		return ""
	case 101:
		parts := []string{}
		if s := paramString(cmd, 4); s != "" {
			parts = append(parts, "说话人:"+s)
		}
		if s := paramString(cmd, 0); s != "" {
			parts = append(parts, "脸图:"+s)
		}
		return strings.Join(parts, " ")
	case 401, 405, 408, 655, 657:
		return paramString(cmd, 0)
	case 108:
		return paramString(cmd, 0)
	case 102:
		if len(cmd.Parameters) > 0 {
			if arr, ok := cmd.Parameters[0].([]interface{}); ok {
				var opts []string
				for _, a := range arr {
					opts = append(opts, fmt.Sprint(a))
				}
				return strings.Join(opts, " | ")
			}
		}
		return ""
	case 402:
		return fmt.Sprintf("选项%d: %s", paramInt(cmd, 0), paramString(cmd, 1))
	case 403:
		return "取消"
	case 404:
		return ""
	case 111:
		return summarizeCondition(cmd)
	case 112:
		return "循环"
	case 113:
		return "跳出"
	case 115:
		return "中止事件"
	case 117:
		return fmt.Sprintf("公共事件 #%d", paramInt(cmd, 0))
	case 118:
		return "标签: " + paramString(cmd, 0)
	case 119:
		return "跳转: " + paramString(cmd, 0)
	case 121:
		return fmt.Sprintf("开关 %d..%d = %s", paramInt(cmd, 0), paramInt(cmd, 1), onOff(paramInt(cmd, 2)))
	case 122:
		return summarizeVariable(cmd)
	case 123:
		return fmt.Sprintf("独立开关 %s = %s", paramString(cmd, 0), onOff(paramInt(cmd, 1)))
	case 125:
		// [op, operandType, value] — op 0+ / 1-
		return fmt.Sprintf("金钱 %+d", operateSigned(cmd, 0, 2))
	case 126:
		// [itemId, op, operandType, value]
		op := "+"
		if paramInt(cmd, 1) == 1 {
			op = "-"
		}
		return fmt.Sprintf("物品 #%d %s%d", paramInt(cmd, 0), op, paramInt(cmd, 3))
	case 128:
		return fmt.Sprintf("防具 #%d", paramInt(cmd, 0))
	case 134:
		if paramInt(cmd, 0) == 0 {
			return "禁止"
		}
		return "允许"
	case 201:
		return fmt.Sprintf("地图%d (%d,%d) 方向%d 淡入淡出%d",
			paramInt(cmd, 1), paramInt(cmd, 2), paramInt(cmd, 3), paramInt(cmd, 4), paramInt(cmd, 5))
	case 203:
		return fmt.Sprintf("事件%d → (%d,%d)", paramInt(cmd, 0), paramInt(cmd, 2), paramInt(cmd, 3))
	case 204:
		return fmt.Sprintf("方向%d 距离%d 速度%d", paramInt(cmd, 0), paramInt(cmd, 1), paramInt(cmd, 2))
	case 205:
		return summarizeMoveRoute(cmd)
	case 212:
		return fmt.Sprintf("角色%d 动画#%d", paramInt(cmd, 0), paramInt(cmd, 1))
	case 213:
		return fmt.Sprintf("角色%d 气球#%d", paramInt(cmd, 0), paramInt(cmd, 1))
	case 214:
		return "暂时消除"
	case 221:
		return "淡出"
	case 222:
		return "淡入"
	case 230:
		return fmt.Sprintf("%d 帧", paramInt(cmd, 0))
	case 231:
		return fmt.Sprintf("图片#%d %s", paramInt(cmd, 0), paramString(cmd, 1))
	case 241:
		return fmt.Sprintf("BGM %s", audioName(cmd, 0))
	case 242:
		return fmt.Sprintf("淡出 %d", paramInt(cmd, 0))
	case 243:
		return "保存 BGM"
	case 244:
		return "恢复 BGM"
	case 245:
		return fmt.Sprintf("BGS %s", audioName(cmd, 0))
	case 246:
		return fmt.Sprintf("淡出 %d", paramInt(cmd, 0))
	case 250:
		return fmt.Sprintf("SE %s", audioName(cmd, 0))
	case 313:
		return fmt.Sprintf("角色 状态 #%d", paramInt(cmd, 2))
	case 315:
		// 增减经验值
		who := "全体"
		if paramInt(cmd, 0) == 0 {
			if id := paramInt(cmd, 1); id > 0 {
				who = fmt.Sprintf("角色#%d", id)
			}
		} else {
			who = fmt.Sprintf("变量#%d→角色", paramInt(cmd, 1))
		}
		sign := "+"
		if paramInt(cmd, 2) == 1 {
			sign = "-"
		}
		val := ""
		if paramInt(cmd, 3) == 1 {
			val = fmt.Sprintf("变量#%d", paramInt(cmd, 4))
		} else {
			val = fmt.Sprintf("%d", paramInt(cmd, 4))
		}
		extra := ""
		if len(cmd.Parameters) > 5 {
			if b, ok := cmd.Parameters[5].(bool); ok && b {
				extra = " · 显示升级"
			}
		}
		return fmt.Sprintf("%s EXP %s%s%s", who, sign, val, extra)
	case 316:
		who := "全体"
		if paramInt(cmd, 0) == 0 {
			if id := paramInt(cmd, 1); id > 0 {
				who = fmt.Sprintf("角色#%d", id)
			}
		} else {
			who = fmt.Sprintf("变量#%d→角色", paramInt(cmd, 1))
		}
		sign := "+"
		if paramInt(cmd, 2) == 1 {
			sign = "-"
		}
		val := fmt.Sprintf("%d", paramInt(cmd, 4))
		if paramInt(cmd, 3) == 1 {
			val = fmt.Sprintf("变量#%d", paramInt(cmd, 4))
		}
		return fmt.Sprintf("%s Lv %s%s", who, sign, val)
	case 320:
		return fmt.Sprintf("角色#%d → %s", paramInt(cmd, 0), paramString(cmd, 1))
	case 355:
		return paramString(cmd, 0)
	case 356:
		return paramString(cmd, 0)
	case 357:
		return fmt.Sprintf("%s / %s", paramString(cmd, 0), paramString(cmd, 1))
	case 411:
		return "否则"
	case 412:
		return "分歧结束"
	case 413:
		return "以上反复"
	case 505:
		return summarizeMoveRouteStep(cmd)
	default:
		if len(cmd.Parameters) == 0 {
			return ""
		}
		b, _ := json.Marshal(cmd.Parameters)
		s := string(b)
		if len(s) > 120 {
			s = s[:120] + "…"
		}
		return s
	}
}

func summarizeVariable(cmd model.EventCommandDTO) string {
	// 122: start, end, op, operandType, operandValue, ...
	start, end := paramInt(cmd, 0), paramInt(cmd, 1)
	op := []string{"=", "+=", "-=", "*=", "/=", "%="}
	opStr := "?"
	if i := paramInt(cmd, 2); i >= 0 && i < len(op) {
		opStr = op[i]
	}
	ot := paramInt(cmd, 3)
	val := ""
	switch ot {
	case 0:
		val = fmt.Sprintf("%d", paramInt(cmd, 4))
	case 1:
		val = fmt.Sprintf("变量#%d", paramInt(cmd, 4))
	case 2:
		val = "随机"
	default:
		val = paramString(cmd, 4)
	}
	if start == end {
		return fmt.Sprintf("变量#%d %s %s", start, opStr, val)
	}
	return fmt.Sprintf("变量#%d..#%d %s %s", start, end, opStr, val)
}

func operateSigned(cmd model.EventCommandDTO, opIdx, valIdx int) int {
	// op 0=增 1=减
	v := paramInt(cmd, valIdx)
	if paramInt(cmd, opIdx) == 1 {
		return -v
	}
	return v
}

func audioName(cmd model.EventCommandDTO, i int) string {
	if i >= len(cmd.Parameters) || cmd.Parameters[i] == nil {
		return ""
	}
	switch v := cmd.Parameters[i].(type) {
	case map[string]interface{}:
		if n, ok := v["name"].(string); ok {
			return n
		}
	case string:
		return v
	}
	return fmt.Sprint(cmd.Parameters[i])
}

// summarizeMoveRoute 205: [characterId, {list,repeat,skippable,wait}]
func summarizeMoveRoute(cmd model.EventCommandDTO) string {
	charID := paramInt(cmd, 0)
	charLabel := characterLabel(charID)
	flags := []string{}
	steps := []string{}
	if len(cmd.Parameters) > 1 {
		if m, ok := cmd.Parameters[1].(map[string]interface{}); ok {
			if b, ok := m["repeat"].(bool); ok && b {
				flags = append(flags, "重复")
			}
			if b, ok := m["skippable"].(bool); ok && b {
				flags = append(flags, "跳过")
			}
			if b, ok := m["wait"].(bool); ok && b {
				flags = append(flags, "等待")
			}
			if list, ok := m["list"].([]interface{}); ok {
				for _, step := range list {
					if sm, ok := step.(map[string]interface{}); ok {
						code := toIntAny(sm["code"])
						if code == 0 {
							continue
						}
						steps = append(steps, formatRouteStep(code, sm["parameters"]))
					}
				}
			}
		}
	}
	head := charLabel
	if len(flags) > 0 {
		head += " [" + strings.Join(flags, ",") + "]"
	}
	if len(steps) == 0 {
		return head
	}
	// 最多展示前 8 步
	show := steps
	if len(show) > 8 {
		show = append(show[:8], fmt.Sprintf("…共%d步", len(steps)))
	}
	return head + ": " + strings.Join(show, " · ")
}

// summarizeMoveRouteStep 505: parameters[0] = {code, indent, parameters?}
func summarizeMoveRouteStep(cmd model.EventCommandDTO) string {
	if len(cmd.Parameters) == 0 || cmd.Parameters[0] == nil {
		return ""
	}
	switch v := cmd.Parameters[0].(type) {
	case map[string]interface{}:
		code := toIntAny(v["code"])
		return formatRouteStep(code, v["parameters"])
	default:
		// 有些工具可能把整步直接序列化
		b, _ := json.Marshal(v)
		return string(b)
	}
}

func formatRouteStep(code int, params interface{}) string {
	name := RouteStepName(code)
	ps := asSlice(params)
	switch code {
	case 14: // jump
		if len(ps) >= 2 {
			return fmt.Sprintf("%s(%v,%v)", name, ps[0], ps[1])
		}
	case 15: // wait
		if len(ps) >= 1 {
			return fmt.Sprintf("%s %v帧", name, ps[0])
		}
	case 27, 28: // switch
		if len(ps) >= 1 {
			return fmt.Sprintf("%s #%v", name, ps[0])
		}
	case 29, 30: // speed/freq
		if len(ps) >= 1 {
			return fmt.Sprintf("%s=%v", name, ps[0])
		}
	case 41: // image
		if len(ps) >= 2 {
			return fmt.Sprintf("%s %v[%v]", name, ps[0], ps[1])
		}
	case 42: // opacity
		if len(ps) >= 1 {
			return fmt.Sprintf("%s=%v", name, ps[0])
		}
	case 44: // SE
		if len(ps) >= 1 {
			if m, ok := ps[0].(map[string]interface{}); ok {
				if n, ok := m["name"].(string); ok {
					return fmt.Sprintf("%s %s", name, n)
				}
			}
		}
	case 45: // script
		if len(ps) >= 1 {
			return fmt.Sprintf("%s: %v", name, ps[0])
		}
	}
	return name
}

func characterLabel(id int) string {
	switch id {
	case -1:
		return "玩家"
	case 0:
		return "本事件"
	default:
		return fmt.Sprintf("事件#%d", id)
	}
}

func asSlice(v interface{}) []interface{} {
	if v == nil {
		return nil
	}
	if s, ok := v.([]interface{}); ok {
		return s
	}
	return nil
}

func toIntAny(v interface{}) int {
	switch n := v.(type) {
	case float64:
		return int(n)
	case int:
		return n
	case int64:
		return int(n)
	case json.Number:
		i, _ := n.Int64()
		return int(i)
	default:
		var x int
		fmt.Sscanf(fmt.Sprint(v), "%d", &x)
		return x
	}
}

func summarizeCondition(cmd model.EventCommandDTO) string {
	if len(cmd.Parameters) == 0 {
		return ""
	}
	t := paramInt(cmd, 0)
	switch t {
	case 0:
		return fmt.Sprintf("开关#%d 为 %s", paramInt(cmd, 1), onOff(paramInt(cmd, 2)))
	case 1:
		return fmt.Sprintf("变量#%d", paramInt(cmd, 1))
	case 2:
		return fmt.Sprintf("独立开关 %s", paramString(cmd, 1))
	case 4:
		return fmt.Sprintf("角色#%d", paramInt(cmd, 1))
	case 6:
		return fmt.Sprintf("角色方向 %d", paramInt(cmd, 2))
	case 7:
		return fmt.Sprintf("金钱 ≥ %d", paramInt(cmd, 1))
	case 8:
		return fmt.Sprintf("物品#%d", paramInt(cmd, 1))
	case 11:
		return "按键"
	case 12:
		return "脚本: " + paramString(cmd, 1)
	default:
		return fmt.Sprintf("条件类型 %d", t)
	}
}

func onOff(v int) string {
	if v == 0 {
		return "ON"
	}
	return "OFF"
}

func paramString(cmd model.EventCommandDTO, i int) string {
	if i >= len(cmd.Parameters) || cmd.Parameters[i] == nil {
		return ""
	}
	switch v := cmd.Parameters[i].(type) {
	case string:
		return v
	default:
		return fmt.Sprint(v)
	}
}

func paramInt(cmd model.EventCommandDTO, i int) int {
	if i >= len(cmd.Parameters) || cmd.Parameters[i] == nil {
		return 0
	}
	return toIntAny(cmd.Parameters[i])
}
