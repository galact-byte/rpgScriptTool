package rewrite

import (
	"fmt"
	"os"
	"path/filepath"
	"regexp"
	"strings"
)

// FileChange 单文件改写结果。
type FileChange struct {
	AbsPath  string
	RelPath  string
	Original []byte
	Updated  []byte
	Replaces int
}

// Plan 收集将改写的文件（仅内存，不落盘）。
func Plan(projectRoot string, relPaths []string, oldName, newName string) ([]FileChange, error) {
	oldName = strings.TrimSpace(oldName)
	newName = strings.TrimSpace(newName)
	if oldName == "" || newName == "" {
		return nil, fmt.Errorf("名称不能为空")
	}
	if oldName == newName {
		return nil, fmt.Errorf("新旧名称相同")
	}

	seen := map[string]bool{}
	var out []FileChange
	for _, rel := range relPaths {
		rel = filepath.ToSlash(strings.TrimSpace(rel))
		if rel == "" || seen[rel] {
			continue
		}
		seen[rel] = true
		abs := rel
		if !filepath.IsAbs(rel) {
			abs = filepath.Join(projectRoot, filepath.FromSlash(rel))
		}
		data, err := os.ReadFile(abs)
		if err != nil {
			return nil, fmt.Errorf("读取 %s: %w", rel, err)
		}
		updated, n := ReplaceVariableName(string(data), oldName, newName)
		if n == 0 {
			continue
		}
		out = append(out, FileChange{
			AbsPath:  abs,
			RelPath:  rel,
			Original: append([]byte(nil), data...),
			Updated:  []byte(updated),
			Replaces: n,
		})
	}
	return out, nil
}

// Apply 将改写写入磁盘。
func Apply(changes []FileChange) error {
	for _, c := range changes {
		if err := os.WriteFile(c.AbsPath, c.Updated, 0o644); err != nil {
			return fmt.Errorf("写入 %s: %w", c.RelPath, err)
		}
	}
	return nil
}

// Restore 用 Original 恢复文件。
func Restore(changes []FileChange) error {
	for _, c := range changes {
		if err := os.WriteFile(c.AbsPath, c.Original, 0o644); err != nil {
			return fmt.Errorf("恢复 %s: %w", c.RelPath, err)
		}
	}
	return nil
}

// ReplaceVariableName 仅在 $hypmod / \hyp[...] 上下文中替换变量名。
// 覆盖：JS 原文引号、JSON 内 \" 转义、TE 的 \hyp[name] / \\hyp[name]。
func ReplaceVariableName(src, oldName, newName string) (string, int) {
	if oldName == "" || oldName == newName {
		return src, 0
	}
	total := 0

	// $hypmod.(set|get|add)( quote name quote
	// 引号形态： " ' ` 以及 JSON 转义 \" \'
	quotePairs := [][2]string{
		{`\"`, `\"`},
		{`\'`, `\'`},
		{`"`, `"`},
		{`'`, `'`},
		{"`", "`"},
	}
	for _, qp := range quotePairs {
		open, close := qp[0], qp[1]
		re := regexp.MustCompile(
			`(\$hypmod\.(?:set|get|add)\s*\(\s*)` +
				regexp.QuoteMeta(open) +
				`(` + regexp.QuoteMeta(oldName) + `)` +
				regexp.QuoteMeta(close),
		)
		locs := re.FindAllStringIndex(src, -1)
		if len(locs) == 0 {
			continue
		}
		total += len(locs)
		src = re.ReplaceAllString(src, `${1}`+open+newName+close)
	}

	// TE: 任意数量反斜杠 + hyp[oldName]
	// 匹配 \hyp[name] 或 \\hyp[name]（JSON 磁盘形态）
	reTE := regexp.MustCompile(`(\\+)hyp\[` + regexp.QuoteMeta(oldName) + `\]`)
	locs := reTE.FindAllStringSubmatchIndex(src, -1)
	if len(locs) > 0 {
		total += len(locs)
		src = reTE.ReplaceAllStringFunc(src, func(m string) string {
			// 保留原有反斜杠前缀，只换 name
			i := strings.Index(m, "hyp[")
			if i < 0 {
				return m
			}
			return m[:i] + "hyp[" + newName + "]"
		})
	}

	return src, total
}
