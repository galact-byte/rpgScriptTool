package service

import (
	"crypto/sha256"
	"encoding/json"
	"fmt"
	"path/filepath"
	"strings"

	"rpgScriptTool/internal/appstate"
	"rpgScriptTool/internal/eventview"
	"rpgScriptTool/internal/model"
	"rpgScriptTool/internal/parse"
	"rpgScriptTool/internal/storedb"
)

// EventService 事件管理 API。
type EventService struct {
	dialogue dialogueCache
	app      *appstate.App
}

// NewEventService 创建。
func NewEventService(app *appstate.App) *EventService {
	return &EventService{app: app}
}

// ListMapsWithVars 左上地图列表。
func (s *EventService) ListMapsWithVars() []model.MapSummary {
	return s.app.Store.ListMapsWithVars()
}

// ListEventsWithVars 左下事件列表。
func (s *EventService) ListEventsWithVars(mapID int) []model.EventSummary {
	return s.app.Store.ListEventsWithVars(mapID)
}

// GetEventDetail 完整事件 + 可读 XML。
func (s *EventService) GetEventDetail(mapID, eventID int) (model.EventDetail, error) {
	info := s.app.GetProject()
	if info == nil {
		return model.EventDetail{}, fmt.Errorf("尚未打开项目")
	}
	path := parse.MapFilePath(info.Root, mapID)
	fm, err := parse.LoadFullMap(path, mapID)
	if err != nil {
		return model.EventDetail{}, err
	}
	fe, err := fm.FindEvent(eventID)
	if err != nil {
		return model.EventDetail{}, err
	}
	mapName := s.app.Store.MapName(mapID)
	if mapName == "" {
		// 从 MapInfos 再试
		if names, e := parse.LoadMapInfos(info.MapInfos); e == nil {
			mapName = names[mapID]
		}
	}
	detail := model.EventDetail{
		MapID:     mapID,
		MapName:   mapName,
		EventID:   fe.ID,
		Name:      fe.Name,
		Note:      fe.Note,
		X:         fe.X,
		Y:         fe.Y,
		Variables: s.app.Store.VariablesForEvent(mapID, eventID),
	}
	detail.Revision, err = eventRevision(path, fe)
	if err != nil {
		return model.EventDetail{}, err
	}
	for i, p := range fe.Pages {
		pd := model.EventPageDetail{
			SourcePage:  i + 1,
			Index:       i,
			Conditions:  p.Conditions,
			Trigger:     p.Trigger,
			List:        p.List,
			Readable:    eventview.RenderPlain(p.List),
			ReadableXML: eventview.RenderXML(p.List),
		}
		detail.Pages = append(detail.Pages, pd)
	}
	return detail, nil
}

// GetSystemLists 开关/变量名。
func (s *EventService) GetSystemLists() (model.SystemLists, error) {
	info := s.app.GetProject()
	if info == nil {
		return model.SystemLists{}, fmt.Errorf("尚未打开项目")
	}
	return parse.LoadSystemLists(info.Root)
}

// ListCommonEvents 公共事件。
func (s *EventService) ListCommonEvents() ([]model.CommonEventSummary, error) {
	info := s.app.GetProject()
	if info == nil {
		return nil, fmt.Errorf("尚未打开项目")
	}
	return parse.LoadCommonEventSummaries(info.Root)
}

// ListAllMaps 全部地图（场所移动用，含无变量引用）。
func (s *EventService) ListAllMaps() ([]model.NamedID, error) {
	info := s.app.GetProject()
	if info == nil {
		return nil, fmt.Errorf("尚未打开项目")
	}
	return parse.LoadMapInfoList(info.Root)
}

// GetProjectDataLists 物品/武器/防具/角色等选择表。
func (s *EventService) GetProjectDataLists() (model.ProjectDataLists, error) {
	info := s.app.GetProject()
	if info == nil {
		return model.ProjectDataLists{}, fmt.Errorf("尚未打开项目")
	}
	return parse.LoadProjectDataLists(info.Root)
}

// ListAudioBGM 列出 audio/bgm 文件名。
func (s *EventService) ListAudioBGM() ([]model.AudioFile, error) {
	info := s.app.GetProject()
	if info == nil {
		return nil, fmt.Errorf("尚未打开项目")
	}
	return parse.ListAudioNames(info.Root, "bgm")
}

