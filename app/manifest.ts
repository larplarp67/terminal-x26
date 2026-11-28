import type { MetadataRoute } from 'next';

// Lets a student install the dashboard as its own window (Chrome: ⋮ → Cast, save and share →
// Install page as app), which shows up as "project T3M" in the Start menu. VoiceOS can then
// bring exactly that window to the front ("open project T3M"), and launching it again focuses
// the open window instead of opening a second one. `id` stays '/', so an app installed under
// the old name ("terminal x26") is the same app; Chrome asks before showing the new name.
export default function manifest(): MetadataRoute.Manifest {
  return {
    id: '/',
    name: 'project T3M',
    short_name: 'project T3M',
    description: 'Live stock market dashboard, research and voice assistant for students. Not financial advice.',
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
