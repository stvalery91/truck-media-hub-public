# Truck Media Hub — Release 1.1.0

**Date:** 2026-08-04  
**Type:** feature release (Settings · hotkeys · Mini · Micro · day schemes)  
**Git tag:** `v1.1.0`  
**Previous:** `v1.0.1`  
**Repository:** https://github.com/stvalery91/truck-media-hub-public  
**Download ZIP:** https://github.com/stvalery91/truck-media-hub-public/releases/download/v1.1.0/TruckMediaHub-1.1.0-win64.zip  
**Release page:** https://github.com/stvalery91/truck-media-hub-public/releases/tag/v1.1.0  

---

## What’s new (since 1.0.1)

### Settings
- Master–detail: **Control · Display · Files · Help · About**
- Language in Settings header
- **Exit to Home** (leave Settings without screen cycle)
- Per-panel Save (safer persistence)
- Day color schemes: blue · ice · emerald · burgundy · ember

### Hotkeys
- Full remap: cycle, OFF, playlist, media, theme, fullscreen, nav 1–7
- Global nav 1–7 with optional disable
- Single-fire edges; restore defaults button
- Playlist key on Mini/Micro: first press → track list, then cycle folders

### Display modes

| Mode | Window | UI |
|------|--------|-----|
| **Tablet** | ~1920×1080 | Full cabin (nav rail) |
| **Mini** | 960×540 | Tabular/text HMI, no rail |
| **Micro** | Free resize | Mini UI fitted for small GPS overlays |

### Themes
- Day / Night (F10)
- Day schemes + Idle aero tint
- Ice scheme: lighter panels / drawers

### Fixes
- False LOW FUEL on SHM connect
- Settings Save theme / frameless side-effects
- Hotkey rebind stability
- i18n track count vs track list title

---

## Smoke checklist

1. Tablet: rail, Media, Settings Save  
2. Mini: 960×540, no rail, Exit + Settings gear  
3. Micro: resize window; UI stays usable; Idle matches other screens  
4. Hotkeys: play out of focus  
5. Day scheme change → Save stays on day theme  

---

## Portable package

```powershell
npm run pack:portable
```

Artifact: `dist/TruckMediaHub-1.1.0-win64.zip`  

Contents: `truck-media-hub.exe` + `music/` + `live_streams.sii` + `locales/` + rights docs  

---

## Requirements

Windows 10/11 x64, WebView2; optional Funbit / scs-sdk-plugin / PrismTextureStreamer.

## Defender

Unsigned binary — possible SmartScreen false positives.

## Rights

| | |
|--|--|
| Code | MIT |
| Demo music | AIDOLLOID / Suno — `MUSIC_RIGHTS.md` |
