/**
 * Track definitions for annotation data — the JS counterpart of
 * mava-exchange 0.3's `tracks.py`. A track describes one Parquet file inside a
 * `.mediapkg` archive; each builder here returns a plain object with a
 * `columns` array and a `toManifest()` method producing the same shape as
 * the Python library's `to_dict()`.
 */

const MAVA_TYPES = {
  OBSERVATION: 'mava:ObservationSeries',
  ANNOTATION: 'mava:AnnotationSeries',
  ANNOTATION_LIST: 'mava:AnnotationListSeries',
  REGION: 'mava:RegionSeries'
}

const isObject = (v) => typeof v === 'object' && v !== null && !Array.isArray(v)

/** Optional hierarchy / provenance edges, emitted only when present. */
function relations({ parent, derivedFrom, method } = {}) {
  const rel = {}
  if (parent != null) rel.parent = parent
  if (derivedFrom && derivedFrom.length) rel.derived_from = [...derivedFrom]
  if (method != null) rel.method = method
  return rel
}

/** Throws unless every number in a JSON value is finite. */
function assertFiniteJson(value, where) {
  if (typeof value === 'number' && !Number.isFinite(value)) {
    throw new Error(`${where} must contain only JSON values (no NaN or infinity)`)
  }
  if (value !== null && typeof value === 'object') {
    for (const v of Object.values(value)) assertFiniteJson(v, where)
  }
}

/**
 * Validates a tool_data_model and returns an independent copy, or null when
 * it is absent or empty. Names must be strings that are not empty or
 * whitespace-only, and each value must be an object holding only JSON values.
 */
function checkToolDataModel(value) {
  if (value == null) return null
  if (!isObject(value)) throw new TypeError('tool_data_model must be an object')
  const result = {}
  for (const [name, entry] of Object.entries(value)) {
    if (!name.trim()) {
      throw new Error(`tool_data_model names must be non-empty strings, got '${name}'`)
    }
    if (!isObject(entry)) throw new TypeError(`tool_data_model['${name}'] must be an object`)
    assertFiniteJson(entry, `tool_data_model['${name}']`)
    result[name] = JSON.parse(JSON.stringify(entry))
  }
  return Object.keys(result).length ? result : null
}

function checkDescription(name, description) {
  if (typeof description !== 'string') {
    throw new TypeError(`Track '${name}': description is required and must be a string`)
  }
}

function toolDataModelManifest(toolDataModel) {
  return toolDataModel ? { tool_data_model: JSON.parse(JSON.stringify(toolDataModel)) } : {}
}

/** Describes one measured quantity (column) within an ObservationSeries or RegionSeries. */
function dimensionSpec(name, description = '', range = '') {
  return { description, name, range }
}

function dimensionsManifest(dimensions) {
  const out = {}
  for (const d of dimensions) {
    out[d.name] = { description: d.description || '', ...(d.range ? { range: d.range } : {}) }
  }
  return out
}

/** Dense, regularly-sampled numeric time series (e.g. emotion scores). */
function observationSeries({
  name,
  description,
  dimensions,
  samplingInterval,
  parent,
  derivedFrom,
  method,
  toolDataModel
}) {
  checkDescription(name, description)
  const tdm = checkToolDataModel(toolDataModel)
  const columns = ['start_seconds', ...dimensions.map((d) => d.name)]
  return {
    columns,
    name,
    type: MAVA_TYPES.OBSERVATION,
    toManifest: () => ({
      type: MAVA_TYPES.OBSERVATION,
      description,
      ...relations({ derivedFrom, method, parent }),
      columns,
      dimensions: dimensionsManifest(dimensions),
      ...(samplingInterval != null ? { sampling_interval_seconds: samplingInterval } : {}),
      ...toolDataModelManifest(tdm)
    })
  }
}

function intervalSeries(type, { name, description, parent, derivedFrom, method, toolDataModel }) {
  checkDescription(name, description)
  const tdm = checkToolDataModel(toolDataModel)
  const columns = ['start_seconds', 'end_seconds', 'annotations']
  return {
    columns,
    name,
    type,
    toManifest: () => ({
      type,
      description,
      ...relations({ derivedFrom, method, parent }),
      columns,
      ...toolDataModelManifest(tdm)
    })
  }
}

/** Sparse interval annotations with a single string value per segment. */
function annotationSeries(opts) {
  return intervalSeries(MAVA_TYPES.ANNOTATION, opts)
}

/** Sparse interval annotations with multiple string values per segment. */
function annotationListSeries(opts) {
  return intervalSeries(MAVA_TYPES.ANNOTATION_LIST, opts)
}

/**
 * Spatial detections (bounding boxes), one row per detection. Geometry
 * dimensions are normalized to [0,1] of the frame; every row also carries
 * `cluster_id` and an optional `label`.
 */
function regionSeries({
  name,
  description,
  dimensions,
  samplingInterval,
  parent,
  derivedFrom,
  method,
  toolDataModel
}) {
  checkDescription(name, description)
  const tdm = checkToolDataModel(toolDataModel)
  const columns = ['start_seconds', ...dimensions.map((d) => d.name), 'cluster_id', 'label']
  return {
    columns,
    name,
    type: MAVA_TYPES.REGION,
    toManifest: () => ({
      type: MAVA_TYPES.REGION,
      description,
      ...relations({ derivedFrom, method, parent }),
      columns,
      dimensions: dimensionsManifest(dimensions),
      ...(samplingInterval != null ? { sampling_interval_seconds: samplingInterval } : {}),
      ...toolDataModelManifest(tdm)
    })
  }
}

module.exports = {
  MAVA_TYPES,
  annotationListSeries,
  annotationSeries,
  checkToolDataModel,
  dimensionSpec,
  observationSeries,
  regionSeries
}
