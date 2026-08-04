Truck Media Hub 1.0.0 — portable (first public release)

ЗАПУСК
  Дважды щёлкните truck-media-hub.exe
  (нужен WebView2 — обычно уже есть в Windows 10/11)
  Settings (7) → язык, музыка, radio, сканирование → Сохранить

WINDOWS DEFENDER
  Файл может определяться Windows Defender как подозрительный
  (ложное срабатывание). Это нормально для новых программ без
  цифровой подписи. Можете добавить в исключения.

ЯЗЫК / LANGUAGE
  Settings → Language: en / ru / zh / es / tr
  Папка locales/ рядом с exe — можно править JSON

ПАПКА
  music/              — демо-плейлисты (EDM, POP, ROCK)
  live_streams.sii    — интернет-радио (формат ETS2)
  config.json         — создаётся при первом запуске
  media_db.json       — кэш библиотеки после сканирования
  cache/covers/       — обложки

ПРАВА НА МУЗЫКУ
  См. MUSIC_RIGHTS.md и раздел Settings → «Права и использование».
  Авторство: AIDOLLOID — https://www.aidolloid.ru/ru
             https://aidolloid.vercel.app/ru/

  Для личного и некоммерческого использования — можете свободно слушать,
  делиться, использовать на трансляциях с обязательным указанием авторства
  (AIDOLLOID + ссылка на сайт).

  Коммерческое использование (монетизация, реклама, продажа, использование
  в своих проектах с целью получения прибыли) — только с письменного
  разрешения правообладателя.

  Согласно правилам Suno, правообладатель обладает полными коммерческими
  правами на треки. Спасибо за понимание.

ПРИЛОЖЕНИЕ (код)
  MIT — см. LICENSE

АВТОР TMH
  Валерий 10AVOID — https://goga.zone/u/10avoid

TELEMETRY (опционально)
  Funbit: https://github.com/Funbit/ets2-telemetry-server
  SHM:    https://github.com/RenCloud/scs-sdk-plugin
  Подробнее — README.md

PRISM (экран в кабине)
  https://github.com/Baldywaldy09/PrismTextureStreamer
  Frameless в Settings, 1920×1080, захват окна TMH
