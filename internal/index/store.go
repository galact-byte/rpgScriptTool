package index

import (
	"fmt"
	"path/filepath"
	"sort"
	"strings"
	"sync"

	"rpgScriptTool/internal/model"
	"rpgScriptTool/internal/storedb"
)

// Store 线程安全的变量索引。
type Store struct {
	mu        sync.RWMutex
	summaries map[string]*model.VariableSummary
	traces    map[string][]model.VariableCall
	// fileCalls 用于增量替换：filePath -> calls
	fileCalls   map[string][]model.VariableCall
	hashes      map[string]string
	mapNames    map[int]string
	fileCount   int
	lastScan    string
	projectRoot string
	catalog     *relationCatalog

	db *storedb.DB
	// alias: scanned/old name -> current name
	aliases map[string]string
	// hidden names (from db cache)
	hidden map[string]bool
	// history cache: current -> previous names
	histories map[string][]string
}

// New 创建空索引。
func New(db *storedb.DB) *Store {
	s := &Store{
		summaries: make(map[string]*model.VariableSummary),
		traces:    make(map[string][]model.VariableCall),
		fileCalls: make(map[string][]model.VariableCall),
		hashes:    make(map[string]string),
		mapNames:  make(map[int]string),
		db:        db,
		aliases:   make(map[string]string),
		hidden:    make(map[string]bool),
		histories: make(map[string][]string),
	}
	return s
}

// DB 返回底层数据库。
func (s *Store) DB() *storedb.DB { return s.db }

func (s *Store) reloadMetaFromDB() {
	if s.db == nil || s.projectRoot == "" {
		return
	}
	s.hidden = s.db.HiddenSet(s.projectRoot)
	s.histories = s.db.AllHistories(s.projectRoot)
	// 构建 alias：任意 old_name -> current
	s.aliases = make(map[string]string)
	for cur, olds := range s.histories {
		for _, o := range olds {
			s.aliases[o] = cur
		}
	}
}

// SetProjectRoot 切换项目索引上下文，并加载该项目独立的手工变量、隐藏名单和历史。
func (s *Store) SetProjectRoot(root string) {
	s.mu.Lock()
	defer s.mu.Unlock()
	s.catalog = nil
	s.projectRoot = root
	s.summaries = make(map[string]*model.VariableSummary)
	s.traces = make(map[string][]model.VariableCall)
	s.fileCalls = make(map[string][]model.VariableCall)
	s.hashes = make(map[string]string)
	s.mapNames = make(map[int]string)
	s.fileCount = 0
	s.lastScan = ""
	s.hidden = make(map[string]bool)
	s.histories = make(map[string][]string)
	s.aliases = make(map[string]string)
	s.reloadMetaFromDB()
	s.applyManualFromDBLocked()
}

// SetMapNames 更新地图名称映射。
func (s *Store) SetMapNames(m map[int]string) {
	s.mu.Lock()
	defer s.mu.Unlock()
	s.mapNames = m
}

// MapName 查询地图名。
func (s *Store) MapName(id int) string {
	s.mu.RLock()
	defer s.mu.RUnlock()
	return s.mapNames[id]
}

// GetHash 取文件哈希。
func (s *Store) GetHash(path string) (string, bool) {
	s.mu.RLock()
	defer s.mu.RUnlock()
	h, ok := s.hashes[path]
	return h, ok
}

// SetHash 设置文件哈希。
func (s *Store) SetHash(path, hash string) {
	s.mu.Lock()
	defer s.mu.Unlock()
	s.hashes[path] = hash
}

// LoadHashesFromDB 从 DB 预热哈希。
func (s *Store) LoadHashesFromDB(projectRoot string) {
	if s.db == nil {
		return
	}
	m := s.db.LoadFileHashes(projectRoot)
	s.mu.Lock()
	defer s.mu.Unlock()
	if projectRoot != s.projectRoot {
		return
	}
	for p, h := range m {
		s.hashes[p] = h
	}
}

// PersistHash 写入 DB。
func (s *Store) PersistHash(projectRoot, path, hash string) {
	if s.db != nil && projectRoot == s.ProjectRoot() {
		_ = s.db.SaveFileHash(projectRoot, path, hash)
	}
}

