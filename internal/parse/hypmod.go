package parse

import (
	"strings"

	"rpgScriptTool/internal/model"
)

type hypmodMatch struct {
	Op    string
	Name  string
	Value string
	Raw   string
}

type conditionMatch struct {
	Name     string
	Operator string
	Value    string
	Raw      string
}

type teMatch struct {
	Name     string
	Operator string
	Value    string
	Raw      string
}

// MatchHypmodInText 在任意文本中匹配 $hypmod 调用。
func MatchHypmodInText(text string) []hypmodMatch {
	var out []hypmodMatch
	matches := hypmodCall.FindAllStringSubmatch(text, -1)
	for _, m := range matches {
		// m[1]=op, m[2]=single, m[3]=double, m[4]=backtick, m[5]=value
		if len(m) < 5 {
			continue
		}
		name := firstNonEmpty(m[2], m[3], m[4])
		val := ""
		if len(m) >= 6 {
			val = strings.TrimSpace(m[5])
			val = strings.TrimRight(val, ";")
			val = strings.TrimSpace(val)
		}
		out = append(out, hypmodMatch{
			Op:    strings.ToLower(m[1]),
			Name:  name,
			Value: val,
			Raw:   m[0],
		})
	}
	return out
}

// MatchConditionInText 匹配条件比较表达式。
func MatchConditionInText(text string) []conditionMatch {
	var out []conditionMatch
	matches := conditionCall.FindAllStringSubmatch(text, -1)
	for _, m := range matches {
		// m[1]=single m[2]=double m[3]=backtick m[4]=op m[5]=value
		if len(m) < 6 {
			continue
		}
		out = append(out, conditionMatch{
			Name:     firstNonEmpty(m[1], m[2], m[3]),
			Operator: m[4],
			Value:    strings.TrimSpace(m[5]),
			Raw:      m[0],
		})
	}
	return out
}

// MatchTEInText 匹配 TE 注释开关。
func MatchTEInText(text string) []teMatch {
	var out []teMatch
	matches := teSwitch.FindAllStringSubmatch(text, -1)
	for _, m := range matches {
		if len(m) < 4 {
			continue
		}
		out = append(out, teMatch{
			Name:     strings.TrimSpace(m[1]),
			Operator: m[2],
			Value:    strings.TrimSpace(m[3]),
			Raw:      m[0],
		})
	}
	return out
}

// KindFromOp 将 set/get/add 映射为 CallKind。
func KindFromOp(op string) model.CallKind {
	switch strings.ToLower(op) {
	case "set":
		return model.CallScriptSet
	case "get":
		return model.CallScriptGet
	case "add":
		return model.CallScriptAdd
	default:
		return model.CallJSSource
	}
}

func firstNonEmpty(vals ...string) string {
	for _, v := range vals {
		if v != "" {
			return v
		}
	}
	// 允许空字符串变量名的极端情况：三个都空时返回 ""
	if len(vals) > 0 {
		return vals[0]
	}
	return ""
}
