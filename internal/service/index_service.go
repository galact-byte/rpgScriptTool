package service

import (
	"fmt"
	"os"
	"path/filepath"
	"strings"

	"rpgScriptTool/internal/appstate"
	"rpgScriptTool/internal/model"
	"rpgScriptTool/internal/rewrite"
	"rpgScriptTool/internal/storedb"
)

// IndexService 变量索引查询 API。
type IndexService struct {
	app *appstate.App
}

// NewIndexService 创建。
func NewIndexService(app *appstate.App) *IndexService {
	return &IndexService{app: app}
}

// ListVariables 搜索变量列表（全部，兼容）。
func (s *IndexService) ListVariables(query string) []model.VariableSummary {
	return s.app.Store.ListVariables(query)
}

// ListVariablesPage 分页列表。page 从 1 起，pageSize 默认 60。
func (s *IndexService) ListVariablesPage(query string, page, pageSize int) model.PageResult {
	if pageSize <= 0 {
		pageSize = 60
	}
	if pageSize > 200 {
		pageSize = 200
	}
	return s.app.Store.ListVariablesPage(query, page, pageSize)
}

// FilterReferences 返回同时符合操作及来源的变量名。
func (s *IndexService) FilterReferences(kinds []string, source string) []string {
	return s.app.Store.FilterReferences(kinds, source)
}

// RelationPage 按工程与来源或变量读取有界的关系图。
func (s *IndexService) RelationPage(root, group, variable string, page int) (model.RelationPage, error) {
	return s.app.Store.RelationPage(root, group, variable, page)
}

// ListRelations 获取变量与引用来源的关系图。
func (s *IndexService) ListRelations() []model.VariableCall {
	return s.app.Store.Relations()
}

// GetVariableTraces 懒加载某变量调用链。
func (s *IndexService) GetVariableTraces(name string) []model.VariableCall {
	return s.app.Store.GetTraces(name)
}

// UpsertManualVariable 手工登记变量名。
func (s *IndexService) UpsertManualVariable(name string) error {
	if s.app.GetProject() == nil {
		return fmt.Errorf("尚未打开 RPG Maker 项目")
	}
	if err := s.app.Store.UpsertManual(name); err != nil {
		return err
	}
	s.app.Emit("index:updated", map[string]interface{}{"manual": name})
	return nil
}

// DeleteVariables 仅删除无任何引用的空变量。
func (s *IndexService) DeleteVariables(names []string) (model.DeleteResult, error) {
	n, err := s.app.Store.DeleteVariables(names)
	if err != nil {
		return model.DeleteResult{}, err
	}
	s.app.Emit("index:updated", map[string]interface{}{"deleted": n})
	return model.DeleteResult{Deleted: n, Names: names}, nil
}

