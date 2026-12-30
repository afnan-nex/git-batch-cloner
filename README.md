# Git Batch Cloner (Rust + Tauri 2.x)

Cross-platform desktop application built with the **ArtCraft Cross-Platform Rust Architecture** (`tauri-hybrid` track: Rust core + Tauri 2.x + React 19 + TypeScript + Material Design 3).

## Features

- **Cross-Platform Desktop Support**: Windows 10/11, Linux (XDG/Wayland/X11), and macOS (Apple Silicon & Intel).
- **Rust-First Core (`app-core`)**: All business logic, SQLite persistence (`rusqlite`), GitHub REST API + HTML scraping fallback (`reqwest` with `rustls-tls`), pure-Rust `.tar.gz` archive extraction (`flate2` + `tar`), Git CLI cloning (`tokio::process::Command`), and background scheduling reside in UI-independent Rust crates.
- **OS Platform Abstraction (`app-platform`)**: Isolated autostart and folder-opening implementations for Windows, Linux, and macOS.
- **System Tray & Background Scheduler**: Runs unobtrusively in the system tray with interval checks and one-time scheduled jobs.
- **Material Design 3 UI (`ui-web`)**: React 19 + strict TypeScript with auto-generated `ts-rs` bindings, bundled Roboto fonts, local SVG icons, system/light/dark themes, and interactive calendar & 360° dial time pickers.

## Workspace Structure

- `crates/app-core/` — UI-independent domain models, SQLite DAL, GitHub client, clone & scheduler services.
- `crates/app-platform/` — Cross-platform OS integrations (`windows.rs`, `linux.rs`, `macos.rs`).
- `src-tauri/` — Tauri 2.x shell, tray lifecycle, notifications, and thin IPC command handlers.
- `ui-web/` — React 19 + TypeScript + Vite frontend with generated bindings in `ui-web/src/bindings/`.
- `docs/` — Architecture, installation, and platform support documentation.

## Development

```bash
# Install frontend dependencies and build
npm --prefix ui-web install
npm --prefix ui-web run build

# Run Rust tests (also regenerates ui-web/src/bindings/)
cargo test --workspace

# Build Tauri desktop binary
cargo build --manifest-path src-tauri/Cargo.toml
```

See [docs/installation.md](docs/installation.md) and [docs/platform-support.md](docs/platform-support.md) for platform prerequisites and packaging details.
