/** @type {import('tailwindcss').Config} */
export default {
  content: ["./index.html", "./src/**/*.{ts,tsx}"],
  theme: {
    extend: {
      colors: {
        paper: "rgb(var(--paper) / <alpha-value>)",
        sheet: "rgb(var(--sheet) / <alpha-value>)",
        raised: "rgb(var(--raised) / <alpha-value>)",
        night: "rgb(var(--night) / <alpha-value>)",
        ink: "rgb(var(--ink) / <alpha-value>)",
        "ink-2": "rgb(var(--ink-2) / <alpha-value>)",
        rule: "rgb(var(--rule) / <alpha-value>)",
        note: "rgb(var(--note) / <alpha-value>)",
        "note-deep": "rgb(var(--note-deep) / <alpha-value>)",
        foil: "rgb(var(--foil) / <alpha-value>)",
        sun: "rgb(var(--sun) / <alpha-value>)",
        danger: "rgb(var(--danger) / <alpha-value>)",
        "signal-live": "rgb(var(--signal-live) / <alpha-value>)",
        "signal-alert": "rgb(var(--signal-alert) / <alpha-value>)",
      },
      fontFamily: {
        sans: ['"Plus Jakarta Sans"', "system-ui", "sans-serif"],
        display: ['"Violet Sans"', '"Plus Jakarta Sans"', "system-ui", "sans-serif"],
        mono: ['"Roboto Mono"', "ui-monospace", "monospace"],
      },
      maxWidth: {
        page: "78rem",
      },
    },
  },
  plugins: [],
};
