/**
 * Writer for .mediapkg archives — the JS counterpart of mava-exchange 0.3's
 * `writer.py`. Builds a manifest.json plus one Parquet file per (video,
 * track), zipped together.
 *
 * Parquet encoding: rows are converted to an in-memory Arrow table
 * (apache-arrow), then to Parquet bytes via parquet-wasm — the same
 * arrow-rs/parquet implementation pyarrow itself is built on, so the output
 * is real, spec-compliant Parquet.
 */
const fs = require('fs')
const archiver = require('archiver')
const arrow = require('apache-arrow')
// The published root of parquet-wasm resolves to an ESM build; its `node`
// subpath carries its own `{"type":"commonjs"}` and is plain `require`-able.
const pq = require('parquet-wasm/node')
const { MAVA_TYPES } = require('./tracks')

const MAVA = 'http://example.org/mava/ontology#'

const FORMAT_VERSION = '0.2'

const JSONLD_CONTEXT = {
  '@context': {
    xsd: 'http://www.w3.org/2001/XMLSchema#',
    mava: MAVA,
    start_seconds: { '@id': 'mava:atTime', '@type': 'xsd:decimal' },
    end_seconds: { '@id': 'mava:endTime', '@type': 'xsd:decimal' },
    annotations: { '@id': 'mava:stringValue', '@type': 'xsd:string' },
    numericValue: { '@id': 'mava:numericValue', '@type': 'xsd:decimal' },
    x: { '@id': 'mava:x', '@type': 'xsd:decimal' },
    y: { '@id': 'mava:y', '@type': 'xsd:decimal' },
    w: { '@id': 'mava:width', '@type': 'xsd:decimal' },
    h: { '@id': 'mava:height', '@type': 'xsd:decimal' },
    det_score: { '@id': 'mava:detectionScore', '@type': 'xsd:decimal' },
    cluster_id: { '@id': 'mava:clusterId', '@type': 'xsd:integer' },
    label: { '@id': 'mava:identityLabel', '@type': 'xsd:string' }
  }
}

/** Arrow type for a column of the given track type (SPEC.md §7 column types). */
function arrowTypeForColumn(column, trackType) {
  if (column === 'annotations') {
    return trackType === MAVA_TYPES.ANNOTATION_LIST
      ? new arrow.List(arrow.Field.new('element', new arrow.Utf8(), true))
      : new arrow.Utf8()
  }
  if (trackType === MAVA_TYPES.REGION && column === 'cluster_id') return new arrow.Int64()
  if (trackType === MAVA_TYPES.REGION && column === 'label') return new arrow.Utf8()
  // start_seconds, end_seconds and dimension columns are DOUBLE.
  return new arrow.Float64()
}

/** Builds an Arrow table from row objects, one column per `track.columns`, in that order. */
function rowsToArrowTable(rows, track) {
  const vectors = {}
  for (const column of track.columns) {
    const type = arrowTypeForColumn(column, track.type)
    const values = rows.map((r) => {
      const v = r[column] === undefined ? null : r[column]
      return v !== null && arrow.DataType.isInt(type) ? BigInt(v) : v
    })
    vectors[column] = arrow.vectorFromArray(values, type)
  }
  return new arrow.Table(vectors)
}

/** Throws unless every number in the manifest is finite, as JSON cannot hold NaN or infinity. */
function manifestToJson(manifest) {
  return JSON.stringify(
    manifest,
    (key, value) => {
      if (typeof value === 'number' && !Number.isFinite(value)) {
        throw new Error(
          'Manifest contains a non-finite number (NaN or infinity), which JSON cannot ' +
            'represent. Check numeric video metadata such as fps and duration_seconds.'
        )
      }
      return value
    },
    2
  )
}

function rowsToParquetBytes(rows, track) {
  const table = rowsToArrowTable(rows, track)
  const ipcBytes = arrow.tableToIPC(table, 'stream')
  const wasmTable = pq.Table.fromIPCStream(ipcBytes)
  const writerProperties = new pq.WriterPropertiesBuilder()
    .setCompression(pq.Compression.SNAPPY)
    .build()
  return pq.writeParquet(wasmTable, writerProperties)
}

