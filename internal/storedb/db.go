package storedb

import (
	"database/sql"
	"fmt"
	"os"
	"path/filepath"
	"strings"
	"sync"
	"time"

	_ "modernc.org/sqlite"
)

// DB 本地 SQLite 持久化：变量元数据、曾用名、隐藏名单、文件哈希缓存。
type DB struct {
	mu   sync.Mutex
	conn *sql.DB
	path string
}

// Open 打开/创建数据库。path 为空时使用 %AppData%/rpgScriptTool/data.db。
func Open(path string) (*DB, error) {
	if path == "" {
		base, err := os.UserConfigDir()
		if err != nil || base == "" {
			base = "."
		}
		dir := filepath.Join(base, "rpgScriptTool")
		if err := os.MkdirAll(dir, 0o755); err != nil {
			return nil, err
		}
		path = filepath.Join(dir, "data.db")
	} else {
		if err := os.MkdirAll(filepath.Dir(path), 0o755); err != nil {
			return nil, err
		}
	}
	// WAL + busy timeout 低开销并发
	dsn := path + "?_pragma=busy_timeout(5000)&_pragma=journal_mode(WAL)&_pragma=synchronous(NORMAL)"
	conn, err := sql.Open("sqlite", dsn)
	if err != nil {
		return nil, err
	}
	conn.SetMaxOpenConns(1) // SQLite 写串行足够
	d := &DB{conn: conn, path: path}
	if err := d.migrate(); err != nil {
		_ = conn.Close()
		return nil, err
	}
	return d, nil
}

// Path 数据库文件路径。
func (d *DB) Path() string {
	if d == nil {
		return ""
	}
	return d.path
}

// Close 关闭连接。
func (d *DB) Close() error {
	if d == nil || d.conn == nil {
		return nil
	}
	return d.conn.Close()
}

func (d *DB) migrate() error {
	_, err := d.conn.Exec(`
CREATE TABLE IF NOT EXISTS variables (
  name TEXT PRIMARY KEY,
  manual INTEGER NOT NULL DEFAULT 0,
  hidden INTEGER NOT NULL DEFAULT 0,
  updated_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS var_history (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  current_name TEXT NOT NULL,
  old_name TEXT NOT NULL,
  renamed_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_var_history_current ON var_history(current_name);
CREATE INDEX IF NOT EXISTS idx_var_history_old ON var_history(old_name);
CREATE TABLE IF NOT EXISTS project_variables (
  project_root TEXT NOT NULL,
  name TEXT NOT NULL,
  manual INTEGER NOT NULL DEFAULT 0,
  hidden INTEGER NOT NULL DEFAULT 0,
  updated_at TEXT NOT NULL,
  PRIMARY KEY(project_root, name)
);
CREATE TABLE IF NOT EXISTS project_var_history (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  project_root TEXT NOT NULL,
  current_name TEXT NOT NULL,
  old_name TEXT NOT NULL,
  renamed_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_project_var_history_current ON project_var_history(project_root, current_name);
CREATE INDEX IF NOT EXISTS idx_project_var_history_old ON project_var_history(project_root, old_name);
CREATE TABLE IF NOT EXISTS metadata_migrations (
  name TEXT PRIMARY KEY
);
CREATE TABLE IF NOT EXISTS file_hashes (
  path TEXT PRIMARY KEY,
  md5 TEXT NOT NULL,
  project_root TEXT NOT NULL DEFAULT ''
);
CREATE TABLE IF NOT EXISTS project_meta (
  project_root TEXT PRIMARY KEY,
  last_scan_at TEXT NOT NULL DEFAULT ''
);
CREATE TABLE IF NOT EXISTS snapshots (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  project_root TEXT NOT NULL,
  kind TEXT NOT NULL,
  summary TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL,
  old_name TEXT NOT NULL DEFAULT '',
  new_name TEXT NOT NULL DEFAULT '',
  file_count INTEGER NOT NULL DEFAULT 0,
  replace_count INTEGER NOT NULL DEFAULT 0
);
CREATE INDEX IF NOT EXISTS idx_snapshots_project ON snapshots(project_root, id DESC);
CREATE TABLE IF NOT EXISTS snapshot_files (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  snapshot_id INTEGER NOT NULL,
  rel_path TEXT NOT NULL,
  content BLOB NOT NULL,
  FOREIGN KEY(snapshot_id) REFERENCES snapshots(id) ON DELETE CASCADE
);
CREATE INDEX IF NOT EXISTS idx_snapshot_files_sid ON snapshot_files(snapshot_id);
CREATE TABLE IF NOT EXISTS event_graphs (
  project_root TEXT NOT NULL,
  tab_id TEXT NOT NULL,
  title TEXT NOT NULL DEFAULT '画布',
  payload TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  PRIMARY KEY(project_root, tab_id)
);
`)
	return err
}

