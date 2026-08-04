# Truck Media Hub

**Version 1.1.0** — portable Windows HMI for **Euro Truck Simulator 2** and **American Truck Simulator**.

- Capture the window with **PrismTextureStreamer** and show it on an in-cab display.
- Or use it as a **desktop / second-screen** next to the game.
- Local **music player** (folders, ID3, covers) + **Radio** (`live_streams.sii`).
- **Telemetry**: Funbit HTTP + Shared Memory (Job / Vehicle / Status / lights).
- **Idle** screensaver, **OFF** black screen, fully remappable global hotkeys.
- **Display modes:** Tablet · Mini (960×540) · Micro (GPS safe-zone, free resize).
- **i18n:** English / Русский / 中文 / Español / Türkçe.
- Alerts: **LOW FUEL** (live tank only), wear → service reminder.

**Stack:** [Tauri 2](https://tauri.app/) (Rust + WebView2) + vanilla HTML/CSS/JS.  
**License:** MIT (code). Demo music — [`MUSIC_RIGHTS.md`](MUSIC_RIGHTS.md).  
**Author:** Valeriy 10AVOID · [goga.zone/u/10avoid](https://goga.zone/u/10avoid)  
**Release notes:** [`docs/RELEASE_1.1.0.md`](docs/RELEASE_1.1.0.md) · [1.0.1](docs/RELEASE_1.0.1.md) · [1.0.0](docs/RELEASE_1.0.0.md)

### Windows Defender / SmartScreen

The EXE may trigger a **false positive** (unsigned binary). Add `truck-media-hub.exe` to exclusions if needed.

| | |
|--|--|
| **Download v1.1.0** | [TruckMediaHub-1.1.0-win64.zip](https://github.com/stvalery91/truck-media-hub-public/releases/download/v1.1.0/TruckMediaHub-1.1.0-win64.zip) |
| Release page | https://github.com/stvalery91/truck-media-hub-public/releases/tag/v1.1.0 |
| Source | this repository |
| Product | Truck Media Hub **v1.1.0** |

---

## Run

### Release build

```powershell
cd src-tauri
cargo build --release
.\target\release\truck-media-hub.exe
```

Frontend files under `src/` are **embedded** at build time. Rebuild after UI changes.

### Dev

```powershell
npm install
npm run dev
```

### Portable ZIP

```powershell
npm run pack:portable
```

Output: `dist/TruckMediaHub-1.1.0-win64.zip` (exe + `music/` + `live_streams.sii` + docs).  
Without rebuild: `npm run pack:portable:quick`.

**Distribution:** portable ZIP only (installer is not the primary channel).  
All public builds: [Releases](https://github.com/stvalery91/truck-media-hub-public/releases).

### Demo music rights

See [`MUSIC_RIGHTS.md`](MUSIC_RIGHTS.md) and **Settings → Rights**.  
Non-commercial use with credit to **AIDOLLOID**; commercial use needs written permission.  
App code is MIT (`LICENSE`); **music is not MIT**.

### Language

Settings → **Language**. Files: `src/locales/{en,ru,zh,es,tr}.json`.  
Default: system language when available, else English.  
You can add `locales/xx.json` next to the portable exe.

---

## Hotkeys

### Global (work even when ETS2/ATS is focused)

| Key (default) | Action |
|---------------|--------|
| **Numpad 0** | Cycle: **Idle** → Home → Media → Radio → Job → Vehicle → Status (hold ≥0.7s → Status) |
| **Numpad Enter** | OFF (black) / wake; audio pause/resume |
| **NumDel** | Playlist cycle (Media); on Mini/Micro: open track list first, then cycle folders |
| Media Play/Pause | Play / Pause |
| Media Next / Previous | Next / previous track or station |

Rebind in Settings. Globals are muted while Settings is open.

> Run the game and TMH with the **same elevation** (both normal or both admin).

### Local (TMH focused)

| Key | Action |
|-----|--------|
| `1`–`6` | Home / Media / Radio / Job / Vehicle / Status |
| `7` | Settings (not in Num0 cycle) |
| `F10` | Day / Night |
| `F11` | Fullscreen |
| `Space` | Play / Pause (Media) |

---

## Music

1. Put MP3 / FLAC / M4A / OGG / WAV under `music/`  
   - root files → **Main** playlist  
   - first-level subfolders → separate playlists  
2. Or Settings → browse folder → **Scan**  
3. Player state → `config.json` next to the exe  

## Radio

1. Settings → **Radio · live_streams.sii** → Browse → Load  
2. **Radio** screen — stations list; missing file → **no signal**  
3. Only one of Media / Radio plays at a time  

---

## Telemetry (Funbit + Shared Memory)

| Mode | Description |
|------|-------------|
| **auto** (default) | SHM first (`Local\SCSTelemetry`), else Funbit HTTP |
| **shm** | [scs-sdk-plugin](https://github.com/RenCloud/scs-sdk-plugin) only |
| **funbit** | [Funbit ets2-telemetry-server](https://github.com/Funbit/ets2-telemetry-server) only |

Default Funbit URL: `http://127.0.0.1:25555/api/ets2/telemetry`.  
Without the game: **offline** (music still works).

**Tip:** disable in-game **time zones** if you want cabin clocks to match TMH game time.

---

## PrismTextureStreamer (in-cab screen)

Upstream: [PrismTextureStreamer](https://github.com/Baldywaldy09/PrismTextureStreamer).

1. Run **Truck Media Hub** (prefer **frameless** + **1920×1080** in Settings for cabin tablet).  
2. In-game: open Prism (often **Ctrl+F8**).  
3. Capture window **Truck Media Hub**.  
4. **Mini** / **Micro** modes for smaller in-cab screens (Settings → Display).  

---

## Screens

| Screen | Content |
|--------|---------|
| **Idle** | Large game clock + aero (not in left nav; first in Num0 cycle) |
| **Home** | Now Playing, Job, Fuel, Truck |
| **Media** | Playlists / tracks, controls, volume |
| **Radio** | Internet radio from `live_streams.sii` |
| **OFF** | Black sleep (NumEnter only) |
| **Job** | Route, cargo, remain, income, rest, limit |
| **Vehicle** | Fuel, speed, gear, RPM, temps, … |
| **Status** | Wear bars + notes |
| **Settings** | Paths, telemetry, window, display mode, hotkeys, about |

**Bottom bar:** fuel · speed · lights · theme · Settings gear (Mini/Micro)

Config: `config.json` next to the exe.

---

## Project layout

```
truck-media-hub/
├── src/           # Frontend
├── src-tauri/     # Rust backend
├── music/         # tracks (not in git)
├── docs/          # release notes
├── config.example.json
├── LICENSE
├── MUSIC_RIGHTS.md
└── README.md
```

---

## Security

- Network: localhost Funbit by default  
- No admin rights required  
- Portable: data next to exe  
- Open source (MIT)
