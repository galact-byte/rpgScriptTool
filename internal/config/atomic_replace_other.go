//go:build !windows

package config

import "os"

func atomicReplace(tmpPath, path string) error {
	return os.Rename(tmpPath, path)
}
