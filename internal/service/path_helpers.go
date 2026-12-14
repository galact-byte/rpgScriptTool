package service

import (
	"fmt"
	"path/filepath"
	"strings"
)

// snapshotAbsPath 将快照相对路径限制在项目目录内，防止损坏或恶意快照覆盖目录外文件。
func snapshotAbsPath(projectRoot, relPath string) (string, error) {
	if strings.TrimSpace(relPath) == "" {
		return "", fmt.Errorf("快照文件路径不能为空")
	}
	abs := filepath.Join(projectRoot, filepath.FromSlash(relPath))
	rel, err := filepath.Rel(projectRoot, abs)
	if err != nil || rel == ".." || strings.HasPrefix(rel, ".."+string(filepath.Separator)) {
		return "", fmt.Errorf("快照文件路径越出项目目录: %s", relPath)
	}
	return abs, nil
}
