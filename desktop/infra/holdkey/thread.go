package holdkey

import "runtime"

func lockOSThread() {
	runtime.LockOSThread()
}
