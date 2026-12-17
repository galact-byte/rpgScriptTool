package parse

import (
	"bytes"
	"fmt"
	"maps"
	"os"
	"path/filepath"
	"sort"
	"strings"
	"sync"

	"rpgScriptTool/internal/model"
)

// FullMap 完整地图（保留原始 map 以便写回）。
type FullMap struct {
	Original []byte
	Raw      map[string]interface{}
	Events   []interface{} // 含 null
	FilePath string
	MapID    int
	Width    int
	Height   int
}

// FullEvent 完整事件。
type FullEvent struct {
	ID    int
	Name  string
	Note  string
	X     int
	Y     int
	Pages []FullPage
	Raw   map[string]interface{}
}

// FullPage 完整事件页。
type FullPage struct {
	Conditions model.PageConditions
	Trigger    int
	List       []model.EventCommandDTO
	Raw        map[string]interface{}
}

// LoadFullMap 加载整张地图 JSON。
func LoadFullMap(absPath string, mapID int) (*FullMap, error) {
	data, err := os.ReadFile(absPath)
	if err != nil {
		return nil, err
	}
	var raw map[string]interface{}
	if err := json.Unmarshal(data, &raw); err != nil {
		return nil, err
	}
	var events []interface{}
	if e, ok := raw["events"].([]interface{}); ok {
		events = e
	}
	return &FullMap{
		Original: data,
		Raw:      raw,
		Events:   events,
		FilePath: absPath,
		MapID:    mapID,
		Width:    toInt(raw["width"]),
		Height:   toInt(raw["height"]),
	}, nil
}

// OccupiedTiles 返回已有事件占用的 (x,y) 集合；key = y*width+x，同时返回格子摘要。
func (m *FullMap) EventTiles() []model.MapEventTile {
	out := make([]model.MapEventTile, 0)
	for _, item := range m.Events {
		if item == nil {
			continue
		}
		em, ok := item.(map[string]interface{})
		if !ok {
			continue
		}
		id := toInt(em["id"])
		if id <= 0 {
			continue
		}
		out = append(out, model.MapEventTile{
			EventID: id,
			Name:    asString(em["name"]),
			X:       toInt(em["x"]),
			Y:       toInt(em["y"]),
		})
	}
	return out
}

// ValidateEventPosition 校验事件坐标在地图范围内且未与其他事件重叠。
// excludeID>0 时忽略该事件，用于更新既有事件的位置。
func (m *FullMap) ValidateEventPosition(x, y, excludeID int) error {
	if x < 0 || y < 0 || x >= m.Width || y >= m.Height {
		return fmt.Errorf("坐标 (%d,%d) 超出地图范围（%d×%d）", x, y, m.Width, m.Height)
	}
	if m.IsOccupied(x, y, excludeID) {
		return fmt.Errorf("坐标 (%d,%d) 已有事件，请选择空闲格子", x, y)
	}
	return nil
}

// IsOccupied 指定格子是否已有事件（excludeID>0 时忽略该事件，用于重定位自身）。
func (m *FullMap) IsOccupied(x, y, excludeID int) bool {
	for _, item := range m.Events {
		if item == nil {
			continue
		}
		em, ok := item.(map[string]interface{})
		if !ok {
			continue
		}
		id := toInt(em["id"])
		if id <= 0 || (excludeID > 0 && id == excludeID) {
			continue
		}
		if toInt(em["x"]) == x && toInt(em["y"]) == y {
			return true
		}
	}
	return false
}

// FirstFreeTile 从 (0,0) 开始扫描第一个空闲格子。
func (m *FullMap) FirstFreeTile() (x, y int, ok bool) {
	w, h := m.Width, m.Height
	if w <= 0 {
		w = 20
	}
	if h <= 0 {
		h = 15
	}
	for yy := 0; yy < h; yy++ {
		for xx := 0; xx < w; xx++ {
			if !m.IsOccupied(xx, yy, 0) {
				return xx, yy, true
			}
		}
	}
	return 0, 0, false
}

