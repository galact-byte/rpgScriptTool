package index

import "slices"

// FilterReferences 要求来源和操作同时命中同一条引用；图谱按来源去重，不能用于筛选。
func (s *Store) FilterReferences(kinds []string, source string) []string {
	s.mu.RLock()
	defer s.mu.RUnlock()
	names := []string{}
	for name, calls := range s.traces {
		if s.hidden[name] {
			continue
		}
		for _, c := range calls {
			if (source == "" || c.SourceType == source) && (len(kinds) == 0 || slices.Contains(kinds, string(c.Kind))) {
				names = append(names, name)
				break
			}
		}
	}
	return names
}
