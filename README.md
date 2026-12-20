# Backup Manifest

<img src="src/assets/icon.svg" alt="Backup Manifest icon" width="112">

[English](README.md) · [Russian](README.ru.md) · [Spanish](README.es.md)

![JavaScript ES modules](https://img.shields.io/badge/JavaScript-ES%20modules-F7DF1E?logo=javascript&logoColor=black)
![Node.js 22+](https://img.shields.io/badge/Node.js-22%2B-339933?logo=nodedotjs&logoColor=white)
![HTML / CSS](https://img.shields.io/badge/UI-HTML%20%2F%20CSS-4472C4)
[![License MIT](https://img.shields.io/badge/License-MIT-22A669)](LICENSE)

Create SHA-256 file manifests and verify backup copies.

![Backup Manifest screenshot](docs/images/preview.jpg)

Author: [d9911](https://github.com/d9911).

<details>
<summary>Run</summary>

Windows: `Start.cmd`

macOS / Linux: `sh start.sh`

[Open the app](http://127.0.0.1:8824/).

</details>

<details>
<summary>Command line</summary>

Same manifest format as the browser tool, for scripts and large folders:

```sh
node cli.mjs create /path/to/folder --out manifest.json   # write a manifest (never overwrites without --force)
node cli.mjs verify /path/to/copy --manifest manifest.json # exit 0 = identical, 1 = differences, 2 = error
node cli.mjs diff old.json new.json                        # compare two manifests
```

Options: `--exclude GLOB` (repeatable, e.g. `node_modules`, `*.log`), `--include-root-name`, `--json`, `--show-same`. Run `node cli.mjs help` for details. Symbolic links are skipped and reported.

</details>
