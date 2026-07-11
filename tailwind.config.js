/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{js,jsx}'],
  darkMode: 'class',
  theme: {
    extend: {
      colors: {
        nexora: {
          bg: '#0D0D0D',
          panel: '#141414',
          ink: '#F7FBFF',
          muted: '#8D99AE',
          violet: '#A855F7',
          purple: '#9333EA',
          magenta: '#D946EF',
          lime: '#8EF36A',
          amber: '#F8C14A',
        },
      },
      boxShadow: {
        neon: '0 0 18px rgba(168, 85, 247, 0.42), 0 0 42px rgba(147, 51, 234, 0.22)',
        'neon-strong': '0 0 24px rgba(168, 85, 247, 0.7), 0 0 72px rgba(147, 51, 234, 0.36)',
      },
      fontFamily: {
        display: ['Inter', 'ui-sans-serif', 'system-ui', 'sans-serif'],
      },
      keyframes: {
        splashPulse: {
          '0%, 100%': { filter: 'drop-shadow(0 0 18px rgba(168, 85, 247, 0.42))', transform: 'scale(1)' },
          '50%': { filter: 'drop-shadow(0 0 42px rgba(192, 132, 252, 0.76))', transform: 'scale(1.045)' },
        },
        rowFloat: {
          '0%, 100%': { transform: 'translateY(0)' },
          '50%': { transform: 'translateY(-4px)' },
        },
      },
      animation: {
        'splash-pulse': 'splashPulse 2.2s ease-in-out infinite',
        'row-float': 'rowFloat 6s ease-in-out infinite',
      },
    },
  },
  plugins: [],
};
