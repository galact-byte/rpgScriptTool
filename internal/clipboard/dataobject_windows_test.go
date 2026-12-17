package clipboard

import (
	"runtime"
	"syscall"
	"testing"
	"unsafe"
)

// 使用真实 IDataObject 验证格式，不接管开发机剪贴板。
func TestEventDataObject(t *testing.T) {
	runtime.LockOSThread()
	defer runtime.UnlockOSThread()
	if err := initOLE(); err != nil {
		t.Fatal(err)
	}
	defer oleUninitialize.Call()
	for _, engine := range []Format{FormatMV, FormatMZ} {
		name := eventFormatName(engine)
		data := eventPayload(name, `[{"code":355,"indent":0,"parameters":["中文"]}]`)
		obj, err := newEventObject(name, data, "文本")
		if err != nil {
			t.Fatal(err)
		}
		defer obj.release()
		id, _, _ := procRegisterClipboardFmt.Call(uintptr(unsafe.Pointer(syscall.StringToUTF16Ptr(name))))
		for _, format := range []uintptr{id, cfUnicodeText} {
			f := formatEtc{Format: uint16(format), Aspect: 1, Index: -1, Medium: 1}
			var m storageMedium
			hr, _, _ := syscall.SyscallN(obj.methods.GetData, uintptr(unsafe.Pointer(obj)), uintptr(unsafe.Pointer(&f)), uintptr(unsafe.Pointer(&m)))
			if int32(hr) < 0 {
				t.Fatalf("%s GetData: %x", engine, hr)
			}
			defer procGlobalFree.Call(m.Handle)
			size, _, _ := procGlobalSize.Call(m.Handle)
			want := len(data)
			if format == cfUnicodeText {
				want = 6
			}
			if int(size) != want {
				t.Fatalf("%s: %d != %d", engine, size, want)
			}
		}
	}
}
