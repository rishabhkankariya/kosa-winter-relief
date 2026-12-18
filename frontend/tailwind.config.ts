import type { Config } from "tailwindcss";

const config: Config = {
  content: [
    "./src/pages/**/*.{js,ts,jsx,tsx,mdx}",
    "./src/components/**/*.{js,ts,jsx,tsx,mdx}",
    "./src/app/**/*.{js,ts,jsx,tsx,mdx}",
  ],
  theme: {
    extend: {
      colors: {
        plum: "#2a1150",
        "plum-muted": "#5a4878",
        coral: "#ff4c70",
        amber: "#fb6501",
        lilac: "#f5f3f7",
        "mint-ice": "#dffaf3",
      },
      fontFamily: {
        display: ["var(--font-bagel)", "ui-rounded", "system-ui", "sans-serif"],
        sans: ["var(--font-jakarta)", "system-ui", "sans-serif"],
      },
    },
  },
  plugins: [],
};

export default config;
