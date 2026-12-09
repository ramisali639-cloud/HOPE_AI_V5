/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{ts,tsx}'],
  theme: {
    extend: {
      colors: {
        ink: {
          950: '#04070c',
          900: '#070b12',
          850: '#0a0f17',
          800: '#0d131d',
          750: '#111a26',
          700: '#16202f',
        },
        line: '#1b2635',
        up: '#22c55e',
        down: '#f43f5e',
        gold: '#f5c24b',
        btc: '#f7931a',
        cyan: '#38bdf8',
      },
      fontFamily: {
        sans: ['Inter', 'ui-sans-serif', 'system-ui', '-apple-system', 'Segoe UI', 'sans-serif'],
        mono: ['"JetBrains Mono"', 'ui-monospace', 'SFMono-Regular', 'Menlo', 'monospace'],
      },
      boxShadow: {
        panel: '0 1px 0 0 rgba(255,255,255,0.03) inset, 0 20px 40px -24px rgba(0,0,0,0.9)',
        glow: '0 0 0 1px rgba(56,189,248,0.25), 0 0 24px -6px rgba(56,189,248,0.45)',
      },
      keyframes: {
        pulseDot: {
          '0%, 100%': { opacity: '1', transform: 'scale(1)' },
          '50%': { opacity: '0.35', transform: 'scale(0.85)' },
        },
        riseIn: {
          from: { opacity: '0', transform: 'translateY(6px)' },
          to: { opacity: '1', transform: 'translateY(0)' },
        },
      },
      animation: {
        pulseDot: 'pulseDot 2s ease-in-out infinite',
        riseIn: 'riseIn 0.35s ease-out both',
      },
    },
  },
  plugins: [],
}
