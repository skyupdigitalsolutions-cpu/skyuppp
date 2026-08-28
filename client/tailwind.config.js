export default {
  content: ['./index.html', './src/**/*.{js,jsx}'],
  theme: {
    extend: {
      colors: {
        ink: '#0E1420',
        slateish: '#5A6474',
        line: '#E3E7EE',
        canvas: '#F6F7FA',
        brand: { DEFAULT: '#0B3D91', dark: '#082C6B', light: '#E7EEF9' },
        signal: { ok: '#0E8A5F', warn: '#B4690E', bad: '#B42318' }
      },
      fontFamily: {
        sans: ['"Inter"', 'system-ui', '-apple-system', 'sans-serif'],
        mono: ['"JetBrains Mono"', 'ui-monospace', 'SFMono-Regular', 'monospace']
      },
      boxShadow: { card: '0 1px 2px rgba(16,24,40,.05), 0 1px 3px rgba(16,24,40,.08)' }
    }
  },
  plugins: []
};
