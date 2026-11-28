import type { MetadataRoute } from 'next';

// Lets a student install the dashboard as its own window (Chrome: ⋮ → Cast, save and share →
// Install page as app), which shows up as "terminal x26" in the Start menu. VoiceOS can then
// bring exactly that window to the front ("open terminal x26"), and launching it again focuses
// the open window instead of opening a second one.
export default function manifest(): MetadataRoute.Manifest {
  return {
    id: '/',
    name: 'terminal x26',
    short_name: 'terminal x26',
    description: 'Live stock market dashboard and voice assistant for students. Not financial advice.',
    start_url: '/',
    scope: '/',
    display: 'standalone',
    background_color: '#08080a',
    theme_color: '#08080a',
    launch_handler: { client_mode: 'focus-existing' },
    icons: [
      { src: '/icon-192.png', sizes: '192x192', type: 'image/png' },
      { src: '/icon-512.png', sizes: '512x512', type: 'image/png' },
    ],
  };
}
