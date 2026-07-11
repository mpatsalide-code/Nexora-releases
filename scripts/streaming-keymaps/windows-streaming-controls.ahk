#Requires AutoHotkey v2.0
#SingleInstance Force

; Nexora / streaming app keyboard helper for Windows.
; Install AutoHotkey v2, then double-click this file.
; For third-party apps, exact seek/volume behavior depends on the focused app.

GroupAdd "StreamingApps", "ahk_exe Nexora.exe"
GroupAdd "StreamingApps", "ahk_exe electron.exe"
GroupAdd "StreamingApps", "ahk_exe chrome.exe"
GroupAdd "StreamingApps", "ahk_exe msedge.exe"
GroupAdd "StreamingApps", "ahk_exe firefox.exe"
GroupAdd "StreamingApps", "ahk_exe vlc.exe"
GroupAdd "StreamingApps", "ahk_exe mpv.exe"
GroupAdd "StreamingApps", "ahk_exe plex.exe"
GroupAdd "StreamingApps", "ahk_exe kodi.exe"

#HotIf WinActive("ahk_group StreamingApps")
Backspace::Send "{Space}"

; Many streaming apps use 10-second arrow seeks, so this sends three taps.
; Nexora implements exact 30-second seeks internally and does not need this script.
Left::Send "{Left 3}"
Right::Send "{Right 3}"

; Browser/desktop apps vary here. This keeps the focused player behavior when it
; supports arrow-volume; change to {Volume_Up}/{Volume_Down} for system volume.
Up::Send "{Up}"
Down::Send "{Down}"
#HotIf