// ListAudioSE 列出 audio/se 文件名。
func (s *EventService) ListAudioSE() ([]model.AudioFile, error) {
	info := s.app.GetProject()
	if info == nil {
		return nil, fmt.Errorf("尚未打开项目")
	}
	return parse.ListAudioNames(info.Root, "se")
}

// ListAudioBGS 列出 audio/bgs 文件名。
func (s *EventService) ListAudioBGS() ([]model.AudioFile, error) {
	info := s.app.GetProject()
	if info == nil {
		return nil, fmt.Errorf("尚未打开项目")
	}
	return parse.ListAudioNames(info.Root, "bgs")
}

// ListAudioME 列出 audio/me 文件名。
func (s *EventService) ListAudioME() ([]model.AudioFile, error) {
	info := s.app.GetProject()
	if info == nil {
		return nil, fmt.Errorf("尚未打开项目")
	}
	return parse.ListAudioNames(info.Root, "me")
}

// LoadGraph 加载画布（默认 tab main）。
func (s *EventService) LoadGraph(tabID string) (model.GraphDocument, error) {
	if tabID == "" {
		tabID = "main"
	}
	info := s.app.GetProject()
	if info == nil {
		return model.GraphDocument{TabID: tabID, Title: "画布1", Nodes: []model.GraphNode{}, Edges: []model.GraphEdge{}}, nil
	}
	if s.app.DB == nil {
		return model.GraphDocument{TabID: tabID, Title: "画布1", Nodes: []model.GraphNode{}, Edges: []model.GraphEdge{}}, nil
	}
	title, payload, err := s.app.DB.LoadGraph(info.Root, tabID)
	if err != nil {
		return model.GraphDocument{}, err
	}
	if payload == "" {
		return model.GraphDocument{TabID: tabID, Title: title, Nodes: []model.GraphNode{}, Edges: []model.GraphEdge{}}, nil
	}
	var doc model.GraphDocument
	if err := json.Unmarshal([]byte(payload), &doc); err != nil {
		return model.GraphDocument{}, err
	}
	if doc.TabID == "" {
		doc.TabID = tabID
	}
	if doc.Title == "" {
		doc.Title = title
	}
	if doc.Nodes == nil {
		doc.Nodes = []model.GraphNode{}
	}
	if doc.Edges == nil {
		doc.Edges = []model.GraphEdge{}
	}
	if doc.Groups == nil {
		doc.Groups = []model.GraphGroup{}
	}
	return doc, nil
}

// SaveGraph 保存画布。
func (s *EventService) SaveGraph(doc model.GraphDocument) error {
	info := s.app.GetProject()
	if info == nil {
		return fmt.Errorf("尚未打开项目")
	}
	if s.app.DB == nil {
		return fmt.Errorf("数据库不可用")
	}
	if doc.TabID == "" {
		doc.TabID = "main"
	}
	if doc.Title == "" {
		doc.Title = "画布1"
	}
	b, err := json.Marshal(doc)
	if err != nil {
		return err
	}
	return s.app.DB.SaveGraph(info.Root, doc.TabID, doc.Title, string(b))
}

// GetMapLayout 返回地图宽高与事件格子占用。
func (s *EventService) GetMapLayout(mapID int) (model.MapLayout, error) {
	info := s.app.GetProject()
	if info == nil {
		return model.MapLayout{}, fmt.Errorf("尚未打开项目")
	}
	if mapID <= 0 {
		return model.MapLayout{}, fmt.Errorf("无效地图 ID")
	}
	path := parse.MapFilePath(info.Root, mapID)
	fm, err := parse.LoadFullMap(path, mapID)
	if err != nil {
		return model.MapLayout{}, err
	}
	mapName := s.app.Store.MapName(mapID)
	if mapName == "" {
		if names, e := parse.LoadMapInfos(info.MapInfos); e == nil {
			mapName = names[mapID]
		}
	}
	w, h := fm.Width, fm.Height
	if w <= 0 {
		w = 20
	}
	if h <= 0 {
		h = 15
	}
	fx, fy, ok := fm.FirstFreeTile()
	return model.MapLayout{
		MapID: mapID, MapName: mapName,
		Width: w, Height: h,
		Events: fm.EventTiles(),
		FreeX:  fx, FreeY: fy, HasFree: ok,
	}, nil
}