// FindEvent 按 ID 找事件。
func (m *FullMap) FindEvent(eventID int) (*FullEvent, error) {
	for _, item := range m.Events {
		if item == nil {
			continue
		}
		em, ok := item.(map[string]interface{})
		if !ok {
			continue
		}
		if toInt(em["id"]) != eventID {
			continue
		}
		return parseFullEvent(em), nil
	}
	return nil, fmt.Errorf("事件 #%d 不存在", eventID)
}

// MaxEventID 最大事件 ID。
func (m *FullMap) MaxEventID() int {
	max := 0
	for _, item := range m.Events {
		if item == nil {
			continue
		}
		if em, ok := item.(map[string]interface{}); ok {
			if id := toInt(em["id"]); id > max {
				max = id
			}
		}
	}
	return max
}

// AppendEvent 追加新事件到 events。
func (m *FullMap) AppendEvent(ev map[string]interface{}) {
	m.Events = append(m.Events, ev)
	m.Raw["events"] = m.Events
}

// ReplaceEvent 替换指定 ID 事件。
func (m *FullMap) ReplaceEvent(eventID int, ev map[string]interface{}) error {
	for i, item := range m.Events {
		if item == nil {
			continue
		}
		if em, ok := item.(map[string]interface{}); ok && toInt(em["id"]) == eventID {
			m.Events[i] = ev
			m.Raw["events"] = m.Events
			return nil
		}
	}
	return fmt.Errorf("事件 #%d 不存在", eventID)
}

var mapCommit sync.Mutex

// Save 在替换前验证整张地图，避免丢掉加载后其他事件的改动。
func (m *FullMap) Save() error {
	m.Raw["events"] = m.Events
	data, err := json.MarshalIndent(m.Raw, "", "  ")
	if err != nil {
		return err
	}
	f, err := os.CreateTemp(filepath.Dir(m.FilePath), ".event-*.tmp")
	if err != nil {
		return err
	}
	defer os.Remove(f.Name())
	if _, err = f.Write(data); err == nil {
		err = f.Sync()
	}
	if closeErr := f.Close(); err == nil {
		err = closeErr
	}
	if err != nil {
		return err
	}
	mapCommit.Lock()
	defer mapCommit.Unlock()
	current, err := os.ReadFile(m.FilePath)
	if err != nil {
		return err
	}
	if !bytes.Equal(current, m.Original) {
		return fmt.Errorf("地图保存冲突：文件已被修改，请重新加载")
	}
	if err = os.Rename(f.Name(), m.FilePath); err != nil {
		return err
	}
	m.Original = data
	return nil
}

func parseFullEvent(em map[string]interface{}) *FullEvent {
	fe := &FullEvent{
		ID:   toInt(em["id"]),
		Name: asString(em["name"]),
		Note: asString(em["note"]),
		X:    toInt(em["x"]),
		Y:    toInt(em["y"]),
		Raw:  em,
	}
	pages, _ := em["pages"].([]interface{})
	for _, p := range pages {
		pm, ok := p.(map[string]interface{})
		if !ok {
			continue
		}
		fe.Pages = append(fe.Pages, parseFullPage(pm))
	}
	return fe
}

func parseFullPage(pm map[string]interface{}) FullPage {
	fp := FullPage{
		Trigger: toInt(pm["trigger"]),
		Raw:     pm,
	}
	if cm, ok := pm["conditions"].(map[string]interface{}); ok {
		fp.Conditions = model.PageConditions{
			Switch1ID:       toInt(cm["switch1Id"]),
			Switch1Valid:    asBool(cm["switch1Valid"]),
			Switch2ID:       toInt(cm["switch2Id"]),
			Switch2Valid:    asBool(cm["switch2Valid"]),
			VariableID:      toInt(cm["variableId"]),
			VariableValid:   asBool(cm["variableValid"]),
			VariableValue:   toInt(cm["variableValue"]),
			SelfSwitchCh:    asString(cm["selfSwitchCh"]),
			SelfSwitchValid: asBool(cm["selfSwitchValid"]),
			ActorID:         toInt(cm["actorId"]),
			ActorValid:      asBool(cm["actorValid"]),
			ItemID:          toInt(cm["itemId"]),
			ItemValid:       asBool(cm["itemValid"]),
		}
	}
	if list, ok := pm["list"].([]interface{}); ok {
		for _, c := range list {
			cm, ok := c.(map[string]interface{})
			if !ok {
				continue
			}
			dto := model.EventCommandDTO{
				Code:   toInt(cm["code"]),
				Indent: toInt(cm["indent"]),
			}
			if params, ok := cm["parameters"].([]interface{}); ok {
				dto.Parameters = params
			}
			fp.List = append(fp.List, dto)
		}
	}
	return fp
}

