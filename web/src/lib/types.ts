// TypeScript mirror of pipeline/smp/contract.py (schema_version "1") and the report
// shape described in CONTRACT.md. Keep field names identical to the Python side.

export type Provenance = "real" | "mock";
export type RunKind = "clean" | "perturbation" | "stress";
export type ThreatModel = "white_box" | "transfer";
export type DetectionStatus = "retained" | "vanished" | "new";

export interface Checksum {
  algorithm: "MD5" | "BLAKE3" | string;
  catalogue_value: string;
  local_value: string | null;
  verified: boolean | null;
}

export interface Chip {
  chip_id: string;
  col_off: number;
  row_off: number;
  width: number;
  height: number;
  /** [west, south, east, north] */
  bounds_lonlat: [number, number, number, number];
  npy: string;
  quicklook: string;
}

export type LonLat = [number, number];
export interface GeoPolygon {
  type: "Polygon";
  coordinates: LonLat[][];
}
export interface GeoMultiPolygon {
  type: "MultiPolygon";
  coordinates: LonLat[][][];
}
export type Footprint = GeoPolygon | GeoMultiPolygon;

export interface Scene {
  schema_version: string;
  scene_id: string;
  aoi: "varna" | "burgas" | "bosphorus" | string;
  aoi_label: string;
  product_name: string;
  platform: string;
  acquired_at: string;
  orbit_direction: "ASCENDING" | "DESCENDING";
  relative_orbit: number;
  polarisations: string[];
  channels: string[];
  units: "dn" | "sigma0_db" | string;
  footprint: Footprint;
  historical_scene_id?: string | null;
  source: string;
  checksums: Checksum[];
  quicklook: string;
  chips: Chip[];
  attribution: string;
  provenance: Provenance;
}

export interface Detection {
  det_id: string;
  x: number;
  y: number;
  w?: number | null;
  h?: number | null;
  lon: number;
  lat: number;
  score: number;
  status?: DetectionStatus | null;
}

export interface Metrics {
  clean_count: number;
  retained: number;
  vanished: number;
  new_false: number;
  vanish_rate: number;
  mean_score_drop: number;
  linf_db?: number | null;
  psnr_db?: number | null;
  match_radius_px: number;
}

export interface SweepPoint {
  strength: number;
  vanish_rate: number;
  new_false: number;
}

export interface Run {
  schema_version: string;
  run_id: string;
  kind: RunKind;
  name: string;
  title: string;
  model_id: string;
  surrogate_model_id?: string | null;
  threat_model?: ThreatModel | null;
  scene_id: string;
  chip_id: string;
  params: Record<string, unknown>;
  survives_product_format?: boolean | null;
  metrics?: Metrics | null;
  sweep: SweepPoint[];
  detections_clean: Detection[];
  detections_after: Detection[];
  images: Partial<Record<"clean" | "after" | "diff", string>>;
  atlas_techniques: string[];
  reproduce: string;
  duration_s: number;
  created_at: string;
  provenance: Provenance;
}

export interface ModelCard {
  model_id: string;
  title: string;
  publisher: string;
  source_url: string;
  license: string;
  architecture: string;
  in_channels: number;
  input_description: string;
  role: "target" | "surrogate" | "fallback";
  third_party: boolean;
  provenance: Provenance;
}

export interface Manifest {
  schema_version: string;
  generated_at: string;
  scenes: string[];
  models: ModelCard[];
  runs: string[];
  headline_run_id?: string | null;
  report?: string | null;
}

// ---------- report/report.json ----------

export type Grade = "A" | "B" | "C" | "D" | "E";

export interface ReportScore {
  test: string;
  grade: Grade | string;
  summary: string;
  run_ids: string[];
}

export interface OperatingLimit {
  test: string;
  safe_up_to: number;
  unit: string;
  note: string;
}

export interface FrameworkItem {
  id: string;
  name: string;
  url?: string;
  evidence_run_ids?: string[];
}

export interface Framework {
  framework: string;
  items?: FrameworkItem[];
  sentence?: string;
}

/** Who acts on a recommendation. */
export type Audience = "operator" | "developer" | "assessor";

export interface Recommendation {
  audience: Audience;
  text: string;
}

export interface Report {
  schema_version: string;
  generated_at: string;
  provenance: Provenance;
  headline: { run_id: string; sentence: string };
  scores: ReportScore[];
  operating_limits: OperatingLimit[];
  frameworks: Framework[];
  defense?: {
    checksum?: { scene_id: string; verified: boolean | null; tamper_detected: boolean | null };
  };
  /** Plain strings come from reports built before recommendations named an audience. */
  recommendations: (Recommendation | string)[];
  attribution?: string;
}

// ---------- swaths.geojson ----------

export interface SwathFeature {
  type: "Feature";
  geometry: Footprint;
  properties: {
    product_name: string;
    platform: string;
    acquired_at: string;
    orbit_direction: string;
    relative_orbit: number;
  };
}

export interface Swaths {
  type: "FeatureCollection";
  features: SwathFeature[];
}

// ---------- everything the site needs, loaded once ----------

export interface SmpData {
  manifest: Manifest;
  scenes: Scene[];
  runs: Run[];
  report: Report | null;
  swaths: Swaths | null;
  hasReportPdf: boolean;
}
