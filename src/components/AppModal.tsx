'use client';

import { ReactNode, useEffect, useId } from 'react';

type AppModalProps = {
  isOpen: boolean;
  title: string;
  description?: string;
  onClose: () => void;
  children: ReactNode;
  panelClassName?: string;
  headerClassName?: string;
  titleClassName?: string;
  descriptionClassName?: string;
  bodyClassName?: string;
  closeButtonClassName?: string;
};

export default function AppModal({
  isOpen,
  title,
  description,
  onClose,
  children,
  panelClassName = 'w-full max-w-2xl rounded-2xl border border-slate-200 bg-white text-slate-800 shadow-2xl',
  headerClassName = 'flex items-start justify-between gap-4 border-b border-slate-100 px-5 py-4',
  titleClassName = 'text-base font-black text-slate-900',
  descriptionClassName = 'mt-1 text-xs text-slate-500',
  bodyClassName = 'p-5',
  closeButtonClassName = 'rounded-lg px-2 py-1 text-2xl leading-none text-slate-400 transition hover:bg-slate-100 hover:text-slate-700',
}: AppModalProps) {
  const titleId = useId();
  const descriptionId = useId();

  useEffect(() => {
    if (!isOpen) return;

    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose();
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => {
      document.body.style.overflow = previousOverflow;
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  return (
    <div
      className="fixed inset-0 z-[150] flex items-center justify-center overflow-y-auto bg-slate-950/65 p-3 backdrop-blur-sm sm:p-5"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <section
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        aria-describedby={description ? descriptionId : undefined}
        className={`my-auto max-h-[94vh] overflow-hidden ${panelClassName}`}
        onMouseDown={(event) => event.stopPropagation()}
      >
        <header className={headerClassName}>
          <div className="min-w-0">
            <h2 id={titleId} className={titleClassName}>{title}</h2>
            {description && (
              <p id={descriptionId} className={descriptionClassName}>{description}</p>
            )}
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Cerrar ventana"
            className={closeButtonClassName}
          >
            ×
          </button>
        </header>
        <div className={bodyClassName}>{children}</div>
      </section>
    </div>
  );
}
