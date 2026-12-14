package service

import (
	"rpgScriptTool/internal/appstate"
	"rpgScriptTool/internal/model"
)

// ScanService 扫描与监听 API。
type ScanService struct {
	app *appstate.App
}

// NewScanService 创建。
func NewScanService(app *appstate.App) *ScanService {
	return &ScanService{app: app}
}

// StartFullScan 启动全量扫描。
func (s *ScanService) StartFullScan() error {
	return s.app.StartFullScan()
}

// GetScanStatus 扫描状态。
func (s *ScanService) GetScanStatus() model.ScanStatus {
	return s.app.Scanner.Status()
}

// StartWatch 开启文件监听。
func (s *ScanService) StartWatch() error {
	return s.app.StartWatch()
}

// StopWatch 停止文件监听。
func (s *ScanService) StopWatch() {
	s.app.StopWatch()
}

// IsWatching 是否监听中。
func (s *ScanService) IsWatching() bool {
	return s.app.IsWatching()
}
