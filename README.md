# Hebrew Verb Builder

A mobile-first Hebrew conjugation practice app.

## Features
- Word picker and tense picker on the practice screen
- Animated Hebrew prefix/suffix construction
- Pronoun icons
- Hear it / Say it speech practice
- Success sound and large visual success feedback
- Next button cycles conjugations and advances to the next word after the last one
- About 50 Hebrew word/root entries, with a randomized session set each load
- Progress saved in the browser with localStorage

## Hosting
Upload the contents of this folder to GitHub Pages, Netlify, or Cloudflare Pages. Speech recognition works best from an HTTPS URL on Android Chrome/Edge.

## Native iOS build

The optional Capacitor wrapper is in `ios/`. It adds a native Hebrew (`he-IL`)
speech-recognition bridge using Apple's Speech and AVFoundation frameworks while
keeping the web app as the shared UI. From a Mac with Xcode, run `npm install`,
`npm run cap:sync`, open `ios/App/App.xcworkspace`, configure signing, and test
on a physical iPhone. The native bridge requires microphone and speech-recognition
permissions and cannot be compiled or signed on Windows.
