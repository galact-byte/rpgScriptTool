import { useEffect, useState } from 'react';
import { Loader2 } from 'lucide-react';
import { Events } from '@wailsio/runtime';
import { ScanService } from '../../bindings/rpgScriptTool/internal/service';
import { cn } from '@/lib/utils';

export function ScanInfo() {
  const [watch, setWatch] = useState<'on' | 'off' | 'unknown'>('unknown');
  const [scanText, setScanText] = useState('就绪');
  const [scanning, setScanning] = useState(false);
  const [hasError, setHasError] = useState(false);

  useEffect(() => {
    let sequence = 0;
    let live = true;
    const refresh = () => {
      const id = ++sequence;
      ScanService.GetScanStatus()
        .then((s) => {
          if (!live || id !== sequence) return;
          setScanning(!!s.scanning);
          setHasError(!!s.lastError && !s.scanning);
          setScanText(
            s.scanning
              ? `扫描 ${s.scanned}/${s.total}`
              : s.lastError
                ? '扫描失败'
                : '索引就绪'
          );
        })
        .catch(() => {
          if (live && id === sequence) {
            setScanning(false);
            setScanText('状态未知');
          }
        });
    };
    const watching = () => {
      ScanService.IsWatching()
        .then((active) => {
          if (live) setWatch(active === true ? 'on' : active === false ? 'off' : 'unknown');
        })
        .catch(() => {
          if (live) setWatch('unknown');
        });
    };
    const progress = Events.On('scan:progress', (event) => {
      ++sequence;
      const data = event.data;
      setScanning(true);
      setHasError(false);
      setScanText(`扫描 ${data.scanned}/${data.total}`);
    });
    const done = Events.On('scan:done', refresh);
    window.addEventListener('watch-changed', watching);
    window.addEventListener('scan-started', refresh);
    watching();
    refresh();
    return () => {
      live = false;
      progress();
      done();
      window.removeEventListener('watch-changed', watching);
      window.removeEventListener('scan-started', refresh);
    };
  }, []);

  const watchLabel = watch === 'on' ? '监听中' : watch === 'off' ? '未监听' : '监听未知';

  return (
    <div
      className={cn(
        'scan-info hidden sm:inline-flex items-center gap-1.5 rounded-md border px-2.5 h-[30px] text-[11.5px] font-medium whitespace-nowrap transition-colors',
        hasError
          ? 'border-danger-border bg-danger-bg text-danger-fg'
          : scanning
            ? 'border-primary/30 bg-accent text-accent-foreground'
            : watch === 'on'
              ? 'border-success-border bg-success-bg/80 text-success-fg'
              : 'border-border bg-muted/60 text-muted-foreground'
      )}
      title={`${scanText} · ${watchLabel}`}
    >
      {scanning ? (
        <Loader2 className="h-3 w-3 animate-spin shrink-0" />
      ) : (
        <span
          className={cn(
            'h-1.5 w-1.5 rounded-full shrink-0',
            hasError
              ? 'bg-destructive'
              : watch === 'on'
                ? 'bg-success animate-pulse'
                : 'bg-muted-foreground/60'
          )}
        />
      )}
      <span>{scanning ? scanText : watch === 'on' ? '监听中' : scanText}</span>
    </div>
  );
}