// EmptyEventRaw 创建默认空事件对象。
func EmptyEventRaw(id int, name string, x, y int) map[string]interface{} {
	if name == "" {
		name = fmt.Sprintf("EV%03d", id)
	}
	return map[string]interface{}{
		"id":   id,
		"name": name,
		"note": "",
		"x":    x,
		"y":    y,
		"pages": []interface{}{
			DefaultPageRaw(),
		},
	}
}

// DefaultPageRaw 默认事件页。
func DefaultPageRaw() map[string]interface{} {
	return map[string]interface{}{
		"conditions": map[string]interface{}{
			"actorId": 1, "actorValid": false,
			"itemId": 1, "itemValid": false,
			"selfSwitchCh": "A", "selfSwitchValid": false,
			"switch1Id": 1, "switch1Valid": false,
			"switch2Id": 1, "switch2Valid": false,
			"variableId": 1, "variableValid": false, "variableValue": 0,
		},
		"directionFix": false,
		"image": map[string]interface{}{
			"characterIndex": 0, "characterName": "", "direction": 2, "pattern": 0, "tileId": 0,
		},
		"list": []interface{}{
			map[string]interface{}{"code": 0, "indent": 0, "parameters": []interface{}{}},
		},
		"moveFrequency": 3,
		"moveRoute": map[string]interface{}{
			"list": []interface{}{
				map[string]interface{}{"code": 0, "parameters": []interface{}{}},
			},
			"repeat": true, "skippable": false, "wait": false,
		},
		"moveSpeed": 3, "moveType": 0,
		"priorityType": 1, "stepAnime": false, "through": false,
		"trigger": 0, "walkAnime": true,
	}
}

// PageDetailToRaw 将编辑后的页写回 raw（合并 list/conditions/trigger）。
func PageDetailToRaw(page model.EventPageDetail, base map[string]interface{}) map[string]interface{} {
	if base == nil {
		base = DefaultPageRaw()
	}
	// copy shallow
	out := map[string]interface{}{}
	for k, v := range base {
		out[k] = v
	}
	c := page.Conditions
	conditions := map[string]any{}
	if original, ok := base["conditions"].(map[string]any); ok {
		maps.Copy(conditions, original)
	}
	maps.Copy(conditions, map[string]interface{}{
		"actorId": c.ActorID, "actorValid": c.ActorValid,
		"itemId": c.ItemID, "itemValid": c.ItemValid,
		"selfSwitchCh": c.SelfSwitchCh, "selfSwitchValid": c.SelfSwitchValid,
		"switch1Id": c.Switch1ID, "switch1Valid": c.Switch1Valid,
		"switch2Id": c.Switch2ID, "switch2Valid": c.Switch2Valid,
		"variableId": c.VariableID, "variableValid": c.VariableValid, "variableValue": c.VariableValue,
	})
	out["conditions"] = conditions
	out["trigger"] = page.Trigger
	list := make([]interface{}, 0, len(page.List))
	for _, cmd := range page.List {
		params := cmd.Parameters
		if params == nil {
			params = []interface{}{}
		}
		list = append(list, map[string]interface{}{
			"code": cmd.Code, "indent": cmd.Indent, "parameters": params,
		})
	}
	// RPG Maker 事件命令列表必须以 code 0 结束；编辑器传入非空列表时同样补齐。
	if len(page.List) == 0 || page.List[len(page.List)-1].Code != 0 {
		list = append(list, map[string]interface{}{"code": 0, "indent": 0, "parameters": []interface{}{}})
	}
	out["list"] = list
	return out
}

