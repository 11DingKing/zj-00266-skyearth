/** @type {import('tailwindcss').Config} */

export default {
  darkMode: "class",
  content: ["./index.html", "./src/**/*.{js,ts,jsx,tsx}"],
  theme: {
    container: {
      center: true,
    },
    extend: {
      colors: {
        base: {
          950: "#0f172a",
          900: "#1e293b",
          800: "#334155",
          700: "#475569",
          600: "#64748b",
          500: "#94a3b8",
          400: "#cbd5e1",
        },
        amber: {
          DEFAULT: "#f59e0b",
          light: "#fbbf24",
        },
        emerald: {
          DEFAULT: "#10b981",
          light: "#34d399",
        },
        danger: {
          DEFAULT: "#ef4444",
          light: "#f87171",
        },
        ice: {
          DEFAULT: "#38bdf8",
          light: "#7dd3fc",
        },
      },
      fontFamily: {
        display: ["Space Grotesk", "sans-serif"],
        body: ["DM Sans", "sans-serif"],
      },
    },
  },
  plugins: [],
};
