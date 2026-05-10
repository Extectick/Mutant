import type { ButtonHTMLAttributes, ReactNode } from 'react';

type ButtonProps = ButtonHTMLAttributes<HTMLButtonElement> & {
  icon?: ReactNode;
  variant?: 'primary' | 'secondary' | 'danger' | 'ghost';
};

const variants = {
  primary: 'border-cyan-300/60 bg-cyan-300/15 text-cyan-50 hover:bg-cyan-300/25',
  secondary: 'border-slate-500/50 bg-slate-800/70 text-slate-100 hover:bg-slate-700/80',
  danger: 'border-rose-400/50 bg-rose-500/15 text-rose-100 hover:bg-rose-500/25',
  ghost: 'border-transparent bg-transparent text-slate-300 hover:bg-slate-800',
};

export function Button({ icon, children, variant = 'secondary', className = '', ...props }: ButtonProps) {
  return (
    <button
      className={`inline-flex h-9 items-center justify-center gap-2 rounded-md border px-3 text-sm font-medium transition ${variants[variant]} ${className}`}
      {...props}
    >
      {icon}
      {children}
    </button>
  );
}