// ProjectRoot 返回当前索引归属项目。
func (s *Store) ProjectRoot() string {
	s.mu.RLock()
	defer s.mu.RUnlock()
	return s.projectRoot
}

// RemoveFile 删除文件相关调用（文件被删时）。
func (s *Store) RemoveFile(path string) {
	s.mu.Lock()
	defer s.mu.Unlock()
	delete(s.hashes, path)
	old, ok := s.fileCalls[path]
	if !ok {
		return
	}
	delete(s.fileCalls, path)
	s.removeCallsLocked(old)
	s.rebuildSummariesLocked()
}

// ReplaceFileCalls 用新调用替换某文件旧调用，并更新哈希。
func (s *Store) ReplaceFileCalls(path, hash string, calls []model.VariableCall) {
	s.mu.Lock()
	defer s.mu.Unlock()
	if old, ok := s.fileCalls[path]; ok {
		s.removeCallsLocked(old)
	}
	// 应用别名映射
	cp := make([]model.VariableCall, len(calls))
	for i, c := range calls {
		c.Variable = s.resolveNameLocked(c.Variable)
		cp[i] = c
	}
	s.fileCalls[path] = cp
	if hash != "" {
		s.hashes[path] = hash
	}
	s.addCallsLocked(cp)
	s.rebuildSummariesLocked()
}

// ResetAll 全量扫描前清空（保留 mapNames / meta）。
func (s *Store) ResetAll() {
	s.mu.Lock()
	s.catalog = nil
	defer s.mu.Unlock()
	s.summaries = make(map[string]*model.VariableSummary)
	s.traces = make(map[string][]model.VariableCall)
	s.fileCalls = make(map[string][]model.VariableCall)
	s.hashes = make(map[string]string)
	s.fileCount = 0
}

// SetFileCount 设置最近扫描文件数。
func (s *Store) SetFileCount(n int) {
	s.mu.Lock()
	defer s.mu.Unlock()
	s.fileCount = n
}

// SetLastScan 设置扫描时间字符串。
func (s *Store) SetLastScan(t string) {
	s.mu.Lock()
	defer s.mu.Unlock()
	s.lastScan = t
}

// LastScan 最近扫描时间。
func (s *Store) LastScan() string {
	s.mu.RLock()
	defer s.mu.RUnlock()
	return s.lastScan
}

// FileCount 文件数。
func (s *Store) FileCount() int {
	s.mu.RLock()
	defer s.mu.RUnlock()
	return s.fileCount
}

// Stats 返回变量数与调用数（不含隐藏）。
func (s *Store) Stats() (vars, calls int) {
	s.mu.RLock()
	defer s.mu.RUnlock()
	for name, sum := range s.summaries {
		if s.hidden[name] {
			continue
		}
		vars++
		calls += sum.CallCount
	}
	return
}

// UpsertManual 手工登记变量。
func (s *Store) UpsertManual(name string) error {
	name = strings.TrimSpace(name)
	if name == "" {
		return fmt.Errorf("变量名不能为空")
	}
	s.mu.Lock()
	defer s.mu.Unlock()
	if s.db != nil && s.projectRoot == "" {
		return fmt.Errorf("尚未打开 RPG Maker 项目")
	}
	if s.db != nil {
		if err := s.db.UpsertVariable(s.projectRoot, name, true); err != nil {
			return fmt.Errorf("保存手工变量失败: %w", err)
		}
	}
	s.catalog = nil
	delete(s.hidden, name)
	if _, ok := s.summaries[name]; ok {
		s.summaries[name].Manual = true
		return nil
	}
	s.summaries[name] = &model.VariableSummary{
		Name:          name,
		Manual:        true,
		Kinds:         []model.CallKind{},
		PreviousNames: append([]string(nil), s.histories[name]...),
	}
	if _, ok := s.traces[name]; !ok {
		s.traces[name] = nil
	}
	return nil
}

