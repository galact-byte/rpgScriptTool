package model

// RelationGroup 表示引用来源，Count 按变量和来源事件去重。
type RelationGroup struct {
	Key   string `json:"key"`
	Title string `json:"title"`
	Count int    `json:"count"`
}

// RelationPage 大工程首页只返回 Groups，局部图只返回当前页的 Calls。
type RelationPage struct {
	Groups []RelationGroup `json:"groups"`
	Calls  []VariableCall  `json:"calls"`
	Title  string          `json:"title"`
	Total  int             `json:"total"`
	Pages  int             `json:"pages"`
	Start  int             `json:"start"`
}
