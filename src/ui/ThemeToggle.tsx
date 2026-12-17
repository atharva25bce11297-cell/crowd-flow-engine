import { motion } from 'framer-motion';
import { Moon, Printer } from 'lucide-react';
import { useSimStore } from '../store/useSimStore';

const SPRING_PILL = { type: 'spring' as const, stiffness: 420, damping: 32 };

interface ThemeToggleProps {
  compact?: boolean;
}

/**
 * Dual-mode [ Studio Dark | Daylight Print ] ergonomic header switch.
 */
export function ThemeToggle({ compact = false }: ThemeToggleProps) {
  const uiTheme = useSimStore((s) => s.uiTheme);
  const setUiTheme = useSimStore((s) => s.setUiTheme);

  return (
    <div
      role="group"
      aria-label="Workspace color theme"
      className="well-concrete flex items-center p-0.5 rounded-md shrink-0"
    >
      {(
        [
          { id: 'dark', label: 'Studio Dark', shortLabel: 'Studio', icon: Moon },
          { id: 'print', label: 'Daylight Print', shortLabel: 'Print', icon: Printer },
        ] as const
      ).map((opt) => {
        const active = uiTheme === opt.id;
        const Icon = opt.icon;
        return (
          <button
            key={opt.id}
            type="button"
            onClick={() => setUiTheme(opt.id)}
            title={
              opt.id === 'dark'
                ? 'Studio Dark — Low-glare control room basalt palette'
                : 'Daylight Print — High-contrast architectural drafting paper matching Tactical Brief PNG'
            }
            aria-pressed={active}
            className={`relative px-2 py-1 rounded-[3px] text-[10.5px] font-mono font-medium flex items-center gap-1 transition whitespace-nowrap ${
              active
                ? 'text-[var(--action-primary-text)]'
                : 'text-[var(--text-muted)] hover:text-[var(--text-primary)]'
            }`}
          >
            {active && (
              <motion.span
                layoutId="ui-theme-pill"
                transition={SPRING_PILL}
                className="absolute inset-0 rounded-[3px] bg-[var(--action-primary)]"
              />
            )}
            <Icon className="w-3 h-3 relative z-10" />
            <span className="relative z-10">
              {compact ? (
                <>
                  <span className="hidden xl:inline">{opt.label}</span>
                  <span className="xl:hidden">{opt.shortLabel}</span>
                </>
              ) : (
                opt.label
              )}
            </span>
          </button>
        );
      })}
    </div>
  );
}