// RenameVariable 重命名：先快照源文件 → 写回工程 → 更新索引/历史。
// 失败时尝试恢复已写文件。
func (s *IndexService) RenameVariable(oldName, newName string) (model.RenameResult, error) {
	oldName = strings.TrimSpace(oldName)
	newName = strings.TrimSpace(newName)
	if oldName == "" || newName == "" {
		return model.RenameResult{}, fmt.Errorf("名称不能为空")
	}
	if oldName == newName {
		return model.RenameResult{}, fmt.Errorf("新旧名称相同")
	}

	info := s.app.GetProject()
	if info == nil {
		return model.RenameResult{}, fmt.Errorf("尚未打开项目，无法改写源文件")
	}

	// 目标名冲突检查（索引层也会再查）
	files := s.app.Store.FilesForVariable(oldName)
	changes, err := rewrite.Plan(info.Root, files, oldName, newName)
	if err != nil {
		return model.RenameResult{}, err
	}

	// 即使当前索引无文件（纯手工变量），仍允许只改索引
	var snapID int64
	replaceTotal := 0
	changedRels := make([]string, 0, len(changes))
	if len(changes) > 0 {
		// 建快照（改写前内容）
		if s.app.DB != nil {
			var sfiles []storedb.SnapshotFile
			for _, c := range changes {
				sfiles = append(sfiles, storedb.SnapshotFile{RelPath: c.RelPath, Content: c.Original})
				replaceTotal += c.Replaces
				changedRels = append(changedRels, c.RelPath)
			}
			summary := fmt.Sprintf("重命名 %s → %s（%d 文件 / %d 处）", oldName, newName, len(changes), replaceTotal)
			snapID, err = s.app.DB.CreateSnapshot(info.Root, "rename", summary, oldName, newName, sfiles, replaceTotal)
			if err != nil {
				return model.RenameResult{}, fmt.Errorf("创建快照失败: %w", err)
			}
		} else {
			for _, c := range changes {
				replaceTotal += c.Replaces
				changedRels = append(changedRels, c.RelPath)
			}
		}

		// 暂停监听，避免中途增量扫描读到半写入状态
		wasWatching := s.app.IsWatching()
		s.app.StopWatch()

		if err := rewrite.Apply(changes); err != nil {
			_ = rewrite.Restore(changes)
			if wasWatching {
				if watchErr := s.app.StartWatch(); watchErr != nil {
					return model.RenameResult{}, fmt.Errorf("写回源文件失败，且恢复监听失败: %w", watchErr)
				}
			}
			return model.RenameResult{}, fmt.Errorf("写回源文件失败，已尝试恢复: %w", err)
		}

		if wasWatching {
			if err := s.app.StartWatch(); err != nil {
				return model.RenameResult{}, fmt.Errorf("重命名已写回，但恢复监听失败: %w", err)
			}
		}
	}

	// 更新内存索引 + 历史
	res, err := s.app.Store.RenameVariable(oldName, newName)
	if err != nil {
		// 索引失败：回滚磁盘
		if len(changes) > 0 {
			_ = rewrite.Restore(changes)
		}
		return model.RenameResult{}, err
	}
	res.FilesChanged = len(changes)
	res.ReplaceCount = replaceTotal
	res.SnapshotID = snapID
	res.ChangedFiles = changedRels

	// 触发增量扫描更新哈希/索引（异步）
	if len(changes) > 0 {
		abs := make([]string, 0, len(changes))
		for _, c := range changes {
			abs = append(abs, c.AbsPath)
		}
		if err := s.app.StartIncrementalScan(info, abs, nil); err != nil {
			return model.RenameResult{}, fmt.Errorf("重命名已写回，但启动索引更新失败: %w", err)
		}
	}

	s.app.Emit("index:updated", map[string]interface{}{
		"renamed":    true,
		"oldName":    res.OldName,
		"newName":    res.NewName,
		"snapshotId": snapID,
		"files":      len(changes),
	})
	return res, nil
}

// ListSnapshots 列出当前项目的改写快照。
func (s *IndexService) ListSnapshots() ([]model.SnapshotDTO, error) {
	info := s.app.GetProject()
	if info == nil || s.app.DB == nil {
		return []model.SnapshotDTO{}, nil
	}
	list, err := s.app.DB.ListSnapshots(info.Root, 100)
	if err != nil {
		return nil, err
	}
	out := make([]model.SnapshotDTO, 0, len(list))
	for _, m := range list {
		out = append(out, model.SnapshotDTO{
			ID:           m.ID,
			Kind:         m.Kind,
			Summary:      m.Summary,
			CreatedAt:    m.CreatedAt,
			OldName:      m.OldName,
			NewName:      m.NewName,
			FileCount:    m.FileCount,
			ReplaceCount: m.ReplaceCount,
		})
	}
	return out, nil
}

