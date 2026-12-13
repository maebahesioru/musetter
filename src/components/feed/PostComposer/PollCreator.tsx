"use client";

import { X } from "lucide-react";

interface PollCreatorProps {
  options: string[];
  setOptions: (options: string[]) => void;
  days: number;
  setDays: (days: number) => void;
  hours: number;
  setHours: (hours: number) => void;
  onClose: () => void;
}

export function PollCreator({ options, setOptions, days, setDays, hours, setHours, onClose }: PollCreatorProps) {
  const addOption = () => {
    if (options.length < 4) setOptions([...options, ""]);
  };

  const removeOption = (index: number) => {
    if (options.length > 2) setOptions(options.filter((_, i) => i !== index));
  };

  const updateOption = (index: number, value: string) => {
    const newOptions = [...options];
    newOptions[index] = value;
    setOptions(newOptions);
  };

  return (
    <div className="mt-3 rounded-xl border border-border p-4">
      <div className="space-y-2">
        {options.map((option, index) => (
          <div key={index} className="flex items-center gap-2">
            <input
              type="text"
              placeholder={`選択肢 ${index + 1}`}
              value={option}
              onChange={(e) => updateOption(index, e.target.value)}
              className="flex-1 rounded-lg border border-border px-3 py-2 outline-none focus:border-primary bg-background"
              maxLength={25}
            />
            {options.length > 2 && (
              <button type="button" onClick={() => removeOption(index)} className="text-muted-foreground hover:text-destructive" aria-label="選択肢を削除">
                <X className="h-5 w-5" />
              </button>
            )}
          </div>
        ))}
      </div>
      {options.length < 4 && (
        <button type="button" onClick={addOption} className="mt-2 text-primary hover:underline text-sm">
          + 選択肢を追加
        </button>
      )}
      <div className="mt-3 flex items-center gap-4 text-sm">
        <label className="flex items-center gap-2">
          <span>投票期間:</span>
          <select value={days} onChange={(e) => setDays(Number(e.target.value))} className="rounded border px-2 py-1">
            {[...Array(7)].map((_, i) => (
              <option key={i} value={i + 1}>{i + 1}日</option>
            ))}
          </select>
        </label>
        <select value={hours} onChange={(e) => setHours(Number(e.target.value))} className="rounded border px-2 py-1" aria-label="投票時間">
          {[...Array(24)].map((_, i) => (
            <option key={i} value={i}>{i}時間</option>
          ))}
        </select>
      </div>
      <button type="button" onClick={onClose} className="mt-2 text-red-500 text-sm hover:underline">
        投票を削除
      </button>
    </div>
  );
}
