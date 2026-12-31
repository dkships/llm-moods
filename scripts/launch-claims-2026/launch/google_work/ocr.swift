import Foundation
import Vision
import ImageIO
var out: [String: [String]] = [:]
for path in CommandLine.arguments.dropFirst() {
    guard let src = CGImageSourceCreateWithURL(URL(fileURLWithPath: path) as CFURL, nil) else { continue }
    let n = CGImageSourceGetCount(src)
    guard let img = CGImageSourceCreateImageAtIndex(src, n - 1, nil) else { continue }
    // composite on white so transparent charts stay legible
    let w = img.width, h = img.height
    let ctx = CGContext(data: nil, width: w, height: h, bitsPerComponent: 8, bytesPerRow: 0, space: CGColorSpaceCreateDeviceRGB(), bitmapInfo: CGImageAlphaInfo.premultipliedLast.rawValue)!
    ctx.setFillColor(CGColor(red: 1, green: 1, blue: 1, alpha: 1)); ctx.fill(CGRect(x: 0, y: 0, width: w, height: h))
    ctx.draw(img, in: CGRect(x: 0, y: 0, width: w, height: h))
    let req = VNRecognizeTextRequest(); req.recognitionLevel = .accurate; req.usesLanguageCorrection = false
    try? VNImageRequestHandler(cgImage: ctx.makeImage()!, options: [:]).perform([req])
    let obs = (req.results ?? []).sorted { $0.boundingBox.midY > $1.boundingBox.midY }
    var rows: [[VNRecognizedTextObservation]] = []
    for o in obs {
        if let last = rows.last, abs(last[0].boundingBox.midY - o.boundingBox.midY) < last[0].boundingBox.height * 0.6 { rows[rows.count-1].append(o) }
        else { rows.append([o]) }
    }
    out[(path as NSString).lastPathComponent] = rows.map { r in r.sorted { $0.boundingBox.minX < $1.boundingBox.minX }.compactMap { $0.topCandidates(1).first?.string }.joined(separator: " | ") }
}
print(String(data: try! JSONSerialization.data(withJSONObject: out, options: [.sortedKeys, .prettyPrinted]), encoding: .utf8)!)