// EventDetailToRaw 从详情构建事件 raw。
func EventDetailToRaw(d model.EventDetail, base map[string]interface{}) map[string]interface{} {
	if base == nil {
		base = EmptyEventRaw(d.EventID, d.Name, d.X, d.Y)
	}
	out := map[string]interface{}{}
	for k, v := range base {
		out[k] = v
	}
	out["id"] = d.EventID
	out["name"] = d.Name
	out["note"] = d.Note
	out["x"] = d.X
	out["y"] = d.Y
	basePages, _ := base["pages"].([]interface{})
	// 空提交（d.Pages 为空）时不清空事件：保留 base 原有页；若 base 也无页则给默认页。
	// 非空时以传入为准（前端编辑器总是提交完整页集）。
	if len(d.Pages) == 0 {
		if len(basePages) > 0 {
			out["pages"] = basePages
		} else {
			out["pages"] = []interface{}{DefaultPageRaw()}
		}
		return out
	}
	pages := make([]interface{}, 0, len(d.Pages))
	for _, p := range d.Pages {
		var bp map[string]interface{}
		if p.SourcePage > 0 && p.SourcePage <= len(basePages) {
			bp, _ = basePages[p.SourcePage-1].(map[string]interface{})
		}
		pages = append(pages, PageDetailToRaw(p, bp))
	}
	out["pages"] = pages
	return out
}

// LoadSystemLists 读取 System.json 开关/变量名。
func LoadSystemLists(projectRoot string) (model.SystemLists, error) {
	path := filepath.Join(projectRoot, "data", "System.json")
	data, err := os.ReadFile(path)
	if err != nil {
		return model.SystemLists{}, err
	}
	var raw map[string]interface{}
	if err := json.Unmarshal(data, &raw); err != nil {
		return model.SystemLists{}, err
	}
	out := model.SystemLists{}
	if arr, ok := raw["switches"].([]interface{}); ok {
		for i, v := range arr {
			if i == 0 {
				continue
			}
			name := strings.TrimSpace(fmt.Sprint(v))
			if name == "" || name == "<null>" {
				name = fmt.Sprintf("开关%04d", i)
			}
			out.Switches = append(out.Switches, model.NamedID{ID: i, Name: name})
		}
	}
	if arr, ok := raw["variables"].([]interface{}); ok {
		for i, v := range arr {
			if i == 0 {
				continue
			}
			name := strings.TrimSpace(fmt.Sprint(v))
			if name == "" || name == "<null>" {
				name = fmt.Sprintf("变量%04d", i)
			}
			out.Variables = append(out.Variables, model.NamedID{ID: i, Name: name})
		}
	}
	return out, nil
}

// LoadCommonEventSummaries 公共事件列表。
func LoadCommonEventSummaries(projectRoot string) ([]model.CommonEventSummary, error) {
	path := filepath.Join(projectRoot, "data", "CommonEvents.json")
	data, err := os.ReadFile(path)
	if err != nil {
		return nil, err
	}
	var raw []interface{}
	if err := json.Unmarshal(data, &raw); err != nil {
		return nil, err
	}
	var out []model.CommonEventSummary
	for _, item := range raw {
		if item == nil {
			continue
		}
		m, ok := item.(map[string]interface{})
		if !ok {
			continue
		}
		id := toInt(m["id"])
		if id <= 0 {
			continue
		}
		name := strings.TrimSpace(asString(m["name"]))
		if name == "" {
			name = fmt.Sprintf("CE%03d", id)
		}
		out = append(out, model.CommonEventSummary{ID: id, Name: name})
	}
	return out, nil
}

