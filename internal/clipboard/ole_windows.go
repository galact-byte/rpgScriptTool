//go:build windows

package clipboard

import (
	"fmt"
	"runtime"
	"syscall"
	"unsafe"
)

var (
	user32   = syscall.NewLazyDLL("user32.dll")
	kernel32 = syscall.NewLazyDLL("kernel32.dll")

	procOpenClipboard          = user32.NewProc("OpenClipboard")
	procCloseClipboard         = user32.NewProc("CloseClipboard")
	procEmptyClipboard         = user32.NewProc("EmptyClipboard")
	procSetClipboardData       = user32.NewProc("SetClipboardData")
	procGetClipboardData       = user32.NewProc("GetClipboardData")
	procIsClipboardFormatAvail = user32.NewProc("IsClipboardFormatAvailable")
	procRegisterClipboardFmt   = user32.NewProc("RegisterClipboardFormatW")

	procGlobalAlloc   = kernel32.NewProc("GlobalAlloc")
	procGlobalLock    = kernel32.NewProc("GlobalLock")
	procGlobalUnlock  = kernel32.NewProc("GlobalUnlock")
	procGlobalSize    = kernel32.NewProc("GlobalSize")
	procGlobalFree    = kernel32.NewProc("GlobalFree")
	procRtlMoveMemory = kernel32.NewProc("RtlMoveMemory")
)

const (
	gmemMoveable  = 0x0002
	gmemZeroInit  = 0x0040
	cfUnicodeText = 13
)

func injectOLE(payloads map[string][]byte) error {
	runtime.LockOSThread()
	defer runtime.UnlockOSThread()

	if r, _, err := procOpenClipboard.Call(0); r == 0 {
		return fmt.Errorf("OpenClipboard 失败: %v", err)
	}
	defer procCloseClipboard.Call()

	if r, _, err := procEmptyClipboard.Call(); r == 0 {
		return fmt.Errorf("EmptyClipboard 失败: %v", err)
	}

	// 顺序：DataObject → 事件格式 → Ole Private Data
	order := []string{"DataObject", "application/rpgmz-EventCommand", "application/rpgmv-EventCommand", "Ole Private Data"}
	written := map[string]bool{}
	for _, name := range order {
		data, ok := payloads[name]
		if !ok || len(data) == 0 {
			continue
		}
		if err := setFormat(name, data); err != nil {
			return err
		}
		written[name] = true
	}
	for name, data := range payloads {
		if written[name] || len(data) == 0 {
			continue
		}
		if err := setFormat(name, data); err != nil {
			return err
		}
	}
	return nil
}

// injectFallback 参考 huitui.py：仅写自定义格式 + CF_UNICODETEXT，不依赖 OLE bin。
func injectFallback(formatName, jsonPayload string) error {
	runtime.LockOSThread()
	defer runtime.UnlockOSThread()

	if r, _, err := procOpenClipboard.Call(0); r == 0 {
		return fmt.Errorf("OpenClipboard 失败: %v", err)
	}
	defer procCloseClipboard.Call()

	if r, _, err := procEmptyClipboard.Call(); r == 0 {
		return fmt.Errorf("EmptyClipboard 失败: %v", err)
	}

	// 自定义格式：UTF-8 JSON + NUL
	custom := append([]byte(jsonPayload), 0)
	if err := setFormat(formatName, custom); err != nil {
		return err
	}

	// 标准 Unicode 文本双重保险（UTF-16LE + 双 NUL，syscall.UTF16FromString 已含结尾 0）
	utf16, err := syscall.UTF16FromString(jsonPayload)
	if err != nil {
		return err
	}
	raw := make([]byte, len(utf16)*2)
	for i, v := range utf16 {
		raw[i*2] = byte(v)
		raw[i*2+1] = byte(v >> 8)
	}
	hMem, err := allocGlobal(raw)
	if err != nil {
		return err
	}
	r, _, err := procSetClipboardData.Call(cfUnicodeText, hMem)
	if r == 0 {
		procGlobalFree.Call(hMem)
		return fmt.Errorf("SetClipboardData(CF_UNICODETEXT) 失败: %v", err)
	}
	return nil
}

