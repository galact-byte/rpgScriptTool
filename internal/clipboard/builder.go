package clipboard

import (
	_ "embed"
	"encoding/json"
	"fmt"
	"os"
	"path/filepath"
	"strings"
	"sync"
)

//go:embed assets/DataObject.bin
var embeddedDataObject []byte

//go:embed assets/OlePrivateData.bin
var embeddedOlePrivate []byte

// Format 剪贴板事件格式。
type Format string

const (
	FormatMZ Format = "mz"
	FormatMV Format = "mv"
)

// InjectMode 注入策略。
type InjectMode string

const (
	// ModeAuto：有有效 OLE bin 用完美注入，否则回退纯净注入。
	ModeAuto InjectMode = "auto"
	// ModePerfect：强制三格式 OLE 注入（需 bin）。
	ModePerfect InjectMode = "perfect"
	// ModeFallback：仅自定义格式 + Unicode 文本（huitui 保底）。
	ModeFallback InjectMode = "fallback"
)

// EventCommand 生成的事件指令。
type EventCommand struct {
	Code       int           `json:"code"`
	Indent     int           `json:"indent"`
	Parameters []interface{} `json:"parameters"`
}

// OLEStatus OLE bin 状态。
type OLEStatus struct {
	DataObjectSource string `json:"dataObjectSource"` // user | embedded | missing
	DataObjectBytes  int    `json:"dataObjectBytes"`
	OlePrivateSource string `json:"olePrivateSource"`
	OlePrivateBytes  int    `json:"olePrivateBytes"`
	UserDir          string `json:"userDir"`
	CanPerfect       bool   `json:"canPerfect"`
	InjectMode       string `json:"injectMode"`
}

// DumpResult 从剪贴板导出结果。
type DumpResult struct {
	OK               bool   `json:"ok"`
	Message          string `json:"message"`
	DataObjectBytes  int    `json:"dataObjectBytes"`
	OlePrivateBytes  int    `json:"olePrivateBytes"`
	DataObjectPath   string `json:"dataObjectPath"`
	OlePrivatePath   string `json:"olePrivatePath"`
	HasDataObject    bool   `json:"hasDataObject"`
	HasOlePrivate    bool   `json:"hasOlePrivate"`
}

var (
	storeMu   sync.RWMutex
	userDir   string
	userDO    []byte
	userOP    []byte
	modePref  InjectMode = ModeAuto
)

func init() {
	// 默认用户目录：%AppData%/rpgScriptTool/clipboard
	base, err := os.UserConfigDir()
	if err != nil || base == "" {
		base = "."
	}
	SetUserDir(filepath.Join(base, "rpgScriptTool", "clipboard"))
	_ = LoadUserBins()
}

// SetUserDir 设置用户 bin 目录并尝试加载。
func SetUserDir(dir string) {
	storeMu.Lock()
	userDir = dir
	storeMu.Unlock()
}

// UserDir 返回当前用户 bin 目录。
func UserDir() string {
	storeMu.RLock()
	defer storeMu.RUnlock()
	return userDir
}

// SetInjectMode 设置注入模式偏好。
func SetInjectMode(m InjectMode) {
	storeMu.Lock()
	defer storeMu.Unlock()
	switch m {
	case ModePerfect, ModeFallback, ModeAuto:
		modePref = m
	default:
		modePref = ModeAuto
	}
}

// GetInjectMode 当前模式。
func GetInjectMode() InjectMode {
	storeMu.RLock()
	defer storeMu.RUnlock()
	return modePref
}

// LoadUserBins 从用户目录加载 DataObject / OlePrivateData。
func LoadUserBins() error {
	storeMu.Lock()
	dir := userDir
	storeMu.Unlock()

	doPath := filepath.Join(dir, "DataObject.bin")
	opPath := filepath.Join(dir, "OlePrivateData.bin")

	var do, op []byte
	if b, err := os.ReadFile(doPath); err == nil && len(b) > 0 {
		do = b
	}
	if b, err := os.ReadFile(opPath); err == nil && len(b) > 0 {
		op = b
	}

	storeMu.Lock()
	userDO = do
	userOP = op
	storeMu.Unlock()
	return nil
}

