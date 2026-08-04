//! Local music library: scan, ID3, covers, media_db persistence.

mod models;
mod paths;
mod scanner;

pub use models::*;
pub use paths::*;
pub use scanner::scan_music_library;
