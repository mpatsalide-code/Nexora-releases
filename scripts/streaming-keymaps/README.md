# Streaming Keymaps

Nexora implements these controls directly in the player:

- `Backspace` or `Space`: play/pause
- `Left Arrow`: skip back 30 seconds
- `Right Arrow`: skip forward 30 seconds
- `Up Arrow`: increase player volume
- `Down Arrow`: decrease player volume
- Player controls auto-hide after a few seconds during playback

For third-party apps such as Netflix, Prime Video, Disney+, Plex, Kodi, VLC, and mpv, exact behavior depends on the app because there is no universal player API. The helper scripts in this folder remap common keys while those apps are focused.

## Windows

1. Install AutoHotkey v2.
2. Double-click `windows-streaming-controls.ahk`.
3. Keep it running while streaming.

## macOS

1. Install Hammerspoon.
2. Copy or require `macos-hammerspoon-streaming-controls.lua` from `~/.hammerspoon/init.lua`.
3. Reload Hammerspoon config.

These scripts do not bypass DRM, app restrictions, or browser security. They only send normal keyboard events to the focused app.
