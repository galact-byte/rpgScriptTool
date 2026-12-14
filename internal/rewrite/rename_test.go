package rewrite

import "testing"

func TestReplaceHypmodQuotes(t *testing.T) {
	src := `$hypmod.set("校长约谈",2); $hypmod.get('校长约谈'); $hypmod.add("校长约谈", 1)`
	out, n := ReplaceVariableName(src, "校长约谈", "新约谈")
	if n < 3 {
		t.Fatalf("n=%d out=%s", n, out)
	}
	if !containsAll(out, `$hypmod.set("新约谈",2)`, `$hypmod.get('新约谈')`, `$hypmod.add("新约谈", 1)`) {
		t.Fatal(out)
	}
	// 不应误伤其它名字
	src2 := `$hypmod.set("校长约谈X",1)`
	out2, n2 := ReplaceVariableName(src2, "校长约谈", "新约谈")
	if n2 != 0 {
		t.Fatalf("false positive: %s n=%d", out2, n2)
	}
}

func TestReplaceJSONEscaped(t *testing.T) {
	src := `{"code":355,"parameters":["$hypmod.set(\"校长约谈\",2);"]}`
	out, n := ReplaceVariableName(src, "校长约谈", "新约谈")
	if n != 1 {
		t.Fatalf("n=%d out=%s", n, out)
	}
	if !containsAll(out, `$hypmod.set(\"新约谈\",2)`) {
		t.Fatal(out)
	}
}

func TestReplaceTE(t *testing.T) {
	// 反序列化形态
	src := `\TE{\hyp[准备夜袭演讲会] == 1}`
	out, n := ReplaceVariableName(src, "准备夜袭演讲会", "夜袭准备")
	if n != 1 || !containsAll(out, `\hyp[夜袭准备]`) {
		t.Fatalf("n=%d out=%s", n, out)
	}
	// JSON 磁盘双重反斜杠
	src2 := `"parameters":["\\TE{\\hyp[准备夜袭演讲会] == 1}"]`
	out2, n2 := ReplaceVariableName(src2, "准备夜袭演讲会", "夜袭准备")
	if n2 != 1 || !containsAll(out2, `\\hyp[夜袭准备]`) {
		t.Fatalf("n=%d out=%s", n2, out2)
	}
}

func containsAll(s string, parts ...string) bool {
	for _, p := range parts {
		if !contains(s, p) {
			return false
		}
	}
	return true
}

func contains(s, sub string) bool {
	return len(s) >= len(sub) && (s == sub || len(sub) == 0 || indexOf(s, sub) >= 0)
}

func indexOf(s, sub string) int {
	for i := 0; i+len(sub) <= len(s); i++ {
		if s[i:i+len(sub)] == sub {
			return i
		}
	}
	return -1
}
