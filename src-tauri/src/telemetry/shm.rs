//! Shared Memory reader for RenCloud scs-sdk-plugin (`Local\SCSTelemetry`).

use chrono::Utc;
use scs_sdk_telemetry::shared_memory::SharedMemory;
use scs_sdk_telemetry::types::enums::Game;
use scs_sdk_telemetry::types::telemetry::TelemetryData;

use super::models::{FuelInfo, JobInfo, NormalizedTelemetry, TruckInfo};

/// Absolute in-game minutes → clock HH:MM (same basis as Funbit MinutesToDate).
fn minutes_to_hhmm(minutes: u32) -> String {
    let day_mins = minutes % (24 * 60);
    let h = day_mins / 60;
    let m = day_mins % 60;
    format!("{h:02}:{m:02}")
}

/// Locale-neutral duration string (UI reformats via remaining_minutes / rest_minutes).
fn format_remaining_minutes(mins: i64) -> String {
    if mins <= 0 {
        return "—".into();
    }
    let h = mins / 60;
    let m = mins % 60;
    if h > 0 {
        format!("{h}h {m:02}m")
    } else {
        format!("{m}m")
    }
}

fn format_remaining_seconds(secs: f32) -> (String, Option<i64>) {
    if secs <= 0.0 {
        return ("—".into(), None);
    }
    let total = secs.round() as i64;
    let mins = (total as f64 / 60.0).round() as i64;
    let h = total / 3600;
    let m = (total % 3600) / 60;
    let s = if h > 0 {
        format!("{h}h {m:02}m")
    } else if m > 0 {
        format!("{m}m")
    } else {
        format!("{total}s")
    };
    (s, Some(mins.max(0)))
}

fn game_name(g: &Game) -> String {
    match g {
        Game::Ets2 => "ETS2".into(),
        Game::Ats => "ATS".into(),
        Game::Unknown => String::new(),
    }
}

