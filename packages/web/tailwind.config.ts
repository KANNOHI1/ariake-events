import type { Config } from 'tailwindcss'

const config: Config = {
  content: ['./src/**/*.{ts,tsx}'],
  theme: {
    extend: {
      colors: {
        primary: {
          50: '#fff0f3',
          100: '#ffd6de',
          400: '#ff6b83',
          500: '#ff385c',
          // 白地の上の文字に使う濃い赤（コントラスト比 4.5 以上）
          700: '#d70a3f',
        },
        'near-black': '#222222',
      },
      fontFamily: {
        // 端末に入っているフォントだけを使う（外部フォントの読み込み待ちを作らない）
        sans: [
          '-apple-system',
          'BlinkMacSystemFont',
          '"Hiragino Sans"',
          '"Hiragino Kaku Gothic ProN"',
          '"Noto Sans JP"',
          '"Yu Gothic UI"',
          'Meiryo',
          'sans-serif',
        ],
      },
      borderRadius: {
        '2xl': '20px',
      },
      boxShadow: {
        card: 'rgba(0,0,0,0.02) 0px 0px 0px 1px, rgba(0,0,0,0.04) 0px 2px 6px, rgba(0,0,0,0.1) 0px 4px 8px',
        'card-hover': 'rgba(0,0,0,0.04) 0px 0px 0px 1px, rgba(0,0,0,0.08) 0px 4px 12px, rgba(0,0,0,0.14) 0px 8px 20px',
      },
    },
  },
  plugins: [],
}

export default config
