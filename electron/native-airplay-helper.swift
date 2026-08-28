import AppKit
import AVFoundation
import AVKit

private func emit(_ payload: [String: Any]) {
    guard
        let data = try? JSONSerialization.data(withJSONObject: payload),
        let line = String(data: data, encoding: .utf8)
    else { return }
    FileHandle.standardOutput.write(Data("\(line)\n".utf8))
}

private final class AirPlayAppDelegate: NSObject, NSApplicationDelegate, NSWindowDelegate {
    private let mediaURL: URL
    private let mediaTitle: String
    private let initialPosition: Double
    private let hostCenter: NSPoint?
    private var window: NSWindow?
    private var player: AVPlayer?
    private var progressTimer: Timer?
    private var externalPlaybackObservation: NSKeyValueObservation?
    private var timeControlObservation: NSKeyValueObservation?
    private var itemEndObserver: NSObjectProtocol?
    private var appliedInitialPosition = false

    init(mediaURL: URL, mediaTitle: String, initialPosition: Double, hostCenter: NSPoint?) {
        self.mediaURL = mediaURL
        self.mediaTitle = mediaTitle
        self.initialPosition = max(0, initialPosition)
        self.hostCenter = hostCenter
    }

    func applicationDidFinishLaunching(_ notification: Notification) {
        NSApp.setActivationPolicy(.accessory)

        let player = AVPlayer(url: mediaURL)
        player.allowsExternalPlayback = true
        self.player = player
        itemEndObserver = NotificationCenter.default.addObserver(
            forName: .AVPlayerItemDidPlayToEndTime,
            object: player.currentItem,
            queue: .main
        ) { _ in
            emit(["type": "playback", "state": "ended"])
        }

        let contentView = NSView(frame: NSRect(x: 0, y: 0, width: 440, height: 280))
        contentView.wantsLayer = true
        contentView.layer?.backgroundColor = NSColor(calibratedWhite: 0.045, alpha: 1).cgColor
        contentView.layer?.cornerRadius = 18
        contentView.layer?.borderWidth = 1
        contentView.layer?.borderColor = NSColor(calibratedWhite: 0.3, alpha: 0.7).cgColor

        let heading = makeLabel("Choose an AirPlay device", size: 22, weight: .bold)
        heading.alignment = .center
        heading.frame = NSRect(x: 30, y: 220, width: 380, height: 30)
        contentView.addSubview(heading)

        let title = makeLabel(mediaTitle, size: 14, weight: .medium)
        title.textColor = NSColor(calibratedWhite: 0.72, alpha: 1)
        title.alignment = .center
        title.lineBreakMode = .byTruncatingTail
        title.frame = NSRect(x: 35, y: 190, width: 370, height: 24)
        contentView.addSubview(title)

        let routePicker = AVRoutePickerView(frame: NSRect(x: 174, y: 104, width: 92, height: 70))
        routePicker.isRoutePickerButtonBordered = true
        contentView.addSubview(routePicker)

        let instruction = makeLabel("Click the AirPlay button, then select your TV.\nmacOS will display the pairing code when required.", size: 13, weight: .regular)
        instruction.textColor = NSColor(calibratedWhite: 0.67, alpha: 1)
        instruction.alignment = .center
        instruction.maximumNumberOfLines = 2
        instruction.frame = NSRect(x: 25, y: 49, width: 390, height: 42)
        contentView.addSubview(instruction)

        let cancelButton = NSButton(title: "Cancel", target: self, action: #selector(cancelAirPlay))
        cancelButton.isBordered = false
        cancelButton.contentTintColor = NSColor(calibratedWhite: 0.7, alpha: 1)
        cancelButton.frame = NSRect(x: 358, y: 14, width: 62, height: 24)
        contentView.addSubview(cancelButton)

        let window = NSPanel(
            contentRect: contentView.bounds,
            styleMask: [.borderless],
            backing: .buffered,
            defer: false
        )
        window.contentView = contentView
        window.delegate = self
        if let hostCenter, let screen = NSScreen.main {
            window.setFrameOrigin(NSPoint(
                x: hostCenter.x - contentView.bounds.width / 2,
                y: screen.frame.maxY - hostCenter.y - contentView.bounds.height / 2
            ))
        } else {
            window.center()
        }
        window.level = .floating
        window.backgroundColor = .clear
        window.isOpaque = false
        window.hasShadow = true
        window.isReleasedWhenClosed = false
        window.makeKeyAndOrderFront(nil)
        NSApp.activate(ignoringOtherApps: true)
        self.window = window

        externalPlaybackObservation = player.observe(\.isExternalPlaybackActive, options: [.initial, .new]) { player, _ in
            let active = player.isExternalPlaybackActive
            emit(["type": "route", "active": active])
            if active {
                if !self.appliedInitialPosition {
                    self.appliedInitialPosition = true
                    player.seek(
                        to: CMTime(seconds: self.initialPosition, preferredTimescale: 600),
                        toleranceBefore: .zero,
                        toleranceAfter: .zero
                    ) { finished in
                        DispatchQueue.main.async {
                            emit([
                                "type": "seeked",
                                "currentTime": player.currentTime().seconds.isFinite
                                    ? max(0, player.currentTime().seconds)
                                    : self.initialPosition,
                            ])
                            if finished { player.play() }
                        }
                    }
                } else {
                    player.play()
                }
                self.window?.orderOut(nil)
            } else {
                player.pause()
                self.window?.makeKeyAndOrderFront(nil)
                NSApp.activate(ignoringOtherApps: true)
            }
        }

        timeControlObservation = player.observe(\.timeControlStatus, options: [.new]) { player, _ in
            let state: String
            switch player.timeControlStatus {
            case .playing:
                state = "playing"
            case .waitingToPlayAtSpecifiedRate:
                state = "buffering"
            default:
                state = "paused"
            }
            emit(["type": "playback", "state": state])
        }

        progressTimer = Timer.scheduledTimer(withTimeInterval: 0.5, repeats: true) { _ in
            let playerTime = player.currentTime().seconds
            let currentTime = playerTime.isFinite ? max(0, playerTime) : 0
            let itemDuration = player.currentItem?.duration.seconds ?? 0
            let duration = itemDuration.isFinite ? max(0, itemDuration) : 0
            emit([
                "type": "progress",
                "currentTime": currentTime,
                "duration": duration,
                "paused": player.timeControlStatus != .playing,
                "volume": player.volume,
                "muted": player.isMuted,
            ])
        }

        DispatchQueue.global(qos: .userInitiated).async { [weak self] in
            while let command = readLine() {
                DispatchQueue.main.async {
                    if command == "pause" {
                        self?.player?.pause()
                    } else if command == "resume" {
                        self?.player?.play()
                    } else if command == "stop" {
                        self?.player?.pause()
                        NSApp.terminate(nil)
                    } else if command.hasPrefix("seek:"),
                              let value = Double(command.dropFirst(5)) {
                        self?.player?.seek(
                            to: CMTime(seconds: max(0, value), preferredTimescale: 600),
                            toleranceBefore: .zero,
                            toleranceAfter: .zero
                        ) { finished in
                            if finished {
                                emit(["type": "seeked", "currentTime": max(0, value)])
                            }
                        }
                    } else if command.hasPrefix("skip:"),
                              let player = self?.player,
                              let delta = Double(command.dropFirst(5)) {
                        let current = player.currentTime().seconds
                        let target = max(0, (current.isFinite ? current : 0) + delta)
                        player.seek(
                            to: CMTime(seconds: target, preferredTimescale: 600),
                            toleranceBefore: .zero,
                            toleranceAfter: .zero
                        ) { finished in
                            if finished {
                                emit(["type": "seeked", "currentTime": target])
                            }
                        }
                    } else if command.hasPrefix("volume:"),
                              let value = Float(command.dropFirst(7)) {
                        self?.player?.volume = min(1, max(0, value))
                    } else if command.hasPrefix("muted:") {
                        self?.player?.isMuted = command.dropFirst(6) == "true"
                    }
                }
            }
        }

        emit(["type": "ready"])
    }

    func windowWillClose(_ notification: Notification) {
        player?.pause()
        NSApp.terminate(nil)
    }

    func applicationWillTerminate(_ notification: Notification) {
        progressTimer?.invalidate()
        progressTimer = nil
        if let itemEndObserver {
            NotificationCenter.default.removeObserver(itemEndObserver)
            self.itemEndObserver = nil
        }
    }

    @objc private func cancelAirPlay() {
        player?.pause()
        NSApp.terminate(nil)
    }

    private func makeLabel(_ text: String, size: CGFloat, weight: NSFont.Weight) -> NSTextField {
        let label = NSTextField(labelWithString: text)
        label.font = NSFont.systemFont(ofSize: size, weight: weight)
        label.textColor = .white
        return label
    }
}

guard CommandLine.arguments.count >= 2, let mediaURL = URL(string: CommandLine.arguments[1]) else {
    emit(["type": "error", "message": "A valid stream URL is required."])
    exit(2)
}

let mediaTitle = CommandLine.arguments.count >= 3 ? CommandLine.arguments[2] : "Nexora"
let initialPosition = CommandLine.arguments.count >= 4 ? Double(CommandLine.arguments[3]) ?? 0 : 0
let centerX = CommandLine.arguments.count >= 5 ? Double(CommandLine.arguments[4]) : nil
let centerY = CommandLine.arguments.count >= 6 ? Double(CommandLine.arguments[5]) : nil
let hostCenter = centerX.flatMap { x in centerY.map { y in NSPoint(x: x, y: y) } }
let application = NSApplication.shared
private let delegate = AirPlayAppDelegate(
    mediaURL: mediaURL,
    mediaTitle: mediaTitle,
    initialPosition: initialPosition,
    hostCenter: hostCenter
)
application.delegate = delegate
application.run()