// DeleteVariables 仅删除无任何引用的空变量（callCount==0）。
// 返回成功删除数量；若含有引用的变量则整体失败。
func (s *Store) DeleteVariables(names []string) (int, error) {
	if len(names) == 0 {
		return 0, fmt.Errorf("未选择变量")
	}
	// 全程持写锁：检查与删除原子化，避免两段锁之间并发扫描给空变量加引用导致误删。
	s.mu.Lock()
	defer s.mu.Unlock()
	var blocked []string
	clean := make([]string, 0, len(names))
	for _, name := range names {
		name = strings.TrimSpace(name)
		if name == "" {
			continue
		}
		sum := s.summaries[name]
		if sum == nil {
			// 不存在也算可删跳过
			continue
		}
		if sum.CallCount > 0 || len(s.traces[name]) > 0 {
			blocked = append(blocked, fmt.Sprintf("%s(%d处引用)", name, sum.CallCount))
			continue
		}
		clean = append(clean, name)
	}
	if len(blocked) > 0 {
		return 0, fmt.Errorf("只能删除无引用的空变量，以下仍有引用：%s", strings.Join(blocked, "、"))
	}
	if len(clean) == 0 {
		return 0, fmt.Errorf("没有可删除的空变量")
	}
	if s.db != nil {
		if err := s.db.HideVariables(s.projectRoot, clean); err != nil {
			return 0, fmt.Errorf("保存隐藏变量失败: %w", err)
		}
	}
	n := 0
	for _, name := range clean {
		s.catalog = nil
		s.hidden[name] = true
		delete(s.traces, name)
		delete(s.summaries, name)
		s.stripVarFromFileCallsLocked(name)
		n++
	}
	return n, nil
}

// FilesForVariable 返回变量出现过的相对路径列表。
func (s *Store) FilesForVariable(name string) []string {
	s.mu.RLock()
	defer s.mu.RUnlock()
	name = s.resolveNameLocked(name)
	seen := map[string]bool{}
	var out []string
	for _, c := range s.traces[name] {
		fp := filepath.ToSlash(c.FilePath)
		if fp == "" || seen[fp] {
			continue
		}
		seen[fp] = true
		out = append(out, fp)
	}
	return out
}

// RenameVariable 重命名：更新内存索引全部引用 + DB 历史。
func (s *Store) RenameVariable(oldName, newName string) (model.RenameResult, error) {
	oldName = strings.TrimSpace(oldName)
	newName = strings.TrimSpace(newName)
	if oldName == "" || newName == "" {
		return model.RenameResult{}, fmt.Errorf("名称不能为空")
	}
	if oldName == newName {
		return model.RenameResult{}, fmt.Errorf("新旧名称相同")
	}

	s.mu.Lock()
	if _, ok := s.summaries[newName]; ok && !s.hidden[newName] {
		s.mu.Unlock()
		return model.RenameResult{}, fmt.Errorf("目标变量名已存在: %s", newName)
	}
	if _, ok := s.summaries[oldName]; !ok {
		s.mu.Unlock()
		return model.RenameResult{}, fmt.Errorf("源变量不存在: %s", oldName)
	}
	projectRoot := s.projectRoot
	s.mu.Unlock()

	if s.db != nil {
		if err := s.db.RenameVariable(projectRoot, oldName, newName); err != nil {
			return model.RenameResult{}, err
		}
	}

	s.mu.Lock()
	defer s.mu.Unlock()
	if s.projectRoot != projectRoot {
		return model.RenameResult{}, fmt.Errorf("项目已切换，索引未更新")
	}

	// 迁移 traces
	oldTraces := s.traces[oldName]
	delete(s.traces, oldName)
	for i := range oldTraces {
		oldTraces[i].Variable = newName
		// 更新 Raw 中的变量名（尽力）
		oldTraces[i].Raw = replaceVarInRaw(oldTraces[i].Raw, oldName, newName)
	}
	// 合并到 new
	s.traces[newName] = append(s.traces[newName], oldTraces...)

	// fileCalls
	for path, list := range s.fileCalls {
		for i := range list {
			if list[i].Variable == oldName {
				list[i].Variable = newName
				list[i].Raw = replaceVarInRaw(list[i].Raw, oldName, newName)
			}
		}
		s.fileCalls[path] = list
	}

	// alias
	s.aliases[oldName] = newName
	for k, v := range s.aliases {
		if v == oldName {
			s.aliases[k] = newName
		}
	}
	delete(s.hidden, newName)
	delete(s.hidden, oldName)

	// history
	hist := append([]string{oldName}, s.histories[oldName]...)
	// 去重
	hist = uniqueStrings(hist)
	delete(s.histories, oldName)
	// 合并 new 已有历史
	merged := append(hist, s.histories[newName]...)
	s.histories[newName] = uniqueStrings(merged)

	s.rebuildSummariesLocked()

	callCount := 0
	if sum := s.summaries[newName]; sum != nil {
		callCount = sum.CallCount
	}
	return model.RenameResult{
		OldName:   oldName,
		NewName:   newName,
		History:   append([]string(nil), s.histories[newName]...),
		CallCount: callCount,
	}, nil
}

