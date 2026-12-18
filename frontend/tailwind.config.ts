import type { Config } from "tailwindcss";

export default {
  content: ["./app/**/*.{ts,tsx}", "./components/**/*.{ts,tsx}"],
  theme: {
    extend: {
      colors: {
        paper: "#F7F3EC", card: "#FFFDF8", ink: "#23211D", muted: "#6B655A", line: "#E6DFD1",
        forest: { DEFAULT: "#1F4D3A", dark: "#163829", soft: "#E3EEE7" },
        saffron: "#C98B1B", danger: "#B3402A", ok: "#2F7D4F",
      },
      fontFamily: {
        display: ["Iowan Old Style", "Palatino Linotype", "Palatino", "Georgia", "serif"],
        sans: ["ui-sans-serif", "system-ui", "-apple-system", "Segoe UI", "Roboto", "Helvetica Neue", "sans-serif"],
      },
      boxShadow: { soft: "0 1px 2px rgba(35,33,29,.06), 0 6px 20px -8px rgba(35,33,29,.12)" },
    },
  },
  plugins: [],
} satisfies Config;
