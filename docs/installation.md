# Installation & Build Guide

## Prerequisites

- **Rust** (stable toolchain via `rustup`)
- **Node.js** 18+ and **npm** (build-time only for `ui-web`)
- **Git** in `PATH` (optional for Archive Snapshot mode; required for `Git Clone` mode)

### Linux System Libraries (for building Tauri 2.x)
On Ubuntu/Debian:
```bash
sudo apt-get update
sudo apt-get install -y libwebkit2gtk-4.1-dev build-essential curl wget file libxdo-dev libssl-dev libayatana-appindicator3-dev librsvg2-dev
```

## Building from Source

```bash
npm --prefix ui-web ci
npm --prefix ui-web run build
cargo build --release --manifest-path src-tauri/Cargo.toml
```

For full installers (`.msi`/`.exe` on Windows, `.AppImage`/`.deb`/`.rpm` on Linux, `.app`/`.dmg` on macOS), use the Tauri CLI (`cargo tauri build`).
