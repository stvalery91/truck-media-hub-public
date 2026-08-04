//! Funbit ets2-telemetry-server REST client.
//! GET http://127.0.0.1:25555/api/ets2/telemetry

use chrono::Utc;
use serde::Deserialize;
use serde_json::Value;

use super::models::{FuelInfo, JobInfo, NormalizedTelemetry, TruckInfo};

#[derive(Debug, Deserialize)]
struct FunbitRoot {
    #[serde(default)]
    game: FunbitGame,
    #[serde(default)]
    truck: FunbitTruck,
    #[serde(default)]
    trailer: FunbitTrailer,
    #[serde(default)]
    job: FunbitJob,
    #[serde(default)]
    navigation: FunbitNav,
}

#[derive(Debug, Default, Deserialize)]
#[serde(rename_all = "camelCase")]
struct FunbitGame {
    #[serde(default)]
    connected: bool,
    #[serde(default)]
    paused: bool,
    #[serde(default)]
    game_name: Option<String>,
    #[serde(default)]
    time: Option<String>,
    /// Fatigue: relative remaining time before rest is required (Funbit Telemetry.md)
    #[serde(default)]
    next_rest_stop_time: Option<String>,
}

#[derive(Debug, Default, Deserialize)]
#[serde(rename_all = "camelCase")]
struct FunbitTruck {
    #[serde(default)]
    make: Option<String>,
    #[serde(default)]
    brand: Option<String>,
    #[serde(default)]
    model: Option<String>,
    #[serde(default)]
    speed: f64,
    #[serde(default)]
    fuel: f64,
    #[serde(default)]
    fuel_capacity: f64,
    #[serde(default)]
    fuel_average_consumption: f64,
    #[serde(default)]
    fuel_warning_on: bool,
    #[serde(default)]
    odometer: f64,
    #[serde(default, deserialize_with = "de_i32_flex")]
    gear: i32,
    #[serde(default, deserialize_with = "de_i32_flex")]
    displayed_gear: i32,
    #[serde(default)]
    cruise_control_on: bool,
    #[serde(default, deserialize_with = "de_f64_flex")]
    cruise_control_speed: f64,
    #[serde(default, deserialize_with = "de_f64_flex")]
    engine_rpm: f64,
    #[serde(default, deserialize_with = "de_f64_flex")]
    adblue: f64,
    #[serde(default, deserialize_with = "de_f64_flex")]
    adblue_capacity: f64,
    #[serde(default)]
    adblue_warning_on: bool,
    #[serde(default, deserialize_with = "de_f64_flex")]
    water_temperature: f64,
    #[serde(default, deserialize_with = "de_f64_flex")]
    oil_temperature: f64,
    #[serde(default, deserialize_with = "de_f64_flex")]
    oil_pressure: f64,
    #[serde(default, deserialize_with = "de_f64_flex")]
    air_pressure: f64,
    #[serde(default)]
    air_pressure_warning_on: bool,
    #[serde(default, deserialize_with = "de_f64_flex")]
    battery_voltage: f64,
    #[serde(default)]
    battery_voltage_warning_on: bool,
    #[serde(default, deserialize_with = "de_f64_flex")]
    wear_engine: f64,
    #[serde(default, deserialize_with = "de_f64_flex")]
    wear_transmission: f64,
    #[serde(default, deserialize_with = "de_f64_flex")]
    wear_cabin: f64,
    #[serde(default, deserialize_with = "de_f64_flex")]
    wear_chassis: f64,
    #[serde(default, deserialize_with = "de_f64_flex")]
    wear_wheels: f64,
    #[serde(default)]
    lights_parking_on: bool,
    #[serde(default)]
    lights_beam_low_on: bool,
    #[serde(default)]
    lights_beam_high_on: bool,
    /// Funbit: parkBrakeOn
    #[serde(default)]
    park_brake_on: bool,
    /// Funbit has no dedicated hazard flag — both blinkers on ≈ hazards
    #[serde(default)]
    blinker_left_on: bool,
    #[serde(default)]
    blinker_right_on: bool,
}

#[derive(Debug, Default, Deserialize)]
#[serde(rename_all = "camelCase")]
struct FunbitTrailer {
    #[serde(default)]
    attached: bool,
    #[serde(default)]
    name: Option<String>,
    #[serde(default)]
    mass: f64,
    #[serde(default, deserialize_with = "de_f64_flex")]
    #[allow(dead_code)]
    wear: f64,
}

