package model

// CallKind 描述变量被引用的方式。
type CallKind string

const (
	CallScriptSet CallKind = "script_set"
	CallScriptGet CallKind = "script_get"
	CallScriptAdd CallKind = "script_add"
	CallCondition CallKind = "condition"
	CallTESwitch  CallKind = "te_switch"
	CallJSSource  CallKind = "js_source"
)

// VariableCall 单次变量调用记录。
type VariableCall struct {
	Variable   string   `json:"variable"`
	Kind       CallKind `json:"kind"`
	Operator   string   `json:"operator"`
	Value      string   `json:"value"`
	SourceType string   `json:"sourceType"` // map | common | js
	MapID      int      `json:"mapId"`
	MapName    string   `json:"mapName"`
	EventID    int      `json:"eventId"`
	EventName  string   `json:"eventName"`
	PageIndex  int      `json:"pageIndex"`
	LineNo     int      `json:"lineNo"`
	FilePath   string   `json:"filePath"`
	Raw        string   `json:"raw"`
}

// VariableSummary 变量汇总信息（列表用，轻量）。
type VariableSummary struct {
	Name      string     `json:"name"`
	CallCount int        `json:"callCount"`
	SetCount  int        `json:"setCount"`
	GetCount  int        `json:"getCount"`
	CondCount int        `json:"condCount"`
	TECount   int        `json:"teCount"`
	JSCount   int        `json:"jsCount"`
	EstValue  string     `json:"estValue"`
	Kinds     []CallKind `json:"kinds"`
	Manual    bool       `json:"manual"`
	// PreviousNames 历史曾用名（最近的在前）。
	PreviousNames []string `json:"previousNames"`
}

// DashboardDTO 看板汇总。
type DashboardDTO struct {
	ProjectPath  string            `json:"projectPath"`
	LastScanAt   string            `json:"lastScanAt"`
	FileCount    int               `json:"fileCount"`
	VariableCount int              `json:"variableCount"`
	CallCount    int               `json:"callCount"`
	Watching     bool              `json:"watching"`
	Scanning     bool              `json:"scanning"`
	TopVariables []VariableSummary `json:"topVariables"`
	KindStats    map[string]int    `json:"kindStats"`
}

// ScanStatus 扫描进度。
type ScanStatus struct {
	Scanning    bool   `json:"scanning"`
	Scanned     int    `json:"scanned"`
	Total       int    `json:"total"`
	CurrentFile string `json:"currentFile"`
	LastError   string `json:"lastError"`
	LastScanAt  string `json:"lastScanAt"`
	DurationMs  int64  `json:"durationMs"`
}

// ScanProgressEvent 扫描进度事件载荷。
type ScanProgressEvent struct {
	Scanned     int    `json:"scanned"`
	Total       int    `json:"total"`
	CurrentFile string `json:"currentFile"`
}

// ScanDoneEvent 扫描完成事件载荷。
type ScanDoneEvent struct {
	VariableCount int   `json:"variableCount"`
	FileCount     int   `json:"fileCount"`
	CallCount     int   `json:"callCount"`
	DurationMs    int64 `json:"durationMs"`
	Error         string `json:"error,omitempty"`
}

// FileScanResult 单文件解析结果（内部流水线用）。
type FileScanResult struct {
	FilePath string
	MD5      string
	Calls    []VariableCall
	Err      error
}

// Config 持久化配置。
type Config struct {
	ProjectPath     string   `json:"projectPath"`
	JSExclude       []string `json:"jsExclude"`
	ClipboardFormat string   `json:"clipboardFormat"` // mz | mv
	InjectMode      string   `json:"injectMode"`      // auto | perfect | fallback
	LastScanAt      string   `json:"lastScanAt"`
}

// DefaultConfig 返回默认配置。
func DefaultConfig() Config {
	return Config{
		ProjectPath:     "",
		JSExclude:       []string{"js/libs"},
		ClipboardFormat: "mz",
		InjectMode:      "auto",
		LastScanAt:      "",
	}
}
