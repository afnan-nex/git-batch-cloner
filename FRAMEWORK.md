# FRAMEWORK.md — Cross-Platform Rust Application Architecture

> **AI AGENT DIRECTIVE:** Read this document completely before generating code, scaffolding directories, selecting dependencies, or implementing features.
>
> All applications developed in this workspace MUST follow the **ArtCraft Cross-Platform Rust Architecture**.
>
> Every application must be designed, developed, and maintained as a genuinely cross-platform application supporting:
>
> - **Windows** — Windows 10 and Windows 11 (x64; ARM64 where practical).
> - **Linux** — Major distributions, including Ubuntu, Debian, Fedora, and Arch Linux (x64; ARM64 where practical).
> - **macOS** — Supported Intel and Apple Silicon architectures.
>
> Cross-platform support is a core architectural requirement, not an optional future enhancement.
>
> The architecture follows a Rust-first approach, with the presentation layer using either Pure Rust (`egui` + WASM) or Tauri 2.x + TypeScript/React, depending on the application's requirements.

---

# 1. Core Architectural Philosophy

### 1.1 Rust-First Architecture

All application-critical functionality must reside in a reusable, UI-independent Rust core.

This includes:

- Business logic and application state.
- Data models and validation.
- Database operations and persistence.
- File processing and filesystem operations.
- Networking and API clients.
- Background workers and task scheduling.
- Cryptography and security-sensitive operations.
- Media processing and computational workloads.

The Rust core must remain independent of the presentation framework.

### 1.2 Genuine Cross-Platform Support

Every application must support Windows, Linux, and macOS from its initial architecture.

Requirements:

1. Never design the application exclusively around Windows APIs or filesystem conventions.
2. Avoid OS-specific assumptions in shared application logic.
3. Use cross-platform Rust libraries wherever possible.
4. Isolate platform-specific functionality behind well-defined Rust interfaces.
5. Implement equivalent functionality across supported operating systems whenever technically possible.
6. Clearly document features that cannot behave identically because of OS restrictions.
7. Do not claim support for an operating system until its build and essential functionality have been verified.

### 1.3 Zero-Electron Footprint

Never introduce Electron or require a separately installed Node.js runtime for the end user.

Use:

- Tauri 2.x with native operating-system webviews.
- egui with wgpu or glow for direct native rendering.

Node.js and npm are permitted as development and frontend build tools when using Tauri. They must not become required application runtimes.

### 1.4 Strict Architectural Separation

Maintain clear boundaries between:

- Application core.
- Operating-system integrations.
- Persistence layer.
- Presentation layer.
- Platform-specific implementations.

The UI must never contain business logic, SQL queries, or heavy file-processing operations.

### 1.5 Local-First and Offline-Capable

Applications should prioritize:

- Local SQLite persistence.
- Local filesystem storage.
- Offline functionality.
- Reliable application recovery.
- Deterministic data synchronization when synchronization is required.
- Explicit user control over data storage.

---

# 2. Supported Platforms and Architecture Targets

All projects must define their supported operating systems and CPU architectures.

| Platform | Primary architecture | Additional architecture |
|---|---|---|
| Windows 10/11 | x86_64 | ARM64 where practical |
| Linux | x86_64 | ARM64 where practical |
| macOS | Apple Silicon (ARM64) | Intel (x86_64) |

### 2.1 Platform-Specific Requirements

**Windows**
- Support Windows 10 and Windows 11.
- Handle Windows filesystem conventions.
- Use appropriate application data and configuration directories.
- Support Windows-native notifications where required.
- Generate suitable Windows installers.

**Linux**
- Avoid assumptions about a particular desktop environment.
- Support common Linux distributions.
- Respect XDG Base Directory specifications.
- Handle differences between Wayland and X11 where applicable.
- Avoid unnecessary dependencies on GNOME, KDE, or other desktop environments.
- Provide suitable Linux distribution packages.

**macOS**
- Support Intel and Apple Silicon Macs.
- Follow macOS filesystem conventions.
- Respect macOS application sandboxing and permissions where applicable.
- Support native notifications and system integrations where required.
- Handle application signing and notarization for distribution.
- Generate appropriate macOS application bundles and installers.

### 2.2 Platform Capability Matrix

Before implementing OS-dependent functionality, identify its availability.

Maintain a capability matrix documenting:

- Supported platforms.
- Required permissions.
- Platform-specific limitations.
- Alternative implementations.
- Testing status.

Never silently replace an unavailable platform feature with a broken or misleading implementation.

---

# 3. Technology Stack and Crate Standards

## Track A: Pure Native and WebAssembly (`native-egui`)

Use this track for:

- High-performance utilities.
- Creative applications.
- Developer tools.
- Media applications.
- Lightweight desktop software.
- Applications requiring direct native rendering.
- Applications requiring desktop and browser WASM targets.

**Technology stack:**

- UI: `eframe` + `egui`.
- Graphics: `wgpu` (preferred) or `glow`.
- WebAssembly: `wasm-bindgen`, `web-sys`, `trunk`.
- Native async runtime: `tokio`.
- WASM async runtime: `wasm-bindgen-futures`.

Ensure that native-only dependencies are isolated from WASM builds.

## Track B: Tauri Hybrid (`tauri-hybrid`)

Use this track for:

- Complex application interfaces.
- Dashboard applications.
- Rich text editors.
- Applications requiring sophisticated DOM layouts.
- Applications benefiting from React's component ecosystem.
- Applications involving complex canvas or 3D web ecosystems.

**Technology stack:**

- Desktop shell: Tauri 2.x.
- Frontend: React 19+.
- Language: TypeScript (strict mode).
- Build tool: Vite.
- Styling: Tailwind CSS.
- IPC: Tauri commands.
- Type synchronization: `tauri-specta` or `ts-rs`.

The frontend must never become the source of truth for application-critical business logic.

## Shared Backend and Core Crates

| Purpose | Recommended technology |
|---|---|
| Serialization | serde, serde_json, bincode |
| Database | sqlx or rusqlite |
| Error handling | thiserror, anyhow |
| Logging | tracing, tracing-subscriber |
| HTTP | reqwest with rustls-tls |
| Paths | directories |
| Async runtime | tokio |
| Configuration | serde-based configuration |
| Testing | cargo test |
| Platform detection | cfg attributes and target-specific dependencies |

Dependencies must be evaluated for compatibility with Windows, Linux, and macOS before adoption.

---

# 4. Cross-Platform Development Rules

These rules are mandatory.

### 4.1 Filesystem and Paths

Never hardcode operating-system-specific paths.

Do not assume:
- Windows paths always begin with `C:\`.
- Linux paths always begin with `/home/`.
- macOS application data belongs in a fixed directory.
- Every operating system uses the same directory structure.

Use:
- `directories` / `ProjectDirs`.
- `std::path::PathBuf`.
- Tauri's `app.path()` APIs.
- Appropriate platform-specific directory APIs when required.

Respect operating-system conventions for:

- Application data.
- Configuration.
- Cache.
- Logs.
- Temporary files.
- Downloads.
- User-selected locations.

### 4.2 Operating-System Integrations

When implementing functionality involving the OS, create a platform abstraction.

Examples include:

- System notifications.
- File dialogs.
- Clipboard access.
- Startup registration.
- System tray.
- Global shortcuts.
- Process management.
- Window management.
- Screen recording.
- Audio capture.
- Hardware access.
- File associations.

Use a shared interface with platform-specific implementations only where necessary.

For example:

```text
platform/
├── mod.rs
├── windows.rs
├── linux.rs
└── macos.rs
```

Use Rust conditional compilation (`#[cfg(target_os = "...")]`) for genuine platform differences.

Do not duplicate the entire application for different operating systems.

### 4.3 Dependency Compatibility

Before introducing a dependency:

1. Check its Windows compatibility.
2. Check its Linux compatibility.
3. Check its macOS compatibility.
4. Check whether it requires external system libraries.
5. Identify any additional installation requirements.
6. Check whether its licensing permits the intended distribution.
7. Prefer actively maintained cross-platform alternatives.

Do not introduce a dependency that makes one supported platform impossible to build without first discussing the limitation.

### 4.4 Native Libraries and External Tools

Minimize external runtime requirements.

When external native libraries or executables are required:

- Document installation requirements.
- Prefer bundled dependencies where licensing permits.
- Handle missing dependencies gracefully.
- Detect platform and architecture.
- Avoid assuming a particular package manager exists.
- Provide appropriate installation or distribution instructions.

### 4.5 Platform-Specific Code

Keep platform-specific implementations isolated.

Shared application logic should remain platform-independent.

Platform-specific code must have:
- Clear interfaces.
- Appropriate error handling.
- Documentation.
- Tests where possible.
- A fallback implementation when practical.

---

# 5. Standard Workspace Directory Structure

Every project must use a Cargo Workspace.