fn normalize(data: &TelemetryData) -> NormalizedTelemetry {
    let connected = data.sdk_active;
    let fuel_amount = data.truck.current.dashboard.fuel.amount as f64;
    let fuel_cap = data.truck.constants.capacity.fuel as f64;
    let percent = if fuel_cap > 0.0 {
        (fuel_amount / fuel_cap * 100.0).clamp(0.0, 100.0)
    } else {
        0.0
    };
    // SCS: average_consumption is L/km
    let cons = data.truck.current.dashboard.fuel.average_consumption as f64;
    let avg_l100 = cons * 100.0;
    let range_km = {
        let r = data.truck.current.dashboard.fuel.range as f64;
        if r > 0.0 {
            r
        } else if cons > 1e-6 {
            fuel_amount / cons
        } else {
            0.0
        }
    };

    let cargo_name = data.job.cargo.name.trim().to_string();
    let dest = data.job.city_destination.trim().to_string();
    let src = data.job.city_source.trim().to_string();
    let on_job = connected
        && (data.job.cargo_loaded
            || !dest.is_empty()
            || !cargo_name.is_empty()
            || data.job.income > 0);

    let mass_t = (data.job.cargo.mass as f64 / 1000.0).max(0.0);
    let distance_km = {
        let nav_m = data.navigation.navigation_distance as f64;
        if nav_m > 0.0 {
            nav_m / 1000.0
        } else if data.job.planned_distance_km > 0 {
            data.job.planned_distance_km as f64
        } else {
            0.0
        }
    };

    let (remaining_time, remaining_minutes) = if !connected {
        ("—".into(), None)
    } else if data.job.remaining_delivery_time > 0 {
        let mins = data.job.remaining_delivery_time;
        (format_remaining_minutes(mins), Some(mins))
    } else {
        format_remaining_seconds(data.navigation.navigation_time)
    };

    let (rest_remaining, rest_minutes) = if !connected {
        ("—".into(), None)
    } else if data.common.next_rest_stop > 0 {
        let mins = data.common.next_rest_stop as i64;
        (format_remaining_minutes(mins), Some(mins))
    } else {
        ("—".into(), None)
    };

    let speed_kmh = data.truck.current.dashboard.speed.kph() as f64;

    NormalizedTelemetry {
        source: "shm".into(),
        connected,
        paused: data.paused,
        game_name: if connected {
            game_name(&data.game)
        } else {
            String::new()
        },
        game_time: if connected && data.common.game_time > 0 {
            minutes_to_hhmm(data.common.game_time)
        } else {
            "--:--".into()
        },
        job: JobInfo {
            on_job,
            source_city: src,
            source_company: data.job.company_source.trim().to_string(),
            dest_city: dest,
            dest_company: data.job.company_destination.trim().to_string(),
            cargo: cargo_name,
            mass_t,
            income: data.job.income.min(i64::MAX as u64) as i64,
            distance_km,
            remaining_time,
            remaining_minutes,
            progress: None,
            speed_limit_kmh: (data.navigation.speed_limit.kph() as f64).max(0.0),
            rest_remaining,
            rest_minutes,
        },
        fuel: FuelInfo {
            amount: fuel_amount,
            capacity: fuel_cap,
            percent,
            range_km,
            avg_consumption_l100: avg_l100,
            warning: data.truck.current.dashboard.warning.fuel_warning
                || (connected && percent > 0.0 && percent < 15.0),
        },
        truck: {
            let dash = &data.truck.current.dashboard;
            let motor = &data.truck.current.motor;
            let dmg = &data.truck.current.damage;
            TruckInfo {
                brand: data.truck.constants.brand.clone(),
                name: data.truck.constants.name.clone(),
                speed_kmh: speed_kmh.abs(),
                odometer_km: dash.odometer as f64,
                gear: motor.gear.selected,
                displayed_gear: dash.gear_dashboards,
                cruise_on: dash.cruise_control,
                cruise_speed_kmh: dash.cruise_control_speed.kph().abs() as f64,
                engine_rpm: dash.rpm as f64,
                adblue: dash.ad_blue as f64,
                adblue_capacity: data.truck.constants.capacity.ad_blue as f64,
                adblue_warning: dash.warning.ad_blue,
                water_temp_c: dash.water_temperature as f64,
                oil_temp_c: dash.oil_temperature as f64,
                oil_pressure: dash.oil_pressure as f64,
                air_pressure: motor.brake.air_pressure as f64,
                air_pressure_warning: dash.warning.air_pressure
                    || dash.warning.air_pressure_emergency,
                battery_v: dash.battery_voltage as f64,
                battery_warning: dash.warning.battery_voltage,
                // scs-sdk-telemetry: truck.current.damage.* is 0..1 wear
                wear_engine: (dmg.engine as f64).clamp(0.0, 1.0),
                wear_transmission: (dmg.transmission as f64).clamp(0.0, 1.0),
                wear_cabin: (dmg.cabin as f64).clamp(0.0, 1.0),
                wear_chassis: (dmg.chassis as f64).clamp(0.0, 1.0),
                wear_wheels: (dmg.wheels_avg as f64).clamp(0.0, 1.0),
                outside_temp_c: None,
                lights_parking: data.truck.current.lights.parking,
                lights_beam_low: data.truck.current.lights.beam_low,
                lights_beam_high: data.truck.current.lights.beam_high,
                park_brake: motor.brake.parking_brake,
                lights_hazard: data.truck.current.lights.hazard_warning_lights
                    || (data.truck.current.lights.blinker_left_on
                        && data.truck.current.lights.blinker_right_on),
            }
        },
        error: if connected {
            None
        } else {
            Some("sdk inactive (game not ready)".into())
        },
        updated_at: Utc::now().to_rfc3339(),
    }
}

/// Open SHM, read once, close. Safe when game/plugin absent.
pub fn fetch_shm() -> Result<NormalizedTelemetry, String> {
    let mut mem = SharedMemory::connect().map_err(|e| format!("shm: {e}"))?;
    let data = mem.read();
    Ok(normalize(&data))
}