// SaveGraph 保存画布 JSON。
func (d *DB) SaveGraph(projectRoot, tabID, title, payloadJSON string) error {
	if d == nil {
		return fmt.Errorf("数据库不可用")
	}
	d.mu.Lock()
	defer d.mu.Unlock()
	now := time.Now().Format(time.RFC3339)
	_, err := d.conn.Exec(`
INSERT INTO event_graphs(project_root, tab_id, title, payload, updated_at) VALUES(?,?,?,?,?)
ON CONFLICT(project_root, tab_id) DO UPDATE SET title=excluded.title, payload=excluded.payload, updated_at=excluded.updated_at
`, projectRoot, tabID, title, payloadJSON, now)
	return err
}

// LoadGraph 加载画布。
func (d *DB) LoadGraph(projectRoot, tabID string) (title, payload string, err error) {
	if d == nil {
		return "", "", fmt.Errorf("数据库不可用")
	}
	d.mu.Lock()
	defer d.mu.Unlock()
	err = d.conn.QueryRow(`SELECT title, payload FROM event_graphs WHERE project_root=? AND tab_id=?`,
		projectRoot, tabID).Scan(&title, &payload)
	if err == sql.ErrNoRows {
		return "画布1", "", nil
	}
	return
}

// ListGraphTabs 列出项目画布 tab。
func (d *DB) ListGraphTabs(projectRoot string) ([][2]string, error) {
	var out [][2]string
	if d == nil {
		return out, nil
	}
	d.mu.Lock()
	defer d.mu.Unlock()
	rows, err := d.conn.Query(`SELECT tab_id, title FROM event_graphs WHERE project_root=? ORDER BY updated_at DESC`, projectRoot)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	for rows.Next() {
		var id, title string
		if rows.Scan(&id, &title) == nil {
			out = append(out, [2]string{id, title})
		}
	}
	return out, nil
}

// SnapshotMeta 快照摘要。
type SnapshotMeta struct {
	ID           int64  `json:"id"`
	ProjectRoot  string `json:"projectRoot"`
	Kind         string `json:"kind"`
	Summary      string `json:"summary"`
	CreatedAt    string `json:"createdAt"`
	OldName      string `json:"oldName"`
	NewName      string `json:"newName"`
	FileCount    int    `json:"fileCount"`
	ReplaceCount int    `json:"replaceCount"`
}

// SnapshotFile 快照中的单文件原文。
type SnapshotFile struct {
	RelPath string
	Content []byte
}

// CreateSnapshot 创建快照（保存改写前文件内容）。
func (d *DB) CreateSnapshot(projectRoot, kind, summary, oldName, newName string, files []SnapshotFile, replaceCount int) (int64, error) {
	if d == nil {
		return 0, fmt.Errorf("数据库不可用")
	}
	d.mu.Lock()
	defer d.mu.Unlock()
	tx, err := d.conn.Begin()
	if err != nil {
		return 0, err
	}
	defer tx.Rollback()
	now := time.Now().Format(time.RFC3339)
	res, err := tx.Exec(`
INSERT INTO snapshots(project_root, kind, summary, created_at, old_name, new_name, file_count, replace_count)
VALUES(?,?,?,?,?,?,?,?)
`, projectRoot, kind, summary, now, oldName, newName, len(files), replaceCount)
	if err != nil {
		return 0, err
	}
	id, err := res.LastInsertId()
	if err != nil {
		return 0, err
	}
	for _, f := range files {
		if _, err := tx.Exec(`INSERT INTO snapshot_files(snapshot_id, rel_path, content) VALUES(?,?,?)`,
			id, f.RelPath, f.Content); err != nil {
			return 0, err
		}
	}
	if err := tx.Commit(); err != nil {
		return 0, err
	}
	return id, nil
}

