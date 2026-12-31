import { useEffect, useId, useRef, useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { Menu, X } from 'lucide-react';

export interface ActiveFilter {
  id: string;
  label: string;
  value: string;
  onRemove: () => void;
}

interface FilterDrawerProps {
  activeFilters: ActiveFilter[];
  onClearAll?: () => void;
  children: ReactNode;
}

export function FilterDrawer({ activeFilters, onClearAll, children }: FilterDrawerProps) {
  const [isOpen, setIsOpen] = useState(false);
  const panelId = useId();
  const toggleRef = useRef<HTMLButtonElement>(null);
  const closeRef = useRef<HTMLButtonElement>(null);
  const panelRef = useRef<HTMLElement>(null);

  useEffect(() => {
    if (!isOpen) return;

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setIsOpen(false);
        toggleRef.current?.focus();
        return;
      }

      if (event.key !== 'Tab') return;
      const focusableElements = panelRef.current?.querySelectorAll<HTMLElement>(
        'button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled])'
      );
      if (!focusableElements?.length) return;
      const firstElement = focusableElements[0];
      const lastElement = focusableElements[focusableElements.length - 1];
      if (event.shiftKey && document.activeElement === firstElement) {
        event.preventDefault();
        lastElement.focus();
      } else if (!event.shiftKey && document.activeElement === lastElement) {
        event.preventDefault();
        firstElement.focus();
      }
    };

    document.addEventListener('keydown', handleKeyDown);
    closeRef.current?.focus();
    return () => document.removeEventListener('keydown', handleKeyDown);
  }, [isOpen]);

  const close = () => {
    setIsOpen(false);
    toggleRef.current?.focus();
  };

  return (
    <>
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <div role="group" aria-label="Active filters" className="flex flex-wrap items-center gap-2">
          {activeFilters.length > 0 ? activeFilters.map(filter => (
            <span
              key={filter.id}
              className="inline-flex items-center gap-1.5 rounded-full border border-violet-200 bg-violet-50 py-1 pl-3 pr-1 text-xs font-semibold text-violet-800 dark:border-violet-800 dark:bg-violet-950 dark:text-violet-200"
            >
              <span>{filter.label}: {filter.value}</span>
              <button
                type="button"
                aria-label={`Remove ${filter.label} filter`}
                onClick={filter.onRemove}
                className="grid h-6 w-6 place-items-center rounded-full text-violet-700 transition hover:bg-violet-100 focus:outline-none focus:ring-2 focus:ring-violet-500 dark:text-violet-200 dark:hover:bg-violet-900"
              >
                <X size={13} aria-hidden="true" />
              </button>
            </span>
          )) : (
            <span className="text-xs text-slate-500">No filters applied</span>
          )}
        </div>
        <button
          ref={toggleRef}
          type="button"
          aria-controls={panelId}
          aria-expanded={isOpen}
          aria-haspopup="dialog"
          onClick={() => setIsOpen(open => !open)}
          className="inline-flex shrink-0 items-center gap-2 rounded-xl bg-violet-700 px-3.5 py-2 text-xs font-semibold text-white shadow-sm transition hover:bg-violet-800 focus:outline-none focus:ring-4 focus:ring-violet-500/25"
        >
          <Menu size={15} aria-hidden="true" />
          Filter
          {activeFilters.length > 0 && (
            <span className="grid h-5 min-w-5 place-items-center rounded-full bg-white/20 px-1 text-[10px] font-bold text-white">
              {activeFilters.length}
            </span>
          )}
        </button>
      </div>

      {isOpen && createPortal(
        <div className="fixed inset-0 z-[80]">
          <button
            type="button"
            aria-label="Dismiss filters"
            onClick={close}
            className="absolute inset-0 h-full w-full bg-slate-950/40 backdrop-blur-[1px]"
          />
          <aside
            ref={panelRef}
            id={panelId}
            role="dialog"
            aria-modal="true"
            aria-label="Filters"
            className="absolute inset-y-0 right-0 z-10 flex w-full max-w-md flex-col border-l border-slate-200 bg-white shadow-2xl dark:border-slate-700 dark:bg-slate-900"
          >
            <div className="flex items-start justify-between gap-4 border-b border-slate-100 px-5 py-4 dark:border-slate-700">
              <div>
                <h2 className="text-lg font-bold text-slate-900">Filter</h2>
                <p className="mt-1 text-xs text-slate-500">
                  Choose filters below. Remove applied filters using their × buttons.
                </p>
              </div>
              <button
                ref={closeRef}
                type="button"
                aria-label="Close filters"
                onClick={close}
                className="grid h-9 w-9 shrink-0 place-items-center rounded-xl text-slate-500 transition hover:bg-slate-100 hover:text-slate-900 focus:outline-none focus:ring-2 focus:ring-violet-500 dark:hover:bg-slate-800 dark:hover:text-white"
              >
                <X size={18} aria-hidden="true" />
              </button>
            </div>
            <div className="min-h-0 flex-1 overflow-y-auto p-4">{children}</div>
            {activeFilters.length > 0 && (
              <div className="border-t border-slate-100 p-4 dark:border-slate-700">
                <button
                  type="button"
                  onClick={onClearAll || (() => activeFilters.forEach(filter => filter.onRemove()))}
                  className="text-sm font-semibold text-violet-700 hover:text-violet-900 focus:outline-none focus:underline dark:text-violet-300 dark:hover:text-violet-200"
                >
                  Clear all filters
                </button>
              </div>
            )}
          </aside>
        </div>,
        document.body
      )}
    </>
  );
}
