package parse

import "regexp"

var (
	// Go RE2 不支持反向引用，按三种引号分别匹配。
	hypmodCall = regexp.MustCompile(
		`\$hypmod\.(set|get|add)\s*\(\s*(?:` +
			`'([^']*)'` + `|` +
			`"([^"]*)"` + `|` +
			"`([^`]*)`" +
			`)\s*(?:,\s*([^)]+))?\s*\)`,
	)

	conditionCall = regexp.MustCompile(
		`\$hypmod\.get\s*\(\s*(?:` +
			`'([^']*)'` + `|` +
			`"([^"]*)"` + `|` +
			"`([^`]*)`" +
			`)\s*\)\s*(==|>=|<=|>|<|!=)\s*([^\s;)]+)`,
	)

	// 反序列化后的 TE 注释：\TE{\hyp[name] == 1}
	teSwitch = regexp.MustCompile(
		`\\TE\s*\{\s*\\hyp\s*\[\s*(.*?)\s*\]\s*(==|>=|<=|>|<|!=)\s*([^\s}]+)\s*\}`,
	)
)
