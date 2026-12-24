"use client";
import * as React from "react";
import { Eye, EyeOff } from "lucide-react";
import { cn } from "@/lib/utils";

type BtnProps = React.ButtonHTMLAttributes<HTMLButtonElement> & { variant?: "primary" | "outline" | "ghost" | "danger" | "soft"; size?: "sm" | "md" | "lg"; loading?: boolean };
export const Button = React.forwardRef<HTMLButtonElement, BtnProps>(({ className, variant = "primary", size = "md", loading, disabled, children, ...p }, ref) => (
  <button ref={ref} disabled={disabled || loading} className={cn(
    "inline-flex items-center justify-center gap-2 rounded-xl font-medium transition-colors disabled:cursor-not-allowed disabled:opacity-50 select-none",
    size === "sm" && "min-h-9 px-3 text-sm", size === "md" && "min-h-11 px-4 text-[15px]", size === "lg" && "min-h-12 px-6 text-base",
    variant === "primary" && "bg-forest text-on-primary hover:bg-forest-dark",
    variant === "soft" && "border border-line bg-surface text-primary hover:bg-bg",
    variant === "outline" && "border border-line bg-surface text-primary hover:bg-bg",
    variant === "ghost" && "text-ink hover:bg-line/50",
    variant === "danger" && "bg-danger text-on-primary hover:opacity-90", className)} {...p}>
    {loading && <span className="h-4 w-4 animate-spin rounded-full border-2 border-current border-t-transparent" aria-hidden />}
    {children}
  </button>
));
Button.displayName = "Button";

export const Card = ({ className, ...p }: React.HTMLAttributes<HTMLDivElement>) => <div className={cn("rounded-2xl border border-line bg-card shadow-soft", className)} {...p} />;

export const Input = React.forwardRef<HTMLInputElement, React.InputHTMLAttributes<HTMLInputElement>>(({ className, ...p }, ref) => (
  <input ref={ref} className={cn("min-h-11 w-full rounded-xl border border-line bg-surface px-3 text-[15px] placeholder:text-muted/70 focus:border-forest", className)} {...p} />
));
Input.displayName = "Input";

export const PasswordInput = React.forwardRef<HTMLInputElement, Omit<React.InputHTMLAttributes<HTMLInputElement>, "type">>(({ className, ...p }, ref) => {
  const [visible, setVisible] = React.useState(false);
  return (
    <span className="relative block">
      <Input ref={ref} {...p} type={visible ? "text" : "password"} className={cn("pr-12", className)} />
      <button
        type="button"
        aria-label={visible ? "Hide password" : "Show password"}
        aria-pressed={visible}
        onClick={() => setVisible((shown) => !shown)}
        className="absolute inset-y-0 right-0 inline-flex w-11 items-center justify-center rounded-r-xl text-muted hover:text-ink focus-visible:outline focus-visible:outline-2 focus-visible:outline-forest"
      >
        {visible ? <EyeOff size={18} aria-hidden="true" /> : <Eye size={18} aria-hidden="true" />}
      </button>
    </span>
  );
});
PasswordInput.displayName = "PasswordInput";

export const Textarea = React.forwardRef<HTMLTextAreaElement, React.TextareaHTMLAttributes<HTMLTextAreaElement>>(({ className, ...p }, ref) => (
  <textarea ref={ref} className={cn("w-full rounded-xl border border-line bg-surface p-3 text-[15px] placeholder:text-muted/70 focus:border-forest", className)} {...p} />
));
Textarea.displayName = "Textarea";

export const Label = ({ className, ...p }: React.LabelHTMLAttributes<HTMLLabelElement>) => <label className={cn("mb-1 block text-sm font-medium", className)} {...p} />;
export const FieldError = ({ msg }: { msg?: string }) => (msg ? <p role="alert" className="mt-1 text-sm text-danger">{msg}</p> : null);

