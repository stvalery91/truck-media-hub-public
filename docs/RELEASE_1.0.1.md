# Truck Media Hub — Release 1.0.1

**Date:** 2026-07-28  
**Type:** stable maintenance after in-game tests (portable-primary)  
**Git tag:** `v1.0.1`  
**Previous:** `v1.0.0`  
**Repository:** https://github.com/stvalery91/truck-media-hub-public  
**Download ZIP:** https://github.com/stvalery91/truck-media-hub-public/releases/download/v1.0.1/TruckMediaHub-1.0.1-win64.zip  
**Release page:** https://github.com/stvalery91/truck-media-hub-public/releases/tag/v1.0.1  

---

## Why 1.0.1

After extended tests of 1.0.0: duration i18n, Job/Vehicle/Home layout, false LOW FUEL in menus, Idle marquee, light/park/hazard indicators, SVG light icons.

---

## Changelog (from 1.0.0)

### Telemetry / alerts
- ETA / rest duration via i18n (`unit.hm` / `unit.m` / `unit.now`)
- Fuel chip: icon + **%**
- LOW FUEL only after real tank data in session
- Park brake + hazard from Funbit/SHM

### Lights UI
- SVG assets under `src/assets/lights/`
- Colors: off gray · parking/low green · high blue · park brake red · hazard amber

### Layout / typography
- Job grid and Rest centering fixes
- Larger Job / Vehicle / Home type
- Idle clock centered; marquee below frame

---

## Portable

```powershell
npm run pack:portable
```

Artifact: `dist/TruckMediaHub-1.0.1-win64.zip`

---

## Requirements

Windows 10/11 x64, WebView2; optional Funbit / scs-sdk-plugin / Prism.

## Rights

Code MIT · demo music AIDOLLOID — `MUSIC_RIGHTS.md`
