-- Nexora / streaming app keyboard helper for macOS.
-- Install Hammerspoon, paste or require this file from ~/.hammerspoon/init.lua,
-- then reload config. Exact seek/volume behavior in third-party apps depends on
-- what the focused app does with arrow keys.

local streamingApps = {
  ["Nexora"] = true,
  ["Electron"] = true,
  ["Google Chrome"] = true,
  ["Safari"] = true,
  ["Firefox"] = true,
  ["Microsoft Edge"] = true,
  ["VLC"] = true,
  ["mpv"] = true,
  ["Plex"] = true,
  ["Kodi"] = true,
}

local keyMap = {
  [hs.keycodes.map.delete] = { key = "space", count = 1 },
  [hs.keycodes.map.left] = { key = "left", count = 3 },
  [hs.keycodes.map.right] = { key = "right", count = 3 },
  [hs.keycodes.map.up] = { key = "up", count = 1 },
  [hs.keycodes.map.down] = { key = "down", count = 1 },
}

local streamingTap

local function isStreamingApp()
  local app = hs.application.frontmostApplication()
  return app and streamingApps[app:name()] == true
end

local function sendMappedKey(mapped)
  streamingTap:stop()
  for _ = 1, mapped.count do
    hs.eventtap.keyStroke({}, mapped.key, 0)
  end
  streamingTap:start()
end

streamingTap = hs.eventtap.new({ hs.eventtap.event.types.keyDown }, function(event)
  if not isStreamingApp() then return false end
  if event:getFlags().cmd or event:getFlags().ctrl or event:getFlags().alt then return false end

  local mapped = keyMap[event:getKeyCode()]
  if not mapped then return false end
  sendMappedKey(mapped)
  return true
end)

streamingTap:start()