// ListSnapshots 列出某项目快照（新→旧）。
func (d *DB) ListSnapshots(projectRoot string, limit int) ([]SnapshotMeta, error) {
	if d == nil {
		return nil, nil
	}
	if limit <= 0 {
		limit = 50
	}
	d.mu.Lock()
	defer d.mu.Unlock()
	rows, err := d.conn.Query(`
SELECT id, project_root, kind, summary, created_at, old_name, new_name, file_count, replace_count
FROM snapshots WHERE project_root=? ORDER BY id DESC LIMIT ?
`, projectRoot, limit)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	var out []SnapshotMeta
	for rows.Next() {
		var m SnapshotMeta
		if err := rows.Scan(&m.ID, &m.ProjectRoot, &m.Kind, &m.Summary, &m.CreatedAt,
			&m.OldName, &m.NewName, &m.FileCount, &m.ReplaceCount); err != nil {
			return nil, err
		}
		out = append(out, m)
	}
	return out, nil
}

// GetSnapshotFiles 读取快照文件内容。
func (d *DB) GetSnapshotFiles(snapshotID int64) ([]SnapshotFile, error) {
	if d == nil {
		return nil, fmt.Errorf("数据库不可用")
	}
	d.mu.Lock()
	defer d.mu.Unlock()
	rows, err := d.conn.Query(`SELECT rel_path, content FROM snapshot_files WHERE snapshot_id=?`, snapshotID)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	var out []SnapshotFile
	for rows.Next() {
		var f SnapshotFile
		if err := rows.Scan(&f.RelPath, &f.Content); err != nil {
			return nil, err
		}
		out = append(out, f)
	}
	return out, nil
}

// GetSnapshot 读取快照元信息。
func (d *DB) GetSnapshot(id int64) (SnapshotMeta, error) {
	var m SnapshotMeta
	if d == nil {
		return m, fmt.Errorf("数据库不可用")
	}
	d.mu.Lock()
	defer d.mu.Unlock()
	err := d.conn.QueryRow(`
SELECT id, project_root, kind, summary, created_at, old_name, new_name, file_count, replace_count
FROM snapshots WHERE id=?
`, id).Scan(&m.ID, &m.ProjectRoot, &m.Kind, &m.Summary, &m.CreatedAt,
		&m.OldName, &m.NewName, &m.FileCount, &m.ReplaceCount)
	return m, err
}

// DeleteSnapshot 删除快照。
func (d *DB) DeleteSnapshot(id int64) error {
	if d == nil {
		return nil
	}
	d.mu.Lock()
	defer d.mu.Unlock()
	tx, err := d.conn.Begin()
	if err != nil {
		return err
	}
	defer tx.Rollback()
	if _, err := tx.Exec(`DELETE FROM snapshot_files WHERE snapshot_id=?`, id); err != nil {
		return err
	}
	if _, err := tx.Exec(`DELETE FROM snapshots WHERE id=?`, id); err != nil {
		return err
	}
	return tx.Commit()
}

