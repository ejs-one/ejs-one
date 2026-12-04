import type { ReactNode } from 'react';

export function PageHeader({ title, action }: { title: string; action?: ReactNode }) {
  return (
    // flex-wrap: on a narrow phone the action button drops under the title
    // rather than squeezing it into an unreadable column.
    <div className="mb-4 flex flex-wrap items-center justify-between gap-4">
      <h1 className="text-xl font-semibold text-slate-900">{title}</h1>
      {action}
    </div>
  );
}

export function Card({ children }: { children: ReactNode }) {
  return (
    <div className="rounded-none border border-slate-300 bg-white p-4 shadow-sm">{children}</div>
  );
}

export function Empty({ message }: { message: string }) {
  return <p className="rounded-none border border-dashed border-slate-300 p-6 text-center text-sm text-slate-500">{message}</p>;
}

export function ErrorNote({ message }: { message: string }) {
  return <p className="mb-3 rounded-none bg-red-50 px-3 py-2 text-sm text-red-700">{message}</p>;
}

export function Button({
  children,
  onClick,
  type = 'button',
  variant = 'primary',
  disabled,
  className = '',
}: {
  children: ReactNode;
  onClick?: () => void;
  type?: 'button' | 'submit';
  variant?: 'primary' | 'secondary' | 'danger';
  disabled?: boolean;
  className?: string;
}) {
  const styles = {
    primary: 'bg-brand-600 text-white hover:bg-brand-700',
    secondary: 'border border-slate-300 text-slate-700 hover:bg-slate-50',
    danger: 'bg-red-600 text-white hover:bg-red-700',
  }[variant];
  return (
    <button
      type={type}
      onClick={onClick}
      disabled={disabled}
      // Taller on phones (40px) where the finger is the pointer; the original
      // height is kept on sm-and-up so the desktop layout does not shift.
      className={`rounded-lg px-4 py-2.5 text-sm font-medium disabled:opacity-50 sm:py-2 ${styles} ${className}`}
    >
      {children}
    </button>
  );
}

export function Field({
  label,
  children,
}: {
  label: string;
  children: ReactNode;
}) {
  return (
    <label className="block">
      <span className="mb-1 block text-sm font-medium text-slate-700">{label}</span>
      {children}
    </label>
  );
}

// 16px on phones: anything smaller makes iOS Safari zoom into the field on
// focus, which breaks the page layout for every parent filling in a form.
export const inputClass =
  'w-full rounded-none border border-slate-300 px-3 py-2 text-base sm:text-sm focus:border-brand-600 focus:outline-none focus:ring-1 focus:ring-brand-600';
