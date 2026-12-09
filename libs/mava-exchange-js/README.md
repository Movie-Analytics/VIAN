# mava-exchange-js

A small, self-contained JavaScript/Node port of the
[mava-exchange](https://github.com/sdsc-ordes/mava-exchange) `.mediapkg`
interchange format for video annotations. It exists so VIAN can write
`.mediapkg` packages directly from its Electron main process, without a
Python runtime dependency.

This package deliberately knows nothing about VIAN. It only deals in generic
tracks, rows, and video metadata, matching the vocabulary of the upstream
Python library (`ObservationSeries`, `AnnotationSeries`,
`AnnotationListSeries`, ...). It is kept in its own directory with its own
`package.json` so it can be lifted out into a standalone package later.

## Scope

Matches mava-exchange 0.3 (format version `0.2`).

Implements:

- `manifest.json` construction (JSON-LD context + track defs + video list),
  matching the upstream writer, including `tool_data_model`.
- Track types: `ObservationSeries`, `AnnotationSeries`,
  `AnnotationListSeries`, `RegionSeries`.
- Parquet encoding/decoding (via `apache-arrow` + `parquet-wasm`) and ZIP
  packaging/unpacking (via `archiver` / `yauzl`).
- Reading a `.mediapkg` archive back into `{ manifest, videos }`, with each
  video's tracks resolved to row objects (`readMediaPackage`).
- The checks the upstream writer and reader make: every track needs a
  description, rows must have every declared column, and the manifest must not
  contain NaN or infinity. Like upstream's `track_def()`, `trackDef(manifest,
  name)` checks one track on request (known type, well-formed
  `tool_data_model`); reading a package does not check them all up front.

Not implemented (not needed by VIAN today): RDF/JSON-LD export, validation.

Screenshots (a single marked frame) are written as `AnnotationSeries` rows
spanning exactly that one frame's duration (`start_seconds` to
`start_seconds + 1/fps`), rather than as a new track type.

## `tool_data_model`

Every track builder accepts an optional `toolDataModel` object, written to
the track's manifest entry as `tool_data_model`: one entry per tool, keyed by
tool name, whose content that tool defines. VIAN writes its own entry under
`vian`, holding the track's original (cased) display name and, for screenshot
tracks, `kind: "screenshots"`, so its importer can regenerate the frames
instead of importing the track as a plain shots timeline. Tag tracks also
carry the whole vocabulary (`vocabulary: { id, categories: [{ name, tags }] }`),
so unused categories and tags are kept and timelines sharing a vocabulary
share it again on import. The reader returns
other tools' entries unchanged.
