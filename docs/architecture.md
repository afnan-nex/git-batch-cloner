# Architecture

Git Batch Cloner follows the **ArtCraft Cross-Platform Rust Architecture** (`Track B: tauri-hybrid`):

1. **`crates/app-core`**:
   - Pure Rust business logic, domain models (`ts-rs` annotated for TypeScript binding generation), SQLite persistence (`rusqlite` with bundled SQLite and WAL mode), GitHub API/scraper client (`reqwest` + `rustls-tls`), archive & Git clone engines, and `tokio` background scheduler.
2. **`crates/app-platform`**:
   - Isolates OS-specific behavior behind `PlatformIntegration`:
     - `windows.rs`: `HKCU\Software\Microsoft\Windows\CurrentVersion\Run` autostart, `explorer` folder launch.
     - `linux.rs`: XDG `~/.config/autostart/git-batch-cloner.desktop`, `xdg-open` folder launch.
     - `macos.rs`: `~/Library/LaunchAgents/com.gitbatchcloner.app.plist`, `open` folder launch.
3. **`src-tauri`**:
   - Thin Tauri 2.x desktop shell managing single-instance lock, system tray menu, window minimize-to-tray behavior, native notifications, and async IPC commands.
4. **`ui-web`**:
   - React 19 + TypeScript (strict mode) + Vite Material Design 3 SPA consuming generated bindings from `ui-web/src/bindings/`.