// UndoRename 撤销一次改名（回滚 rename 快照时用）：将索引从 newName 还原为 oldName，
// 并清理该次改名遗留的别名与历史。与 RenameVariable 不同，它不新增历史而是撤销。
// 必须先于回滚后的增量重扫调用，否则残留的 old→new 别名会把重扫到的旧名又映射回新名。
func (s *Store) UndoRename(oldName, newName string) error {
	oldName = strings.TrimSpace(oldName)
	newName = strings.TrimSpace(newName)
	if oldName == "" || newName == "" {
		return fmt.Errorf("名称不能为空")
	}
	if oldName == newName {
		return fmt.Errorf("新旧名称相同")
	}

	s.mu.RLock()
	projectRoot := s.projectRoot
	s.mu.RUnlock()
	if s.db != nil {
		if err := s.db.UndoRename(projectRoot, oldName, newName); err != nil {
			return err
		}
	}

	s.mu.Lock()
	defer s.mu.Unlock()
	if s.projectRoot != projectRoot {
		return fmt.Errorf("项目已切换，索引未更新")
	}

	// traces 迁回 old
	newTraces := s.traces[newName]
	delete(s.traces, newName)
	for i := range newTraces {
		newTraces[i].Variable = oldName
		newTraces[i].Raw = replaceVarInRaw(newTraces[i].Raw, newName, oldName)
	}
	s.traces[oldName] = append(s.traces[oldName], newTraces...)

	// fileCalls 迁回 old
	for path, list := range s.fileCalls {
		for i := range list {
			if list[i].Variable == newName {
				list[i].Variable = oldName
				list[i].Raw = replaceVarInRaw(list[i].Raw, newName, oldName)
			}
		}
		s.fileCalls[path] = list
	}

	// 别名清理：删除 old→new，以及任何指向 new 的映射
	delete(s.aliases, oldName)
	for k, v := range s.aliases {
		if v == newName {
			delete(s.aliases, k)
		}
	}

	// 历史清理：从 newName 历史中移除 oldName，其余历史迁到 oldName
	rest := make([]string, 0)
	for _, h := range s.histories[newName] {
		if h != oldName {
			rest = append(rest, h)
		}
	}
	delete(s.histories, newName)
	if len(rest) > 0 {
		s.histories[oldName] = uniqueStrings(append(rest, s.histories[oldName]...))
	} else {
		delete(s.histories, oldName)
	}

	delete(s.hidden, oldName)
	delete(s.hidden, newName)

	s.rebuildSummariesLocked()
	return nil
}

// ListVariables 模糊搜索（兼容旧 API，返回全部未隐藏）。
func (s *Store) ListVariables(query string) []model.VariableSummary {
	res := s.ListVariablesPage(query, 1, 0)
	return res.Items
}

