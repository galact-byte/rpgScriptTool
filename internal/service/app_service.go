package service

import (
	"rpgScriptTool/internal/appstate"
	"rpgScriptTool/internal/model"
	"rpgScriptTool/internal/project"
)

// AppService 项目与配置相关 API。
type AppService struct {
	app *appstate.App
}

// NewAppService 创建服务。
func NewAppService(app *appstate.App) *AppService {
	return &AppService{app: app}
}

// GetConfig 返回当前配置。
func (s *AppService) GetConfig() model.Config {
	return s.app.Config.Get()
}

// SelectProjectDir 打开原生目录选择器。
func (s *AppService) SelectProjectDir() (string, error) {
	wapp := s.app.WailsApp()
	if wapp == nil {
		return "", nil
	}
	result, err := wapp.Dialog.OpenFile().
		SetTitle("选择 RPG Maker 项目根目录").
		CanChooseDirectories(true).
		CanChooseFiles(false).
		PromptForSingleSelection()
	if err != nil {
		return "", err
	}
	return result, nil
}

// OpenProject 校验并打开项目，成功后自动全量扫描并开启监听。
func (s *AppService) OpenProject(path string) (model.DashboardDTO, error) {
	info, err := project.Validate(path)
	if err != nil {
		return model.DashboardDTO{}, err
	}
	if err := s.app.OpenProject(info); err != nil {
		return model.DashboardDTO{}, err
	}
	return s.app.Store.Dashboard(info.Root, s.app.IsWatching(), s.app.Scanner.IsScanning()), nil
}

// UpdateExcludePaths 更新 JS 排除路径。
func (s *AppService) UpdateExcludePaths(paths []string) error {
	return s.app.Config.SetJSExclude(paths)
}

// SetClipboardFormat 设置 mz/mv。
func (s *AppService) SetClipboardFormat(format string) error {
	if format != "mz" && format != "mv" {
		format = "mz"
	}
	return s.app.Config.SetClipboardFormat(format)
}

// GetDashboard 看板数据。
// 只有当项目真正加载成功时才报告路径；不能回退到 config 里存的旧路径，
// 否则换机器/路径失效时会把失效项目当成"已打开"，遮住选择项目引导页。
func (s *AppService) GetDashboard() model.DashboardDTO {
	path := ""
	if p := s.app.GetProject(); p != nil {
		path = p.Root
	}
	return s.app.Store.Dashboard(path, s.app.IsWatching(), s.app.Scanner.IsScanning())
}