// LoadMapInfoList 全部地图（含无变量引用的）用于场所移动选择。
func LoadMapInfoList(projectRoot string) ([]model.NamedID, error) {
	path := filepath.Join(projectRoot, "data", "MapInfos.json")
	names, err := LoadMapInfos(path)
	if err != nil {
		return nil, err
	}
	// 稳定排序
	ids := make([]int, 0, len(names))
	for id := range names {
		ids = append(ids, id)
	}
	sort.Ints(ids)
	out := make([]model.NamedID, 0, len(ids))
	for _, id := range ids {
		name := strings.TrimSpace(names[id])
		if name == "" {
			name = fmt.Sprintf("MAP%03d", id)
		}
		out = append(out, model.NamedID{ID: id, Name: name})
	}
	return out, nil
}

// MapFilePath 由 mapId 拼路径。
func MapFilePath(projectRoot string, mapID int) string {
	return filepath.Join(projectRoot, "data", fmt.Sprintf("Map%03d.json", mapID))
}

// LoadNamedDataList 读取 data/X.json 中 id+name 列表（Items/Weapons/…）。
func LoadNamedDataList(projectRoot, fileName string) ([]model.NamedID, error) {
	path := filepath.Join(projectRoot, "data", fileName)
	data, err := os.ReadFile(path)
	if err != nil {
		// 文件不存在时返回空，不报错（部分工程可能无对应表）
		if os.IsNotExist(err) {
			return []model.NamedID{}, nil
		}
		return nil, err
	}
	var raw []interface{}
	if err := json.Unmarshal(data, &raw); err != nil {
		return nil, err
	}
	var out []model.NamedID
	for _, item := range raw {
		if item == nil {
			continue
		}
		m, ok := item.(map[string]interface{})
		if !ok {
			continue
		}
		id := toInt(m["id"])
		if id <= 0 {
			continue
		}
		name := strings.TrimSpace(asString(m["name"]))
		if name == "" {
			name = fmt.Sprintf("#%d", id)
		}
		out = append(out, model.NamedID{ID: id, Name: name})
	}
	return out, nil
}

// LoadProjectDataLists 批量加载物品/武器/防具/角色等。
func LoadProjectDataLists(projectRoot string) (model.ProjectDataLists, error) {
	var out model.ProjectDataLists
	var err error
	if out.Items, err = LoadNamedDataList(projectRoot, "Items.json"); err != nil {
		return out, err
	}
	if out.Weapons, err = LoadNamedDataList(projectRoot, "Weapons.json"); err != nil {
		return out, err
	}
	if out.Armors, err = LoadNamedDataList(projectRoot, "Armors.json"); err != nil {
		return out, err
	}
	if out.Actors, err = LoadNamedDataList(projectRoot, "Actors.json"); err != nil {
		return out, err
	}
	if out.Skills, err = LoadNamedDataList(projectRoot, "Skills.json"); err != nil {
		return out, err
	}
	if out.States, err = LoadNamedDataList(projectRoot, "States.json"); err != nil {
		return out, err
	}
	return out, nil
}

// ListAudioNames 列出 audio/<subdir> 下音频文件名（无扩展名，RMMZ 习惯）。
func ListAudioNames(projectRoot, subdir string) ([]model.AudioFile, error) {
	dir := filepath.Join(projectRoot, "audio", subdir)
	entries, err := os.ReadDir(dir)
	if err != nil {
		if os.IsNotExist(err) {
			return []model.AudioFile{}, nil
		}
		return nil, err
	}
	var out []model.AudioFile
	for _, e := range entries {
		if e.IsDir() {
			continue
		}
		name := e.Name()
		ext := strings.ToLower(filepath.Ext(name))
		switch ext {
		case ".ogg", ".m4a", ".mp3", ".wav":
			base := strings.TrimSuffix(name, ext)
			out = append(out, model.AudioFile{
				Name: base,
				Path: filepath.ToSlash(filepath.Join("audio", subdir, name)),
			})
		}
	}
	return out, nil
}

func asString(v interface{}) string {
	if v == nil {
		return ""
	}
	if s, ok := v.(string); ok {
		return s
	}
	return fmt.Sprint(v)
}

func asBool(v interface{}) bool {
	switch b := v.(type) {
	case bool:
		return b
	case float64:
		return b != 0
	case int:
		return b != 0
	default:
		return false
	}
}
