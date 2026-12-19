import Foundation
import CoreGraphics

// Persistent macOS OS-level mouse & keyboard driver (newline-delimited JSON on stdin).
// Uses native CoreGraphics CGEvents so the real macOS cursor and keyboard drive the UI.

let source = CGEventSource(stateID: .hidSystemState)

func currentPos() -> CGPoint {
    return CGEvent(source: nil)?.location ?? CGPoint(x: 400, y: 400)
}

func postMouse(_ type: CGEventType, x: Double, y: Double, button: CGMouseButton = .left, clickState: Int64 = 1) {
    let pt = CGPoint(x: x, y: y)
    guard let ev = CGEvent(mouseEventSource: source, mouseType: type, mouseCursorPosition: pt, mouseButton: button) else { return }
    if type == .leftMouseDown || type == .leftMouseUp {
        ev.setIntegerValueField(.mouseEventClickState, value: clickState)
    }
    ev.post(tap: .cghidEventTap)
}

func postScroll(dy: Int32, dx: Int32 = 0) {
    guard let ev = CGEvent(scrollWheelEvent2Source: source, units: .pixel, wheelCount: 2, wheel1: dy, wheel2: dx, wheel3: 0) else { return }
    ev.post(tap: .cghidEventTap)
}

func parseFlags(_ arr: [String]?) -> CGEventFlags {
    var flags: CGEventFlags = []
    for f in arr ?? [] {
        switch f.lowercased() {
        case "cmd", "command", "meta": flags.insert(.maskCommand)
        case "shift": flags.insert(.maskShift)
        case "alt", "option": flags.insert(.maskAlternate)
        case "ctrl", "control": flags.insert(.maskControl)
        default: break
        }
    }
    return flags
}

func postKey(code: CGKeyCode, flags: CGEventFlags) {
    if let down = CGEvent(keyboardEventSource: source, virtualKey: code, keyDown: true) {
        down.flags = flags
        down.post(tap: .cghidEventTap)
    }
    usleep(22000)
    if let up = CGEvent(keyboardEventSource: source, virtualKey: code, keyDown: false) {
        up.flags = flags
        up.post(tap: .cghidEventTap)
    }
}

func postUnicode(_ text: String) {
    let utf16 = Array(text.utf16)
    if let down = CGEvent(keyboardEventSource: source, virtualKey: 0, keyDown: true) {
        down.keyboardSetUnicodeString(stringLength: utf16.count, unicodeString: utf16)
        down.post(tap: .cghidEventTap)
    }
    usleep(16000)
    if let up = CGEvent(keyboardEventSource: source, virtualKey: 0, keyDown: false) {
        up.keyboardSetUnicodeString(stringLength: utf16.count, unicodeString: utf16)
        up.post(tap: .cghidEventTap)
    }
}

setbuf(stdout, nil)
print("{\"ready\":true}")

while let line = readLine() {
    let trimmed = line.trimmingCharacters(in: .whitespacesAndNewlines)
    if trimmed.isEmpty { continue }
    guard let data = trimmed.data(using: .utf8),
          let obj = try? JSONSerialization.jsonObject(with: data) as? [String: Any],
          let op = obj["op"] as? String else {
        print("{\"ok\":false,\"error\":\"invalid_json\"}")
        continue
    }

    switch op {
    case "quit":
        print("{\"ok\":true,\"bye\":true}")
        exit(0)
    case "pos":
        let p = currentPos()
        print("{\"ok\":true,\"x\":\(p.x),\"y\":\(p.y)}")
    case "move":
        let x = obj["x"] as? Double ?? 0
        let y = obj["y"] as? Double ?? 0
        postMouse(.mouseMoved, x: x, y: y)
        if obj["ack"] as? Bool == true { print("{\"ok\":true}") }
    case "down":
        let x = obj["x"] as? Double ?? 0
        let y = obj["y"] as? Double ?? 0
        let clicks = Int64(obj["clicks"] as? Int ?? 1)
        postMouse(.leftMouseDown, x: x, y: y, clickState: clicks)
        print("{\"ok\":true}")
    case "up":
        let x = obj["x"] as? Double ?? 0
        let y = obj["y"] as? Double ?? 0
        let clicks = Int64(obj["clicks"] as? Int ?? 1)
        postMouse(.leftMouseUp, x: x, y: y, clickState: clicks)
        print("{\"ok\":true}")
    case "drag":
        let x = obj["x"] as? Double ?? 0
        let y = obj["y"] as? Double ?? 0
        postMouse(.leftMouseDragged, x: x, y: y)
        if obj["ack"] as? Bool == true { print("{\"ok\":true}") }
    case "scroll":
        let dy = Int32(obj["dy"] as? Int ?? 0)
        let dx = Int32(obj["dx"] as? Int ?? 0)
        postScroll(dy: dy, dx: dx)
        if obj["ack"] as? Bool == true { print("{\"ok\":true}") }
    case "key":
        let code = CGKeyCode(obj["code"] as? Int ?? 0)
        let flags = parseFlags(obj["flags"] as? [String])
        postKey(code: code, flags: flags)
        print("{\"ok\":true}")
    case "type":
        let text = obj["text"] as? String ?? ""
        postUnicode(text)
        print("{\"ok\":true}")
    default:
        print("{\"ok\":false,\"error\":\"unknown_op\"}")
    }
}
