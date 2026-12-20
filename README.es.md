# Backup Manifest

<img src="src/assets/icon.svg" alt="Backup Manifest icon" width="112">

[English](README.md) · [Russian](README.ru.md) · [Spanish](README.es.md)

![JavaScript ES modules](https://img.shields.io/badge/JavaScript-ES%20modules-F7DF1E?logo=javascript&logoColor=black)
![Node.js 22+](https://img.shields.io/badge/Node.js-22%2B-339933?logo=nodedotjs&logoColor=white)
![HTML / CSS](https://img.shields.io/badge/UI-HTML%20%2F%20CSS-4472C4)
[![License MIT](https://img.shields.io/badge/License-MIT-22A669)](LICENSE)

Crea manifiestos SHA-256 y verifica copias de seguridad.

![Captura de Backup Manifest](docs/images/preview.jpg)

Autor: [d9911](https://github.com/d9911).

<details>
<summary>Ejecutar</summary>

Windows: `Start.cmd`

macOS / Linux: `sh start.sh`

[Abrir la aplicación](http://127.0.0.1:8824/).

</details>

<details>
<summary>Línea de comandos</summary>

El mismo formato de manifiesto que la herramienta del navegador, para scripts y carpetas grandes:

```sh
node cli.mjs create /path/to/folder --out manifest.json   # escribe un manifiesto (sin --force no sobrescribe)
node cli.mjs verify /path/to/copy --manifest manifest.json # código 0 = igual, 1 = diferencias, 2 = error
node cli.mjs diff old.json new.json                        # compara dos manifiestos
```

Opciones: `--exclude GLOB` (repetible, p. ej. `node_modules`, `*.log`), `--include-root-name`, `--json`, `--show-same`. Ayuda: `node cli.mjs help`. Los enlaces simbólicos se omiten y se informan.

</details>