```text
project-root/
├── Cargo.toml
├── Cargo.lock
├── FRAMEWORK.md
├── README.md
├── .gitignore
├── .github/
│   └── workflows/
│       └── build.yml
│
├── crates/
│   ├── app-core/
│   │   ├── src/
│   │   │   ├── lib.rs
│   │   │   ├── models/
│   │   │   ├── db/
│   │   │   ├── services/
│   │   │   ├── repositories/
│   │   │   └── error.rs
│   │   └── Cargo.toml
│   │
│   ├── app-platform/
│   │   ├── src/
│   │   │   ├── lib.rs
│   │   │   ├── traits.rs
│   │   │   ├── windows.rs
│   │   │   ├── linux.rs
│   │   │   └── macos.rs
│   │   └── Cargo.toml
│   │
│   └── app-native/
│       ├── src/
│       │   ├── main.rs
│       │   ├── app.rs
│       │   └── ui/
│       └── Cargo.toml
│
├── src-tauri/
│   ├── src/
│   │   ├── main.rs
│   │   ├── lib.rs
│   │   └── commands.rs
│   ├── capabilities/
│   ├── icons/
│   ├── tauri.conf.json
│   └── Cargo.toml
│
├── ui-web/
│   ├── package.json
│   ├── tsconfig.json
│   └── src/
│       ├── bindings/
│       ├── components/
│       └── stores/
│
├── migrations/
├── assets/
├── tests/
└── docs/
    ├── architecture.md
    ├── installation.md
    └── platform-support.md
```

Only create the directories required by the selected application architecture. Do not create unused scaffolding.

---

# 6. Coding Rules and AI Agent Guardrails

## 6.1 Rust Rules

1. Never use `.unwrap()` or `.expect()` in production application paths.
2. Use `Result` and propagate errors appropriately.
3. Use `thiserror` for reusable library errors.
4. Use `anyhow` for application-level error contexts.
5. Keep domain models independent of UI frameworks.
6. Avoid unnecessary cloning and expensive allocations.
7. Use appropriate ownership and borrowing.
8. Maintain clean, modular, documented code.

## 6.2 Non-Blocking UI

**egui:**
- Never perform blocking I/O in `App::update()`.
- Never perform heavy computation inside the rendering loop.
- Execute long-running operations in background tasks.
- Communicate results through appropriate channels.
- Request UI repaint when background operations produce new state.

**Tauri:**
- Use asynchronous commands for I/O-bound operations.
- Avoid blocking the main thread.
- Keep command handlers thin.
- Delegate business logic to `app-core`.

## 6.3 Database and Persistence

- Use SQLite for local persistence by default.
- Implement database migrations.
- Use transactions where appropriate.
- Handle database locks and concurrent access.
- Implement graceful recovery from database errors.
- Store database files in platform-appropriate application data directories.
- Never assume a fixed database location.

## 6.4 Security

- Never hardcode API keys, passwords, or secrets.
- Use secure storage mechanisms where required.
- Validate external input.
- Avoid exposing unnecessary filesystem or shell permissions.
- Apply the principle of least privilege.
- Follow Tauri v2 capability and permission restrictions.

## 6.5 Frontend and IPC Rules

When using Tauri:

- Use strongly typed IPC.
- Never duplicate Rust data models manually.
- Generate TypeScript bindings automatically.
- Avoid raw untyped JSON where structured types are possible.
- Use binary IPC responses for large media payloads.
- Keep frontend state separate from persistent domain state.

---

# 7. Application Distribution and Packaging

Every application must provide a practical distribution strategy for all three desktop operating systems.

## 7.1 Windows Distribution

Where applicable, generate:

- `.exe` executable.
- `.msi` installer.
- `.exe` installer.
- Portable distribution when appropriate.

## 7.2 Linux Distribution

Where applicable, provide:

- `.AppImage`.
- `.deb`.
- `.rpm`.
- Other suitable packages when practical.

Avoid requiring a particular desktop environment.

## 7.3 macOS Distribution

Where applicable, provide:

- `.app` application bundle.
- `.dmg` installer.
- `.pkg` installer when appropriate.

Support:
- Apple Silicon.
- Intel Macs where targeted.
- Code signing.
- Notarization for public distribution.

Signing credentials must never be hardcoded or committed to source control.

## 7.4 Distribution Requirements

- Use release builds.
- Minimize unnecessary runtime dependencies.
- Include application icons and required assets.
- Include license and attribution information.
- Document installation and uninstallation.
- Test clean installation and application startup.
- Ensure upgrades do not unexpectedly destroy user data.

Do not claim that a package is ready for distribution until it has been generated and tested on its target platform.

---

# 8. Automated Cross-Platform Testing and CI/CD

Cross-platform compatibility must be verified continuously.

Use GitHub Actions or an equivalent CI/CD system.

### 8.1 Build Matrix

At minimum, configure builds for:

| OS | CI runner |
|---|---|
| Windows | windows-latest |
| Linux | ubuntu-latest |
| macOS | macos-latest |