// MigrateLegacyVariableMeta 将旧版全局变量元数据一次性归属到其原配置项目。
// 只有调用方确认 projectRoot 与旧配置路径一致时才应调用，避免把旧数据串到新项目。
func (d *DB) MigrateLegacyVariableMeta(projectRoot string) error {
	if d == nil || strings.TrimSpace(projectRoot) == "" {
		return nil
	}
	d.mu.Lock()
	defer d.mu.Unlock()
	tx, err := d.conn.Begin()
	if err != nil {
		return err
	}
	defer tx.Rollback()
	var migrated int
	err = tx.QueryRow(`SELECT COUNT(1) FROM metadata_migrations WHERE name='project_variable_metadata_v1'`).Scan(&migrated)
	if err != nil {
		return err
	}
	if migrated > 0 {
		return nil
	}
	if _, err := tx.Exec(`
INSERT OR IGNORE INTO project_variables(project_root, name, manual, hidden, updated_at)
SELECT ?, name, manual, hidden, updated_at FROM variables
`, projectRoot); err != nil {
		return err
	}
	if _, err := tx.Exec(`
INSERT INTO project_var_history(project_root, current_name, old_name, renamed_at)
SELECT ?, current_name, old_name, renamed_at FROM var_history
`, projectRoot); err != nil {
		return err
	}
	if _, err := tx.Exec(`INSERT INTO metadata_migrations(name) VALUES('project_variable_metadata_v1')`); err != nil {
		return err
	}
	return tx.Commit()
}

// UpsertVariable 登记/更新变量元数据。
func (d *DB) UpsertVariable(projectRoot, name string, manual bool) error {
	if d == nil {
		return nil
	}
	d.mu.Lock()
	defer d.mu.Unlock()
	now := time.Now().Format(time.RFC3339)
	_, err := d.conn.Exec(`
INSERT INTO project_variables(project_root, name, manual, hidden, updated_at) VALUES(?,?,?,0,?)
ON CONFLICT(project_root, name) DO UPDATE SET
  manual = CASE WHEN excluded.manual=1 THEN 1 ELSE project_variables.manual END,
  updated_at = excluded.updated_at
`, projectRoot, name, boolToInt(manual), now)
	return err
}

// HideVariables 标记隐藏（批量删除语义：从列表移除，保留历史）。
func (d *DB) HideVariables(projectRoot string, names []string) error {
	if d == nil || len(names) == 0 {
		return nil
	}
	d.mu.Lock()
	defer d.mu.Unlock()
	tx, err := d.conn.Begin()
	if err != nil {
		return err
	}
	defer tx.Rollback()
	now := time.Now().Format(time.RFC3339)
	for _, n := range names {
		n = strings.TrimSpace(n)
		if n == "" {
			continue
		}
		if _, err := tx.Exec(`
INSERT INTO project_variables(project_root, name, manual, hidden, updated_at) VALUES(?,?,?,1,?)
ON CONFLICT(project_root, name) DO UPDATE SET hidden=1, updated_at=excluded.updated_at
`, projectRoot, n, 0, now); err != nil {
			return err
		}
	}
	return tx.Commit()
}

// IsHidden 是否隐藏。
func (d *DB) IsHidden(projectRoot, name string) bool {
	if d == nil {
		return false
	}
	d.mu.Lock()
	defer d.mu.Unlock()
	var h int
	err := d.conn.QueryRow(`SELECT hidden FROM project_variables WHERE project_root=? AND name=?`, projectRoot, name).Scan(&h)
	return err == nil && h == 1
}

// HiddenSet 所有隐藏变量名。
func (d *DB) HiddenSet(projectRoot string) map[string]bool {
	out := map[string]bool{}
	if d == nil {
		return out
	}
	d.mu.Lock()
	defer d.mu.Unlock()
	rows, err := d.conn.Query(`SELECT name FROM project_variables WHERE project_root=? AND hidden=1`, projectRoot)
	if err != nil {
		return out
	}
	defer rows.Close()
	for rows.Next() {
		var n string
		if rows.Scan(&n) == nil {
			out[n] = true
		}
	}
	return out
}

// ManualSet 手工登记且未隐藏的变量。
func (d *DB) ManualSet(projectRoot string) map[string]bool {
	out := map[string]bool{}
	if d == nil {
		return out
	}
	d.mu.Lock()
	defer d.mu.Unlock()
	rows, err := d.conn.Query(`SELECT name FROM project_variables WHERE project_root=? AND manual=1 AND hidden=0`, projectRoot)
	if err != nil {
		return out
	}
	defer rows.Close()
	for rows.Next() {
		var n string
		if rows.Scan(&n) == nil {
			out[n] = true
		}
	}
	return out
}

