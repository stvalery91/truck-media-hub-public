use serde::{Deserialize, Serialize};

/// UI-facing telemetry (source-agnostic).
#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct NormalizedTelemetry {
    /// funbit | shm | offline
    pub source: String,
    pub connected: bool,
    pub paused: bool,
    pub game_name: String,
    /// Display "HH:MM"
    pub game_time: String,
    pub job: JobInfo,
    pub fuel: FuelInfo,
    pub truck: TruckInfo,
    pub error: Option<String>,
    pub updated_at: String,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct JobInfo {
    pub on_job: bool,
    pub source_city: String,
    pub source_company: String,
    pub dest_city: String,
    pub dest_company: String,
    pub cargo: String,
    /// tonnes
    pub mass_t: f64,
    pub income: i64,
    /// km remaining (nav estimate)
    pub distance_km: f64,
    /// Legacy/display string (locale-neutral). Prefer remaining_minutes on UI.
    pub remaining_time: String,
    /// Remaining delivery/nav time in whole minutes (`None` = unknown).
    #[serde(default)]
    pub remaining_minutes: Option<i64>,
    /// 0..1 progress estimate if available, else null
    pub progress: Option<f64>,
    /// navigation speed limit km/h
    pub speed_limit_kmh: f64,
    /// Legacy/display string (locale-neutral). Prefer rest_minutes on UI.
    pub rest_remaining: String,
    /// Minutes until mandatory rest (`None` = unknown, `Some(0)` = due now).
    #[serde(default)]
    pub rest_minutes: Option<i64>,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct FuelInfo {
    pub amount: f64,
    pub capacity: f64,
    /// 0..100
    pub percent: f64,
    /// km estimate
    pub range_km: f64,
    /// L/100km for display
    pub avg_consumption_l100: f64,
    pub warning: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct TruckInfo {
    pub brand: String,
    pub name: String,
    pub speed_kmh: f64,
    pub odometer_km: f64,
    /// selected gear (SCS: negative = reverse)
    pub gear: i32,
    pub displayed_gear: i32,
    pub cruise_on: bool,
    pub cruise_speed_kmh: f64,
    pub engine_rpm: f64,
    pub adblue: f64,
    pub adblue_capacity: f64,
    pub adblue_warning: bool,
    pub water_temp_c: f64,
    pub oil_temp_c: f64,
    pub oil_pressure: f64,
    pub air_pressure: f64,
    pub air_pressure_warning: bool,
    pub battery_v: f64,
    pub battery_warning: bool,
    /// wear 0..1
    pub wear_engine: f64,
    pub wear_transmission: f64,
    pub wear_cabin: f64,
    pub wear_chassis: f64,
    pub wear_wheels: f64,
    /// outdoor / ambient °C if API provides it (official Funbit/SHM: none)
    pub outside_temp_c: Option<f64>,
    /// cabin lights
    pub lights_parking: bool,
    pub lights_beam_low: bool,
    pub lights_beam_high: bool,
    /// parking brake engaged
    pub park_brake: bool,
    /// hazard / emergency flashers
    pub lights_hazard: bool,
}

impl Default for TruckInfo {
    fn default() -> Self {
        Self {
            brand: String::new(),
            name: String::new(),
            speed_kmh: 0.0,
            odometer_km: 0.0,
            gear: 0,
            displayed_gear: 0,
            cruise_on: false,
            cruise_speed_kmh: 0.0,
            engine_rpm: 0.0,
            adblue: 0.0,
            adblue_capacity: 0.0,
            adblue_warning: false,
            water_temp_c: 0.0,
            oil_temp_c: 0.0,
            oil_pressure: 0.0,
            air_pressure: 0.0,
            air_pressure_warning: false,
            battery_v: 0.0,
            battery_warning: false,
            wear_engine: 0.0,
            wear_transmission: 0.0,
            wear_cabin: 0.0,
            wear_chassis: 0.0,
            wear_wheels: 0.0,
            outside_temp_c: None,
            lights_parking: false,
            lights_beam_low: false,
            lights_beam_high: false,
            park_brake: false,
            lights_hazard: false,
        }
    }
}

impl NormalizedTelemetry {
    pub fn offline() -> Self {
        Self {
            source: "offline".into(),
            connected: false,
            paused: false,
            game_name: String::new(),
            game_time: "--:--".into(),
            job: JobInfo {
                on_job: false,
                source_city: String::new(),
                source_company: String::new(),
                dest_city: String::new(),
                dest_company: String::new(),
                cargo: String::new(),
                mass_t: 0.0,
                income: 0,
                distance_km: 0.0,
                remaining_time: "—".into(),
                remaining_minutes: None,
                progress: None,
                speed_limit_kmh: 0.0,
                rest_remaining: "—".into(),
                rest_minutes: None,
            },
            fuel: FuelInfo {
                amount: 0.0,
                capacity: 0.0,
                percent: 0.0,
                range_km: 0.0,
                avg_consumption_l100: 0.0,
                warning: false,
            },
            truck: TruckInfo::default(),
            error: None,
            updated_at: chrono::Utc::now().to_rfc3339(),
        }
    }
}

pub fn default_funbit_url() -> String {
    "http://127.0.0.1:25555/api/ets2/telemetry".into()
}
