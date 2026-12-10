import type { Config } from "tailwindcss";

const config: Config = {
  content: ["./src/**/*.{js,ts,jsx,tsx,mdx}"],
  theme: {
    extend: {
      colors: {
        ink: "#F6F8FA",
        panel: "#FFFFFF",
        panel2: "#F1F7FB",
        line: "#D5DEE7",
        accent: "#2FA4EF",
        muted: "#475467"
      },
      boxShadow: {
        soft: "0 12px 32px rgba(28,66,100,.08)"
      }
    }
  },
  plugins: []
};
export default config;