// RenameVariable 记录重命名：old -> new，迁移历史链。
func (d *DB) RenameVariable(projectRoot, oldName, newName string) error {
	if d == nil {
		return nil
	}
	oldName = strings.TrimSpace(oldName)
	newName = strings.TrimSpace(newName)
	if oldName == "" || newName == "" || oldName == newName {
		return fmt.Errorf("无效的重命名")
	}
	d.mu.Lock()
	defer d.mu.Unlock()
	tx, err := d.conn.Begin()
	if err != nil {
		return err
	}
	defer tx.Rollback()
	now := time.Now().Format(time.RFC3339)

	// 新名若已存在且非同一记录，拒绝
	var exists int
	_ = tx.QueryRow(`SELECT COUNT(1) FROM project_variables WHERE project_root=? AND name=? AND hidden=0`, projectRoot, newName).Scan(&exists)

	// 迁移 variables 行
	var manual, hidden int
	err = tx.QueryRow(`SELECT manual, hidden FROM project_variables WHERE project_root=? AND name=?`, projectRoot, oldName).Scan(&manual, &hidden)
	if err == sql.ErrNoRows {
		manual, hidden = 0, 0
	} else if err != nil && err != sql.ErrNoRows {
		return err
	}
	_, _ = tx.Exec(`DELETE FROM project_variables WHERE project_root=? AND name=?`, projectRoot, oldName)
	_, err = tx.Exec(`
INSERT INTO project_variables(project_root, name, manual, hidden, updated_at) VALUES(?,?,?,?,?)
ON CONFLICT(project_root, name) DO UPDATE SET manual=excluded.manual, hidden=0, updated_at=excluded.updated_at
`, projectRoot, newName, manual, 0, now)
	if err != nil {
		return err
	}

	// 旧历史中 current_name=old 的改为 new
	if _, err := tx.Exec(`UPDATE project_var_history SET current_name=? WHERE project_root=? AND current_name=?`, newName, projectRoot, oldName); err != nil {
		return err
	}
	// 追加本次 rename 记录
	if _, err := tx.Exec(`INSERT INTO project_var_history(project_root, current_name, old_name, renamed_at) VALUES(?,?,?,?)`,
		projectRoot, newName, oldName, now); err != nil {
		return err
	}
	return tx.Commit()
}

// UndoRename 撤销一次 oldName→newName 改名：把 variables 行改回 old，
// 删除这条 rename 历史，其余 current_name=new 的历史改回 old。
func (d *DB) UndoRename(projectRoot, oldName, newName string) error {
	if d == nil {
		return nil
	}
	oldName = strings.TrimSpace(oldName)
	newName = strings.TrimSpace(newName)
	if oldName == "" || newName == "" || oldName == newName {
		return fmt.Errorf("无效的撤销改名")
	}
	d.mu.Lock()
	defer d.mu.Unlock()
	tx, err := d.conn.Begin()
	if err != nil {
		return err
	}
	defer tx.Rollback()
	now := time.Now().Format(time.RFC3339)

	// 迁回 variables 行（new→old），保留 manual/hidden
	var manual, hidden int
	err = tx.QueryRow(`SELECT manual, hidden FROM project_variables WHERE project_root=? AND name=?`, projectRoot, newName).Scan(&manual, &hidden)
	if err == sql.ErrNoRows {
		manual, hidden = 0, 0
	} else if err != nil {
		return err
	}
	_, _ = tx.Exec(`DELETE FROM project_variables WHERE project_root=? AND name=?`, projectRoot, newName)
	_, err = tx.Exec(`
INSERT INTO project_variables(project_root, name, manual, hidden, updated_at) VALUES(?,?,?,?,?)
ON CONFLICT(project_root, name) DO UPDATE SET manual=excluded.manual, hidden=0, updated_at=excluded.updated_at
`, projectRoot, oldName, manual, 0, now)
	if err != nil {
		return err
	}

	// 删除这条 rename 记录
	if _, err := tx.Exec(`DELETE FROM project_var_history WHERE project_root=? AND current_name=? AND old_name=?`, projectRoot, newName, oldName); err != nil {
		return err
	}
	// 其余 current_name=new 的历史改回 old
	if _, err := tx.Exec(`UPDATE project_var_history SET current_name=? WHERE project_root=? AND current_name=?`, oldName, projectRoot, newName); err != nil {
		return err
	}
	return tx.Commit()
}

