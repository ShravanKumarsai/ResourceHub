import type { MetadataRoute } from 'next'

export default function manifest(): MetadataRoute.Manifest {
  return {
    id: '/',
    name: 'ResourceHub',
    short_name: 'ResourceHub',
    description: 'Find, reserve and return university equipment.',
    start_url: '/',
    scope: '/',
    display: 'standalone',
    theme_color: '#0e0e0d',
    background_color: '#ffffff',
    icons: [
      { src: '/resourcehub-192.png', sizes: '192x192', type: 'image/png' },
      { src: '/resourcehub-512.png', sizes: '512x512', type: 'image/png' },
      { src: '/resourcehub-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
    ],
    shortcuts: [
      { name: 'My bookings', url: '/student/bookings' },
      { name: 'Offline reference', url: '/offline' },
      { name: 'Explore equipment', url: '/explore' },
      { name: 'Low-data catalogue', url: '/lite' },
      { name: 'उपकरण खोजें', url: '/hi' },
    ],
  }
}
