//go:build !windows

package clipboard

import "fmt"

func publishEvent(name string, data []byte, text string) error {
	return fmt.Errorf("OLE 剪贴板注入仅支持 Windows")
}

func injectFallback(formatName, jsonPayload string) error {
	return fmt.Errorf("剪贴板注入仅支持 Windows")
}

func copyText(text string) error {
	return fmt.Errorf("系统剪贴板复制仅支持 Windows")
}

func readClipboardFormat(formatName string) (data []byte, ok bool, err error) {
	return nil, false, fmt.Errorf("剪贴板读取仅支持 Windows")
}
