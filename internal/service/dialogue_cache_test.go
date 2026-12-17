package service

import (
	"context"
	"os"
	"path/filepath"
	"strings"
	"testing"
)

func BenchmarkDialogueProject(b *testing.B) {
	root := os.Getenv("RPG_DIALOGUE_FIXTURE")
	if root == "" {
		b.Skip("未指定工程副本")
	}
	var cache dialogueCache
	b.ReportAllocs()
	for i := 0; i < b.N; i++ {
		r, err := cache.search(context.Background(), root, "__no_hit__")
		if err != nil || len(r.Skipped) > 0 || len(r.Hits) > 0 {
			b.Fatal(err, len(r.Skipped))
		}
	}
}

func TestDialogueLimitsAndCancellation(t *testing.T) {
	root := t.TempDir()
	dir := filepath.Join(root, "data")
	if err := os.Mkdir(dir, 0700); err != nil {
		t.Fatal(err)
	}
	if err := os.WriteFile(filepath.Join(dir, "MapInfos.json"), []byte(`[null,{"id":1,"name":"城"}]`), 0600); err != nil {
		t.Fatal(err)
	}
	var cache dialogueCache
	ctx, cancel := context.WithCancel(context.Background())
	cancel()
	if _, err := cache.search(ctx, root, "match"); err != context.Canceled {
		t.Fatal(err)
	}
	for _, n := range []int{100, 101} {
		command := `{"code":102,"parameters":[["match A","match B"]]}`
		raw := `{"events":[{"id":1,"name":"event","pages":[{"list":[` + strings.Repeat(command+",", n-1) + command + `]}]}]}`
		if err := os.WriteFile(filepath.Join(dir, "Map001.json"), []byte(raw), 0600); err != nil {
			t.Fatal(err)
		}
		result, err := cache.search(context.Background(), root, "match")
		if err != nil || len(result.Hits) != 100 || result.Truncated != (n > 100) || result.Hits[99].Line != 99 || result.Hits[99].Text != "match A" {
			t.Fatalf("%d: hits=%d truncated=%t err=%v", n, len(result.Hits), result.Truncated, err)
		}
	}
}

func TestDialogueReuse(t *testing.T) {
	root := t.TempDir()
	dir := filepath.Join(root, "data")
	if err := os.Mkdir(dir, 0700); err != nil {
		t.Fatal(err)
	}
	write := func(name, body string) {
		if err := os.WriteFile(filepath.Join(dir, name), []byte(body), 0600); err != nil {
			t.Fatal(err)
		}
	}
	write("MapInfos.json", `[null,{"id":1,"name":"城"}]`)
	write("Map001.json", `{"events":[{"id":1,"name":"East"}]}`)
	ctx := context.Background()
	var cache dialogueCache
	check := func(q string, n int) {
		t.Helper()
		r, err := cache.search(ctx, root, q)
		if err != nil || len(r.Hits) != n {
			t.Fatal(r, err)
		}
	}
	check("east", 1)
	first := cache.maps[1]
	check("EAST", 1)
	if first == nil || first != cache.maps[1] {
		t.Fatal("未复用地图")
	}
	path := filepath.Join(dir, "Map001.json")
	info, err := os.Stat(path)
	if err != nil {
		t.Fatal(err)
	}
	write("Map001.json", `{"events":[{"id":1,"name":"West"}]}`)
	if err := os.Chtimes(path, info.ModTime(), info.ModTime()); err != nil {
		t.Fatal(err)
	}
	check("east", 0)
	check("west", 1)
	write("Map001.json", `{`)
	r, err := cache.search(ctx, root, "west")
	if err != nil || len(r.Hits) != 0 || len(r.Skipped) != 1 {
		t.Fatal(r, err)
	}
}