// ClearUserBins 删除用户 bin，回退到内嵌。
func ClearUserBins() error {
	storeMu.RLock()
	dir := userDir
	storeMu.RUnlock()
	_ = os.Remove(filepath.Join(dir, "DataObject.bin"))
	_ = os.Remove(filepath.Join(dir, "OlePrivateData.bin"))
	storeMu.Lock()
	userDO = nil
	userOP = nil
	storeMu.Unlock()
	return nil
}

// resolveOLE 返回实际使用的 OLE 字节与来源。
func resolveOLE() (do []byte, doSrc string, op []byte, opSrc string) {
	storeMu.RLock()
	udo, uop := userDO, userOP
	storeMu.RUnlock()

	if len(udo) > 0 {
		do, doSrc = udo, "user"
	} else if len(embeddedDataObject) > 0 {
		do, doSrc = embeddedDataObject, "embedded"
	} else {
		doSrc = "missing"
	}
	if len(uop) > 0 {
		op, opSrc = uop, "user"
	} else if len(embeddedOlePrivate) > 0 {
		op, opSrc = embeddedOlePrivate, "embedded"
	} else {
		opSrc = "missing"
	}
	return
}

// Status 返回 OLE 资源状态。
func Status() OLEStatus {
	do, doSrc, op, opSrc := resolveOLE()
	mode := GetInjectMode()
	can := len(do) > 0 && len(op) > 0
	return OLEStatus{
		DataObjectSource: doSrc,
		DataObjectBytes:  len(do),
		OlePrivateSource: opSrc,
		OlePrivateBytes:  len(op),
		UserDir:          UserDir(),
		CanPerfect:       can,
		InjectMode:       string(mode),
	}
}

func eventFormatName(fmt Format) string {
	switch fmt {
	case FormatMV:
		return "application/rpgmv-EventCommand"
	default:
		return "application/rpgmz-EventCommand"
	}
}

// BuildScriptCommand 生成 code 355 脚本命令。
func BuildScriptCommand(script string) []EventCommand {
	if !strings.HasSuffix(script, ";") {
		script = script + ";"
	}
	return []EventCommand{
		{Code: 355, Indent: 0, Parameters: []interface{}{script}},
	}
}

// BuildConditionCommand 生成 code 111 脚本条件。
func BuildConditionCommand(expr string) []EventCommand {
	return []EventCommand{
		{Code: 111, Indent: 0, Parameters: []interface{}{12, expr}},
		{Code: 0, Indent: 1, Parameters: []interface{}{}},
		{Code: 412, Indent: 0, Parameters: []interface{}{}},
	}
}

// BuildTEComment 生成 code 108 TE 注释。
func BuildTEComment(varName, op, value string) []EventCommand {
	text := fmt.Sprintf(`\TE{\hyp[%s] %s %s}`, varName, op, value)
	return []EventCommand{
		{Code: 108, Indent: 0, Parameters: []interface{}{text}},
	}
}

// BuildHypmodScript 生成 $hypmod 语句。
func BuildHypmodScript(op, name, value string) string {
	op = strings.ToLower(strings.TrimSpace(op))
	switch op {
	case "get":
		return fmt.Sprintf(`$hypmod.get("%s")`, name)
	case "add":
		return fmt.Sprintf(`$hypmod.add("%s", %s)`, name, value)
	default:
		return fmt.Sprintf(`$hypmod.set("%s", %s)`, name, value)
	}
}

// BuildConditionExpr 生成条件表达式。
func BuildConditionExpr(name, op, value string) string {
	return fmt.Sprintf(`$hypmod.get("%s") %s %s`, name, op, value)
}

// CommandsToJSON 将命令序列化为 JSON 字符串（无 NUL）。
func CommandsToJSON(cmds []EventCommand) (string, error) {
	b, err := json.Marshal(cmds)
	if err != nil {
		return "", err
	}
	return string(b), nil
}

// CommandsToJSONBytes 将命令序列化为带 NUL 结尾的 UTF-8 JSON。
func CommandsToJSONBytes(cmds []EventCommand) ([]byte, error) {
	s, err := CommandsToJSON(cmds)
	if err != nil {
		return nil, err
	}
	return append([]byte(s), 0), nil
}

