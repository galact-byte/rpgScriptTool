package service

import (
	"bytes"
	"encoding/base64"
	"encoding/json"
	"fmt"
	"image/png"
	"io"
	"os"
	"regexp"
	"strings"
)

// 探索请求携带发起时的工程身份，路径只从当前工程读取。
func (s *EventService) exploreRoot(expected string) (*os.Root, error) {
	p := s.app.GetProject()
	if p == nil || p.Root == "" || p.Root != expected {
		return nil, fmt.Errorf("工程已切换，请重新打开地点")
	}
	return os.OpenRoot(p.Root)
}
func exploreRead(r *os.Root, path string, limit int64) ([]byte, error) {
	f, err := r.Open(path)
	if err != nil {
		return nil, err
	}
	defer f.Close()
	st, err := f.Stat()
	if err != nil {
		return nil, err
	}
	if !st.Mode().IsRegular() || st.Size() > limit {
		return nil, fmt.Errorf("资源不可用或过大：%s", path)
	}
	b, err := io.ReadAll(io.LimitReader(f, limit+1))
	if int64(len(b)) > limit {
		return nil, fmt.Errorf("资源超限：%s", path)
	}
	return b, err
}
func exploreJSON(r *os.Root, name string, dst any) error {
	b, err := exploreRead(r, "data/"+name+".json", 32<<20)
	if err != nil {
		return err
	}
	return json.Unmarshal(bytes.TrimPrefix(b, []byte{239, 187, 191}), dst)
}
func exploreString(v any) (string, error) {
	b, err := json.Marshal(v)
	if len(b) > 32<<20 {
		return "", fmt.Errorf("探索结果过大")
	}
	return string(b), err
}
func (s *EventService) ExploreImage(expected, kind, name string) (string, error) {
	switch kind {
	case "characters", "faces", "tilesets", "parallaxes", "titles1", "titles2":
	default:
		return "", fmt.Errorf("无效的图片类型")
	}
	if name == "" || len(name) > 255 || strings.ContainsAny(name, `/\:`) || name == ".." {
		return "", fmt.Errorf("无效的图片名称")
	}
	r, err := s.exploreRoot(expected)
	if err != nil {
		return "", err
	}
	defer r.Close()
	b, err := exploreRead(r, "img/"+kind+"/"+name+".png", 12<<20)
	if err != nil {
		return "", err
	}
	c, err := png.DecodeConfig(bytes.NewReader(b))
	if err != nil || c.Width > 8192 || c.Height > 8192 || c.Width*c.Height > 16777216 {
		return "", fmt.Errorf("图片无效或超限")
	}
	return "data:image/png;base64," + base64.StdEncoding.EncodeToString(b), nil
}
func (s *EventService) ExploreMap(expected string, id int) (string, error) {
	r, err := s.exploreRoot(expected)
	if err != nil {
		return "", err
	}
	defer r.Close()
	if id < 1 || id > 999999 {
		return "", fmt.Errorf("无效地图")
	}
	var m struct {
		Width, Height, TilesetID int
		Data                     []int
		Events                   []json.RawMessage
		ParallaxName             string
	}
	if err := exploreJSON(r, fmt.Sprintf("Map%03d", id), &m); err != nil {
		return "", err
	}
	if m.Width < 0 || m.Height < 0 || m.Width > 1000 || m.Height > 1000 {
		return "", fmt.Errorf("地图尺寸不受支持")
	}
	if m.Width == 0 || m.Height == 0 {
		return exploreString(map[string]any{"events": m.Events, "width": 0, "height": 0})
	}
	var sets []struct{ TilesetNames []string }
	var sheets []string
	if exploreJSON(r, "Tilesets", &sets) == nil && m.TilesetID >= 0 && m.TilesetID < len(sets) {
		sheets = sets[m.TilesetID].TilesetNames
	}
	var sys struct{ TileSize int }
	if exploreJSON(r, "System", &sys) != nil || sys.TileSize < 12 || sys.TileSize > 96 {
		sys.TileSize = 48
	}
	tables := map[string][][][2]int{}
	for _, path := range []string{"js/rmmz_core.js", "js/rpg_core.js"} {
		raw, e := exploreRead(r, path, 4<<20)
		if e != nil {
			continue
		}
		for _, match := range tileLiteral.FindAllSubmatch(raw, 3) {
			var rows [][][2]int
			if len(match[2]) < 32768 && json.Unmarshal(tileComma.ReplaceAll(match[2], []byte("]")), &rows) == nil {
				tables[string(match[1])] = rows
			}
		}
		break
	}
	return exploreString(map[string]any{"tile": sys.TileSize, "tables": tables, "width": m.Width, "height": m.Height, "data": m.Data, "events": m.Events, "sheets": sheets, "parallax": m.ParallaxName})
}