// ListVariablesPage 分页列表。page 从 1 起；pageSize<=0 表示全部。
func (s *Store) ListVariablesPage(query string, page, pageSize int) model.PageResult {
	s.mu.RLock()
	defer s.mu.RUnlock()
	q := strings.ToLower(strings.TrimSpace(query))
	out := make([]model.VariableSummary, 0, len(s.summaries))
	for _, sum := range s.summaries {
		if s.hidden[sum.Name] {
			continue
		}
		if q != "" {
			// 名字（含拼音全拼/首字母）或历史名命中即可
			if !matchesQuery(sum.Name, q) {
				hit := false
				for _, h := range sum.PreviousNames {
					if matchesQuery(h, q) {
						hit = true
						break
					}
				}
				if !hit {
					continue
				}
			}
		}
		cp := *sum
		cp.Kinds = append([]model.CallKind(nil), sum.Kinds...)
		cp.PreviousNames = append([]string(nil), sum.PreviousNames...)
		out = append(out, cp)
	}
	sort.Slice(out, func(i, j int) bool {
		if out[i].CallCount != out[j].CallCount {
			return out[i].CallCount > out[j].CallCount
		}
		return out[i].Name < out[j].Name
	})

	total := len(out)
	if pageSize <= 0 {
		return model.PageResult{Items: out, Total: total, Page: 1, PageSize: total, Pages: 1}
	}
	if page < 1 {
		page = 1
	}
	pages := (total + pageSize - 1) / pageSize
	if pages == 0 {
		pages = 1
	}
	if page > pages {
		page = pages
	}
	start := (page - 1) * pageSize
	if start > total {
		start = total
	}
	end := start + pageSize
	if end > total {
		end = total
	}
	return model.PageResult{
		Items:    out[start:end],
		Total:    total,
		Page:     page,
		PageSize: pageSize,
		Pages:    pages,
	}
}

// GetTraces 获取某变量全部调用。
func (s *Store) GetTraces(name string) []model.VariableCall {
	s.mu.RLock()
	defer s.mu.RUnlock()
	name = s.resolveNameLocked(name)
	list := s.traces[name]
	out := make([]model.VariableCall, len(list))
	copy(out, list)
	return out
}

// Relations 每个变量与每个实际来源只返回一条样本，完整引用按需加载。
func (s *Store) Relations() []model.VariableCall {
	type source struct {
		kind, path     string
		mapID, eventID int
	}
	s.mu.RLock()
	defer s.mu.RUnlock()
	out := make([]model.VariableCall, 0, len(s.traces))
	for name, list := range s.traces {
		if s.hidden[name] {
			continue
		}
		seen := make(map[source]bool)
		for _, call := range list {
			key := source{call.SourceType, call.FilePath, call.MapID, call.EventID}
			if seen[key] {
				continue
			}
			seen[key] = true
			call.Variable = name
			out = append(out, call)
		}
	}
	return out
}

// TopN 高频变量。
func (s *Store) TopN(n int) []model.VariableSummary {
	all := s.ListVariablesPage("", 1, 0).Items
	if n > 0 && len(all) > n {
		return all[:n]
	}
	return all
}

// KindStats 类型占比。
func (s *Store) KindStats() map[string]int {
	s.mu.RLock()
	defer s.mu.RUnlock()
	stats := map[string]int{
		string(model.CallScriptSet): 0,
		string(model.CallScriptGet): 0,
		string(model.CallScriptAdd): 0,
		string(model.CallCondition): 0,
		string(model.CallTESwitch):  0,
	}
	for name, list := range s.traces {
		if s.hidden[name] {
			continue
		}
		for _, c := range list {
			stats[string(c.Kind)]++
		}
	}
	return stats
}

// Dashboard 组装看板 DTO。
func (s *Store) Dashboard(projectPath string, watching, scanning bool) model.DashboardDTO {
	vars, calls := s.Stats()
	return model.DashboardDTO{
		ProjectPath:   projectPath,
		LastScanAt:    s.LastScan(),
		FileCount:     s.FileCount(),
		VariableCount: vars,
		CallCount:     calls,
		Watching:      watching,
		Scanning:      scanning,
		TopVariables:  s.TopN(5),
		KindStats:     s.KindStats(),
	}
}

// ApplyManualFromDB 扫描后合并手工变量。
func (s *Store) ApplyManualFromDB() {
	if s.db == nil {
		return
	}
	s.mu.Lock()
	defer s.mu.Unlock()
	s.applyManualFromDBLocked()
}

func (s *Store) applyManualFromDBLocked() {
	if s.db == nil || s.projectRoot == "" {
		return
	}
	manuals := s.db.ManualSet(s.projectRoot)
	for name := range manuals {
		if s.hidden[name] {
			continue
		}
		if _, ok := s.summaries[name]; !ok {
			s.summaries[name] = &model.VariableSummary{
				Name:          name,
				Manual:        true,
				Kinds:         []model.CallKind{},
				PreviousNames: append([]string(nil), s.histories[name]...),
			}
			if _, ok := s.traces[name]; !ok {
				s.traces[name] = nil
			}
		} else {
			s.summaries[name].Manual = true
		}
	}
}