// InjectEventCommands 注入事件命令（按模式自动/完美/回退）。
func InjectEventCommands(cmds []EventCommand, format Format) error {
	payload, err := CommandsToJSONBytes(cmds)
	if err != nil {
		return err
	}
	jsonStr, err := CommandsToJSON(cmds)
	if err != nil {
		return err
	}

	mode := GetInjectMode()
	do, _, op, _ := resolveOLE()
	canPerfect := len(do) > 0 && len(op) > 0

	switch mode {
	case ModeFallback:
		return injectFallback(eventFormatName(format), jsonStr)
	case ModePerfect:
		if !canPerfect {
			return fmt.Errorf("缺少 DataObject/OlePrivateData，请先从 RPG Maker 复制事件后捕获 OLE bin，或改用回退模式")
		}
		return injectOLE(map[string][]byte{
			"DataObject":            do,
			eventFormatName(format): payload,
			"Ole Private Data":      op,
		})
	default: // auto
		if canPerfect {
			if err := injectOLE(map[string][]byte{
				"DataObject":            do,
				eventFormatName(format): payload,
				"Ole Private Data":      op,
			}); err == nil {
				return nil
			}
			// 完美注入失败则回退
		}
		return injectFallback(eventFormatName(format), jsonStr)
	}
}

// DumpOLEFromClipboard 从当前剪贴板导出 DataObject / Ole Private Data（参考 daochu.py）。
// 请先在 RPG Maker 事件编辑器中复制任意事件命令，再调用本函数。
func DumpOLEFromClipboard() (DumpResult, error) {
	dir := UserDir()
	if err := os.MkdirAll(dir, 0o755); err != nil {
		return DumpResult{}, fmt.Errorf("创建目录失败: %w", err)
	}
	doPath := filepath.Join(dir, "DataObject.bin")
	opPath := filepath.Join(dir, "OlePrivateData.bin")

	doData, doOK, doErr := readClipboardFormat("DataObject")
	opData, opOK, opErr := readClipboardFormat("Ole Private Data")

	res := DumpResult{
		DataObjectPath: doPath,
		OlePrivatePath: opPath,
	}

	if doOK && len(doData) > 0 {
		if err := os.WriteFile(doPath, doData, 0o644); err != nil {
			return res, fmt.Errorf("写入 DataObject.bin 失败: %w", err)
		}
		res.HasDataObject = true
		res.DataObjectBytes = len(doData)
	}
	if opOK && len(opData) > 0 {
		if err := os.WriteFile(opPath, opData, 0o644); err != nil {
			return res, fmt.Errorf("写入 OlePrivateData.bin 失败: %w", err)
		}
		res.HasOlePrivate = true
		res.OlePrivateBytes = len(opData)
	}

	_ = LoadUserBins()

	if res.HasDataObject && res.HasOlePrivate {
		res.OK = true
		res.Message = fmt.Sprintf("已捕获 OLE 数据（DataObject %d 字节，OlePrivate %d 字节），完美注入已可用",
			res.DataObjectBytes, res.OlePrivateBytes)
		return res, nil
	}

	// 部分成功
	if res.HasDataObject || res.HasOlePrivate {
		res.OK = false
		missing := []string{}
		if !res.HasDataObject {
			missing = append(missing, "DataObject")
		}
		if !res.HasOlePrivate {
			missing = append(missing, "Ole Private Data")
		}
		res.Message = fmt.Sprintf("仅捕获到部分格式，缺少：%s。请在 RPG Maker 事件窗口选中命令后 Ctrl+C，再重试捕获。",
			strings.Join(missing, ", "))
		return res, nil
	}

	errMsg := "剪贴板中未找到 DataObject / Ole Private Data"
	if doErr != nil {
		errMsg += "；DataObject: " + doErr.Error()
	}
	if opErr != nil {
		errMsg += "；OlePrivate: " + opErr.Error()
	}
	errMsg += "。请先在 RPG Maker MZ 事件编辑器中复制任意事件命令（Ctrl+C），再点击捕获。"
	res.OK = false
	res.Message = errMsg
	return res, nil
}

// CopyText 复制纯文本到系统剪贴板。
func CopyText(text string) error {
	return copyText(text)
}