export const Badge = ({ className, tone = "neutral", ...p }: React.HTMLAttributes<HTMLSpanElement> & { tone?: "neutral" | "green" | "amber" | "red" | "blue" | "request" | "new" | "bill" | "warning" }) => (
  <span className={cn("inline-flex items-center rounded-full px-2 py-0.5 text-xs font-medium",
    tone === "neutral" && "bg-line/70 text-ink", tone === "green" && "bg-success-bg text-success",
    tone === "amber" && "bg-warning-bg text-warning", tone === "red" && "bg-danger-bg text-danger",
    tone === "blue" && "bg-info-bg text-info", tone === "request" && "bg-request-bg text-request",
    tone === "new" && "bg-new-bg text-new", tone === "bill" && "bg-bill-bg text-bill",
    tone === "warning" && "bg-warning-bg text-warning", className)} {...p} />
);

export const Skeleton = ({ className }: { className?: string }) => <div className={cn("skeleton", className)} />;

export const Empty = ({ title, hint, action }: { title: string; hint?: string; action?: React.ReactNode }) => (
  <div className="rounded-2xl border border-dashed border-line px-6 py-10 text-center">
    <p className="font-display text-lg">{title}</p>
    {hint && <p className="mx-auto mt-1 max-w-xs text-sm text-muted">{hint}</p>}
    {action && <div className="mt-4 flex justify-center">{action}</div>}
  </div>
);

export const ErrorNote = ({ error, retry }: { error: unknown; retry?: () => void }) => (
  <div role="alert" className="rounded-2xl border border-danger/30 bg-danger-bg p-4 text-sm">
    <p>{(error as any)?.message || "Something went wrong."}</p>
    {retry && <button onClick={retry} className="mt-2 font-medium underline">Try again</button>}
  </div>
);

/* ---------- toasts ---------- */
type Toast = { id: number; text: string; tone: "info" | "error" | "success" };
const ToastCtx = React.createContext<(text: string, tone?: Toast["tone"]) => void>(() => {});
export const useToast = () => React.useContext(ToastCtx);
export function ToastProvider({ children }: { children: React.ReactNode }) {
  const [items, setItems] = React.useState<Toast[]>([]);
  const push = React.useCallback((text: string, tone: Toast["tone"] = "info") => {
    const id = Date.now() + Math.random();
    setItems((s) => [...s.slice(-3), { id, text, tone }]);
    setTimeout(() => setItems((s) => s.filter((t) => t.id !== id)), 4500);
  }, []);
  return (
    <ToastCtx.Provider value={push}>
      {children}
      <div aria-live="polite" className="pointer-events-none fixed inset-x-0 top-3 z-[100] flex flex-col items-center gap-2 px-3">
        {items.map((t) => (
          <div key={t.id} className={cn("pointer-events-auto max-w-sm rounded-xl px-4 py-3 text-sm shadow-soft",
            t.tone === "error" ? "bg-danger text-on-primary" : t.tone === "success" ? "bg-forest text-on-primary" : "bg-ink text-on-primary")}>{t.text}</div>
        ))}
      </div>
    </ToastCtx.Provider>
  );
}

export function Modal({ open, onClose, title, children }: { open: boolean; onClose: () => void; title: string; children: React.ReactNode }) {
  React.useEffect(() => {
    if (!open) return;
    const k = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", k);
    return () => window.removeEventListener("keydown", k);
  }, [open, onClose]);
  if (!open) return null;
  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-ink/40 sm:items-center" onClick={onClose} role="dialog" aria-modal="true" aria-label={title}>
      <div className="max-h-[92vh] w-full overflow-y-auto rounded-t-3xl bg-card p-5 sm:max-w-lg sm:rounded-3xl" onClick={(e) => e.stopPropagation()}>
        <div className="mb-3 flex items-center justify-between"><h2 className="text-xl">{title}</h2><button onClick={onClose} aria-label="Close" className="min-h-11 min-w-11 rounded-full text-2xl leading-none">×</button></div>
        {children}
      </div>
    </div>
  );
}
