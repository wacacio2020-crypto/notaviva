import { Pause, Play, RotateCcw } from 'lucide-react';
import React, { useEffect, useState } from 'react';
import { playReminderChime, setPomodoroRunningFlag } from '../utils/reminders';
import {
  type AmbientSoundType,
  startAmbientSound,
  stopAmbientSound,
} from '../utils/workspacePowerTools';

export const PomodoroWidget: React.FC = () => {
  const [mode, setMode] = useState<'work' | 'break'>('work');
  const [secondsLeft, setSecondsLeft] = useState(25 * 60);
  const [running, setRunning] = useState(false);
  const [ambient, setAmbient] = useState<AmbientSoundType>('none');
  const [pauseAlerts, setPauseAlerts] = useState(true);

  useEffect(() => {
    setPomodoroRunningFlag(running && pauseAlerts && mode === 'work');
    return () => setPomodoroRunningFlag(false);
  }, [running, pauseAlerts, mode]);

  useEffect(() => {
    if (!running) return;
    const id = setInterval(() => {
      setSecondsLeft((prev) => {
        if (prev <= 1) {
          const nextMode = mode === 'work' ? 'break' : 'work';
          setMode(nextMode);
          setRunning(false);
          playReminderChime('soft');
          return nextMode === 'work' ? 25 * 60 : 5 * 60;
        }
        return prev - 1;
      });
    }, 1000);
    return () => clearInterval(id);
  }, [running, mode]);

  useEffect(() => {
    return () => {
      stopAmbientSound();
    };
  }, []);

  const mins = String(Math.floor(secondsLeft / 60)).padStart(2, '0');
  const secs = String(secondsLeft % 60).padStart(2, '0');

  return (
    <div className="inline-flex flex-wrap items-center gap-1.5 px-2.5 py-1 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-900 text-xs">
      <button
        type="button"
        onClick={() => {
          const next = mode === 'work' ? 'break' : 'work';
          setMode(next);
          setRunning(false);
          setSecondsLeft(next === 'work' ? 25 * 60 : 5 * 60);
        }}
        title="Alternar Foco (25m) / Pausa (5m)"
        className="font-semibold text-emerald-700 dark:text-emerald-400"
      >
        {mode === 'work' ? 'Foco' : 'Pausa'}
      </button>
      <span
        aria-label="Cronômetro Pomodoro"
        className="font-mono tabular-nums font-bold text-slate-900 dark:text-white"
      >
        {mins}:{secs}
      </span>
      <button
        type="button"
        onClick={() => setRunning((r) => !r)}
        title={running ? 'Pausar cronômetro' : 'Iniciar cronômetro'}
        aria-label={running ? 'Pausar cronômetro' : 'Iniciar cronômetro'}
        className="p-0.5 rounded hover:bg-slate-200 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-200"
      >
        {running ? <Pause className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5" />}
      </button>
      <button
        type="button"
        onClick={() => {
          setRunning(false);
          setSecondsLeft(mode === 'work' ? 25 * 60 : 5 * 60);
        }}
        title="Reiniciar cronômetro"
        aria-label="Reiniciar cronômetro"
        className="p-0.5 rounded hover:bg-slate-200 dark:hover:bg-slate-800 text-slate-500"
      >
        <RotateCcw className="w-3 h-3" />
      </button>
      <select
        value={ambient}
        onChange={(e) => {
          const next = e.target.value as AmbientSoundType;
          setAmbient(next);
          if (next === 'none') stopAmbientSound();
          else startAmbientSound(next);
        }}
        aria-label="Som ambiente para foco"
        title="Som ambiente offline para concentração"
        className="px-1.5 py-0.5 rounded border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-[11px]"
      >
        <option value="none">Som: Mudo</option>
        <option value="rain">Chuva</option>
        <option value="brown">Ruído Marrom</option>
        <option value="white">Ruído Branco</option>
        <option value="wind">Vento</option>
      </select>
      <label
        title="Pausar alertas não críticos enquanto estiver em foco"
        className="inline-flex items-center gap-1 text-[10px] text-slate-500 cursor-pointer"
      >
        <input
          type="checkbox"
          checked={pauseAlerts}
          onChange={(e) => setPauseAlerts(e.target.checked)}
          className="w-3 h-3 accent-emerald-600"
        />
        <span>Foco DND</span>
      </label>
    </div>
  );
};
