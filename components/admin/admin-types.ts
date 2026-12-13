export type AdminWorkspaceTab = "overview" | "configuration" | "logs";

export type RuleStatus =
  | "NORMAL"
  | "MEDIUM ABNORMAL"
  | "ABNORMAL"
  | "IN PROGRESS"
  | string;

export interface AssessmentData {
  route?: string;
  room_visits?: number;
  lstm_advisory?: string;
  lstm_normal_score?: number;
  lstm_abnormal_score?: number;
  lstm_threshold?: number;
  rule_status?: RuleStatus;
  reason?: string;
  final_prediction?: RuleStatus;
  terminal_output?: string;
  updated_at?: number;
}

export interface SensorData {
  b: number;
  w: number;
  l: number;
  k: number;
  c_pos: string;
  t_spend: number;
  alert: number;
  w_thresh?: number;
  l_thresh?: number;
  k_thresh?: number;
  sensor_enable_b?: number;
  sensor_enable_w?: number;
  sensor_enable_l?: number;
  sensor_enable_k?: number;
  last_transition?: string;
  transition_count?: number;
}

export interface ThresholdConfig {
  washroom: number;
  living_room: number;
  kitchen: number;
}

export interface SystemSettings {
  lstm_enabled: boolean;
  night_window_start: string;
  night_window_end: string;
  bedroom_reset_seconds: number;
  audible_alerts_default: boolean;
}

export interface AlertLogEntry {
  id: string;
  room: string;
  type: string;
  severity: string;
  timestamp: string;
  acknowledged: boolean;
  acknowledgedBy?: string;
}

export interface MovementHistoryItem {
  id: string;
  room: string;
  route: string;
  status: string;
  time: string;
}

export function parsePositiveNumber(value: unknown, fallback: number): number {
  const num = Number(value);
  return Number.isFinite(num) && num > 0 ? num : fallback;
}