// ListMapEvents 返回指定地图的全部事件（id/名称/坐标，含无 hyp 引用）。
func (s *EventService) ListMapEvents(mapID int) ([]model.MapEventTile, error) {
	info := s.app.GetProject()
	if info == nil {
		return nil, fmt.Errorf("尚未打开项目")
	}
	if mapID <= 0 {
		return nil, fmt.Errorf("无效地图 ID")
	}
	path := parse.MapFilePath(info.Root, mapID)
	fm, err := parse.LoadFullMap(path, mapID)
	if err != nil {
		return nil, err
	}
	return fm.EventTiles(), nil
}

// CreateMapEvent 创建空事件并写回 Map。
func (s *EventService) CreateMapEvent(req model.CreateEventRequest) (model.CreateEventResult, error) {
	info := s.app.GetProject()
	if info == nil {
		return model.CreateEventResult{}, fmt.Errorf("尚未打开项目")
	}
	if req.MapID <= 0 {
		return model.CreateEventResult{}, fmt.Errorf("无效地图 ID")
	}
	path := parse.MapFilePath(info.Root, req.MapID)
	fm, err := parse.LoadFullMap(path, req.MapID)
	if err != nil {
		return model.CreateEventResult{}, err
	}
	newID := fm.MaxEventID() + 1
	if newID < 1 {
		newID = 1
	}
	name := strings.TrimSpace(req.Name)
	if name == "" {
		name = fmt.Sprintf("EV%03d", newID)
	}
	x, y := req.X, req.Y
	if req.AutoPlace || (x == 0 && y == 0 && fm.IsOccupied(0, 0, 0)) {
		fx, fy, ok := fm.FirstFreeTile()
		if !ok {
			return model.CreateEventResult{}, fmt.Errorf("地图已无空闲格子")
		}
		x, y = fx, fy
	}
	if err := fm.ValidateEventPosition(x, y, 0); err != nil {
		return model.CreateEventResult{}, err
	}
	ev := parse.EmptyEventRaw(newID, name, x, y)

	var snapID int64
	if req.Snapshot {
		if s.app.DB == nil {
			return model.CreateEventResult{}, fmt.Errorf("快照数据库不可用，未创建事件")
		}
		orig := fm.Original
		snapID, err = s.app.DB.CreateSnapshot(
			info.Root, "event-create",
			fmt.Sprintf("创建事件 Map%03d #%d %s", req.MapID, newID, name),
			"", name,
			[]storedb.SnapshotFile{{RelPath: relDataPath(req.MapID), Content: orig}},
			1,
		)
		if err != nil {
			return model.CreateEventResult{}, fmt.Errorf("快照失败: %w", err)
		}
	}

	was := s.app.IsWatching()
	s.app.StopWatch()
	fm.AppendEvent(ev)
	if err := fm.Save(); err != nil {
		if was {
			if watchErr := s.app.StartWatch(); watchErr != nil {
				return model.CreateEventResult{}, fmt.Errorf("保存事件失败，且恢复监听失败: %w", watchErr)
			}
		}
		return model.CreateEventResult{}, err
	}
	if was {
		if err := s.app.StartWatch(); err != nil {
			return model.CreateEventResult{}, fmt.Errorf("事件已保存，但恢复监听失败: %w", err)
		}
	}
	if err := s.app.StartIncrementalScan(info, []string{path}, func(model.ScanDoneEvent) {
		s.app.Emit("index:updated", map[string]interface{}{"eventCreated": newID})
	}); err != nil {
		return model.CreateEventResult{}, fmt.Errorf("事件已保存，但启动索引更新失败: %w", err)
	}

	return model.CreateEventResult{
		EventID: newID, Name: name, MapID: req.MapID,
		X: x, Y: y,
		SnapshotID: snapID, FilePath: relDataPath(req.MapID),
	}, nil
}

