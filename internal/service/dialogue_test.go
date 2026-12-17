package service

import (
	"context"
	"os"
	"path/filepath"
	"testing"
)

func TestDialogueSearch(t *testing.T) {
	root := t.TempDir()
	dir := filepath.Join(root, "data")
	if err := os.Mkdir(dir, 0700); err != nil {
		t.Fatal(err)
	}
	for name, data := range map[string]string{"MapInfos.json": `[null,{"id":1,"name":"城"},{"id":2,"name":"学院"}]`, "Map001.json": `{"events":[null]}`, "Map002.json": `{"events":[null,{"id":9,"name":"校长","pages":[{}, {"list":[{"code":355,"parameters":["回廊"]},{"code":401,"parameters":["东回廊"]},{"code":102,"parameters":[["去回廊"]]}]}]}]}`} {
		if err := os.WriteFile(filepath.Join(dir, name), []byte(data), 0600); err != nil {
			t.Fatal(err)
		}
	}
	var cache dialogueCache
	r, err := cache.search(context.Background(), root, " 回廊 ")
	if err != nil || len(r.Hits) != 2 || r.Hits[0].MapID != 2 || r.Hits[0].EventID != 9 || r.Hits[0].Page != 1 || r.Hits[0].Line != 1 || r.Hits[1].Line != 2 {
		t.Fatalf("%+v %v", r, err)
	}
	if err := os.Remove(filepath.Join(dir, "Map001.json")); err != nil {
		t.Fatal(err)
	}
	r, err = cache.search(context.Background(), root, "校长")
	if err != nil || len(r.Hits) != 1 || len(r.Skipped) != 1 {
		t.Fatalf("%+v %v", r, err)
	}
}
