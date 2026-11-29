# Roadmap
1. Compile and test the CLI against a disposable project and local model.
2. Add structured multi-file proposals, diff review, transactional writes and recovery journal.
3. Add persistent task plans and context indexing with explicit exclusions.
4. Add sandboxed command execution with per-command approval, timeout and resource limits. Never execute arbitrary model output automatically.
5. Add authenticated local API and streaming task events; default to loopback. Remote access requires a separate security design.
6. Implement native Windows UI and Android Kotlin client.
7. Add optional Firebase authentication and synchronization, R2 backups and GitHub integration with least privilege. Treat tokens as opaque strings; never hardcode token lengths.
