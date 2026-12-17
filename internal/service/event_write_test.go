package service

import (
	"encoding/json"
	"os"
	"path/filepath"
	"strings"
	"testing"
	"time"

	"rpgScriptTool/internal/appstate"
	"rpgScriptTool/internal/config"
	"rpgScriptTool/internal/index"
	"rpgScriptTool/internal/model"
	"rpgScriptTool/internal/project"
	"rpgScriptTool/internal/scan"
	"rpgScriptTool/internal/storedb"
)

func TestEventWriteGuards(t *testing.T) {
	for _, operation := range []string{"create", "update", "conflict", "invalid", "roundtrip"} {
		t.Run(operation, func(t *testing.T) {
			root := t.TempDir()
			if err := os.Mkdir(filepath.Join(root, "data"), 0700); err != nil {
				t.Fatal(err)
			}
			path := filepath.Join(root, "data", "Map001.json")
			input := `{"width":10,"height":10,"events":[null,{"id":1,"name":"old","x":1,"y":1,"pages":[{"trigger":0,"list":[]}]}]}`
			write := func() {
				if err := os.WriteFile(path, []byte(input), 0600); err != nil {
					t.Fatal(err)
				}
			}
			write()
			store := index.New(nil)
			app := &appstate.App{Project: &project.Info{Root: root}, Store: store, Scanner: scan.New(store), Config: config.New(filepath.Join(root, "config.json"))}
			app.SetProject(&project.Info{Root: root, DataDir: filepath.Dir(path)})
			s := NewEventService(app)
			d, err := s.GetEventDetail(1, 1)
			if err != nil {
				t.Fatal(err)
			}
			buf, _ := json.Marshal(d)
			var req model.UpdateEventRequest
			if err = json.Unmarshal(buf, &req); err != nil {
				t.Fatal(err)
			}
			req.Name = "edited"
			want := "快照"
			switch operation {
			case "roundtrip":
				db, e := storedb.Open(filepath.Join(root, "snapshot.db"))
				if e != nil {
					t.Fatal(e)
				}
				defer db.Close()
				app.DB = db
				input = strings.Replace(input, `"events":[null`, `"events":[{"id":2,"name":"其他事件","x":3,"y":3}`, 1)
				write()
				req.Snapshot = true
				id, e := s.UpdateMapEvent(req)
				if e != nil {
					t.Fatal(e)
				}
				deadline := time.Now().Add(5 * time.Second)
				for app.Scanner.IsScanning() && time.Now().Before(deadline) {
					time.Sleep(time.Millisecond)
				}
				if app.Scanner.IsScanning() {
					t.Fatal("扫描未完成")
				}
				files, e := db.GetSnapshotFiles(id)
				if e != nil || len(files) != 1 || string(files[0].Content) != input {
					t.Fatalf("快照与原始文件不一致: %v", e)
				}
				updated, e := s.GetEventDetail(1, 1)
				if e != nil || updated.Name != "edited" || updated.Revision == d.Revision || updated.Pages[0].SourcePage != 1 {
					t.Fatalf("事件重读失败: %v", e)
				}
				other, e := s.GetEventDetail(1, 2)
				if e != nil || other.Name != "其他事件" {
					t.Fatal("同图其他事件丢失")
				}
				return
			case "create":
				_, err = s.CreateMapEvent(model.CreateEventRequest{MapID: 1, Snapshot: true})
			case "update":
				req.Snapshot = true
				_, err = s.UpdateMapEvent(req)
			case "conflict":
				input = strings.Replace(input, "old", "external", 1)
				write()
				want = "冲突"
				_, err = s.UpdateMapEvent(req)
			case "invalid":
				want = "来源"
				if err = json.Unmarshal([]byte(`{"pages":[{"sourcePage":99}]}`), &req); err != nil {
					t.Fatal(err)
				}
				_, err = s.UpdateMapEvent(req)
			}
			if err == nil || !strings.Contains(err.Error(), want) {
				t.Errorf("期望 %s 错误，实际 %v", want, err)
			}
			if got, e := os.ReadFile(path); e != nil || string(got) != input {
				t.Error("拒绝写入时地图被改动")
			}
		})
	}
}
