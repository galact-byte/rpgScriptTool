package storedb

import (
	"path/filepath"
	"testing"
)

func TestMigrateLegacyVariableMetaOnlyOnce(t *testing.T) {
	db, err := Open(filepath.Join(t.TempDir(), "data.db"))
	if err != nil {
		t.Fatal(err)
	}
	defer db.Close()
	if _, err := db.conn.Exec(`INSERT INTO variables(name, manual, hidden, updated_at) VALUES('legacy', 1, 0, '2026-01-01T00:00:00Z')`); err != nil {
		t.Fatal(err)
	}
	if _, err := db.conn.Exec(`INSERT INTO var_history(current_name, old_name, renamed_at) VALUES('legacy', 'older', '2026-01-01T00:00:00Z')`); err != nil {
		t.Fatal(err)
	}
	if err := db.MigrateLegacyVariableMeta("project-a"); err != nil {
		t.Fatal(err)
	}
	if !db.ManualSet("project-a")["legacy"] {
		t.Fatal("legacy manual variable was not migrated to the original project")
	}
	if got := db.HistoryNames("project-a", "legacy"); len(got) != 1 || got[0] != "older" {
		t.Fatalf("legacy history=%v", got)
	}
	if err := db.MigrateLegacyVariableMeta("project-b"); err != nil {
		t.Fatal(err)
	}
	if got := db.ManualSet("project-b"); len(got) != 0 {
		t.Fatalf("legacy metadata must not be copied to a second project: %v", got)
	}
}