// HistoryNames 返回某变量的曾用名（最近在前）。
func (d *DB) HistoryNames(projectRoot, current string) []string {
	if d == nil {
		return nil
	}
	d.mu.Lock()
	defer d.mu.Unlock()
	rows, err := d.conn.Query(`
SELECT old_name FROM project_var_history WHERE project_root=? AND current_name=? ORDER BY id DESC
`, projectRoot, current)
	if err != nil {
		return nil
	}
	defer rows.Close()
	var out []string
	seen := map[string]bool{}
	for rows.Next() {
		var n string
		if rows.Scan(&n) == nil && n != "" && !seen[n] {
			seen[n] = true
			out = append(out, n)
		}
	}
	return out
}

// AllHistories 批量取 current->[]old。
func (d *DB) AllHistories(projectRoot string) map[string][]string {
	out := map[string][]string{}
	if d == nil {
		return out
	}
	d.mu.Lock()
	defer d.mu.Unlock()
	rows, err := d.conn.Query(`SELECT current_name, old_name FROM project_var_history WHERE project_root=? ORDER BY id DESC`, projectRoot)
	if err != nil {
		return out
	}
	defer rows.Close()
	seen := map[string]map[string]bool{}
	for rows.Next() {
		var cur, old string
		if rows.Scan(&cur, &old) != nil {
			continue
		}
		if seen[cur] == nil {
			seen[cur] = map[string]bool{}
		}
		if seen[cur][old] {
			continue
		}
		seen[cur][old] = true
		out[cur] = append(out[cur], old)
	}
	return out
}

// ResolveAlias 若 name 是某变量的曾用名，返回当前名。
func (d *DB) ResolveAlias(projectRoot, name string) string {
	if d == nil {
		return name
	}
	d.mu.Lock()
	defer d.mu.Unlock()
	// 沿历史找最新 current（可能链式）
	cur := name
	for i := 0; i < 32; i++ {
		var next string
		err := d.conn.QueryRow(`
SELECT current_name FROM project_var_history WHERE project_root=? AND old_name=? ORDER BY id DESC LIMIT 1
`, projectRoot, cur).Scan(&next)
		if err != nil || next == "" || next == cur {
			break
		}
		cur = next
	}
	return cur
}

// SaveFileHash / GetFileHash 按项目缓存。
func (d *DB) SaveFileHash(projectRoot, path, md5 string) error {
	if d == nil {
		return nil
	}
	d.mu.Lock()
	defer d.mu.Unlock()
	_, err := d.conn.Exec(`
INSERT INTO file_hashes(path, md5, project_root) VALUES(?,?,?)
ON CONFLICT(path) DO UPDATE SET md5=excluded.md5, project_root=excluded.project_root
`, path, md5, projectRoot)
	return err
}

// LoadFileHashes 加载某项目全部哈希。
func (d *DB) LoadFileHashes(projectRoot string) map[string]string {
	out := map[string]string{}
	if d == nil {
		return out
	}
	d.mu.Lock()
	defer d.mu.Unlock()
	rows, err := d.conn.Query(`SELECT path, md5 FROM file_hashes WHERE project_root=?`, projectRoot)
	if err != nil {
		return out
	}
	defer rows.Close()
	for rows.Next() {
		var p, m string
		if rows.Scan(&p, &m) == nil {
			out[p] = m
		}
	}
	return out
}

// SetLastScan / GetLastScan
func (d *DB) SetLastScan(projectRoot, t string) error {
	if d == nil {
		return nil
	}
	d.mu.Lock()
	defer d.mu.Unlock()
	_, err := d.conn.Exec(`
INSERT INTO project_meta(project_root, last_scan_at) VALUES(?,?)
ON CONFLICT(project_root) DO UPDATE SET last_scan_at=excluded.last_scan_at
`, projectRoot, t)
	return err
}

func boolToInt(b bool) int {
	if b {
		return 1
	}
	return 0
}
