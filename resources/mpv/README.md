Place bundled mpv binaries in this folder for packaged Nexora Plus Advanced Player builds.

Primary macOS path:

- resources/mpv/macos/mpv

Put the real macOS mpv executable at:

resources/mpv/macos/mpv

Nexora checks that path in development, then checks the packaged app resource path:

process.resourcesPath/mpv/macos/mpv

The runtime will try to apply `chmod +x` before launching bundled mpv.

Primary HTML5/HLS playback remains the default player. The Advanced Player is only used when a Nexora Plus user selects the Advanced engine, and it uses the bundled mpv runtime rather than requiring customers to install mpv or VLC externally.
