package index

import (
	"strings"
	"sync"

	"github.com/mozillazg/go-pinyin"
)

// pinyinCache 缓存变量名 → [全拼, 首字母]，避免每次搜索重复转换。
// 变量名是稳定字符串，缓存按名字永久保留（数量有界）。
var pinyinCache sync.Map

var pinyinArgs = pinyin.NewArgs() // Normal 风格：无声调、纯字母

// pinyinForms 返回名字的全拼与首字母（均小写）。非汉字字符被 go-pinyin 忽略，
// 由调用方的原始子串匹配兜底。
func pinyinForms(name string) (full string, initials string) {
	if v, ok := pinyinCache.Load(name); ok {
		p := v.([2]string)
		return p[0], p[1]
	}
	rows := pinyin.Pinyin(name, pinyinArgs)
	var fb, ib strings.Builder
	for _, r := range rows {
		if len(r) == 0 || r[0] == "" {
			continue
		}
		fb.WriteString(r[0])
		ib.WriteByte(r[0][0])
	}
	res := [2]string{strings.ToLower(fb.String()), strings.ToLower(ib.String())}
	pinyinCache.Store(name, res)
	return res[0], res[1]
}

// matchesQuery 判断名字是否命中查询：原始子串（不分大小写）或拼音全拼/首字母子串。
// qLower 必须已是 TrimSpace + ToLower 后的查询串（非空）。
func matchesQuery(name, qLower string) bool {
	if strings.Contains(strings.ToLower(name), qLower) {
		return true
	}
	full, initials := pinyinForms(name)
	return (full != "" && strings.Contains(full, qLower)) ||
		(initials != "" && strings.Contains(initials, qLower))
}
