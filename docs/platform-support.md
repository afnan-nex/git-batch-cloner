# Platform Support Matrix

| Platform | Architectures | Autostart Mechanism | Folder Open | Archive Clone | Git Clone | Verification Status |
|---|---|---|---|---|---|---|
| **Windows 10/11** | `x86_64` (ARM64 compatible) | HKCU `Run` Registry | `explorer` | Built-in Rust (`reqwest` + `flate2` + `tar`) | `git` CLI | Compiled & tested on Windows |
| **Linux** (Ubuntu/Debian/Fedora/Arch) | `x86_64`, `aarch64` | XDG `~/.config/autostart/*.desktop` | `xdg-open` | Built-in Rust | `git` CLI | CI workflow configured (`ubuntu-latest`); not yet run locally |
| **macOS** | Apple Silicon (`aarch64`), Intel (`x86_64`) | `~/Library/LaunchAgents/*.plist` | `open` | Built-in Rust | `git` CLI | CI workflow configured (`macos-latest`); not yet run locally |

## Notes & Limitations

- **Linux Wayland/X11 Tray**: Requires `libayatana-appindicator3` on desktop environments that use AppIndicator for tray icons.
- **macOS Code Signing & Notarization**: Release distribution on macOS requires Apple Developer signing/notarization credentials configured in CI secrets.
