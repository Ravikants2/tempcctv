import React from 'react';
import { createPortal } from 'react-dom';
import { clsx } from 'clsx';

interface BadgeProps {
  children: React.ReactNode;
  variant?: 'success' | 'warning' | 'error' | 'info' | 'neutral';
}

export function Badge({ children, variant = 'neutral' }: BadgeProps) {
  return (
    <span className={clsx(
      'inline-flex items-center rounded-full border px-2.5 py-1 text-[11px] font-semibold tracking-wide',
      {
        'border-emerald-200 bg-emerald-50 text-emerald-700': variant === 'success',
        'border-amber-200 bg-amber-50 text-amber-700': variant === 'warning',
        'border-rose-200 bg-rose-50 text-rose-700': variant === 'error',
        'border-blue-200 bg-blue-50 text-blue-700': variant === 'info',
        'border-slate-200 bg-slate-100 text-slate-600': variant === 'neutral',
      }
    )}>
      {children}
    </span>
  );
}

interface AlertProps {
  type: 'success' | 'warning' | 'error' | 'info';
  children: React.ReactNode;
  onClose?: () => void;
}

export function Alert({ type, children, onClose }: AlertProps) {
  const styles = {
    success: 'border-emerald-200 bg-emerald-50 text-emerald-800',
    warning: 'border-amber-200 bg-amber-50 text-amber-800',
    error: 'border-rose-200 bg-rose-50 text-rose-800',
    info: 'border-blue-200 bg-blue-50 text-blue-800',
  };
  return (
    <div className={clsx('flex items-start gap-3 rounded-xl border p-4 shadow-sm', styles[type])} role="alert">
      <div className="flex-1 text-sm">{children}</div>
      {onClose && (
        <button onClick={onClose} className="text-current opacity-60 hover:opacity-100" aria-label="Close">✕</button>
      )}
    </div>
  );
}

interface KPICardProps {
  title: string;
  value: React.ReactNode;
  subtitle?: string;
  onClick?: () => void;
  icon?: React.ReactNode;
  color?: string;
}

export function KPICard({ title, value, subtitle, onClick, icon, color = 'blue' }: KPICardProps) {
  const colorMap: Record<string, string> = {
    blue: 'bg-blue-50 text-blue-700 ring-blue-100',
    green: 'bg-emerald-50 text-emerald-700 ring-emerald-100',
    purple: 'bg-violet-50 text-violet-700 ring-violet-100',
    orange: 'bg-orange-50 text-orange-700 ring-orange-100',
    red: 'bg-rose-50 text-rose-700 ring-rose-100',
    teal: 'bg-teal-50 text-teal-700 ring-teal-100',
  };
  const Tag = onClick ? 'button' : 'div';
  return (
    <Tag
      className={clsx(
        'group relative w-full overflow-hidden rounded-2xl border border-slate-200 bg-white p-5 text-left shadow-sm shadow-slate-900/[0.03] transition-all duration-200',
        onClick && 'cursor-pointer hover:-translate-y-0.5 hover:border-blue-200 hover:shadow-lg hover:shadow-blue-900/[0.06] focus:outline-none focus:ring-4 focus:ring-blue-500/15'
      )}
      onClick={onClick}
      tabIndex={onClick ? 0 : undefined}
      onKeyDown={onClick ? (e) => { if (e.key === 'Enter' || e.key === ' ') onClick(); } : undefined}
      aria-label={onClick ? `View details for ${title}` : undefined}
    >
      <div className="flex items-start justify-between gap-4">
        <div className="min-w-0">
          <p className="text-xs font-semibold uppercase tracking-[0.12em] text-slate-500">{title}</p>
          <p className="mt-2 text-2xl font-bold tracking-tight text-slate-900">{value}</p>
          {subtitle && <p className="mt-1 text-xs text-slate-500">{subtitle}</p>}
        </div>
        {icon && (
          <span className={clsx(
            'grid h-11 w-11 shrink-0 place-items-center rounded-xl ring-1 ring-inset transition-transform',
            colorMap[color] || colorMap.blue,
            onClick && 'group-hover:scale-105'
          )}>
            {icon}
          </span>
        )}
      </div>
    </Tag>
  );
}

export function Spinner() {
  return (
    <div className="flex items-center justify-center p-8">
      <div className="h-9 w-9 animate-spin rounded-full border-[3px] border-blue-100 border-t-blue-600" aria-label="Loading" />
    </div>
  );
}

interface ModalProps {
  open: boolean;
  onClose: () => void;
  title: string;
  children: React.ReactNode;
  size?: 'sm' | 'md' | 'lg' | 'xl' | '2xl';
}

export function Modal({ open, onClose, title, children, size = 'md' }: ModalProps) {
  if (!open) return null;
  const sizeMap = { sm: 'max-w-sm', md: 'max-w-lg', lg: 'max-w-2xl', xl: 'max-w-4xl', '2xl': 'max-w-6xl' };
  return createPortal(
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4" role="dialog" aria-modal="true" aria-labelledby="modal-title">
      <div className="absolute inset-0 bg-slate-950/45 backdrop-blur-sm" onClick={onClose} />
      <div className={clsx('relative max-h-[90vh] w-full overflow-auto rounded-2xl border border-slate-200 bg-white shadow-2xl shadow-slate-950/20', sizeMap[size])}>
        <div className="sticky top-0 z-10 flex items-center justify-between border-b border-slate-100 bg-white/95 px-5 py-4 backdrop-blur">
          <h2 id="modal-title" className="text-lg font-bold tracking-tight text-slate-900">{title}</h2>
          <button onClick={onClose} className="grid h-9 w-9 place-items-center rounded-xl text-slate-400 transition hover:bg-slate-100 hover:text-slate-700 focus:outline-none focus:ring-2 focus:ring-blue-500" aria-label="Close modal">✕</button>
        </div>
        <div className="p-5">{children}</div>
      </div>
    </div>,
    document.body
  );
}

interface ConfirmDialogProps {
  open: boolean;
  title: string;
  message: string;
  onConfirm: () => void;
  onCancel: () => void;
  confirmLabel?: string;
  variant?: 'danger' | 'primary';
}

export function ConfirmDialog({ open, title, message, onConfirm, onCancel, confirmLabel = 'Confirm', variant = 'danger' }: ConfirmDialogProps) {
  return (
    <Modal open={open} onClose={onCancel} title={title} size="sm">
      <p className="mb-5 text-sm leading-6 text-slate-600">{message}</p>
      <div className="flex justify-end gap-2">
        <button onClick={onCancel} className="rounded-xl border border-slate-200 px-4 py-2 text-sm font-semibold text-slate-700 transition hover:bg-slate-50">Cancel</button>
        <button
          onClick={onConfirm}
          className={clsx('rounded-xl px-4 py-2 text-sm font-semibold text-white shadow-sm transition hover:-translate-y-0.5', variant === 'danger' ? 'bg-rose-600 hover:bg-rose-700' : 'bg-gradient-to-r from-blue-700 to-indigo-600 hover:shadow-md')}
        >
          {confirmLabel}
        </button>
      </div>
    </Modal>
  );
}