// UpdateMapEvent 写回事件编辑。
func (s *EventService) UpdateMapEvent(req model.UpdateEventRequest) (int64, error) {
	info := s.app.GetProject()
	if info == nil {
		return 0, fmt.Errorf("尚未打开项目")
	}
	path := parse.MapFilePath(info.Root, req.MapID)
	fm, err := parse.LoadFullMap(path, req.MapID)
	if err != nil {
		return 0, err
	}
	fe, err := fm.FindEvent(req.EventID)
	if err != nil {
		return 0, err
	}
	revision, err := eventRevision(path, fe)
	if err != nil {
		return 0, err
	}
	if revision != req.Revision {
		return 0, fmt.Errorf("事件保存冲突：工程或事件已变化，请保留草稿并重新加载")
	}
	for _, p := range req.Pages {
		if p.SourcePage < 0 || p.SourcePage > len(fe.Pages) {
			return 0, fmt.Errorf("事件页来源无效：%d", p.SourcePage)
		}
	}
	detail := model.EventDetail{
		MapID: req.MapID, EventID: req.EventID,
		Name: req.Name, Note: req.Note, X: req.X, Y: req.Y, Pages: req.Pages,
	}
	if detail.Name == "" {
		detail.Name = fe.Name
	}
	if err := fm.ValidateEventPosition(detail.X, detail.Y, req.EventID); err != nil {
		return 0, err
	}
	raw := parse.EventDetailToRaw(detail, fe.Raw)

	var snapID int64
	if req.Snapshot {
		if s.app.DB == nil {
			return 0, fmt.Errorf("快照数据库不可用，未保存事件")
		}
		orig := fm.Original
		snapID, err = s.app.DB.CreateSnapshot(
			info.Root, "event-update",
			fmt.Sprintf("更新事件 Map%03d #%d", req.MapID, req.EventID),
			"", detail.Name,
			[]storedb.SnapshotFile{{RelPath: relDataPath(req.MapID), Content: orig}},
			1,
		)
		if err != nil {
			return 0, err
		}
	}

	was := s.app.IsWatching()
	s.app.StopWatch()
	if err := fm.ReplaceEvent(req.EventID, raw); err != nil {
		if was {
			if watchErr := s.app.StartWatch(); watchErr != nil {
				return 0, fmt.Errorf("更新事件失败，且恢复监听失败: %w", watchErr)
			}
		}
		return 0, err
	}
	if err := fm.Save(); err != nil {
		if was {
			if watchErr := s.app.StartWatch(); watchErr != nil {
				return 0, fmt.Errorf("保存事件失败，且恢复监听失败: %w", watchErr)
			}
		}
		return 0, err
	}
	if was {
		if err := s.app.StartWatch(); err != nil {
			return 0, fmt.Errorf("事件已保存，但恢复监听失败: %w", err)
		}
	}
	if err := s.app.StartIncrementalScan(info, []string{path}, func(model.ScanDoneEvent) {
		s.app.Emit("index:updated", map[string]interface{}{"eventUpdated": req.EventID})
	}); err != nil {
		return 0, fmt.Errorf("事件已保存，但启动索引更新失败: %w", err)
	}
	return snapID, nil
}

// RenderCommandsPreview 预览可读 XML。
func (s *EventService) RenderCommandsPreview(list []model.EventCommandDTO) string {
	return eventview.RenderXML(list)
}

// TriggerLabels 触发条件选项。
func (s *EventService) TriggerLabels() []model.NamedID {
	return []model.NamedID{
		{ID: 0, Name: "行动按钮"},
		{ID: 1, Name: "玩家接触"},
		{ID: 2, Name: "事件接触"},
		{ID: 3, Name: "自动执行"},
		{ID: 4, Name: "并行处理"},
	}
}

func relDataPath(mapID int) string {
	return filepath.ToSlash(filepath.Join("data", fmt.Sprintf("Map%03d.json", mapID)))
}

func eventRevision(path string, fe *parse.FullEvent) (string, error) {
	pages, _ := fe.Raw["pages"].([]any)
	if len(pages) != len(fe.Pages) {
		return "", fmt.Errorf("事件页数据异常，无法安全确定来源")
	}
	// 路径隔离不同工程；仅散列当前事件，允许同图其他事件独立修改。
	data, err := json.Marshal([]any{filepath.Clean(path), fe.Raw})
	if err != nil {
		return "", err
	}
	return fmt.Sprintf("%x", sha256.Sum256(data)), nil
}