// 仅读取数字数组字面量，不运行工程的 JavaScript。
var tileLiteral = regexp.MustCompile(`Tilemap\.(FLOOR|WALL|WATERFALL)_AUTOTILE_TABLE\s*=\s*(\[[\d,\s\[\]]+\])`)
var tileComma = regexp.MustCompile(`,\s*\]`)

type exploreCommand struct {
	Code       int               `json:"code"`
	Parameters []json.RawMessage `json:"parameters"`
	Indent     int               `json:"indent"`
}
type explorePage struct {
	List       []exploreCommand
	Conditions json.RawMessage
}
type exploreEvent struct {
	ID    int
	Name  string
	Pages []explorePage
	List  []exploreCommand
}
type exploreLink struct {
	Map, Event, Page, Line int
	Name                   string
	exploreCommand
}

// 只返回可追溯的指令位置，不执行脚本或递归展开公共事件。
func (s *EventService) ExploreLinks(expected string) (string, error) {
	r, err := s.exploreRoot(expected)
	if err != nil {
		return "", err
	}
	defer r.Close()
	var maps []struct{ ID int }
	if err := exploreJSON(r, "MapInfos", &maps); err != nil {
		return "", err
	}
	if len(maps) > 10000 {
		return "", fmt.Errorf("地点过多")
	}
	var skipped []string
	var links []exploreLink
	var items []struct {
		Name  string
		Price int
	}
	var system struct{ Title1Name, Title2Name string }
	if exploreJSON(r, "Items", &items) != nil {
		skipped = append(skipped, "Items")
	}
	if exploreJSON(r, "System", &system) != nil {
		skipped = append(skipped, "System")
	}
	size := 0
	collect := func(id int, events []exploreEvent) error {
		for _, e := range events {
			if e.ID <= 0 {
				continue
			}
			if id == 0 {
				e.Pages = []explorePage{{List: e.List}}
			}
			for p, page := range e.Pages {
				for i, c := range page.List {
					switch c.Code {
					case 401, 405:
						// 同页对白只用于检索线索，限制单行长度，避免挤占关联索引。
						if len(c.Parameters) != 1 || len(c.Parameters[0]) > 2048 {
							continue
						}
					case 101, 111, 117, 125, 126, 201, 302, 605, 402, 403, 404, 411, 412:
					default:
						continue
					}
					size += len(e.Name) + 128
					for _, v := range c.Parameters {
						size += len(v)
					}
					if size > 24<<20 {
						return fmt.Errorf("关联过多，请在单张地图中查看")
					}
					links = append(links, exploreLink{id, e.ID, p, i, e.Name, c})
				}
			}
		}
		return nil
	}
	var common []exploreEvent
	if exploreJSON(r, "CommonEvents", &common) != nil {
		skipped = append(skipped, "CommonEvents")
	} else if err := collect(0, common); err != nil {
		return "", err
	}
	for _, m := range maps {
		if m.ID <= 0 {
			continue
		}
		name := fmt.Sprintf("Map%03d", m.ID)
		var data struct{ Events []exploreEvent }
		if exploreJSON(r, name, &data) != nil {
			skipped = append(skipped, name)
			continue
		}
		if err := collect(m.ID, data.Events); err != nil {
			return "", err
		}
	}
	return exploreString(map[string]any{"links": links, "skipped": skipped, "items": items, "system": system})
}
