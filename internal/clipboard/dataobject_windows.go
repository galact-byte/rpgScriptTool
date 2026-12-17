package clipboard

import (
	"fmt"
	"runtime"
	"syscall"
	"unsafe"
)

var (
	ole32             = syscall.NewLazyDLL("ole32.dll")
	oleInitialize     = ole32.NewProc("OleInitialize")
	oleUninitialize   = ole32.NewProc("OleUninitialize")
	oleSetClipboard   = ole32.NewProc("OleSetClipboard")
	oleFlushClipboard = ole32.NewProc("OleFlushClipboard")
	createObject      = syscall.NewLazyDLL("shell32.dll").NewProc("SHCreateDataObject")
)

// Windows FORMATETC、STGMEDIUM 及 IDataObject 的前八个虚表槽。
type formatEtc struct {
	Format uint16
	Target uintptr
	Aspect uint32
	Index  int32
	Medium uint32
}
type storageMedium struct {
	Type            uint32
	Handle, Release uintptr
}
type dataObject struct {
	methods *struct{ QueryInterface, AddRef, Release, GetData, GetDataHere, QueryGetData, GetCanonicalFormatEtc, SetData uintptr }
}

func (o *dataObject) release() { syscall.SyscallN(o.methods.Release, uintptr(unsafe.Pointer(o))) }
func checkHR(op string, hr uintptr) error {
	if int32(hr) < 0 {
		return fmt.Errorf("%s 失败: HRESULT 0x%08X", op, uint32(hr))
	}
	return nil
}
func initOLE() error { hr, _, _ := oleInitialize.Call(0); return checkHR("OleInitialize", hr) }
func (o *dataObject) set(id uint16, data []byte) error {
	h, err := allocGlobal(data)
	if err != nil {
		return err
	}
	f := formatEtc{Format: id, Aspect: 1, Index: -1, Medium: 1}
	m := storageMedium{Type: 1, Handle: h}
	// fRelease=TRUE：仅成功时由数据对象接管 HGLOBAL。
	hr, _, _ := syscall.SyscallN(o.methods.SetData, uintptr(unsafe.Pointer(o)), uintptr(unsafe.Pointer(&f)), uintptr(unsafe.Pointer(&m)), 1)
	if err = checkHR("IDataObject.SetData", hr); err != nil {
		procGlobalFree.Call(h)
	}
	return err
}
func newEventObject(name string, data []byte, text string) (*dataObject, error) {
	ptr, err := syscall.UTF16PtrFromString(name)
	if err != nil {
		return nil, err
	}
	id, _, err := procRegisterClipboardFmt.Call(uintptr(unsafe.Pointer(ptr)))
	if id == 0 {
		return nil, fmt.Errorf("注册事件格式: %w", err)
	}
	iid := syscall.GUID{Data1: 0x10e, Data4: [8]byte{0xc0, 0, 0, 0, 0, 0, 0, 0x46}}
	var obj *dataObject
	hr, _, _ := createObject.Call(0, 0, 0, 0, uintptr(unsafe.Pointer(&iid)), uintptr(unsafe.Pointer(&obj)))
	if err = checkHR("SHCreateDataObject", hr); err != nil {
		return nil, err
	}
	if err = obj.set(uint16(id), data); err == nil && text != "" {
		var chars []uint16
		chars, err = syscall.UTF16FromString(text)
		if err == nil {
			err = obj.set(cfUnicodeText, unsafe.Slice((*byte)(unsafe.Pointer(&chars[0])), len(chars)*2))
		}
	}
	if err != nil {
		obj.release()
		return nil, err
	}
	return obj, nil
}

// 由系统生成当前会话的 OLE 元数据，不能重放另一个进程的 DataObject 句柄。
func publishEvent(name string, data []byte, text string) error {
	runtime.LockOSThread()
	defer runtime.UnlockOSThread()
	if err := initOLE(); err != nil {
		return err
	}
	defer oleUninitialize.Call()
	obj, err := newEventObject(name, data, text)
	if err != nil {
		return err
	}
	defer obj.release()
	hr, _, _ := oleSetClipboard.Call(uintptr(unsafe.Pointer(obj)))
	if err = checkHR("OleSetClipboard", hr); err != nil {
		return err
	}
	hr, _, _ = oleFlushClipboard.Call()
	return checkHR("OleFlushClipboard", hr)
}
