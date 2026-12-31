import React from 'react';
import { clsx } from 'clsx';

interface ButtonProps extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: 'primary' | 'secondary' | 'danger' | 'ghost' | 'outline';
  size?: 'sm' | 'md' | 'lg';
}

export function Button({ variant = 'primary', size = 'md', className, children, ...props }: ButtonProps) {
  return (
    <button
      className={clsx(
        'inline-flex items-center justify-center gap-2 rounded-xl font-semibold transition-all duration-200 focus:outline-none focus:ring-4 focus:ring-offset-1 disabled:cursor-not-allowed disabled:opacity-50',
        {
          'bg-gradient-to-r from-blue-700 to-indigo-600 text-white shadow-sm shadow-blue-900/15 hover:-translate-y-0.5 hover:shadow-md focus:ring-blue-500/20': variant === 'primary',
          'bg-slate-100 text-slate-700 hover:bg-slate-200 focus:ring-slate-400/20': variant === 'secondary',
          'bg-rose-600 text-white shadow-sm hover:bg-rose-700 focus:ring-rose-500/20': variant === 'danger',
          'text-slate-600 hover:bg-slate-100 hover:text-slate-900 focus:ring-slate-400/20': variant === 'ghost',
          'border border-slate-200 bg-white text-slate-700 shadow-sm hover:border-blue-200 hover:bg-blue-50/60 hover:text-blue-800 focus:ring-blue-500/15': variant === 'outline',
          'px-2.5 py-1.5 text-xs': size === 'sm',
          'px-4 py-2 text-sm': size === 'md',
          'px-6 py-3 text-base': size === 'lg',
        },
        className
      )}
      {...props}
    >
      {children}
    </button>
  );
}
