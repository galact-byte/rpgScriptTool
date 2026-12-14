package service

import (
	"fmt"
	"strings"

	"rpgScriptTool/internal/appstate"
	"rpgScriptTool/internal/clipboard"
)

// ClipboardService 脚本复制与 OLE 注入。
type ClipboardService struct {
	app *appstate.App
}

// NewClipboardService 创建。
func NewClipboardService(app *appstate.App) *ClipboardService {
	s := &ClipboardService{app: app}
	// 从配置恢复注入模式
	mode := app.Config.Get().InjectMode
	s.applyMode(mode)
	return s
}

// CopyScript 复制纯文本 $hypmod 脚本。
func (s *ClipboardService) CopyScript(op, name, value string) (string, error) {
	script := clipboard.BuildHypmodScript(op, name, value)
	if err := clipboard.CopyText(script); err != nil {
		return "", err
	}
	return script, nil
}

// InjectScriptEvent 注入 code 355 脚本事件块。
func (s *ClipboardService) InjectScriptEvent(op, name, value string) error {
	script := clipboard.BuildHypmodScript(op, name, value)
	cmds := clipboard.BuildScriptCommand(script)
	return clipboard.InjectEventCommands(cmds, s.format())
}

// InjectConditionEvent 注入 code 111 条件分支。
func (s *ClipboardService) InjectConditionEvent(name, op, value string) error {
	if op == "" {
		op = "=="
	}
	expr := clipboard.BuildConditionExpr(name, op, value)
	cmds := clipboard.BuildConditionCommand(expr)
	return clipboard.InjectEventCommands(cmds, s.format())
}

// InjectTEComment 注入 TE 注释开关。
func (s *ClipboardService) InjectTEComment(name, op, value string) error {
	if op == "" {
		op = "=="
	}
	if strings.TrimSpace(value) == "" {
		return fmt.Errorf("TE 开关需要数值")
	}
	cmds := clipboard.BuildTEComment(name, op, value)
	return clipboard.InjectEventCommands(cmds, s.format())
}

// CopyText 复制任意文本到剪贴板。
func (s *ClipboardService) CopyText(text string) error {
	return clipboard.CopyText(text)
}

// PreviewScript 仅预览不复制。
func (s *ClipboardService) PreviewScript(op, name, value string) string {
	return clipboard.BuildHypmodScript(op, name, value)
}

// GetOLEStatus 返回当前 OLE bin 与注入模式状态。
func (s *ClipboardService) GetOLEStatus() clipboard.OLEStatus {
	st := clipboard.Status()
	// 同步配置中的模式显示
	if m := s.app.Config.Get().InjectMode; m != "" {
		st.InjectMode = m
	}
	return st
}

// CaptureOLEFromClipboard 从剪贴板捕获 DataObject / OlePrivateData（参考 daochu.py）。
// 使用前请在 RPG Maker 事件编辑器中复制任意事件命令（Ctrl+C）。
func (s *ClipboardService) CaptureOLEFromClipboard() (clipboard.DumpResult, error) {
	return clipboard.DumpOLEFromClipboard()
}

// ClearCapturedOLE 清除用户捕获的 bin，回退到内嵌默认。
func (s *ClipboardService) ClearCapturedOLE() error {
	return clipboard.ClearUserBins()
}

// SetInjectMode 设置注入模式：auto | perfect | fallback，并持久化。
func (s *ClipboardService) SetInjectMode(mode string) (clipboard.OLEStatus, error) {
	m := s.applyMode(mode)
	if err := s.app.Config.SetInjectMode(m); err != nil {
		return clipboard.Status(), err
	}
	return s.GetOLEStatus(), nil
}

func (s *ClipboardService) applyMode(mode string) string {
	m := strings.ToLower(strings.TrimSpace(mode))
	switch m {
	case "perfect":
		clipboard.SetInjectMode(clipboard.ModePerfect)
	case "fallback":
		clipboard.SetInjectMode(clipboard.ModeFallback)
	default:
		m = "auto"
		clipboard.SetInjectMode(clipboard.ModeAuto)
	}
	return m
}

func (s *ClipboardService) format() clipboard.Format {
	cfg := s.app.Config.Get()
	if cfg.ClipboardFormat == "mv" {
		return clipboard.FormatMV
	}
	return clipboard.FormatMZ
}
