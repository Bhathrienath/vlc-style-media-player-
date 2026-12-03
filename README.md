# VLC-Style Player

A desktop media player built with Electron, styled after VLC's dark, functional interface
with an orange accent. Inspired by VLC media player's JavaScript web UI (analyzed from the
shipped `lua/http/js` files) — not affiliated with VideoLAN.

![VLC-Style Player](assets/icon.png)

## Features

**Playback**
- Play / pause, stop, previous / next
- Seek bar with buffered position and time display
- Frame stepping ( `E` / `Shift+E` )
- Playback speed from 0.25× to 4× (popover, `[` / `]`, Ctrl+0 to reset)
- Volume slider, mute, keyboard volume control
- Repeat modes: off / all / one, and shuffle
- 10-band equalizer with presets (Flat, Rock, Pop, Jazz, Classical, Bass, Treble, Vocal) and manual bands
- Aspect ratio: Fit, Crop, Stretch, 16:9, 4:3, 1:1
- Fullscreen (F11 / double-click video / `F`), auto-hiding controls
- Always-on-top window mode

**Files & playlist**
- Native **Open File** dialog (multi-select) — Ctrl+O
- **Open Folder** scans a folder for videos and queues them — Ctrl+Shift+O
- **Open Network Stream** for http(s) URLs and HLS playlists — Ctrl+N
- Drag & drop files from Explorer
- Playlist sidebar with add / remove / clear, current-item highlighting, auto-scroll
- Playlist and settings persist between launches
- Opening a video with the app (or via "Open with") adds it to the playlist

**Subtitles**
- Automatically finds a sidecar subtitle next to the video (`movie.srt`, `.vtt`, `.ass`, `.ssa`)
- SRT → WebVTT and ASS/SSA → WebVTT conversion
- Add subtitle file from dialog (Ctrl+Shift+U), toggle on/off (`V`), subtitle menu

**Video tools**
- Snapshot to PNG, saved to `Pictures\VLC-Style Player Snapshots`
- Media Information panel: title, location, duration, resolution, codecs, speed, volume, aspect, subtitles
- Native application menus: File, Playback, Audio, Video, Subtitle, Tools, Help
- Keyboard shortcut reference in Help ▸ Keyboard Shortcuts

## Keyboard shortcuts

| Action | Shortcut |
| --- | --- |
| Play / Pause | `Space` |
| Seek ±5 s | `←` / `→` |
| Volume ±5 % | `↑` / `↓` |
| Mute | `M` |
| Fullscreen | `F` / `F11` |
| Subtitles | `V` |
| Snapshot | `S` |
| Frame step | `E` |
| Playlist | `L` / `Ctrl+L` |
| Repeat mode | `R` |
| Shuffle | `H` |
| Speed | `[` / `]` |
| Previous / Next | `P` / `N`, or `Ctrl+←` / `Ctrl+→` |
| Open file / folder / URL | `Ctrl+O` / `Ctrl+Shift+O` / `Ctrl+N` |
| Media information | `Ctrl+I` |

## Run from source

```powershell
npm install
npm start
```

## Build a standalone app

```powershell
npm run pack     # unpacked app in dist\win-unpacked
npm run dist     # NSIS installer in dist\
```

The installer creates a desktop shortcut and a Start Menu entry.

## Notes on formats

Video and audio decoding is done by Chromium, so the player reliably handles MP4/H.264,
WebM (VP8/VP9), Ogg/Theora, and the audio formats Chromium supports (AAC, MP3, Opus,
Vorbis, FLAC, WAV). Container formats like MKV, AVI and WMV only play if their internal
codecs are ones Chromium can decode — VLC itself supports more exotic codecs because it
ships its own decoding libraries.