// RollbackSnapshot 按快照恢复源文件内容（git 式回退）。
func (s *IndexService) RollbackSnapshot(snapshotID int64) (model.RollbackResult, error) {
	if s.app.DB == nil {
		return model.RollbackResult{}, fmt.Errorf("数据库不可用")
	}
	info := s.app.GetProject()
	if info == nil {
		return model.RollbackResult{}, fmt.Errorf("尚未打开项目")
	}
	meta, err := s.app.DB.GetSnapshot(snapshotID)
	if err != nil {
		return model.RollbackResult{}, fmt.Errorf("快照不存在: %w", err)
	}
	if filepath.Clean(meta.ProjectRoot) != filepath.Clean(info.Root) {
		return model.RollbackResult{}, fmt.Errorf("快照不属于当前项目")
	}
	files, err := s.app.DB.GetSnapshotFiles(snapshotID)
	if err != nil {
		return model.RollbackResult{}, err
	}
	if len(files) == 0 {
		return model.RollbackResult{}, fmt.Errorf("快照无文件内容")
	}

	// 回退前完整保存当前内容，确保任何失败都发生在写盘前；rename 的自动备份
	// 带明确 kind，以便再次回退时重新建立正确的索引别名/历史。
	preFiles := make([]storedb.SnapshotFile, 0, len(files))
	for _, f := range files {
		abs, err := snapshotAbsPath(info.Root, f.RelPath)
		if err != nil {
			return model.RollbackResult{}, err
		}
		cur, err := os.ReadFile(abs)
		if err != nil {
			return model.RollbackResult{}, fmt.Errorf("读取回退前文件 %s: %w", f.RelPath, err)
		}
		preFiles = append(preFiles, storedb.SnapshotFile{RelPath: f.RelPath, Content: cur})
	}
	preKind := "pre-rollback"
	if meta.Kind == "rename" {
		preKind = "pre-rollback-rename"
	}
	if _, err := s.app.DB.CreateSnapshot(
		info.Root, preKind,
		fmt.Sprintf("回退 #%d 前的自动备份", snapshotID),
		meta.NewName, meta.OldName, preFiles, 0,
	); err != nil {
		return model.RollbackResult{}, fmt.Errorf("创建回退前备份失败: %w", err)
	}

	wasWatching := s.app.IsWatching()
	s.app.StopWatch()

	restored := make([]string, 0, len(files))
	// 逐文件写入失败时用 preFiles 补偿已写入内容，避免遗留半回退工程。
	for i, f := range files {
		abs, err := snapshotAbsPath(info.Root, f.RelPath)
		if err == nil {
			err = os.MkdirAll(filepath.Dir(abs), 0o755)
		}
		if err == nil {
			err = os.WriteFile(abs, f.Content, 0o644)
		}
		if err != nil {
			for j := 0; j < i; j++ {
				rollbackAbs, pathErr := snapshotAbsPath(info.Root, preFiles[j].RelPath)
				if pathErr == nil {
					_ = os.WriteFile(rollbackAbs, preFiles[j].Content, 0o644)
				}
			}
			if wasWatching {
				if watchErr := s.app.StartWatch(); watchErr != nil {
					return model.RollbackResult{}, fmt.Errorf("恢复 %s 失败，已尝试补偿，且恢复监听失败: %w", f.RelPath, watchErr)
				}
			}
			return model.RollbackResult{}, fmt.Errorf("恢复 %s 失败，已补偿已写文件: %w", f.RelPath, err)
		}
		restored = append(restored, f.RelPath)
	}

	if wasWatching {
		if err := s.app.StartWatch(); err != nil {
			return model.RollbackResult{}, fmt.Errorf("文件已恢复，但恢复监听失败: %w", err)
		}
	}

	// 若是 rename 快照，撤销该次改名：清理别名/历史并把索引名还原为 old，
	// 必须在下方增量重扫前执行，否则残留别名会把重扫到的旧名又映射回新名。
	if meta.Kind == "rename" && meta.OldName != "" && meta.NewName != "" {
		if err := s.app.Store.UndoRename(meta.OldName, meta.NewName); err != nil {
			return model.RollbackResult{}, fmt.Errorf("回滚索引名失败（文件已恢复）: %w", err)
		}
	}
	// pre-rollback-rename 的内容是改名前已写入的新名；再次回退它时重新建立 old→new 的索引转换。
	if meta.Kind == "pre-rollback-rename" && meta.OldName != "" && meta.NewName != "" {
		if _, err := s.app.Store.RenameVariable(meta.NewName, meta.OldName); err != nil {
			return model.RollbackResult{}, fmt.Errorf("恢复重命名索引失败（文件已恢复）: %w", err)
		}
	}

	// 增量重扫
	abs := make([]string, 0, len(files))
	for _, f := range files {
		abs = append(abs, filepath.Join(info.Root, filepath.FromSlash(f.RelPath)))
	}
	if err := s.app.StartIncrementalScan(info, abs, nil); err != nil {
		return model.RollbackResult{}, fmt.Errorf("文件已恢复，但启动索引更新失败: %w", err)
	}

	s.app.Emit("index:updated", map[string]interface{}{
		"rollback":   true,
		"snapshotId": snapshotID,
	})
	return model.RollbackResult{
		SnapshotID:    snapshotID,
		RestoredFiles: len(restored),
		Files:         restored,
		Message:       fmt.Sprintf("已回退快照 #%d，恢复 %d 个文件", snapshotID, len(restored)),
	}, nil
}

// DeleteSnapshot 删除一条快照记录。
func (s *IndexService) DeleteSnapshot(snapshotID int64) error {
	if s.app.DB == nil {
		return fmt.Errorf("数据库不可用")
	}
	return s.app.DB.DeleteSnapshot(snapshotID)
}

// GetVariableHistory 获取曾用名列表。
func (s *IndexService) GetVariableHistory(name string) []string {
	name = strings.TrimSpace(name)
	if name == "" {
		return nil
	}
	list := s.app.Store.ListVariablesPage(name, 1, 1)
	for _, it := range list.Items {
		if it.Name == name {
			return it.PreviousNames
		}
	}
	if s.app.DB != nil {
		if info := s.app.GetProject(); info != nil {
			return s.app.DB.HistoryNames(info.Root, name)
		}
	}
	return nil
}
