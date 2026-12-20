# Backup Manifest

<img src="src/assets/icon.svg" alt="Backup Manifest icon" width="112">

[English](README.md) · [Russian](README.ru.md) · [Spanish](README.es.md)

![JavaScript ES modules](https://img.shields.io/badge/JavaScript-ES%20modules-F7DF1E?logo=javascript&logoColor=black)
![Node.js 22+](https://img.shields.io/badge/Node.js-22%2B-339933?logo=nodedotjs&logoColor=white)
![HTML / CSS](https://img.shields.io/badge/UI-HTML%20%2F%20CSS-4472C4)
[![License MIT](https://img.shields.io/badge/License-MIT-22A669)](LICENSE)

Создание файловых манифестов SHA-256 и проверка резервных копий.

![Скриншот Backup Manifest](docs/images/preview.jpg)

Автор: [d9911](https://github.com/d9911).

<details>
<summary>Запуск</summary>

Windows: `Start.cmd`

macOS / Linux: `sh start.sh`

[Открыть приложение](http://127.0.0.1:8824/).

</details>

<details>
<summary>Командная строка</summary>

Тот же формат манифеста, что и в браузере, для скриптов и больших папок:

```sh
node cli.mjs create /path/to/folder --out manifest.json   # записать манифест (без --force не перезаписывает)
node cli.mjs verify /path/to/copy --manifest manifest.json # код 0 — совпадает, 1 — есть расхождения, 2 — ошибка
node cli.mjs diff old.json new.json                        # сравнить два манифеста
```

Параметры: `--exclude GLOB` (можно повторять, например `node_modules`, `*.log`), `--include-root-name`, `--json`, `--show-same`. Справка: `node cli.mjs help`. Символические ссылки пропускаются и выводятся в отчёте.

</details>
