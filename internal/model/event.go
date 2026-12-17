package model

// MapSummary 含变量引用的地图摘要。
type MapSummary struct {
	MapID      int    `json:"mapId"`
	MapName    string `json:"mapName"`
	EventCount int    `json:"eventCount"`
	CallCount  int    `json:"callCount"`
}

// EventSummary 地图内含变量引用的事件摘要。
type EventSummary struct {
	MapID         int      `json:"mapId"`
	MapName       string   `json:"mapName"`
	EventID       int      `json:"eventId"`
	EventName     string   `json:"eventName"`
	VariableNames []string `json:"variableNames"`
	Kinds         []string `json:"kinds"`
	CallCount     int      `json:"callCount"`
}

// PageConditions 事件页出现条件。
type PageConditions struct {
	Switch1ID       int    `json:"switch1Id"`
	Switch1Valid    bool   `json:"switch1Valid"`
	Switch2ID       int    `json:"switch2Id"`
	Switch2Valid    bool   `json:"switch2Valid"`
	VariableID      int    `json:"variableId"`
	VariableValid   bool   `json:"variableValid"`
	VariableValue   int    `json:"variableValue"`
	SelfSwitchCh    string `json:"selfSwitchCh"`
	SelfSwitchValid bool   `json:"selfSwitchValid"`
	ActorID         int    `json:"actorId"`
	ActorValid      bool   `json:"actorValid"`
	ItemID          int    `json:"itemId"`
	ItemValid       bool   `json:"itemValid"`
}

// EventCommandDTO 事件指令。
type EventCommandDTO struct {
	Code       int           `json:"code"`
	Indent     int           `json:"indent"`
	Parameters []interface{} `json:"parameters"`
}

// EventPageDetail 事件页详情。
type EventPageDetail struct {
	// SourcePage 是读取时的原始页号（从 1 开始），0 表示新页；复制时沿用原页号。
	SourcePage  int               `json:"sourcePage"`
	Index       int               `json:"index"`
	Conditions  PageConditions    `json:"conditions"`
	Trigger     int               `json:"trigger"`
	List        []EventCommandDTO `json:"list"`
	Readable    string            `json:"readable"`
	ReadableXML string            `json:"readableXml"`
}

// EventDetail 完整事件。
type EventDetail struct {
	Revision  string            `json:"revision"`
	MapID     int               `json:"mapId"`
	MapName   string            `json:"mapName"`
	EventID   int               `json:"eventId"`
	Name      string            `json:"name"`
	Note      string            `json:"note"`
	X         int               `json:"x"`
	Y         int               `json:"y"`
	Pages     []EventPageDetail `json:"pages"`
	Variables []string          `json:"variables"`
}

// SystemLists System.json 开关/变量名表。
type SystemLists struct {
	Switches  []NamedID `json:"switches"`
	Variables []NamedID `json:"variables"`
}

// ProjectDataLists 工程 data 目录内可选择的命名表（物品等）。
type ProjectDataLists struct {
	Items   []NamedID `json:"items"`
	Weapons []NamedID `json:"weapons"`
	Armors  []NamedID `json:"armors"`
	Actors  []NamedID `json:"actors"`
	Skills  []NamedID `json:"skills"`
	States  []NamedID `json:"states"`
}

// AudioFile 音频文件名（无扩展名）。
type AudioFile struct {
	Name string `json:"name"`
	Path string `json:"path"`
}

// NamedID 带名称的 ID。
type NamedID struct {
	ID   int    `json:"id"`
	Name string `json:"name"`
}

// CommonEventSummary 公共事件摘要。
type CommonEventSummary struct {
	ID   int    `json:"id"`
	Name string `json:"name"`
}

// GraphNode 画布节点。
type GraphNode struct {
	ID        string  `json:"id"`
	MapID     int     `json:"mapId"`
	EventID   int     `json:"eventId"`
	MapName   string  `json:"mapName"`
	EventName string  `json:"eventName"`
	X         float64 `json:"x"`
	Y         float64 `json:"y"`
	Draft     bool    `json:"draft"`
	Label     string  `json:"label"`
	ParentID  string  `json:"parentId,omitempty"`
}

// GraphGroup 画布分组框（视觉图层，在事件节点下方）。
type GraphGroup struct {
	ID       string   `json:"id"`
	Label    string   `json:"label"`
	X        float64  `json:"x"`
	Y        float64  `json:"y"`
	Width    float64  `json:"width"`
	Height   float64  `json:"height"`
	Color    string   `json:"color,omitempty"`
	ChildIDs []string `json:"childIds,omitempty"`
}

// GraphEdge 有向边。
type GraphEdge struct {
	ID     string `json:"id"`
	Source string `json:"source"`
	Target string `json:"target"`
}

// GraphDocument 画布文档。
type GraphDocument struct {
	TabID  string       `json:"tabId"`
	Title  string       `json:"title"`
	Nodes  []GraphNode  `json:"nodes"`
	Edges  []GraphEdge  `json:"edges"`
	Groups []GraphGroup `json:"groups"`
}

// MapEventTile 地图上某个事件的格子摘要。
type MapEventTile struct {
	EventID int    `json:"eventId"`
	Name    string `json:"name"`
	X       int    `json:"x"`
	Y       int    `json:"y"`
}

// MapLayout 地图网格布局（用于事件坐标画布）。
type MapLayout struct {
	MapID   int            `json:"mapId"`
	MapName string         `json:"mapName"`
	Width   int            `json:"width"`
	Height  int            `json:"height"`
	Events  []MapEventTile `json:"events"`
	// FreeX/FreeY 建议的第一个空闲格（从 0,0 扫描）
	FreeX   int  `json:"freeX"`
	FreeY   int  `json:"freeY"`
	HasFree bool `json:"hasFree"`
}

// CreateEventRequest 创建空事件请求。
type CreateEventRequest struct {
	MapID int    `json:"mapId"`
	Name  string `json:"name"`
	X     int    `json:"x"`
	Y     int    `json:"y"`
	// AutoPlace 为 true 时忽略 X/Y，自动找第一个空闲格
	AutoPlace bool `json:"autoPlace"`
	Snapshot  bool `json:"snapshot"`
}

// CreateEventResult 创建结果。
type CreateEventResult struct {
	EventID    int    `json:"eventId"`
	Name       string `json:"name"`
	MapID      int    `json:"mapId"`
	X          int    `json:"x"`
	Y          int    `json:"y"`
	SnapshotID int64  `json:"snapshotId"`
	FilePath   string `json:"filePath"`
}

// UpdateEventRequest 更新事件请求。
type UpdateEventRequest struct {
	Revision string            `json:"revision"`
	MapID    int               `json:"mapId"`
	EventID  int               `json:"eventId"`
	Name     string            `json:"name"`
	Note     string            `json:"note"`
	X        int               `json:"x"`
	Y        int               `json:"y"`
	Pages    []EventPageDetail `json:"pages"`
	Snapshot bool              `json:"snapshot"`
}

// TriggerLabel 触发条件文案。
func TriggerLabel(t int) string {
	switch t {
	case 0:
		return "行动按钮"
	case 1:
		return "玩家接触"
	case 2:
		return "事件接触"
	case 3:
		return "自动执行"
	case 4:
		return "并行处理"
	default:
		return "未知"
	}
}
