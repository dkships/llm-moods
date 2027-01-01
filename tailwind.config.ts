import type { Config } from "tailwindcss";
import typography from "@tailwindcss/typography";

export default {
  content: ["./src/**/*.{ts,tsx}"],
  prefix: "",
  theme: {
    container: {
      center: true,
      padding: {
        DEFAULT: "1rem",
        "2xl": "2rem",
      },
      screens: {
        "2xl": "1280px",
      },
    },
    extend: {
      fontFamily: {
        display: ["'Space Grotesk'", "'Space Grotesk Fallback'", "system-ui", "sans-serif"],
        body: ["'Space Grotesk'", "'Space Grotesk Fallback'", "system-ui", "sans-serif"],
        // The device's own font: a web font delayed article text for 31 KB.
        mono: ["ui-monospace", "Menlo", "Consolas", "monospace"],
      },
      colors: {
        border: "hsl(var(--border))",
        input: "hsl(var(--input))",
        ring: "hsl(var(--ring))",
        background: "hsl(var(--background))",
        foreground: "hsl(var(--foreground))",
        primary: "hsl(var(--primary))",
        secondary: "hsl(var(--secondary))",
        destructive: {
          DEFAULT: "hsl(var(--destructive))",
          // `text-destructive-text` — use for red text at body/meta sizes.
          // Plain `text-destructive` fails AA below large-text size.
          text: "hsl(var(--destructive-text))",
        },
        muted: {
          foreground: "hsl(var(--muted-foreground))",
        },
        accent: {
          DEFAULT: "hsl(var(--accent))",
          foreground: "hsl(var(--accent-foreground))",
        },
        card: "hsl(var(--card))",
        track: "hsl(var(--track))",
        usual: "hsl(var(--usual))",
        warning: "hsl(var(--warning))",
        // Semantic muted text. text-foreground = primary; secondary/tertiary
        // are the only two muted levels permitted in new code.
        "text-secondary": "hsl(var(--foreground) / 0.78)",
        "text-tertiary": "hsl(var(--foreground) / 0.58)",
      },
      borderRadius: {
        lg: "var(--radius)",
        md: "calc(var(--radius) - 2px)",
        sm: "calc(var(--radius) - 4px)",
      },
      keyframes: {
        "fade-in": {
          from: { opacity: "0", transform: "translateY(8px)" },
          to: { opacity: "1", transform: "translateY(0)" },
        },
      },
      animation: {
        "fade-in": "fade-in 0.4s cubic-bezier(0.16, 1, 0.3, 1) both",
      },
    },
  },
  plugins: [typography],
} satisfies Config;
