package parse

import (
	"bufio"
	"os"
	"strings"

	"rpgScriptTool/internal/model"
)

// ParseJSFile 扫描 JS 源文件中的 $hypmod 调用，过滤注释。
func ParseJSFile(path, relPath string) ([]model.VariableCall, error) {
	f, err := os.Open(path)
	if err != nil {
		return nil, err
	}
	defer f.Close()

	var calls []model.VariableCall
	scanner := bufio.NewScanner(f)
	// 大行兼容
	buf := make([]byte, 0, 64*1024)
	scanner.Buffer(buf, 1024*1024)

	inBlockComment := false
	lineNo := 0
	for scanner.Scan() {
		lineNo++
		line := scanner.Text()
		code := stripJSComments(line, &inBlockComment)
		if strings.TrimSpace(code) == "" {
			continue
		}
		for _, m := range MatchHypmodInText(code) {
			kind := KindFromOp(m.Op)
			// JS 来源统一标记 SourceType=js，Kind 保留具体 set/get/add
			calls = append(calls, model.VariableCall{
				Variable:   m.Name,
				Kind:       kind,
				Operator:   m.Op,
				Value:      m.Value,
				SourceType: "js",
				LineNo:     lineNo,
				FilePath:   relPath,
				Raw:        m.Raw,
			})
		}
	}
	if err := scanner.Err(); err != nil {
		return calls, err
	}
	return calls, nil
}

// stripJSComments 简易注释剥离（行内 + 块注释状态机）。
func stripJSComments(line string, inBlock *bool) string {
	var b strings.Builder
	b.Grow(len(line))
	i := 0
	for i < len(line) {
		if *inBlock {
			if i+1 < len(line) && line[i] == '*' && line[i+1] == '/' {
				*inBlock = false
				i += 2
				continue
			}
			i++
			continue
		}
		// 字符串内不处理注释
		if line[i] == '"' || line[i] == '\'' || line[i] == '`' {
			quote := line[i]
			b.WriteByte(line[i])
			i++
			for i < len(line) {
				if line[i] == '\\' && i+1 < len(line) {
					b.WriteByte(line[i])
					b.WriteByte(line[i+1])
					i += 2
					continue
				}
				b.WriteByte(line[i])
				if line[i] == quote {
					i++
					break
				}
				i++
			}
			continue
		}
		if i+1 < len(line) && line[i] == '/' && line[i+1] == '/' {
			// 行注释：丢弃剩余
			break
		}
		if i+1 < len(line) && line[i] == '/' && line[i+1] == '*' {
			*inBlock = true
			i += 2
			continue
		}
		b.WriteByte(line[i])
		i++
	}
	return b.String()
}
