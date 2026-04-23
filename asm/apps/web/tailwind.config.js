/** @type {import('tailwindcss').Config} */
module.exports = {
  content: [
    "./src/pages/**/*.{js,ts,jsx,tsx,mdx}",
    "./src/components/**/*.{js,ts,jsx,tsx,mdx}",
    "./src/app/**/*.{js,ts,jsx,tsx,mdx}",
  ],
  theme: {
    extend: {
      fontFamily: {
        mono: ["IBM Plex Mono", "Courier New", "monospace"],
      },
      colors: {
        "asm-green":  "#22c55e",
        "asm-dark":   "#030712",
        "asm-panel":  "#0d1117",
        "asm-border": "#1f2937",
      },
    },
  },
  plugins: [],
};
