import { useEffect, useState } from 'react';
import { Events } from '@wailsio/runtime';
import { ScanService } from '../../bindings/rpgScriptTool/internal/service';

export function ScanInfo() {
  const [watch, setWatch] = useState('监听未知');
  const [scan, setScan] = useState('扫描未知');
  useEffect(() => {
    let sequence = 0;
    let live = true;
    const refresh = () => {
      const id = ++sequence;
      ScanService.GetScanStatus().then(s => {
        if (live && id === sequence) setScan(s.scanning ? `扫描 ${s.scanned}/${s.total}` : s.lastError ? '扫描失败' : '扫描空闲');
      }).catch(() => { if (live && id === sequence) setScan('扫描未知'); });
    };
    const watching = () => {
      ScanService.IsWatching().then(active => {
        if (live) setWatch(active === true ? '监听中' : active === false ? '未监听' : '监听未知');
      }).catch(() => { if (live) setWatch('监听未知'); });
    };
    const progress = Events.On('scan:progress', event => {
      ++sequence;
      const data = event.data;
      setScan(`扫描 ${data.scanned}/${data.total}`);
    });
    const done = Events.On('scan:done', refresh);
    window.addEventListener('watch-changed', watching);
    window.addEventListener('scan-started', refresh);
    watching();
    refresh();
    return () => {
      live = false;
      progress(); done();
      window.removeEventListener('watch-changed', watching);
      window.removeEventListener('scan-started', refresh);
    };
  }, []);
  return <span className="scan-info text-xs text-muted-foreground whitespace-nowrap">{scan}<br/>{watch}</span>;
}
