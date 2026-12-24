import type { Config } from "tailwindcss";

export default {
  content: ["./app/**/*.{ts,tsx}", "./components/**/*.{ts,tsx}"],
  theme: {
    extend: {
      colors: {
        paper: "var(--bg)", bg: "var(--bg)", card: "var(--surface)", surface: "var(--surface)",
        ink: "var(--text)", text: "var(--text)", muted: "var(--text-muted)", "text-muted": "var(--text-muted)",
        line: "var(--border)", border: "var(--border)", "on-primary": "var(--text-on-primary)",
        white: "var(--surface)",
        forest: { DEFAULT: "var(--primary)", dark: "var(--primary-hover)", soft: "var(--success-bg)" },
        primary: { DEFAULT: "var(--primary)", hover: "var(--primary-hover)" },
        accent: "var(--accent)", saffron: "var(--accent)",
        success: "var(--success)", "success-bg": "var(--success-bg)",
        info: "var(--info)", "info-bg": "var(--info-bg)",
        request: "var(--request)", "request-bg": "var(--request-bg)",
        new: "var(--new)", "new-bg": "var(--new-bg)",
        warning: "var(--warning)", "warning-bg": "var(--warning-bg)",
        bill: "var(--bill)", "bill-bg": "var(--bill-bg)",
        danger: "var(--danger)", "danger-bg": "var(--danger-bg)",
        ok: "var(--success)",
      },
      fontFamily: {
        display: ["Iowan Old Style", "Palatino Linotype", "Palatino", "Georgia", "serif"],
        sans: ["ui-sans-serif", "system-ui", "-apple-system", "Segoe UI", "Roboto", "Helvetica Neue", "sans-serif"],
      },
      boxShadow: { soft: "0 1px 2px color-mix(in srgb, var(--text) 6%, transparent), 0 6px 20px -8px color-mix(in srgb, var(--text) 12%, transparent)" },
    },
  },
  plugins: [],
} satisfies Config;
