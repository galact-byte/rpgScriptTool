package project

import (
	"fmt"
	"os"
	"path/filepath"
	"strings"
)

// Info 打开后的项目信息。
type Info struct {
	Root     string
	DataDir  string
	JSDir    string
	MapInfos string
}

// Validate 校验 RPG Maker 项目根目录。
func Validate(root string) (*Info, error) {
	root = filepath.Clean(root)
	if root == "" {
		return nil, fmt.Errorf("项目路径为空")
	}
	st, err := os.Stat(root)
	if err != nil {
		return nil, fmt.Errorf("无法访问项目目录: %w", err)
	}
	if !st.IsDir() {
		return nil, fmt.Errorf("路径不是目录: %s", root)
	}

	dataDir := filepath.Join(root, "data")
	jsDir := filepath.Join(root, "js")
	mapInfos := filepath.Join(dataDir, "MapInfos.json")

	if st, err := os.Stat(dataDir); err != nil || !st.IsDir() {
		return nil, fmt.Errorf("未找到 data 目录: %s", dataDir)
	}
	if st, err := os.Stat(jsDir); err != nil || !st.IsDir() {
		return nil, fmt.Errorf("未找到 js 目录: %s", jsDir)
	}
	if _, err := os.Stat(mapInfos); err != nil {
		return nil, fmt.Errorf("未找到 MapInfos.json: %s", mapInfos)
	}

	return &Info{
		Root:     root,
		DataDir:  dataDir,
		JSDir:    jsDir,
		MapInfos: mapInfos,
	}, nil
}

// IsMapFile 判断是否为 MapXXX.json。
func IsMapFile(name string) bool {
	base := filepath.Base(name)
	if !strings.HasPrefix(base, "Map") || !strings.HasSuffix(base, ".json") {
		return false
	}
	// MapInfos.json 不是地图
	if base == "MapInfos.json" {
		return false
	}
	return true
}

// Rel 相对项目根的路径（正斜杠，便于展示）。
func Rel(root, full string) string {
	rel, err := filepath.Rel(root, full)
	if err != nil {
		return full
	}
	return filepath.ToSlash(rel)
}