func setFormat(name string, data []byte) error {
	namePtr, err := syscall.UTF16PtrFromString(name)
	if err != nil {
		return err
	}
	fmtID, _, err := procRegisterClipboardFmt.Call(uintptr(unsafe.Pointer(namePtr)))
	if fmtID == 0 {
		return fmt.Errorf("RegisterClipboardFormat(%s) 失败: %v", name, err)
	}
	hMem, err := allocGlobal(data)
	if err != nil {
		return err
	}
	r, _, err := procSetClipboardData.Call(fmtID, hMem)
	if r == 0 {
		procGlobalFree.Call(hMem)
		return fmt.Errorf("SetClipboardData(%s) 失败: %v", name, err)
	}
	return nil
}

func allocGlobal(data []byte) (uintptr, error) {
	size := len(data)
	if size == 0 {
		size = 1
	}
	h, _, err := procGlobalAlloc.Call(gmemMoveable|gmemZeroInit, uintptr(size))
	if h == 0 {
		return 0, fmt.Errorf("GlobalAlloc 失败: %v", err)
	}
	ptr, _, err := procGlobalLock.Call(h)
	if ptr == 0 {
		procGlobalFree.Call(h)
		return 0, fmt.Errorf("GlobalLock 失败: %v", err)
	}
	if len(data) > 0 {
		// 用 RtlMoveMemory 在 uintptr 地址间拷贝，避免 uintptr→unsafe.Pointer 转换（go vet unsafeptr）。
		// HGLOBAL 内存非 Go 管理、地址固定；&data[0] 在调用实参位置转 uintptr，符合 unsafe 规则。
		procRtlMoveMemory.Call(ptr, uintptr(unsafe.Pointer(&data[0])), uintptr(len(data)))
	}
	procGlobalUnlock.Call(h)
	return h, nil
}

func copyText(text string) error {
	runtime.LockOSThread()
	defer runtime.UnlockOSThread()

	utf16, err := syscall.UTF16FromString(text)
	if err != nil {
		return err
	}
	byteLen := len(utf16) * 2
	raw := make([]byte, byteLen)
	for i, v := range utf16 {
		raw[i*2] = byte(v)
		raw[i*2+1] = byte(v >> 8)
	}

	if r, _, err := procOpenClipboard.Call(0); r == 0 {
		return fmt.Errorf("OpenClipboard 失败: %v", err)
	}
	defer procCloseClipboard.Call()
	if r, _, err := procEmptyClipboard.Call(); r == 0 {
		return fmt.Errorf("EmptyClipboard 失败: %v", err)
	}
	hMem, err := allocGlobal(raw)
	if err != nil {
		return err
	}
	r, _, err := procSetClipboardData.Call(cfUnicodeText, hMem)
	if r == 0 {
		procGlobalFree.Call(hMem)
		return fmt.Errorf("SetClipboardData(CF_UNICODETEXT) 失败: %v", err)
	}
	return nil
}

// readClipboardFormat 读取指定命名格式的完整二进制（daochu.py）。
func readClipboardFormat(formatName string) (data []byte, ok bool, err error) {
	runtime.LockOSThread()
	defer runtime.UnlockOSThread()

	if r, _, e := procOpenClipboard.Call(0); r == 0 {
		return nil, false, fmt.Errorf("OpenClipboard 失败: %v", e)
	}
	defer procCloseClipboard.Call()

	namePtr, e := syscall.UTF16PtrFromString(formatName)
	if e != nil {
		return nil, false, e
	}
	fmtID, _, e := procRegisterClipboardFmt.Call(uintptr(unsafe.Pointer(namePtr)))
	if fmtID == 0 {
		return nil, false, fmt.Errorf("RegisterClipboardFormat(%s) 失败: %v", formatName, e)
	}

	avail, _, _ := procIsClipboardFormatAvail.Call(fmtID)
	if avail == 0 {
		return nil, false, nil
	}

	h, _, e := procGetClipboardData.Call(fmtID)
	if h == 0 {
		return nil, false, fmt.Errorf("GetClipboardData(%s) 失败: %v", formatName, e)
	}
	size, _, _ := procGlobalSize.Call(h)
	if size == 0 {
		return []byte{}, true, nil
	}
	ptr, _, e := procGlobalLock.Call(h)
	if ptr == 0 {
		return nil, false, fmt.Errorf("GlobalLock 失败: %v", e)
	}
	defer procGlobalUnlock.Call(h)

	buf := make([]byte, size)
	// 同 allocGlobal：从 HGLOBAL 地址 ptr 拷到 buf，无 uintptr→unsafe.Pointer 转换。
	procRtlMoveMemory.Call(uintptr(unsafe.Pointer(&buf[0])), ptr, size)
	return buf, true, nil
}
