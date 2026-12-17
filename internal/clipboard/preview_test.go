package clipboard

import "testing"

func TestVariableCommandPreview(t *testing.T) {
	for _, tc := range []struct {
		code, argument int
		commands       []EventCommand
		expected       string
	}{
		{355, 0, BuildScriptCommand(BuildHypmodScript("get", "校长约谈", "8")), `$hypmod.get("校长约谈");`},
		{355, 0, BuildScriptCommand(BuildHypmodScript("set", "校长约谈", "8")), `$hypmod.set("校长约谈", 8);`},
		{355, 0, BuildScriptCommand(BuildHypmodScript("add", "校长约谈", "8")), `$hypmod.add("校长约谈", 8);`},
		{111, 1, BuildConditionCommand(BuildConditionExpr("校长约谈", ">=", "8")), `$hypmod.get("校长约谈") >= 8`},
		{108, 0, BuildTEComment("校长约谈", ">=", "8"), `\TE{\hyp[校长约谈] >= 8}`},
	} {
		cmd := tc.commands[0]
		if cmd.Code != tc.code || cmd.Parameters[tc.argument] != tc.expected {
			t.Errorf("%+v，期望 %s", cmd, tc.expected)
		}
	}
}
