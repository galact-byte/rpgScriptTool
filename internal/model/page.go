package model

// PageResult 分页列表结果。
type PageResult struct {
	Items    []VariableSummary `json:"items"`
	Total    int               `json:"total"`
	Page     int               `json:"page"`
	PageSize int               `json:"pageSize"`
	Pages    int               `json:"pages"`
}

// RenameResult 重命名结果。
type RenameResult struct {
	OldName      string   `json:"oldName"`
	NewName      string   `json:"newName"`
	History      []string `json:"history"`
	CallCount    int      `json:"callCount"`
	FilesChanged int      `json:"filesChanged"`
	ReplaceCount int      `json:"replaceCount"`
	SnapshotID   int64    `json:"snapshotId"`
	ChangedFiles []string `json:"changedFiles"`
}

// DeleteResult 删除结果。
type DeleteResult struct {
	Deleted int      `json:"deleted"`
	Names   []string `json:"names"`
}

// SnapshotDTO 前端快照列表项。
type SnapshotDTO struct {
	ID           int64  `json:"id"`
	Kind         string `json:"kind"`
	Summary      string `json:"summary"`
	CreatedAt    string `json:"createdAt"`
	OldName      string `json:"oldName"`
	NewName      string `json:"newName"`
	FileCount    int    `json:"fileCount"`
	ReplaceCount int    `json:"replaceCount"`
}

// RollbackResult 回退结果。
type RollbackResult struct {
	SnapshotID    int64    `json:"snapshotId"`
	RestoredFiles int      `json:"restoredFiles"`
	Files         []string `json:"files"`
	Message       string   `json:"message"`
}
