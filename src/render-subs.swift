import Foundation
import AppKit

// Renders SRT cues into crisp transparent floating-pill PNGs (rounded dark translucent pill, Helvetica Neue)
// Usage: swift render-subs.swift <srt_path> <out_dir> <width> <height>

guard CommandLine.arguments.count >= 5 else {
    fputs("Usage: render-subs.swift <srt> <outDir> <w> <h>\n", stderr)
    exit(1)
}

let srtPath = CommandLine.arguments[1]
let outDir = CommandLine.arguments[2]
let width = Int(CommandLine.arguments[3]) ?? 1440
let height = Int(CommandLine.arguments[4]) ?? 960

let srt = try String(contentsOfFile: srtPath, encoding: .utf8)
try FileManager.default.createDirectory(atPath: outDir, withIntermediateDirectories: true)

func parseTime(_ s: String) -> Double {
    let parts = s.trimmingCharacters(in: .whitespaces).replacingOccurrences(of: ",", with: ".").split(separator: ":")
    guard parts.count == 3 else { return 0 }
    return (Double(parts[0]) ?? 0) * 3600 + (Double(parts[1]) ?? 0) * 60 + (Double(parts[2]) ?? 0)
}

let blocks = srt.replacingOccurrences(of: "\r\n", with: "\n").components(separatedBy: "\n\n")
var manifest: [[String: Any]] = []

let font = NSFont(name: "Helvetica Neue Medium", size: 20) ?? NSFont.systemFont(ofSize: 20, weight: .medium)
let para = NSMutableParagraphStyle()
para.alignment = .center
para.lineSpacing = 4

let attrs: [NSAttributedString.Key: Any] = [
    .font: font,
    .foregroundColor: NSColor(calibratedWhite: 1.0, alpha: 0.97),
    .paragraphStyle: para,
]

let maxTextWidth = CGFloat(width - 220)
let padX: CGFloat = 22
let padY: CGFloat = 11
let bottomMargin: CGFloat = 26

var idx = 0
for rawBlock in blocks {
    let lines = rawBlock.split(separator: "\n", omittingEmptySubsequences: true).map(String.init)
    guard lines.count >= 3 else { continue }
    let times = lines[1].components(separatedBy: "-->")
    guard times.count == 2 else { continue }
    let startSec = parseTime(times[0])
    let endSec = parseTime(times[1])
    let text = lines.dropFirst(2).joined(separator: "\n")

    let attrStr = NSAttributedString(string: text, attributes: attrs)
    let textRect = attrStr.boundingRect(
        with: NSSize(width: maxTextWidth, height: 220),
        options: [.usesLineFragmentOrigin, .usesFontLeading]
    )
    let boxW = ceil(textRect.width) + padX * 2
    let boxH = ceil(textRect.height) + padY * 2

    let imgW = Int(ceil(boxW)) + 16
    let imgH = Int(ceil(boxH)) + 16

    guard let rep = NSBitmapImageRep(
        bitmapDataPlanes: nil,
        pixelsWide: imgW,
        pixelsHigh: imgH,
        bitsPerSample: 8,
        samplesPerPixel: 4,
        hasAlpha: true,
        isPlanar: false,
        colorSpaceName: .calibratedRGB,
        bytesPerRow: 0,
        bitsPerPixel: 0
    ) else { continue }

    NSGraphicsContext.saveGraphicsState()
    NSGraphicsContext.current = NSGraphicsContext(bitmapImageRep: rep)

    NSColor.clear.set()
    NSRect(x: 0, y: 0, width: imgW, height: imgH).fill()

    let pillRect = NSRect(x: 8, y: 8, width: boxW, height: boxH)
    let path = NSBezierPath(roundedRect: pillRect, xRadius: 12, yRadius: 12)
    NSColor(calibratedRed: 0.06, green: 0.09, blue: 0.16, alpha: 0.72).setFill()
    path.fill()
    NSColor(calibratedWhite: 1.0, alpha: 0.12).setStroke()
    path.lineWidth = 1.0
    path.stroke()

    let drawRect = NSRect(x: 8 + padX, y: 8 + padY - 1, width: ceil(textRect.width), height: ceil(textRect.height) + 2)
    attrStr.draw(with: drawRect, options: [.usesLineFragmentOrigin, .usesFontLeading])

    NSGraphicsContext.restoreGraphicsState()

    let pngPath = "\(outDir)/sub_\(idx).png"
    if let pngData = rep.representation(using: .png, properties: [:]) {
        try pngData.write(to: URL(fileURLWithPath: pngPath))
        let xPos = (width - imgW) / 2
        let yPos = height - imgH - Int(bottomMargin)
        manifest.append([
            "idx": idx,
            "path": pngPath,
            "start": startSec,
            "end": endSec,
            "x": xPos,
            "y": yPos,
        ])
        idx += 1
    }
}

let jsonData = try JSONSerialization.data(withJSONObject: manifest, options: [])
print(String(data: jsonData, encoding: .utf8) ?? "[]")
