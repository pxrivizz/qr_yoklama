"use client";

import { useEffect, useId, useRef, useState, useSyncExternalStore } from "react";
import { createPortal } from "react-dom";

import { MaterialIcon } from "@/components/ui/icons";
import { cn } from "@/lib/cn";

const subscribeToNothing = () => () => {};

type ModalProps = {
  open: boolean;
  onClose: () => void;
  title: string;
  description?: string;
  children: React.ReactNode;
  className?: string;
  closeOnBackdrop?: boolean;
  closeOnEscape?: boolean;
  /**
   * "immersive": mobilde tam ekran, masaüstünde dar bir panel; başlık ortada, kapatma solda.
   * Kamera gibi tam odak isteyen akışlar için. `tone` zemin rengini belirler.
   */
  /** "bare": immersive ile aynı boyut, ama başlık ve kapatma düğmesini içerik kendisi çizer. */
  variant?: "default" | "immersive" | "bare";
  tone?: "light" | "dark";
};

export function Modal({
  open,
  onClose,
  title,
  description,
  children,
  className,
  closeOnBackdrop = true,
  closeOnEscape = true,
  variant = "default",
  tone = "light",
}: ModalProps) {
  const bare = variant === "bare";
  const immersive = variant === "immersive" || bare;
  const dark = immersive && tone === "dark";
  const dialogRef = useRef<HTMLDialogElement>(null);
  const closeTimerRef = useRef<ReturnType<typeof setTimeout>>(undefined);
  const [closing, setClosing] = useState(false);
  const titleId = useId();
  const descriptionId = useId();
  // Diyalog body'ye taşınır: tablo hücresi veya form içinde açılsa da üst öğelerin hizalama
  // ve yazı stillerini devralmaz, HTML yapısını da bozmaz. Sunucuda body olmadığı için yalnızca istemcide çizilir.
  const isClient = useSyncExternalStore(subscribeToNothing, () => true, () => false);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;

    if (open && !dialog.open) {
      setClosing(false);
      dialog.showModal();
    } else if (!open && dialog.open) {
      dialog.close();
    }
  }, [open, isClient]);

  useEffect(
    () => () => {
      if (closeTimerRef.current) clearTimeout(closeTimerRef.current);
    },
    [],
  );

  function closeWithAnimation() {
    if (closing) return;
    setClosing(true);
    closeTimerRef.current = setTimeout(onClose, 160);
  }

  if (!isClient) return null;

  return createPortal(
    <dialog
      ref={dialogRef}
      aria-labelledby={titleId}
      aria-describedby={description ? descriptionId : undefined}
      className={cn(
        "max-w-none overflow-visible bg-transparent p-0 text-on-surface outline-none focus:outline-none focus-visible:outline-none backdrop:bg-ink/55 backdrop:backdrop-blur-sm",
        immersive
          ? "m-0 h-dvh max-h-dvh w-full sm:m-auto sm:h-auto sm:max-h-[calc(100dvh-2rem)] sm:w-[calc(100%-2rem)]"
          : "m-auto max-h-[calc(100dvh-2rem)] w-[calc(100%-2rem)]",
        closing ? "modal-is-closing" : "modal-is-opening",
      )}
      onCancel={(event) => {
        event.preventDefault();
        if (closeOnEscape) closeWithAnimation();
      }}
      onClick={(event) => {
        if (closeOnBackdrop && event.target === event.currentTarget) closeWithAnimation();
      }}
    >
      {bare ? (
        <div
          className={cn(
            "mx-auto flex h-dvh w-full max-w-md flex-col overflow-y-auto overscroll-contain sm:h-[min(860px,calc(100dvh-2rem))] sm:rounded-[24px] sm:shadow-[0_24px_80px_rgba(14,22,38,0.35)]",
            className,
          )}
        >
          <h2 id={titleId} className="sr-only">{title}</h2>
          {description && <p id={descriptionId} className="sr-only">{description}</p>}
          {children}
        </div>
      ) : immersive ? (
        <div
          className={cn(
            "mx-auto flex h-dvh w-full max-w-md flex-col overflow-y-auto overscroll-contain sm:h-auto sm:max-h-[calc(100dvh-2rem)] sm:min-h-[640px] sm:rounded-[24px] sm:shadow-[0_24px_80px_rgba(14,22,38,0.35)]",
            dark ? "bg-ink text-white" : "bg-background text-on-surface",
            className,
          )}
        >
          <div className="flex items-center gap-3 px-5 pb-2 pt-[max(1.25rem,env(safe-area-inset-top))]">
            <button
              type="button"
              aria-label="Pencereyi kapat"
              className={cn(
                "grid size-11 shrink-0 place-items-center rounded-full transition-colors",
                dark ? "bg-ink-line text-white hover:bg-ink-line-strong" : "border border-line bg-surface-container-lowest text-on-surface hover:bg-surface-container",
              )}
              onClick={closeWithAnimation}
            >
              <MaterialIcon name="close" />
            </button>
            <h2 id={titleId} className="min-w-0 flex-1 text-center text-[15px] font-bold leading-5 [overflow-wrap:anywhere]">
              {title}
            </h2>
            <span className="size-11 shrink-0" aria-hidden="true" />
          </div>
          {description && (
            <p
              id={descriptionId}
              className={cn("px-6 pt-2 text-center text-[15px] leading-6", dark ? "text-ink-soft" : "text-on-surface-variant")}
            >
              {description}
            </p>
          )}
          <div className="flex flex-1 flex-col px-5 pb-[max(1.5rem,env(safe-area-inset-bottom))] pt-4">{children}</div>
        </div>
      ) : (
      <div
        className={cn(
          "mx-auto max-h-[calc(100dvh-2rem)] w-full max-w-3xl overflow-y-auto overscroll-contain rounded-[20px] border border-line bg-surface-container-lowest shadow-[0_24px_80px_rgba(14,22,38,0.28)]",
          className,
        )}
      >
        <div className="sticky top-0 z-10 flex items-start justify-between gap-4 border-b border-line-soft bg-surface-container-lowest px-5 py-5 sm:px-7">
          <div>
            <h2 id={titleId} className="font-display text-[22px] leading-7 font-semibold tracking-[-0.01em] text-on-surface">
              {title}
            </h2>
            {description && (
              <p id={descriptionId} className="mt-1 font-body-md text-body-md text-on-surface-variant">
                {description}
              </p>
            )}
          </div>
          <button
            type="button"
            aria-label="Pencereyi kapat"
            className="inline-flex min-h-11 min-w-11 items-center justify-center rounded-[10px] text-on-surface-variant transition-colors hover:bg-surface-container hover:text-on-surface"
            onClick={closeWithAnimation}
          >
            <MaterialIcon name="close" />
          </button>
        </div>
        <div className="p-5 sm:p-7">{children}</div>
      </div>
      )}
    </dialog>,
    document.body,
  );
}
