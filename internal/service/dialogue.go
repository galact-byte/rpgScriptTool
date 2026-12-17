package service

import (
	"context"
	"crypto/sha256"
	"encoding/json"
	"fmt"
	"os"
	"strings"
	"sync"

	"rpgScriptTool/internal/parse"
)

type DialogueHit struct {
	MapID     int    `json:"mapId"`
	MapName   string `json:"mapName"`
	EventID   int    `json:"eventId"`
	EventName string `json:"eventName"`
	Page      int    `json:"page"`
	Line      int    `json:"line"`
	Text      string `json:"text"`
}
type DialogueResult struct {
	Hits      []DialogueHit `json:"hits"`
	Skipped   []int         `json:"skipped"`
	Truncated bool          `json:"truncated"`
}

func (s *EventService) SearchDialogue(ctx context.Context, query string) (DialogueResult, error) {
	p := s.app.GetProject()
	if p == nil {
		return DialogueResult{}, fmt.Errorf("尚未打开工程")
	}
	return s.dialogue.search(ctx, p.Root, query)
}

type dialogueMap struct {
	hash [32]byte
	rows []DialogueHit
}

type dialogueCache struct {
	mu   sync.Mutex
	root string
	maps map[int]*dialogueMap
}

func (cache *dialogueCache) search(ctx context.Context, root, query string) (DialogueResult, error) {
	var result DialogueResult
	q := strings.ToLower(strings.TrimSpace(query))
	if q == "" {
		return result, nil
	}
	cache.mu.Lock()
	defer cache.mu.Unlock()
	if err := ctx.Err(); err != nil {
		return result, err
	}
	if cache.root != root || cache.maps == nil {
		cache.root = root
		cache.maps = make(map[int]*dialogueMap)
	}
	maps, err := parse.LoadMapInfoList(root)
	if err != nil {
		return result, err
	}
	matches := func(text string) bool { return strings.Contains(strings.ToLower(text), q) }
	for _, m := range maps {
		if err := ctx.Err(); err != nil {
			return result, err
		}
		// 外部编辑器可能保留时间戳，不能用文件大小与修改时间判断内容未变。
		raw, err := os.ReadFile(parse.MapFilePath(root, m.ID))
		entry := cache.maps[m.ID]
		if err == nil {
			hash := sha256.Sum256(raw)
			if entry == nil || entry.hash != hash {
				entry = &dialogueMap{hash: hash}
				err = entry.decode(raw, m.ID)
				if err == nil {
					cache.maps[m.ID] = entry
				}
			}
		}
		if err != nil {
			delete(cache.maps, m.ID)
			result.Skipped = append(result.Skipped, m.ID)
			continue
		}
		lastPage, lastLine, lastEvent := -1, -1, -1
		for _, row := range entry.rows {
			if row.Line < 0 {
				if !matches(row.EventName) {
					continue
				}
				row.Line = 0
			} else {
				if !matches(row.Text) || (row.EventID == lastEvent && row.Page == lastPage && row.Line == lastLine) {
					continue
				}
				lastEvent, lastPage, lastLine = row.EventID, row.Page, row.Line
			}
			if len(result.Hits) >= 100 {
				result.Truncated = true
				return result, nil
			}
			row.MapName = m.Name
			result.Hits = append(result.Hits, row)
		}
	}
	return result, nil
}

func (entry *dialogueMap) decode(raw []byte, id int) error {
	// 只保留事件名、可搜索文本和定位信息，不缓存整张地图。
	var data struct {
		Events []*struct {
			ID    int
			Name  string
			Pages []struct {
				List []struct {
					Code       int
					Parameters []json.RawMessage
				}
			}
		}
	}
	if err := json.Unmarshal(raw, &data); err != nil {
		return err
	}
	for _, e := range data.Events {
		if e == nil || e.ID <= 0 {
			continue
		}
		add := func(page, line int, text string) {
			entry.rows = append(entry.rows, DialogueHit{id, "", e.ID, e.Name, page, line, text})
		}
		add(0, -1, "")
		for page, p := range e.Pages {
			for line, c := range p.List {
				if len(c.Parameters) == 0 {
					continue
				}
				var texts []string
				switch c.Code {
				case 401, 405:
					var value string
					if json.Unmarshal(c.Parameters[0], &value) == nil {
						texts = []string{value}
					}
				case 102:
					if json.Unmarshal(c.Parameters[0], &texts) != nil {
						continue
					}
				default:
					continue
				}
				for _, v := range texts {
					add(page, line, v)
				}
			}
		}
	}
	return nil
}
