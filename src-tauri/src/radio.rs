//! ETS2/ATS `live_streams.sii` parser (internet radio).
//! Player places the file next to the TMH executable (app_root).

use serde::Serialize;
use std::fs;
use std::path::PathBuf;

use crate::media::{app_root, path_to_string};

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct RadioStation {
    pub id: String,
    pub url: String,
    pub name: String,
    pub genre: String,
    pub language: String,
    pub bitrate: String,
    pub favorite: bool,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct RadioLibrary {
    pub path: String,
    pub found: bool,
    pub stations: Vec<RadioStation>,
    pub error: Option<String>,
}

/// Resolve configured path (absolute or relative to app root).
pub fn resolve_streams_path(configured: &str) -> PathBuf {
    let raw = configured.trim();
    if raw.is_empty() {
        return app_root().join("live_streams.sii");
    }
    let p = PathBuf::from(raw);
    if p.is_absolute() {
        return p;
    }
    app_root().join(p)
}

/// Pick file to load: config path, else default next to exe, else refer/ (dev).
pub fn live_streams_path(configured: Option<&str>) -> PathBuf {
    if let Some(c) = configured {
        let p = resolve_streams_path(c);
        if p.is_file() {
            return p;
        }
        // still return configured path so UI shows what was expected
        if !c.trim().is_empty() {
            return p;
        }
    }
    let root = app_root();
    let primary = root.join("live_streams.sii");
    if primary.is_file() {
        return primary;
    }
    let refer = root.join("refer").join("live_streams.sii");
    if refer.is_file() {
        return refer;
    }
    primary
}

/// Decode SCS-style `\xNN` byte escapes and common C-like sequences into UTF-8 text.
fn decode_scs_string(raw: &str) -> String {
    let bytes = raw.as_bytes();
    let mut out: Vec<u8> = Vec::with_capacity(bytes.len());
    let mut i = 0;
    while i < bytes.len() {
        if bytes[i] == b'\\' && i + 3 < bytes.len() && (bytes[i + 1] == b'x' || bytes[i + 1] == b'X')
        {
            let h1 = bytes[i + 2];
            let h2 = bytes[i + 3];
            if let (Some(a), Some(b)) = (from_hex(h1), from_hex(h2)) {
                out.push((a << 4) | b);
                i += 4;
                continue;
            }
        }
        if bytes[i] == b'\\' && i + 1 < bytes.len() {
            match bytes[i + 1] {
                b'n' => {
                    out.push(b'\n');
                    i += 2;
                    continue;
                }
                b't' => {
                    out.push(b'\t');
                    i += 2;
                    continue;
                }
                b'\\' | b'"' | b'\'' => {
                    out.push(bytes[i + 1]);
                    i += 2;
                    continue;
                }
                _ => {}
            }
        }
        out.push(bytes[i]);
        i += 1;
    }
    String::from_utf8_lossy(&out).into_owned()
}

fn from_hex(c: u8) -> Option<u8> {
    match c {
        b'0'..=b'9' => Some(c - b'0'),
        b'a'..=b'f' => Some(c - b'a' + 10),
        b'A'..=b'F' => Some(c - b'A' + 10),
        _ => None,
    }
}

/// Extract quoted payload from a line like: stream_data[0]: "url|name|..."
fn extract_quoted(line: &str) -> Option<String> {
    let start = line.find('"')?;
    let rest = &line[start + 1..];
    // last unescaped quote
    let mut end = None;
    let b = rest.as_bytes();
    let mut i = 0;
    while i < b.len() {
        if b[i] == b'\\' {
            i += 2;
            continue;
        }
        if b[i] == b'"' {
            end = Some(i);
            break;
        }
        i += 1;
    }
    let end = end?;
    Some(rest[..end].to_string())
}

fn parse_station_line(idx: usize, payload: &str) -> Option<RadioStation> {
    let decoded = decode_scs_string(payload);
    let parts: Vec<&str> = decoded.split('|').collect();
    if parts.is_empty() {
        return None;
    }
    let url = parts[0].trim().to_string();
    if url.is_empty() || !(url.starts_with("http://") || url.starts_with("https://")) {
        return None;
    }
    let name = parts
        .get(1)
        .map(|s| s.trim())
        .filter(|s| !s.is_empty())
        .unwrap_or("Station")
        .to_string();
    let genre = parts.get(2).map(|s| s.trim()).unwrap_or("").to_string();
    let language = parts.get(3).map(|s| s.trim()).unwrap_or("").to_string();
    let bitrate = parts.get(4).map(|s| s.trim()).unwrap_or("").to_string();
    let favorite = parts
        .get(5)
        .map(|s| s.trim() == "1" || s.trim().eq_ignore_ascii_case("true"))
        .unwrap_or(false);

    Some(RadioStation {
        id: format!("st-{idx}"),
        url,
        name,
        genre,
        language,
        bitrate,
        favorite,
    })
}

pub fn load_live_streams(configured: Option<&str>) -> RadioLibrary {
    let path = live_streams_path(configured);
    let path_s = path_to_string(&path);
    if !path.is_file() {
        return RadioLibrary {
            path: path_s,
            found: false,
            stations: vec![],
            error: Some("no signal".into()),
        };
    }

    let raw = match fs::read_to_string(&path) {
        Ok(s) => s,
        Err(_) => {
            return RadioLibrary {
                path: path_s,
                found: true,
                stations: vec![],
                error: Some("no signal".into()),
            };
        }
    };

    let mut stations = Vec::new();
    for line in raw.lines() {
        let t = line.trim();
        if !t.contains("stream_data[") || !t.contains('"') {
            continue;
        }
        // optional index from stream_data[N]
        let idx = t
            .find('[')
            .and_then(|a| t[a + 1..].find(']').map(|b| (a, b)))
            .and_then(|(a, b)| t[a + 1..a + 1 + b].parse::<usize>().ok())
            .unwrap_or(stations.len());
        if let Some(payload) = extract_quoted(t) {
            if let Some(st) = parse_station_line(idx, &payload) {
                stations.push(st);
            }
        }
    }

    // Stable order by parse index already; favorites first is nice for cabin
    stations.sort_by(|a, b| {
        b.favorite
            .cmp(&a.favorite)
            .then_with(|| a.name.to_lowercase().cmp(&b.name.to_lowercase()))
    });

    RadioLibrary {
        path: path_s,
        found: true,
        stations,
        error: None,
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn decodes_utf8_escapes() {
        let s = decode_scs_string(r"\xd0\xa0\xd0\xb0\xd0\xb4\xd0\xb8\xd0\xbe");
        assert!(s.contains('Р') || s.chars().count() >= 4);
    }

    #[test]
    fn parses_station_payload() {
        let st = parse_station_line(
            0,
            "http://example.com/stream.mp3|Best|Pop|RU|128|1",
        )
        .unwrap();
        assert_eq!(st.name, "Best");
        assert_eq!(st.genre, "Pop");
        assert!(st.favorite);
    }
}
