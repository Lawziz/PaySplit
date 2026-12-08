import type { Config } from "tailwindcss";

const config: Config = {
  content: ["./src/**/*.{js,ts,jsx,tsx,mdx}"],
  theme: {
    extend: {
      colors: {
        ink: "#080D18",
        panel: "#101827",
        panel2: "#151F31",
        line: "#253147",
        accent: "#2997F3",
        muted: "#8D9BB0"
      },
      boxShadow: {
        soft: "0 18px 50px rgba(0,0,0,.18)"
      }
    }
  },
  plugins: []
};
export default config;