func (s *Store) resolveNameLocked(name string) string {
	// 跟随 alias 链
	for i := 0; i < 32; i++ {
		if next, ok := s.aliases[name]; ok && next != "" && next != name {
			name = next
			continue
		}
		break
	}
	return name
}

func (s *Store) stripVarFromFileCallsLocked(name string) {
	for path, list := range s.fileCalls {
		filtered := list[:0]
		for _, c := range list {
			if c.Variable != name {
				filtered = append(filtered, c)
			}
		}
		s.fileCalls[path] = filtered
	}
}

func (s *Store) removeCallsLocked(calls []model.VariableCall) {
	for _, c := range calls {
		list := s.traces[c.Variable]
		if len(list) == 0 {
			continue
		}
		filtered := list[:0]
		for _, x := range list {
			if !sameCall(x, c) {
				filtered = append(filtered, x)
			}
		}
		for i := len(filtered); i < len(list); i++ {
			list[i] = model.VariableCall{}
		}
		if len(filtered) == 0 {
			delete(s.traces, c.Variable)
		} else {
			s.traces[c.Variable] = filtered
		}
	}
}

func (s *Store) addCallsLocked(calls []model.VariableCall) {
	for _, c := range calls {
		s.traces[c.Variable] = append(s.traces[c.Variable], c)
	}
}

func (s *Store) rebuildSummariesLocked() {
	s.catalog = nil
	// 保留 manual 标记
	manual := map[string]bool{}
	for name, sum := range s.summaries {
		if sum.Manual {
			manual[name] = true
		}
	}
	// 从 db manuals
	if s.db != nil {
		// 已在 ApplyManualFromDB；这里仅用内存
	}
	s.summaries = make(map[string]*model.VariableSummary)
	for name, list := range s.traces {
		if s.hidden[name] {
			continue
		}
		sum := &model.VariableSummary{
			Name:          name,
			PreviousNames: append([]string(nil), s.histories[name]...),
		}
		if manual[name] {
			sum.Manual = true
		}
		kindSet := map[model.CallKind]struct{}{}
		for _, c := range list {
			sum.CallCount++
			switch c.Kind {
			case model.CallScriptSet:
				sum.SetCount++
				if c.Value != "" {
					sum.EstValue = c.Value
				}
			case model.CallScriptAdd:
				sum.SetCount++
				if c.Value != "" {
					sum.EstValue = c.Value
				}
			case model.CallScriptGet:
				sum.GetCount++
			case model.CallCondition:
				sum.CondCount++
			case model.CallTESwitch:
				sum.TECount++
			}
			if c.SourceType == "js" {
				sum.JSCount++
			}
			kindSet[c.Kind] = struct{}{}
		}
		for k := range kindSet {
			sum.Kinds = append(sum.Kinds, k)
		}
		sort.Slice(sum.Kinds, func(i, j int) bool { return sum.Kinds[i] < sum.Kinds[j] })
		s.summaries[name] = sum
	}
	for name := range manual {
		if s.hidden[name] {
			continue
		}
		if _, ok := s.summaries[name]; !ok {
			s.summaries[name] = &model.VariableSummary{
				Name:          name,
				Manual:        true,
				Kinds:         []model.CallKind{},
				PreviousNames: append([]string(nil), s.histories[name]...),
			}
		}
	}
}

func sameCall(a, b model.VariableCall) bool {
	return a.Variable == b.Variable &&
		a.Kind == b.Kind &&
		a.Operator == b.Operator &&
		a.Value == b.Value &&
		a.SourceType == b.SourceType &&
		a.MapID == b.MapID &&
		a.EventID == b.EventID &&
		a.PageIndex == b.PageIndex &&
		a.LineNo == b.LineNo &&
		a.FilePath == b.FilePath &&
		a.Raw == b.Raw
}

