# YouTube Playlist Progress Tracker

A simple web app to track your progress through a YouTube playlist.
Paste a playlist link, and the app will show all videos, their durations, and your total progress as you mark videos as completed.

## Features

- Load any **playlist**
- Fetches **video titles and durations**
- Mark videos as **completed**
- See **total playlist duration**
- Track **time watched vs time remaining**
- Progress bar showing **percentage completed**
- **Progress saved in browser** (localStorage)
- **Refresh playlist** to sync with YouTube

All data is stored locally in your browser.

## Getting a YouTube API Key

1. Go to:
   https://console.cloud.google.com/apis/credentials
2. Click **Create Credentials**
3. Select **API Key**
4. Copy the generated key
5. Paste it into the app

The key is stored locally and never sent anywhere except the YouTube API.

## Local Development

```bash
pnpm install
pnpm run dev
```

```bash
pnpm run build
pnpm run preview
```

Then open:

```
http://localhost:4321
```

---

Made with ❤️ by Ayush Singh
