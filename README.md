# Truck Media Hub

**Версия 1.0.1 — stable portable** (post field-test)  
Windows HMI «как в кабине» для **Euro Truck Simulator 2** и **American Truck Simulator**.

- Окно можно захватить через **PrismTextureStreamer** и показать на экране в кабине.
- То же окно работает как **desktop / second-screen** рядом с игрой.
- Локальный **аудиоплеер** (папки, ID3, обложки) + **Radio** (`live_streams.sii`).
- **Телеметрия** ETS2/ATS: Funbit HTTP + Shared Memory (Job / Vehicle / Status / lights + park brake / hazard).
- **Idle** screensaver, **OFF** black screen, глобальные numpad-хоткеи.
- **i18n:** English / Русский / 中文 / Español / Türkçe.
- Алерты: **LOW FUEL** (только с живым баком), износ → «Посетите автосервис!».

**Стек:** [Tauri 2](https://tauri.app/) (Rust + WebView2) + vanilla HTML/CSS/JS.  
**Лицензия:** MIT (код). Демо-музыка — [`MUSIC_RIGHTS.md`](MUSIC_RIGHTS.md).  
**Автор:** Валерий 10AVOID · [goga.zone/u/10avoid](https://goga.zone/u/10avoid)  
**Release notes:** [`docs/RELEASE_1.0.1.md`](docs/RELEASE_1.0.1.md) · [1.0.0](docs/RELEASE_1.0.0.md)

### Windows Defender / SmartScreen

Файл может определяться Windows Defender как подозрительный (**ложное срабатывание**).  
Это нормально для новых программ **без цифровой подписи**. Можно добавить `truck-media-hub.exe` в исключения.

| | |
|--|--|
| Локально | `D:\progstudio4` |
| GitHub (private) | https://github.com/stvalery91/truck-media-hub |
| GitHub (public) | https://github.com/stvalery91/truck-media-hub-public |
| **Скачать v1.0.1** | [TruckMediaHub-1.0.1-win64.zip](https://github.com/stvalery91/truck-media-hub-public/releases/download/v1.0.1/TruckMediaHub-1.0.1-win64.zip) |
| Release page | https://github.com/stvalery91/truck-media-hub-public/releases/tag/v1.0.1 |
| Продукт | Truck Media Hub **v1.0.1** (stable) |
| Release notes | [`docs/RELEASE_1.0.1.md`](docs/RELEASE_1.0.1.md) |
| Снимок | [`docs/STATUS_v1.0.1.md`](docs/STATUS_v1.0.1.md) |
| План post-1.0 | [`docs/PLAN_POST_1.0.md`](docs/PLAN_POST_1.0.md) |
| Work context | [`WORK_CONTEXT.md`](WORK_CONTEXT.md) |
| Portable (локально) | `dist\TruckMediaHub-1.0.1-win64.zip` |
| **Рабочий exe** | `src-tauri\target\release\truck-media-hub.exe` |

---

## Запуск

### Release (основной путь)

```powershell
cd D:\progstudio4\src-tauri
cargo build --release
.\target\release\truck-media-hub.exe
```

HTML/CSS **вшиваются в exe** при сборке. Правки в `src\` без `cargo build --release` в старом exe **не появятся**.

### Dev

```powershell
cd D:\progstudio4
npm install
npm run dev
```

### Portable ZIP (дистрибутив)

```powershell
cd D:\progstudio4
npm run pack:portable
```

Результат: `dist\TruckMediaHub-1.0.1-win64.zip`  
(exe + `music/` + `live_streams.sii` + `MUSIC_RIGHTS.md` + docs)

Без пересборки exe: `npm run pack:portable:quick`

**Распространение:** **portable ZIP only** (installer не основной канал).  
Публичный бинарь: [Releases · truck-media-hub-public](https://github.com/stvalery91/truck-media-hub-public/releases) · прямая ссылка на v1.0.1 выше.

### Права на демо-музыку

См. [`MUSIC_RIGHTS.md`](MUSIC_RIGHTS.md) и **Settings → Права и использование**.  
Некоммерческое — с указанием **AIDOLLOID** + сайт; коммерческое — письменное разрешение.  
Код приложения — MIT (`LICENSE`); музыка — **не** MIT.

### Язык / Language

Settings → **Language**. JSON-файлы: `src/locales/{en,ru,zh,es,tr}.json`.  
По умолчанию — язык системы (если есть), иначе **English**.  
Можно добавить свой `locales/xx.json` рядом с exe (portable).

---

## Горячие клавиши

### Глобальные (работают даже когда фокус в ETS2/ATS)

| Клавиша (default) | Действие |
|---------|----------|
| **Numpad 0** | Цикл: **Idle** → Home → Media → Radio → Job → Vehicle → Status (hold ≥0.7s → Status) |
| **Numpad Enter** | OFF (чёрный экран) / wake; звук pause/resume |
| **NumDel** | Смена плейлиста (Media) |
| Media Play/Pause | Play / Pause (Media или Radio) |
| Media Next / Previous | След. / пред. (трек или станция) |

Cycle / OFF / playlist **переназначаются** в Settings → «Сменить…» (в Settings глобальные хоткеи отключены).

NumLock off: Numpad0 ≈ Insert, NumDel ≈ Delete.

> Игра и TMH — **одинаковые права** (оба обычные или оба от админа).  
> В игре 1–4 заняты камерами — для кабины используйте Numpad0.

### Локальные (когда окно TMH в фокусе)

| Клавиша | Действие |
|---------|----------|
| `1`–`6` | Home / Media / Radio / Job / Vehicle / Status |
| `7` | Settings (не в цикле Num0) |
| `F10` | Day / Night |
| `F11` | Полный экран |
| `Space` | Play / Pause (на Media) |

---

## Музыка

1. Положите MP3 / FLAC / M4A / OGG / WAV в `music/`  
   - файлы в корне → плейлист **Основной**  
   - подпапки 1-го уровня → отдельные плейлисты  
2. Или **Папка…** / Настройки → обзор каталога → **Сканировать**
3. Состояние плеера (трек, позиция, громкость) → `config.json`

## Radio (internet streams)

1. **Settings** → поле **Radio · live_streams.sii** → **Обзор…** (файл из ETS2/ATS) → **Загрузить**.  
2. Вкладка **Radio** — станции справа; ошибка/нет файла — **no signal**.  
3. Одновременно с Media играет **только один** источник.

---

## Телеметрия (Funbit + Shared Memory)

TMH поддерживает **два источника** (Настройки → «Источник телеметрии»):

| Режим | Описание |
|-------|----------|
| **auto** (по умолчанию) | Сначала SHM (`Local\SCSTelemetry`), если нет — Funbit HTTP |
| **shm** | Только [scs-sdk-plugin](https://github.com/RenCloud/scs-sdk-plugin) Shared Memory |
| **funbit** | Только [Funbit ets2-telemetry-server](https://github.com/Funbit/ets2-telemetry-server) |

### Funbit
1. Установите Funbit server + плагин  
2. Запустите сервер и игру  
3. URL по умолчанию: `http://127.0.0.1:25555/api/ets2/telemetry`

### Shared Memory (без HTTP-сервера)
1. Установите **scs-sdk-plugin** (RenCloud) в папку `bin/win_x64/plugins` ETS2/ATS  
2. Запустите игру  
3. В TMH: источник **shm** или **auto**

Без игры/плагина: **offline**, **музыка работает**.

### Игровое время и часовые пояса

TMH показывает **реальное игровое время** из телеметрии (то же, что Funbit `game.time`).

Часы **в кабине** ETS2/ATS могут отличаться, если в меню игры включена опция **часовых поясов** (локальное «географическое» время на карте).

**Рекомендация:** при использовании Truck Media Hub **отключите часовые пояса** в настройках игры — тогда кабинные часы и TMH будут совпадать.

---

## PrismTextureStreamer (экран в кабине)

Репозиторий авторов: **[PrismTextureStreamer](https://github.com/Baldywaldy09/PrismTextureStreamer)** (Baldywaldy09).

1. Запустите **Truck Media Hub** (лучше **frameless** + **1920×1080** — в Настройках).  
2. В игре откройте Prism (часто **Ctrl+F8**).  
3. Добавьте GPS / Dashboard / **Custom screen**.  
4. Источник: окно **Truck Media Hub** (по заголовку / exe).  
5. Target resolution ≈ **1920×1080**.

TMH не требует прав администратора и не пишет в системные папки.

Чеклист:

- [ ] Окно стабильно 1920×1080  
- [ ] Frameless без лишней рамки Windows  
- [ ] Игра + Funbit + TMH одновременно без лагов  
- [ ] Media работает без телеметрии  

---

## Экраны

| Экран | Содержание |
|-------|------------|
| **Idle** | Заставка: крупные игровые часы + aero-фон (day/night). **Не в левом меню**, 1-я в цикле Num0 |
| **Home** | Now Playing, Job, Fuel, Truck (крупные виджеты) |
| **Media** | Плейлисты, обложка, seek/controls, vertical volume, drawer треков |
| **Radio** | Internet radio из `live_streams.sii`, станции справа, no signal |
| **OFF** | Чёрный экран, иконка power слева внизу. Только **NumEnter**. Звук pause/resume |
| **Job** | Маршрут, груз, остаток, доход, отдых (`nextRestStopTime`), лимит — **без карты** (map отложена) |
| **Vehicle** | Live dashboard: топливо, speed/gear/cruise, RPM, temps, air, battery, AdBlue |
| **Status** | Износ (SHM `damage.*` / Funbit `wear*`) + заметки |
| **Settings** | Музыка (папка+скан только здесь), Funbit, poll, source, окно, помощь, about |

**Bottom bar:** fuel · speed · CC (если вкл) · job · ETA · rest (если есть) · **свет: P / ближний / дальний**

## Настройки (клавиша `5`)

- Папка музыки + **Сканировать** (не на экране Media)  
- Funbit URL, интервал, источник telemetry  
- Frameless, размер окна (позиция/размер persist)  
- Блок **Помощь · клавиши** и **О приложении**

Файл: `config.json` рядом с exe / в корне при `npm run dev`.

---

## Структура

```
truck-media-hub/
├── src/                 # Frontend
├── src-tauri/           # Rust (media, telemetry, window)
├── music/               # треки (не в git)
├── cache/covers/
├── config.example.json
├── WORK_CONTEXT.md
└── README.md
```

---

## План

1. Shell ✅  
2. Media Core ✅  
3. Telemetry (Funbit) ✅  
4. Polish + Settings + Prism guide ✅  
4b. Shared Memory (scs-sdk-plugin) ✅  
5. Cabin UI redesign (rail, Media, Vehicle, Status, day theme) ✅  
6. Release polish: screenshots, Prism smoke, cover-palette (later)  

Контекст для агента/продолжения: **`WORK_CONTEXT.md`**.

---

## Безопасность

- Сеть: только localhost Funbit (по умолчанию)  
- Без админ-прав  
- Portable: данные рядом с exe  
- Открытый код (MIT)
