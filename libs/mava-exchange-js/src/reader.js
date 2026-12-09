/**
 * Reader for .mediapkg archives — parses manifest.json and decodes each
 * referenced Parquet file back into row objects, keyed by track name.
 */
const yauzl = require('yauzl')
const arrow = require('apache-arrow')
const pq = require('parquet-wasm/node')
const { MAVA_TYPES, checkToolDataModel } = require('./tracks')

function readZipEntry(zipfile, entry) {
  return new Promise((resolve, reject) => {
    zipfile.openReadStream(entry, (err, stream) => {
      if (err) return reject(err)
      const chunks = []
      stream.on('data', (chunk) => chunks.push(chunk))
      stream.on('end', () => resolve(Buffer.concat(chunks)))
      stream.on('error', reject)
    })
  })
}

function readZip(path) {
  return new Promise((resolve, reject) => {
    yauzl.open(path, (err, zipfile) => {
      if (err) return reject(err)
      zipfile.on('error', reject)

      const entriesByName = new Map()
      const readPromises = []

      zipfile.on('entry', (entry) => {
        if (entry.fileName.endsWith('/')) return
        readPromises.push(
          readZipEntry(zipfile, entry).then((buf) => entriesByName.set(entry.fileName, buf))
        )
      })

      zipfile.on('end', () => {
        Promise.all(readPromises)
          .then(() => resolve(entriesByName))
          .catch(reject)
      })
    })
  })
}

/**
 * Decodes rows into plain objects: list<string> `annotations` cells become
 * arrays and INT64 `cluster_id` values (BigInt in Arrow) become numbers.
 */
function rowsFromParquetBuffer(buf) {
  const wasmTable = pq.readParquet(buf)
  const table = arrow.tableFromIPC(wasmTable.intoIPCStream())
  return table.toArray().map((row) => {
    const obj = row.toJSON()
    if (typeof obj.annotations?.toArray === 'function') {
      obj.annotations = obj.annotations.toArray()
    }
    if (typeof obj.cluster_id === 'bigint') obj.cluster_id = Number(obj.cluster_id)
    return obj
  })
}

const KNOWN_TRACK_TYPES = new Set(Object.values(MAVA_TYPES))

/**
 * Returns a track's definition, checked the way mava-exchange 0.3's
 * `track_def()` does: the type must be known and tool_data_model well
 * formed. Like upstream, nothing is checked until a track is asked for, so
 * one malformed track does not stop the others from being read.
 */
function trackDef(manifest, trackName) {
  const track = (manifest.tracks || {})[trackName]
  if (!track) throw new Error(`Track '${trackName}' not defined in manifest`)
  if (!KNOWN_TRACK_TYPES.has(track.type)) {
    throw new Error(`Unknown track type '${track.type}' for track '${trackName}'`)
  }
  try {
    checkToolDataModel(track.tool_data_model)
  } catch (err) {
    throw new Error(`Track '${trackName}': ${err.message}`)
  }
  return track
}

async function readMediaPackage(path) {
  const entriesByName = await readZip(path)
  const manifest = JSON.parse(entriesByName.get('manifest.json').toString('utf8'))

  const videos = manifest.videos.map((video) => {
    const tracks = {}
    for (const [trackName, filePath] of Object.entries(video.files || {})) {
      const track = manifest.tracks[trackName]
      tracks[trackName] = { ...track, rows: rowsFromParquetBuffer(entriesByName.get(filePath)) }
    }
    return { ...video, tracks }
  })

  return { manifest, videos }
}

/** Track metadata only, without decoding the Parquet payloads — for previewing a package's contents. */
async function readManifest(path) {
  const entriesByName = await readZip(path)
  return JSON.parse(entriesByName.get('manifest.json').toString('utf8'))
}

module.exports = { readManifest, readMediaPackage, trackDef }
