package main

import (
	"embed"
	"log"

	"github.com/wailsapp/wails/v3/pkg/application"

	"rpgScriptTool/internal/appstate"
	"rpgScriptTool/internal/config"
	"rpgScriptTool/internal/model"
	"rpgScriptTool/internal/project"
	"rpgScriptTool/internal/service"
)

//go:embed all:frontend/dist
var assets embed.FS

func init() {
	application.RegisterEvent[model.ScanProgressEvent]("scan:progress")
	application.RegisterEvent[model.ScanDoneEvent]("scan:done")
	application.RegisterEvent[map[string]interface{}]("index:updated")
}

func main() {
	cfg := config.New("")
	state := appstate.New(cfg)

	appSvc := service.NewAppService(state)
	scanSvc := service.NewScanService(state)
	indexSvc := service.NewIndexService(state)
	clipSvc := service.NewClipboardService(state)
	eventSvc := service.NewEventService(state)

	app := application.New(application.Options{
		Name:        "rpgScriptTool",
		Description: "RPG Maker 变量/开关可视化管理工具",
		Services: []application.Service{
			application.NewService(appSvc),
			application.NewService(scanSvc),
			application.NewService(indexSvc),
			application.NewService(clipSvc),
			application.NewService(eventSvc),
		},
		Assets: application.AssetOptions{
			Handler: application.AssetFileServerFS(assets),
		},
		Mac: application.MacOptions{
			ApplicationShouldTerminateAfterLastWindowClosed: true,
		},
	})

	state.SetWails(app)

	app.Window.NewWithOptions(application.WebviewWindowOptions{
		Title:            "RPG Script Tool — 星笺工作区",
		Width:            1280,
		Height:           800,
		MinWidth:         960,
		MinHeight:        640,
		BackgroundColour: application.NewRGB(248, 250, 252),
		URL:              "/",
	})

	// 若配置中已有项目路径，启动时尝试恢复
	go func() {
		p := cfg.Get().ProjectPath
		if p == "" {
			return
		}
		info, err := project.Validate(p)
		if err != nil {
			// 移动电脑、盘符变更或项目被删除后不再反复尝试旧路径；
			// 下次由用户在引导页选择有效项目即可。
			_ = cfg.SetProjectPath("")
			return
		}
		if err := state.OpenProject(info); err != nil {
			state.Emit("scan:done", model.ScanDoneEvent{Error: err.Error()})
			return
		}
		state.Emit("index:updated", map[string]interface{}{"restored": true})
	}()

	if err := app.Run(); err != nil {
		log.Fatal(err)
	}
}
