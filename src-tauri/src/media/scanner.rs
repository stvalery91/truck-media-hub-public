use std::fs;
use std::path::{Path, PathBuf};

use chrono::Utc;
use lofty::file::{AudioFile, TaggedFileExt};
use lofty::picture::PictureType;
use lofty::probe::Probe;
use lofty::tag::Accessor;
use sha2::{Digest, Sha256};
use walkdir::WalkDir;

use crate::media::models::{MediaLibrary, Playlist, Track};
use crate::media::paths::{covers_dir, path_to_string, resolve_music_path};

const AUDIO_EXTS: &[&str] = &["mp3", "flac", "m4a", "ogg", "wav", "aac"];

fn is_audio(path: &Path) -> bool {
    path.extension()
        .and_then(|e| e.to_str())
        .map(|e| AUDIO_EXTS.iter().any(|x| e.eq_ignore_ascii_case(x)))
        .unwrap_or(false)
}

fn hash_id(input: &str) -> String {
    let mut hasher = Sha256::new();
    hasher.update(input.as_bytes());
    hex::encode(hasher.finalize())[..16].to_string()
}

fn file_stem_title(path: &Path) -> String {
    path.file_stem()
        .map(|s| s.to_string_lossy().into_owned())
        .unwrap_or_else(|| "Unknown".into())
}

fn extract_cover(tagged: &lofty::file::TaggedFile, track_id: &str) -> Option<String> {
    // Prefer front cover; otherwise any embedded picture on any tag.
    let mut picture = None;
    for tag in tagged.tags() {
        let pics = tag.pictures();
        if pics.is_empty() {
            continue;
        }
        picture = pics
            .iter()
            .find(|p| p.pic_type() == PictureType::CoverFront)
            .or_else(|| pics.first());
        if picture.is_some() {
            break;
        }
    }
    let picture = picture?;
    let data = picture.data();
    if data.is_empty() {
        return None;
    }

    let mime = picture.mime_type().map(|m| m.to_string()).unwrap_or_default();
    let ext = if mime.contains("png") || data.starts_with(&[0x89, b'P', b'N', b'G']) {
        "png"
    } else if mime.contains("webp") {
        "webp"
    } else {
        "jpg"
    };

    let dir = covers_dir();
    if let Err(e) = fs::create_dir_all(&dir) {
        eprintln!("tmh: covers dir: {e}");
        return None;
    }

    let out = dir.join(format!("{track_id}.{ext}"));
    if let Err(e) = fs::write(&out, data) {
        eprintln!("tmh: cover write {}: {e}", out.display());
        return None;
    }
    Some(path_to_string(&out))
}

fn read_track(path: &Path) -> Option<Track> {
    let file_str = path_to_string(path);
    let id = hash_id(&file_str);
    let fallback_title = file_stem_title(path);

    // Always keep the file in the library even if ID3/probe fails
    // (some Suno / encoder MP3s have broken or partial tags).
    let probe = match Probe::open(path).and_then(|p| p.read()) {
        Ok(p) => Some(p),
        Err(e) => {
            eprintln!("tmh: metadata read failed for {}: {e}", path.display());
            None
        }
    };

    let mut title = fallback_title;
    let mut artist = "Unknown Artist".to_string();
    let mut album = "Unknown Album".to_string();
    let mut year = None;
    let mut duration = 0.0;
    let mut cover = None;

    if let Some(ref tagged) = probe {
        let props = tagged.properties();
        duration = props.duration().as_secs_f64();

        if let Some(tag) = tagged.primary_tag().or_else(|| tagged.first_tag()) {
            if let Some(t) = tag.title() {
                let s = t.to_string();
                if !s.trim().is_empty() {
                    title = s;
                }
            }
            if let Some(a) = tag.artist() {
                let s = a.to_string();
                if !s.trim().is_empty() {
                    artist = s;
                }
            }
            if let Some(a) = tag.album() {
                let s = a.to_string();
                if !s.trim().is_empty() {
                    album = s;
                }
            }
            year = tag.year();
        }

        cover = extract_cover(tagged, &id);
        if cover.is_none() {
            // Not an error — many files simply have no embedded art
            eprintln!(
                "tmh: no embedded cover for {} (track still indexed)",
                path.display()
            );
        }
    }

    Some(Track {
        id,
        file: file_str,
        title,
        artist,
        album,
        duration,
        year,
        cover,
    })
}

fn collect_audio_files(dir: &Path, recursive: bool) -> Vec<PathBuf> {
    if !dir.is_dir() {
        return Vec::new();
    }

    if recursive {
        WalkDir::new(dir)
            .into_iter()
            .filter_map(|e| e.ok())
            .filter(|e| e.file_type().is_file())
            .map(|e| e.into_path())
            .filter(|p| is_audio(p))
            .collect()
    } else {
        fs::read_dir(dir)
            .into_iter()
            .flatten()
            .filter_map(|e| e.ok())
            .map(|e| e.path())
            .filter(|p| p.is_file() && is_audio(p))
            .collect()
    }
}

fn sort_paths(paths: &mut [PathBuf]) {
    paths.sort_by(|a, b| {
        let a_s = a.to_string_lossy().to_lowercase();
        let b_s = b.to_string_lossy().to_lowercase();
        a_s.cmp(&b_s)
    });
}

/// Scan music directory into playlists.
/// - Loose files in root → playlist "Основной"
/// - Each first-level subdirectory → its own playlist (recursive)
pub fn scan_music_library(music_path_cfg: &str) -> Result<MediaLibrary, String> {
    let root = resolve_music_path(music_path_cfg);
    if !root.exists() {
        fs::create_dir_all(&root).map_err(|e| format!("create music dir: {e}"))?;
    }
    if !root.is_dir() {
        return Err(format!("music path is not a directory: {}", root.display()));
    }

    let _ = fs::create_dir_all(covers_dir());

    let mut playlists: Vec<Playlist> = Vec::new();

    // Root-level tracks
    let mut root_files = collect_audio_files(&root, false);
    sort_paths(&mut root_files);
    if !root_files.is_empty() {
        let tracks: Vec<Track> = root_files.iter().filter_map(|p| read_track(p)).collect();
        if !tracks.is_empty() {
            playlists.push(Playlist {
                id: "root".into(),
                name: "Основной".into(),
                path: path_to_string(&root),
                tracks,
            });
        }
    }

    // First-level folders
    let mut dirs: Vec<PathBuf> = fs::read_dir(&root)
        .map_err(|e| e.to_string())?
        .filter_map(|e| e.ok())
        .map(|e| e.path())
        .filter(|p| p.is_dir())
        .collect();
    sort_paths(&mut dirs);

    for dir in dirs {
        let mut files = collect_audio_files(&dir, true);
        sort_paths(&mut files);
        if files.is_empty() {
            continue;
        }
        let tracks: Vec<Track> = files.iter().filter_map(|p| read_track(p)).collect();
        if tracks.is_empty() {
            continue;
        }
        let name = dir
            .file_name()
            .map(|s| s.to_string_lossy().into_owned())
            .unwrap_or_else(|| "Playlist".into());
        let id = hash_id(&path_to_string(&dir));
        playlists.push(Playlist {
            id,
            name,
            path: path_to_string(&dir),
            tracks,
        });
    }

    let track_count = playlists.iter().map(|p| p.tracks.len()).sum();

    Ok(MediaLibrary {
        version: 1,
        last_scan: Utc::now().to_rfc3339(),
        music_path: path_to_string(&root),
        playlists,
        track_count,
    })
}