#[derive(Debug, Default, Deserialize)]
#[serde(rename_all = "camelCase")]
struct FunbitJob {
    /// Funbit may send int or float depending on version/skin.
    #[serde(default, deserialize_with = "de_i64_flex")]
    income: i64,
    #[serde(default)]
    remaining_time: Option<String>,
    #[serde(default)]
    source_city: Option<String>,
    #[serde(default)]
    source_company: Option<String>,
    #[serde(default)]
    destination_city: Option<String>,
    #[serde(default)]
    destination_company: Option<String>,
    #[serde(default)]
    cargo: Option<String>,
    #[serde(default, deserialize_with = "de_opt_f64_flex")]
    cargo_mass: Option<f64>,
    #[serde(default, deserialize_with = "de_opt_f64_flex")]
    mass: Option<f64>,
}

#[derive(Debug, Default, Deserialize)]
#[serde(rename_all = "camelCase")]
struct FunbitNav {
    /// meters (number)
    #[serde(default, deserialize_with = "de_f64_flex")]
    estimated_distance: f64,
    /// Funbit often sends ISO-like string (`0001-01-01T01:23:00Z`), not seconds.
    #[serde(default)]
    estimated_time: Option<Value>,
    #[serde(default, deserialize_with = "de_f64_flex")]
    #[allow(dead_code)]
    speed_limit: f64,
}

fn de_f64_flex<'de, D>(deserializer: D) -> Result<f64, D::Error>
where
    D: serde::Deserializer<'de>,
{
    let v = Value::deserialize(deserializer)?;
    Ok(value_as_f64(&v).unwrap_or(0.0))
}

fn de_opt_f64_flex<'de, D>(deserializer: D) -> Result<Option<f64>, D::Error>
where
    D: serde::Deserializer<'de>,
{
    let v = Option::<Value>::deserialize(deserializer)?;
    Ok(v.and_then(|x| value_as_f64(&x)))
}

fn de_i64_flex<'de, D>(deserializer: D) -> Result<i64, D::Error>
where
    D: serde::Deserializer<'de>,
{
    let v = Value::deserialize(deserializer)?;
    Ok(value_as_f64(&v).map(|f| f as i64).unwrap_or(0))
}

fn de_i32_flex<'de, D>(deserializer: D) -> Result<i32, D::Error>
where
    D: serde::Deserializer<'de>,
{
    let v = Value::deserialize(deserializer)?;
    Ok(value_as_f64(&v).map(|f| f as i32).unwrap_or(0))
}

fn value_as_f64(v: &Value) -> Option<f64> {
    match v {
        Value::Number(n) => n.as_f64(),
        Value::String(s) => s.parse().ok(),
        Value::Bool(b) => Some(if *b { 1.0 } else { 0.0 }),
        Value::Null => None,
        _ => None,
    }
}

fn s(opt: &Option<String>) -> String {
    opt.as_ref()
        .map(|x| x.trim().to_string())
        .filter(|x| !x.is_empty())
        .unwrap_or_default()
}

/// Funbit game.time looks like `0001-01-08T21:09:00Z` → `21:09`
fn parse_game_clock(time: &Option<String>) -> String {
    let Some(raw) = time.as_ref() else {
        return "--:--".into();
    };
    if let Some(tpos) = raw.find('T') {
        let rest = &raw[tpos + 1..];
        if rest.len() >= 5 {
            return rest[..5].to_string();
        }
    }
    if raw.len() >= 5 && raw.as_bytes().get(2) == Some(&b':') {
        return raw[..5].to_string();
    }
    "--:--".into()
}

/// Parse Funbit pseudo-duration date `0001-01-01THH:MM:SSZ` → total seconds.
fn iso_duration_seconds(raw: &str) -> Option<f64> {
    let tpos = raw.find('T')?;
    let rest = &raw[tpos + 1..];
    if rest.len() < 8 {
        return None;
    }
    let hh: f64 = rest[0..2].parse().ok()?;
    let mm: f64 = rest[3..5].parse().ok()?;
    let ss: f64 = rest[6..8].parse().ok()?;
    Some(hh * 3600.0 + mm * 60.0 + ss)
}

/// Locale-neutral duration string (UI reformats via remaining_minutes / rest_minutes).
fn format_hms_from_seconds(total: f64) -> String {
    if total <= 0.0 {
        return "—".into();
    }
    let total = total.round() as i64;
    let h = total / 3600;
    let m = (total % 3600) / 60;
    if h > 0 {
        format!("{h}h {m:02}m")
    } else if m > 0 {
        format!("{m}m")
    } else {
        format!("{total}s")
    }
}

fn minutes_from_seconds(total: f64) -> Option<i64> {
    if total < 0.0 {
        return None;
    }
    Some((total / 60.0).round() as i64)
}

/// Funbit game.nextRestStopTime is a duration-like date "0001-01-01THH:MM:SSZ".
fn format_rest_remaining(raw: &Option<String>) -> (String, Option<i64>) {
    let Some(s) = raw else {
        return ("—".into(), None);
    };
    if let Some(secs) = iso_duration_seconds(s) {
        if secs <= 0.0 {
            return ("now".into(), Some(0));
        }
        return (format_hms_from_seconds(secs), minutes_from_seconds(secs));
    }
    ("—".into(), None)
}

