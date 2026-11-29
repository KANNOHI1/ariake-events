import type { Metadata, Viewport } from 'next'
import type { ReactNode } from 'react'
import './globals.css'

const DESCRIPTION =
  '有明アリーナ・東京ガーデンシアター・TOYOTA ARENA TOKYO・東京ビッグサイト・有明ガーデンのイベントと、その日の混雑予想をまとめてチェック。'

export const metadata: Metadata = {
  metadataBase: new URL('https://ariake-events.pages.dev'),
  title: '有明イベント情報',
  description: DESCRIPTION,
  icons: {
    icon: [
      { url: '/favicon-16x16.png', sizes: '16x16', type: 'image/png' },
      { url: '/favicon-32x32.png', sizes: '32x32', type: 'image/png' },
      { url: '/favicon-96x96.png', sizes: '96x96', type: 'image/png' },
      { url: '/favicon.ico', type: 'image/x-icon' },
    ],
    apple: [{ url: '/apple-touch-icon.png', sizes: '180x180', type: 'image/png' }],
  },
  openGraph: {
    title: '有明イベント情報',
    description: DESCRIPTION,
    images: [{ url: '/ogp.png', width: 1200, height: 630, alt: '有明イベント情報' }],
    locale: 'ja_JP',
    type: 'website',
  },
  twitter: {
    card: 'summary_large_image',
    title: '有明イベント情報',
    description: DESCRIPTION,
    images: ['/twitter-image.png'],
  },
}

export const viewport: Viewport = {
  width: 'device-width',
  initialScale: 1,
  viewportFit: 'cover',
  themeColor: '#ffffff',
}

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="ja">
      <body className="bg-white font-sans text-near-black antialiased">{children}</body>
    </html>
  )
}