func replaceVarInRaw(raw, oldName, newName string) string {
	if raw == "" || oldName == "" {
		return raw
	}
	// 常见引号包裹
	repls := []struct{ a, b string }{
		{`"` + oldName + `"`, `"` + newName + `"`},
		{`'` + oldName + `'`, `'` + newName + `'`},
		{"`" + oldName + "`", "`" + newName + "`"},
		{`[` + oldName + `]`, `[` + newName + `]`},
	}
	out := raw
	for _, r := range repls {
		out = strings.ReplaceAll(out, r.a, r.b)
	}
	return out
}

func uniqueStrings(in []string) []string {
	seen := map[string]bool{}
	var out []string
	for _, s := range in {
		if s == "" || seen[s] {
			continue
		}
		seen[s] = true
		out = append(out, s)
	}
	return out
}

// ListMapsWithVars 聚合含变量引用的地图。
func (s *Store) ListMapsWithVars() []model.MapSummary {
	s.mu.RLock()
	defer s.mu.RUnlock()
	type acc struct {
		name   string
		events map[int]bool
		calls  int
	}
	m := map[int]*acc{}
	for _, list := range s.traces {
		for _, c := range list {
			if c.SourceType != "map" || c.MapID <= 0 {
				continue
			}
			if s.hidden[c.Variable] {
				continue
			}
			a := m[c.MapID]
			if a == nil {
				name := c.MapName
				if name == "" {
					name = s.mapNames[c.MapID]
				}
				a = &acc{name: name, events: map[int]bool{}}
				m[c.MapID] = a
			}
			if c.EventID > 0 {
				a.events[c.EventID] = true
			}
			a.calls++
		}
	}
	out := make([]model.MapSummary, 0, len(m))
	for id, a := range m {
		out = append(out, model.MapSummary{
			MapID: id, MapName: a.name, EventCount: len(a.events), CallCount: a.calls,
		})
	}
	sort.Slice(out, func(i, j int) bool { return out[i].MapID < out[j].MapID })
	return out
}

// ListEventsWithVars 某地图内含变量引用的事件。
func (s *Store) ListEventsWithVars(mapID int) []model.EventSummary {
	s.mu.RLock()
	defer s.mu.RUnlock()
	type acc struct {
		name    string
		vars    map[string]bool
		kinds   map[string]bool
		calls   int
		mapName string
	}
	m := map[int]*acc{}
	for _, list := range s.traces {
		for _, c := range list {
			if c.SourceType != "map" || c.MapID != mapID || c.EventID <= 0 {
				continue
			}
			if s.hidden[c.Variable] {
				continue
			}
			a := m[c.EventID]
			if a == nil {
				a = &acc{
					name: c.EventName, vars: map[string]bool{}, kinds: map[string]bool{},
					mapName: c.MapName,
				}
				if a.mapName == "" {
					a.mapName = s.mapNames[mapID]
				}
				m[c.EventID] = a
			}
			if c.EventName != "" {
				a.name = c.EventName
			}
			a.vars[c.Variable] = true
			a.kinds[string(c.Kind)] = true
			a.calls++
		}
	}
	out := make([]model.EventSummary, 0, len(m))
	for id, a := range m {
		vars := make([]string, 0, len(a.vars))
		for v := range a.vars {
			vars = append(vars, v)
		}
		sort.Strings(vars)
		kinds := make([]string, 0, len(a.kinds))
		for k := range a.kinds {
			kinds = append(kinds, k)
		}
		sort.Strings(kinds)
		out = append(out, model.EventSummary{
			MapID: mapID, MapName: a.mapName, EventID: id, EventName: a.name,
			VariableNames: vars, Kinds: kinds, CallCount: a.calls,
		})
	}
	sort.Slice(out, func(i, j int) bool { return out[i].EventID < out[j].EventID })
	return out
}

// VariablesForEvent 事件关联变量名。
func (s *Store) VariablesForEvent(mapID, eventID int) []string {
	s.mu.RLock()
	defer s.mu.RUnlock()
	set := map[string]bool{}
	for _, list := range s.traces {
		for _, c := range list {
			if c.SourceType == "map" && c.MapID == mapID && c.EventID == eventID && !s.hidden[c.Variable] {
				set[c.Variable] = true
			}
		}
	}
	out := make([]string, 0, len(set))
	for v := range set {
		out = append(out, v)
	}
	sort.Strings(out)
	return out
}