/// remainingTime / estimatedTime may be ISO string or numeric seconds.
fn format_remaining(remaining: &Option<String>, estimated_time: &Option<Value>) -> (String, Option<i64>) {
    if let Some(raw) = remaining {
        if let Some(secs) = iso_duration_seconds(raw) {
            if secs > 0.0 {
                return (format_hms_from_seconds(secs), minutes_from_seconds(secs));
            }
        }
    }
    if let Some(v) = estimated_time {
        match v {
            Value::Number(n) => {
                if let Some(secs) = n.as_f64() {
                    return (format_hms_from_seconds(secs), minutes_from_seconds(secs));
                }
            }
            Value::String(s) => {
                if let Some(secs) = iso_duration_seconds(s) {
                    return (format_hms_from_seconds(secs), minutes_from_seconds(secs));
                }
                if let Ok(secs) = s.parse::<f64>() {
                    return (format_hms_from_seconds(secs), minutes_from_seconds(secs));
                }
            }
            _ => {}
        }
    }
    ("—".into(), None)
}

fn normalize(raw: FunbitRoot) -> NormalizedTelemetry {
    let connected = raw.game.connected;
    let on_job = raw.trailer.attached
        || !s(&raw.job.destination_city).is_empty()
        || !s(&raw.job.cargo).is_empty();

    let capacity = raw.truck.fuel_capacity.max(0.0);
    let amount = raw.truck.fuel.max(0.0);
    let percent = if capacity > 0.0 {
        (amount / capacity * 100.0).clamp(0.0, 100.0)
    } else {
        0.0
    };

    // SCS fuelAverageConsumption is typically L/km
    let cons_l_per_km = raw.truck.fuel_average_consumption.max(0.0);
    let avg_l100 = cons_l_per_km * 100.0;
    let range_km = if cons_l_per_km > 1e-6 {
        amount / cons_l_per_km
    } else {
        0.0
    };

    let mass_kg = raw
        .job
        .mass
        .or(raw.job.cargo_mass)
        .unwrap_or(raw.trailer.mass)
        .max(0.0);
    let mass_t = mass_kg / 1000.0;

    let distance_km = (raw.navigation.estimated_distance.max(0.0) / 1000.0).max(0.0);

    let brand = {
        let b = s(&raw.truck.brand);
        if !b.is_empty() {
            b
        } else {
            s(&raw.truck.make)
        }
    };

    let cargo = {
        let c = s(&raw.job.cargo);
        if !c.is_empty() {
            c
        } else {
            s(&raw.trailer.name)
        }
    };

    let (remaining_time, remaining_minutes) = if connected {
        format_remaining(&raw.job.remaining_time, &raw.navigation.estimated_time)
    } else {
        ("—".into(), None)
    };
    let (rest_remaining, rest_minutes) = if connected {
        format_rest_remaining(&raw.game.next_rest_stop_time)
    } else {
        ("—".into(), None)
    };

    NormalizedTelemetry {
        source: if connected {
            "funbit".into()
        } else {
            // HTTP ok but game not attached — still "funbit" source, connected=false
            "funbit".into()
        },
        connected,
        paused: raw.game.paused,
        game_name: s(&raw.game.game_name),
        game_time: if connected {
            parse_game_clock(&raw.game.time)
        } else {
            "--:--".into()
        },
        job: JobInfo {
            on_job: connected && on_job,
            source_city: s(&raw.job.source_city),
            source_company: s(&raw.job.source_company),
            dest_city: s(&raw.job.destination_city),
            dest_company: s(&raw.job.destination_company),
            cargo,
            mass_t,
            income: raw.job.income.max(0),
            distance_km,
            remaining_time,
            remaining_minutes,
            progress: None,
            speed_limit_kmh: raw.navigation.speed_limit.max(0.0),
            rest_remaining,
            rest_minutes,
        },
        fuel: FuelInfo {
            amount,
            capacity,
            percent,
            range_km,
            avg_consumption_l100: avg_l100,
            warning: raw.truck.fuel_warning_on || (connected && percent > 0.0 && percent < 15.0),
        },
        truck: TruckInfo {
            brand,
            name: s(&raw.truck.model),
            speed_kmh: raw.truck.speed.abs(),
            odometer_km: raw.truck.odometer,
            gear: raw.truck.gear,
            displayed_gear: if raw.truck.displayed_gear != 0 {
                raw.truck.displayed_gear
            } else {
                raw.truck.gear
            },
            cruise_on: raw.truck.cruise_control_on,
            cruise_speed_kmh: raw.truck.cruise_control_speed.abs(),
            engine_rpm: raw.truck.engine_rpm.max(0.0),
            adblue: raw.truck.adblue.max(0.0),
            adblue_capacity: raw.truck.adblue_capacity.max(0.0),
            adblue_warning: raw.truck.adblue_warning_on,
            water_temp_c: raw.truck.water_temperature,
            oil_temp_c: raw.truck.oil_temperature,
            oil_pressure: raw.truck.oil_pressure,
            air_pressure: raw.truck.air_pressure,
            air_pressure_warning: raw.truck.air_pressure_warning_on,
            battery_v: raw.truck.battery_voltage,
            battery_warning: raw.truck.battery_voltage_warning_on,
            wear_engine: raw.truck.wear_engine.clamp(0.0, 1.0),
            wear_transmission: raw.truck.wear_transmission.clamp(0.0, 1.0),
            wear_cabin: raw.truck.wear_cabin.clamp(0.0, 1.0),
            wear_chassis: raw.truck.wear_chassis.clamp(0.0, 1.0),
            wear_wheels: raw.truck.wear_wheels.clamp(0.0, 1.0),
            outside_temp_c: None, // Funbit has no outdoor ambient temp in official API
            lights_parking: raw.truck.lights_parking_on,
            lights_beam_low: raw.truck.lights_beam_low_on,
            lights_beam_high: raw.truck.lights_beam_high_on,
            park_brake: raw.truck.park_brake_on,
            lights_hazard: raw.truck.blinker_left_on && raw.truck.blinker_right_on,
        },
        error: None,
        updated_at: Utc::now().to_rfc3339(),
    }
}

