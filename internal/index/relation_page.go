package index

import (
	"fmt"
	"rpgScriptTool/internal/model"
	"sort"
	"strconv"
)

const maxGraphEdges = 400
const maxGraphNodes = 420

type relationSource struct {
	kind, path     string
	mapID, eventID int
}

func sourceOf(c *model.VariableCall) relationSource {
	return relationSource{c.SourceType, c.FilePath, c.MapID, c.EventID}
}

// 引用原索引中的首条调用；只在持有 Store 锁时访问，跨服务边界前复制。
type relationCatalog struct {
	groups []model.RelationGroup
	byKey  map[string][]*model.VariableCall
	total  int
}

func groupOf(c *model.VariableCall) (string, string) {
	switch c.SourceType {
	case "map":
		return "map:" + strconv.Itoa(c.MapID), fmt.Sprintf("地图 %03d · %s", c.MapID, c.MapName)
	case "common":
		return "common:" + strconv.Itoa(c.EventID), fmt.Sprintf("公共事件 %03d · %s", c.EventID, c.EventName)
	default:
		return "js:" + c.FilePath, c.FilePath
	}
}
func (s *Store) variableEdges(name string) []*model.VariableCall {
	if s.hidden[name] {
		return nil
	}
	list := s.traces[name]
	seen := make(map[relationSource]bool, len(list))
	var out []*model.VariableCall
	for i := range list {
		c := &list[i]
		key := sourceOf(c)
		if !seen[key] {
			seen[key] = true
			out = append(out, c)
		}
	}
	sort.Slice(out, func(i, j int) bool {
		a, b := out[i], out[j]
		if a.MapID != b.MapID {
			return a.MapID < b.MapID
		}
		if a.EventID != b.EventID {
			return a.EventID < b.EventID
		}
		if a.SourceType != b.SourceType {
			return a.SourceType < b.SourceType
		}
		return a.FilePath < b.FilePath
	})
	return out
}
func (s *Store) buildCatalog() *relationCatalog {
	cat := &relationCatalog{byKey: map[string][]*model.VariableCall{}}
	names := make([]string, 0, len(s.traces))
	for name := range s.traces {
		names = append(names, name)
	}
	sort.Strings(names)
	for _, name := range names {
		for _, c := range s.variableEdges(name) {
			key, _ := groupOf(c)
			cat.byKey[key] = append(cat.byKey[key], c)
			cat.total++
		}
	}
	for key, list := range cat.byKey {
		_, title := groupOf(list[0])
		cat.groups = append(cat.groups, model.RelationGroup{Key: key, Title: title, Count: len(list)})
	}
	sort.Slice(cat.groups, func(i, j int) bool {
		a, b := cat.groups[i], cat.groups[j]
		if a.Title == b.Title {
			return a.Key < b.Key
		}
		return a.Title < b.Title
	})
	return cat
}

// 稀疏关系可能每条边新增两个节点，按节点和边双重限额切分。
func graphStarts(rows []*model.VariableCall) []int {
	starts := []int{0}
	vars := map[string]bool{}
	sources := map[relationSource]bool{}
	for i, c := range rows {
		key := sourceOf(c)
		n := len(vars) + len(sources)
		if !vars[c.Variable] {
			n++
		}
		if !sources[key] {
			n++
		}
		if i-starts[len(starts)-1] >= maxGraphEdges || n > maxGraphNodes {
			starts = append(starts, i)
			clear(vars)
			clear(sources)
		}
		vars[c.Variable] = true
		sources[key] = true
	}
	return starts
}
func (s *Store) RelationPage(root, group, variable string, page int) (model.RelationPage, error) {
	s.mu.Lock()
	defer s.mu.Unlock()
	var result model.RelationPage
	if root != s.projectRoot {
		return result, fmt.Errorf("工程已切换，请重新打开图谱")
	}
	if page < 0 || group != "" && variable != "" {
		return result, fmt.Errorf("图谱范围无效")
	}
	var rows []*model.VariableCall
	if variable != "" {
		rows = s.variableEdges(variable)
		result.Title = variable
	} else {
		if s.catalog == nil {
			s.catalog = s.buildCatalog()
		}
		cat := s.catalog
		if group != "" {
			rows = cat.byKey[group]
			if len(rows) == 0 {
				return result, fmt.Errorf("该来源已移除，请返回总览")
			}
			_, result.Title = groupOf(rows[0])
		} else {
			if cat.total <= maxGraphEdges {
				for _, g := range cat.groups {
					rows = append(rows, cat.byKey[g.Key]...)
				}
			}
			if cat.total > maxGraphEdges || len(graphStarts(rows)) > 1 {
				if page != 0 {
					return result, fmt.Errorf("总览页码无效")
				}
				result.Groups = append([]model.RelationGroup(nil), cat.groups...)
				result.Total = cat.total
				return result, nil
			}
		}
	}
	starts := graphStarts(rows)
	result.Total = len(rows)
	result.Pages = len(starts)
	if page >= result.Pages {
		return model.RelationPage{}, fmt.Errorf("图谱页码已失效，请返回首页")
	}
	result.Start = starts[page]
	end := len(rows)
	if page+1 < len(starts) {
		end = starts[page+1]
	}
	for _, c := range rows[result.Start:end] {
		result.Calls = append(result.Calls, *c)
	}
	return result, nil
}