class MediaPackageWriter {
  /**
   * @param {string} path Output path for the .mediapkg file.
   * @param {object} [opts]
   * @param {string} [opts.description] Human-readable corpus description.
   * @param {Date} [opts.created] Creation timestamp; defaults to now.
   */
  constructor(path, { description = '', created } = {}) {
    this.path = path
    this.description = description
    this.created = created
    this._videos = new Map() // videoId -> metadata
    this._tracks = new Map() // trackName -> track def
    this._data = new Map() // videoId -> Map(trackName -> rows)
  }

  addVideo(videoId, src, { title, durationSeconds, width, height, fps } = {}) {
    if (this._videos.has(videoId)) throw new Error(`Video '${videoId}' already added`)
    this._videos.set(videoId, {
      id: videoId,
      src,
      ...(title ? { title } : {}),
      ...(width != null ? { width } : {}),
      ...(height != null ? { height } : {}),
      ...(fps != null ? { fps } : {}),
      ...(durationSeconds ? { duration_seconds: durationSeconds } : {})
    })
    this._data.set(videoId, new Map())
    return this
  }

  /**
   * @param {string} videoId Must have been registered with addVideo().
   * @param {object} track Track definition from tracks.js.
   * @param {object[]} rows Row objects keyed by the track's column names.
   *   `annotations` is a string, or an array of strings for AnnotationListSeries.
   */
  addTrack(videoId, track, rows) {
    if (!this._videos.has(videoId)) {
      throw new Error(`Unknown video '${videoId}'. Call addVideo() first.`)
    }
    const existing = this._tracks.get(track.name)
    if (existing) {
      if (JSON.stringify(existing.toManifest()) !== JSON.stringify(track.toManifest())) {
        throw new Error(
          `Track '${track.name}' was already added with a different definition. ` +
            'Track definitions must be consistent across videos.'
        )
      }
    } else {
      this._tracks.set(track.name, track)
    }
    const missing = track.columns.filter((c) => rows.some((r) => !(c in r)))
    if (missing.length) {
      throw new Error(
        `Rows for track '${track.name}' are missing columns: ${missing.sort().join(', ')}`
      )
    }
    this._data.get(videoId).set(track.name, rows)
    return this
  }

  _buildManifest(filesMap, created) {
    return {
      context: JSONLD_CONTEXT,
      created: created.toISOString(),
      description: this.description,
      ontology: MAVA,
      tracks: Object.fromEntries(
        [...this._tracks].map(([name, track]) => [name, track.toManifest()])
      ),
      version: FORMAT_VERSION,
      videos: [...this._videos.entries()].map(([videoId, meta]) => ({
        ...meta,
        files: filesMap[videoId] || {}
      }))
    }
  }

  async write() {
    if (this._videos.size === 0) throw new Error('No videos added — nothing to write.')

    const created = this.created ? new Date(this.created) : new Date()

    const filesMap = {}
    for (const [videoId, tracks] of this._data) {
      filesMap[videoId] = {}
      for (const trackName of tracks.keys()) {
        filesMap[videoId][trackName] = `${videoId}/${trackName}.parquet`
      }
    }
    // Encode the manifest before opening the archive, so a manifest that
    // cannot be written leaves no partial file behind.
    const manifestJson = manifestToJson(this._buildManifest(filesMap, created))

    const output = fs.createWriteStream(this.path)
    const archive = archiver('zip', { zlib: { level: 9 } })
    const finished = new Promise((resolve, reject) => {
      output.on('close', resolve)
      output.on('error', reject)
      archive.on('error', reject)
    })
    archive.pipe(output)

    for (const [videoId, tracks] of this._data) {
      for (const [trackName, rows] of tracks) {
        const buf = rowsToParquetBytes(rows, this._tracks.get(trackName))
        archive.append(Buffer.from(buf), { date: created, name: filesMap[videoId][trackName] })
      }
    }
    archive.append(manifestJson, { date: created, name: 'manifest.json' })

    await archive.finalize()
    await finished
  }
}

module.exports = { MediaPackageWriter }
