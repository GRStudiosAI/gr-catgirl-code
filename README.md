# GR Catgirl Code — 0.1.0
GR Studios AI LLC | Where Imagination Meets Intelligence.

Private coding assistant starter, not a finished autonomous agent.

## Run the engine
Install Rust and a compatible local inference server such as llama.cpp. Obtain a coding model under its applicable license and run the inference server on loopback port 8080. Set GR_MODEL to the model identifier expected by that server. No model weights are bundled.

PowerShell, from this project:
```powershell
cd engine
cargo test
cargo run -- 'D:\Projects\Example' 'src/main.js'
```
Enter a task, review the escaped proposed replacement, and type APPLY only if acceptable. Existing files only; a backup is created before writing. Use a disposable Git working copy. No automatic shell execution, commits, uploads, or remote access. The path guard is not a hardened sandbox; do not use untrusted workspaces or files containing credentials. The local inference endpoint receives the selected file contents.

## Website
Serve website/ using any static HTTP server or GitHub Pages. The UI currently prepares and copies tasks; it does not connect to the engine. Never publish private project files or tokens.

## Status
Implemented: single-file inspection and proposed replacement, explicit approval, backup, local inference HTTP client, static task UI, two Rust path tests. Rust compilation and inference are unverified in the packaging environment. Desktop and Android are design scaffolds only. Multi-file agent loop, terminal sandbox, task persistence, authentication, remote API and model hosting remain future work. GitHub Pages cannot execute inference. No paid API required, but local compute or external inference is necessary.
