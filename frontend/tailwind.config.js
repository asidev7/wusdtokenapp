/** @type {import('tailwindcss').Config} */
export default {
  content: ["./index.html", "./src/**/*.{ts,tsx}"],
  theme: {
    extend: {
      colors: {
        paper: "rgb(var(--paper) / <alpha-value>)",
        sheet: "rgb(var(--sheet) / <alpha-value>)",
        ink: "rgb(var(--ink) / <alpha-value>)",
        "ink-2": "rgb(var(--ink-2) / <alpha-value>)",
        rule: "rgb(var(--rule) / <alpha-value>)",
        note: "rgb(var(--note) / <alpha-value>)",
        "note-deep": "rgb(var(--note-deep) / <alpha-value>)",
        foil: "rgb(var(--foil) / <alpha-value>)",
        danger: "rgb(var(--danger) / <alpha-value>)",
        vault: "rgb(var(--vault) / <alpha-value>)",
        "vault-2": "rgb(var(--vault-2) / <alpha-value>)",
        "on-vault": "rgb(var(--on-vault) / <alpha-value>)",
        "on-vault-2": "rgb(var(--on-vault-2) / <alpha-value>)",
        gold: "rgb(var(--gold) / <alpha-value>)",
        "signal-live": "rgb(var(--signal-live) / <alpha-value>)",
        "signal-alert": "rgb(var(--signal-alert) / <alpha-value>)",
      },
      fontFamily: {
        sans: ["Archivo", "system-ui", "sans-serif"],
      },
      maxWidth: {
        page: "76rem",
      },
    },
  },
  plugins: [],
};
