const { workerData, parentPort } = require('worker_threads')
const mava = require('mava-exchange-js')
import { readableTracks, vianMetadata } from './mediapkg_import_helpers'

// Tag tracks (ANNOTATION_LIST) aren't separately selectable — they're pulled
// in automatically as vocabulary of their parent shots track, same as on export.
// VIAN has no timeline for REGION tracks, so they aren't offered.
const listMediaPkgTracks = async (mediaPkgFile) => {
  const manifest = await mava.readManifest(mediaPkgFile)
  return readableTracks(manifest, manifest.tracks)
    .filter(
      ([, track]) =>
        track.type !== mava.MAVA_TYPES.ANNOTATION_LIST && track.type !== mava.MAVA_TYPES.REGION
    )
    .map(([trackName, track]) => ({
      kind: vianMetadata(track).kind || null,
      name: vianMetadata(track).name || trackName,
      trackName
    }))
}

console.log('Started mediapkg track listing worker')

listMediaPkgTracks(workerData.mediaPkgFile)
  .then((tracks) => {
    parentPort.postMessage(tracks)
  })
  .catch((err) => {
    throw err
  })