Include ARM64 builds where appropriate and available.

### 8.2 Required Checks

Run:

- `cargo fmt --check`
- `cargo clippy`
- `cargo test`
- `cargo check`
- Frontend type checking when applicable.
- Frontend production builds when applicable.
- Platform-specific compilation checks.

For Tauri applications, install the necessary platform dependencies on each CI runner before building.

### 8.3 Testing Rules

Test:

1. Application compilation.
2. Application startup.
3. Database initialization.
4. Configuration and data directory creation.
5. Core functionality.
6. Platform-specific integrations.
7. Application shutdown.
8. Data persistence after restarting.
9. Installer functionality.

Cross-compilation is useful but does not replace actual testing on the target operating system.

If a target operating system is unavailable locally, use CI runners or appropriate virtual machines.

Clearly report untested platforms.

---

# 9. Agent Workflow When Starting a New Application

Follow this sequence for every new project.

### Step 1: Understand the Application

Identify:

- Application purpose.
- Target users.
- Main functionality.
- Performance requirements.
- Hardware and OS integrations.
- Offline requirements.
- Storage requirements.
- Security requirements.

Do not immediately start coding.

### Step 2: Select the Architecture

Choose between:

**Track A — native-egui**
- Direct native rendering.
- Pure Rust interface.
- Lightweight application architecture.
- Optional WASM target.

**Track B — tauri-hybrid**
- React-based interface.
- Complex layouts.
- Rich UI components.
- Native desktop functionality through Tauri.

Explain the selection briefly.

Do not force an application into a framework that does not suit its requirements.

### Step 3: Define Platform Support

Establish a platform support matrix for the application.

Explicitly identify:

- Windows support.
- Linux support.
- macOS support.
- CPU architectures.
- OS-specific features.
- Platform limitations.

All three operating systems must be considered from the beginning.

### Step 4: Design Domain Models

Create Rust models, enums, traits, and error types in `app-core`.

Keep them independent of the UI.

### Step 5: Implement Core Functionality

Implement:

- Business logic.
- Persistence.
- Repositories.
- Services.
- Validation.
- Background operations.

Write unit tests.

### Step 6: Implement Platform Integrations

Implement cross-platform abstractions.

Add OS-specific implementations only when required.

Test each platform-specific feature independently.

### Step 7: Build the Presentation Layer

Implement the selected UI framework.

Connect UI actions to typed Rust commands or application services.

Keep the presentation layer lightweight.

### Step 8: Verify All Platforms

Run the appropriate build and test commands.

Fix platform-specific issues rather than hiding or ignoring them.

### Step 9: Prepare Distribution

Generate appropriate packages for:

- Windows.
- Linux.
- macOS.

Document any platform-specific installation requirements.

### Step 10: Document the Project

Update:

- README.md.
- Installation instructions.
- Supported platforms.
- Build instructions.
- Known limitations.
- Architecture documentation.

---

# 10. Mandatory AI Agent Behavior

The following rules override convenience-driven implementation decisions.

1. Never treat Windows as the default or only platform.
2. Never postpone Linux or macOS compatibility until the end of development.
3. Never introduce OS-specific dependencies without justification.
4. Never hardcode filesystem paths.
5. Never silently omit unsupported functionality.
6. Never claim cross-platform compatibility based only on successful compilation on one OS.
7. Never create unnecessary abstractions or folders.
8. Never sacrifice maintainability for premature optimization.
9. Always investigate dependency compatibility before installation.
10. Always preserve the Rust-first architecture.
11. Always test the functionality being implemented.
12. Always report platform-specific limitations honestly.
13. Prefer shared implementations over duplicated platform-specific code.
14. Keep application data and user settings safe during updates.
15. Prioritize lightweight performance and efficient resource usage.

---

# 11. Definition of Done

A feature is considered complete only when:

- Its core logic is implemented in Rust.
- Its architecture follows the selected application track.
- Its UI is connected correctly.
- Errors are handled appropriately.
- Relevant tests pass.
- Platform-specific functionality is implemented or explicitly documented.
- No supported operating system has been unintentionally broken.
- Documentation is updated.

An application is considered cross-platform release-ready only when:

- Windows builds are verified.
- Linux builds are verified.
- macOS builds are verified.
- Essential functionality works on all three platforms.
- Platform-specific limitations are documented.
- Appropriate distribution packages are generated.
- Installation and startup have been tested on their target platforms.

**Final Directive:** Every application developed using this framework must be designed as a Windows + Linux + macOS application from day one. Cross-platform compatibility is a fundamental requirement of the architecture, not an optional feature.