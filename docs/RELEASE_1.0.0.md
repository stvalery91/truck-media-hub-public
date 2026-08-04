# Truck Media Hub — Release 1.0.0

**Date:** 2026-07-28  
**Type:** first public portable release  
**Git tag:** `v1.0.0`  
**Repository:** https://github.com/stvalery91/truck-media-hub-public  
**Download ZIP:** https://github.com/stvalery91/truck-media-hub-public/releases/download/v1.0.0/TruckMediaHub-1.0.0-win64.zip  
**Release page:** https://github.com/stvalery91/truck-media-hub-public/releases/tag/v1.0.0  

---

## What’s included

Windows HMI for **Euro Truck Simulator 2** / **American Truck Simulator**:

- **Media** — local playlists, ID3, covers, shuffle/repeat  
- **Radio** — `live_streams.sii` (ETS2 format)  
- **Job / Vehicle / Status** — Funbit HTTP + Shared Memory  
- **Idle** / **OFF** — screensaver and black screen (Prism)  
- **Global hotkeys** — screen cycle, OFF, playlists (rebindable)  
- **Alerts** — LOW FUEL, wear service warning  
- **i18n** — en / ru / zh / es / tr  
- **Settings** — compact UI, help, music rights  

---

## Portable package

```powershell
npm run pack:portable
```

Artifact: `dist/TruckMediaHub-1.0.0-win64.zip`

Contents: exe + `music/` + `live_streams.sii` + `locales/` + docs  

---

## Requirements

Windows 10/11 x64, WebView2.

## Rights

Code MIT · demo music — `MUSIC_RIGHTS.md`