/// Candidate URLs: config first, then IPv4-safe fallbacks.
pub fn funbit_url_candidates(configured: &str) -> Vec<String> {
    let mut out = Vec::new();
    let cfg = configured.trim();
    if !cfg.is_empty() {
        out.push(cfg.to_string());
        // If user/config has localhost, also try 127.0.0.1 (IPv6 localhost issues on Windows)
        if cfg.contains("localhost") {
            out.push(cfg.replace("localhost", "127.0.0.1"));
        }
    }
    for u in [
        "http://127.0.0.1:25555/api/ets2/telemetry",
        "http://localhost:25555/api/ets2/telemetry",
    ] {
        if !out.iter().any(|x| x == u) {
            out.push(u.into());
        }
    }
    out
}

pub fn fetch_funbit(url: &str) -> Result<NormalizedTelemetry, String> {
    let agent = ureq::AgentBuilder::new()
        .timeout_connect(std::time::Duration::from_millis(600))
        .timeout_read(std::time::Duration::from_millis(1200))
        .build();

    let response = agent
        .get(url)
        .set("Accept", "application/json")
        .call()
        .map_err(|e| format!("funbit: {e}"))?;

    let body = response
        .into_string()
        .map_err(|e| format!("funbit body: {e}"))?;

    let value: Value =
        serde_json::from_str(&body).map_err(|e| format!("funbit json: {e}"))?;
    let raw: FunbitRoot =
        serde_json::from_value(value).map_err(|e| format!("funbit parse: {e}"))?;

    Ok(normalize(raw))
}

/// Try configured URL and fallbacks; return last error if all fail.
pub fn fetch_funbit_with_fallback(configured: &str) -> Result<NormalizedTelemetry, String> {
    let mut last_err = String::from("funbit: no urls");
    for url in funbit_url_candidates(configured) {
        match fetch_funbit(&url) {
            Ok(t) => return Ok(t),
            Err(e) => last_err = format!("{e} ({url})"),
        }
    }
    Err(last_err)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn parses_real_funbit_shape() {
        let sample = r#"{
          "game":{"connected":true,"gameName":"ETS2","paused":false,"time":"0001-01-19T09:50:00Z"},
          "truck":{"make":"Scania","model":"S","speed":0.0,"fuel":182.8,"fuelCapacity":510.0,
                   "fuelAverageConsumption":0.29,"fuelWarningOn":false,"odometer":3264.7},
          "trailer":{"attached":false,"name":"","mass":0.0},
          "job":{"income":0,"remainingTime":"0001-01-01T00:00:00Z","sourceCity":"",
                 "destinationCity":"","cargo":""},
          "navigation":{"estimatedDistance":0,"estimatedTime":"0001-01-01T00:00:00Z","speedLimit":70}
        }"#;
        let value: Value = serde_json::from_str(sample).unwrap();
        let raw: FunbitRoot = serde_json::from_value(value).unwrap();
        let t = normalize(raw);
        assert!(t.connected);
        assert_eq!(t.game_time, "09:50");
        assert!((t.fuel.percent - 35.84).abs() < 0.2);
    }
}
