# Turno Noche · ヨルマート

Juego para aprender japonés desde cero hasta N3 trabajando el turno noche de un konbini de Tokio.
Turnos de unos 5 minutos, repaso espaciado (FSRS), historia por episodios, 99 noches en tres temporadas (kana y N5, N4, N3).
Al terminar cada noche de N5, N4 y N3 se abre una lectura larga con preguntas, como la sección de lectura del examen (84 en total).

## Jugar

- **En esta computadora:** doble clic en `jugar.cmd` y se abre `http://localhost:8140/`.
- **En el celular (misma wifi):** doble clic en `jugar-en-el-celular.cmd` y escribir en el celular la dirección que aparece en la ventana.
- **Con voz japonesa sin instalar nada:** `jugar-en-edge.cmd` (Edge trae voces japonesas en línea).
- Hace falta Python 3 instalado (solo para servir los archivos). El juego en sí no tiene dependencias ni paso de compilación.

La partida se guarda en el navegador. En Ajustes se puede exportar e importar.

## Verificar

```
node --test                       # 337 pruebas del motor y del contenido
node tools/validate.mjs --summary # valida las 99 noches
```

Autotest en navegador (usa una partida aparte): `http://localhost:8140/index.html?selftest=2&unit=u30&ep=1&due=30`

## Carpetas

| Carpeta | Qué hay |
|---|---|
| `data/` | El curso: kana, 99 noches (`units/`), personajes, carteles reales |
| `js/core/` | Lógica pura con pruebas: motor del turno, repaso espaciado, dosificación, economía |
| `js/ui/`, `js/ex/`, `js/descanso/` | Pantallas, los 13 tipos de ejercicio, los minijuegos |
| `img/` | Ilustraciones propias (ver `docs/ART-DIRECTION.md`) |
| `content-src/` | Programa de estudios, biblia de la historia, guía de revisión |
| `docs/` | `CHECKLIST.md` (qué está verificado y por qué), `SPEC.md`, `API.md` |
| `tools/` | Validador de contenido y servidor local |

## Publicar

Es un sitio estático con rutas relativas: sirve cualquier hosting de archivos con https (por ejemplo GitHub Pages), copiando esta carpeta tal cual. Con https se puede instalar como app y jugar sin conexión.

## Créditos

Trazos de kana y kanji: [KanjiVG](https://kanjivg.tagaini.net) © 2009-2013 Ulrich Apel, licencia CC BY-SA 3.0 (`data/strokes.json` es una obra derivada bajo la misma licencia; ver `data/strokes.LICENSE.md`).
