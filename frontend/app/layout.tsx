import type { Metadata, Viewport } from 'next'
import '@fontsource/inter/400.css'
import '@fontsource/inter/500.css'
import '@fontsource/inter/600.css'
import '@fontsource/inter/700.css'
import '@fontsource/jetbrains-mono/400.css'
import '@fontsource/jetbrains-mono/500.css'
import './globals.css'

export const viewport: Viewport = {
  width: 'device-width',
  initialScale: 1,
  viewportFit: 'cover',
  themeColor: '#0d0e10',
}

export const metadata: Metadata = {
  title: 'Dashboard',
  applicationName: 'Dashboard',
  other: { 'apple-mobile-web-app-capable': 'yes' },
  manifest: '/manifest.json',
  appleWebApp: { capable: true, title: 'Dashboard', statusBarStyle: 'black-translucent' },
  formatDetection: { telephone: false },
  icons: { icon: '/natro.png?v=1.2', apple: { url: '/icon-180.png', sizes: '180x180', type: 'image/png' } },
  description: 'Your Bee Swarm macro telemetry workspace.',
}
export default function RootLayout({
  children,
}: {
  children: React.ReactNode
}) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  )
}
