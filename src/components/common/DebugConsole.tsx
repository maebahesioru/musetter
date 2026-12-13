'use client';

import { useState, useEffect, useCallback } from 'react';
import { copyToClipboard as copyTextToClipboard } from "@/lib/clipboard";

interface LogEntry {
  type: 'log' | 'warn' | 'error' | 'info';
  timestamp: Date;
  args: string[];
}

export default function DebugConsole() {
  const [logs, setLogs] = useState<LogEntry[]>([]);
  const [isOpen, setIsOpen] = useState(false);
  const [copied, setCopied] = useState(false);
  const [mounted, setMounted] = useState(false);

  useEffect(() => {
    setMounted(true);
  }, []);

  useEffect(() => {
    if (!mounted) return;
    const originalConsole = {
      log: console.log,
      warn: console.warn,
      error: console.error,
      info: console.info,
    };

    const captureLog = (type: LogEntry['type']) => (...args: unknown[]) => {
      const stringArgs = args.map(arg => {
        try {
          if (typeof arg === 'object') {
            return JSON.stringify(arg, null, 2);
          }
          return String(arg);
        } catch {
          return String(arg);
        }
      });

      setLogs(prev => [...prev.slice(-199), { type, timestamp: new Date(), args: stringArgs }]);
      originalConsole[type](...args);
    };

    console.log = captureLog('log');
    console.warn = captureLog('warn');
    console.error = captureLog('error');
    console.info = captureLog('info');

    return () => {
      console.log = originalConsole.log;
      console.warn = originalConsole.warn;
      console.error = originalConsole.error;
      console.info = originalConsole.info;
    };
  }, []);

  const formatLogs = useCallback(() => {
    return logs.map(log => {
      const time = log.timestamp.toLocaleTimeString();
      return `[${time}] [${log.type.toUpperCase()}] ${log.args.join(' ')}`;
    }).join('\n');
  }, [logs]);

  const handleCopyLogs = async () => {
    const ok = await copyTextToClipboard(formatLogs());
    if (ok) {
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } else {
      console.error('Failed to copy logs');
    }
  };

  const clearLogs = () => setLogs([]);

  const getLogColor = (type: LogEntry['type']) => {
    switch (type) {
      case 'error': return 'text-red-400';
      case 'warn': return 'text-yellow-400';
      case 'info': return 'text-blue-400';
      default: return 'text-gray-300';
    }
  };

  if (!mounted) return null;

  return (
    <div className="fixed top-2 right-2 z-[9999]">
      {/* トグルボタン - 小さく半透明 */}
      <button
        type="button"
        onClick={() => setIsOpen(!isOpen)}
        className="w-6 h-6 text-[10px] bg-gray-500/30 hover:bg-gray-500/60 text-gray-400 hover:text-white rounded transition-all opacity-40 hover:opacity-100"
        title="デバッグコンソール"
      >
        ⚙
      </button>

      {isOpen && (
        <div className="absolute top-8 right-0 w-80 max-h-64 bg-gray-900/95 rounded-lg shadow-xl border border-gray-700/50 overflow-hidden backdrop-blur-sm">
          {/* ヘッダー */}
          <div className="flex items-center justify-between p-1.5 bg-gray-800/80 border-b border-gray-700/50">
            <span className="text-gray-400 text-xs">Console ({logs.length})</span>
            <div className="flex gap-1">
              <button
                type="button"
                onClick={handleCopyLogs}
                className="px-2 py-0.5 text-[10px] bg-gray-600 hover:bg-gray-500 text-gray-200 rounded"
              >
                {copied ? '✓' : 'Copy'}
              </button>
              <button
                type="button"
                onClick={clearLogs}
                className="px-2 py-0.5 text-[10px] bg-gray-700 hover:bg-gray-600 text-gray-300 rounded"
              >
                Clear
              </button>
            </div>
          </div>

          {/* ログ一覧 */}
          <div className="overflow-y-auto max-h-48 p-1.5 font-mono text-[10px]">
            {logs.length === 0 ? (
              <p className="text-gray-600 text-center py-2">No logs</p>
            ) : (
              logs.map((log, i) => (
                <div key={i} className={`${getLogColor(log.type)} py-0.5 border-b border-gray-800/50 truncate`}>
                  <span className="text-gray-600">[{log.timestamp.toLocaleTimeString()}]</span>{' '}
                  {log.args.join(' ')}
                </div>
              ))
            )}
          </div>
        </div>
      )}
    </div>
  );
}
