import type { ReactNode } from 'react';

type ThemeMode = 'light' | 'dark' | 'system';

const OPTIONS: Array<{ mode: ThemeMode; label: string; icon: ReactNode }> = [
  { mode: 'light', label: 'Use light theme', icon: <><circle cx="12" cy="12" r="4" /><path d="M12 3v2M12 19v2M3 12h2M19 12h2M5.6 5.6L7 7M17 17l1.4 1.4M5.6 18.4L7 17M17 7l1.4-1.4" /></> },
  { mode: 'dark', label: 'Use dark theme', icon: <path d="M20 14.5A8.5 8.5 0 0 1 9.5 4a8.5 8.5 0 1 0 10.5 10.5z" /> },
  { mode: 'system', label: 'Follow system theme', icon: <><circle cx="12" cy="12" r="9" /><path d="M8.5 16.5L12 7.5l3.5 9M9.8 13.5h4.4" /></> }
];

export function ThemeToggle(props: { mode: ThemeMode | string; onChange?: (mode: ThemeMode) => void }) {
  const mode = props.mode === 'light' || props.mode === 'dark' ? props.mode : 'system';
  return (
    <div className="theme-toggle" role="group" aria-label="Color theme">
      {OPTIONS.map((option) => (
        <button
          key={option.mode}
          type="button"
          className={'theme-toggle__button' + (mode === option.mode ? ' is-active' : '')}
          aria-pressed={mode === option.mode}
          aria-label={option.label}
          title={option.label}
          onClick={() => props.onChange && props.onChange(option.mode)}
        >
          <svg viewBox="0 0 24 24" width="19" height="19" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" focusable="false">{option.icon}</svg>
        </button>
      ))}
    </div>
  );
}
