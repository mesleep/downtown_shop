
import Foundation
import AVFoundation
import CoreVideo
import ImageIO
import CoreGraphics

func loadCG(_ path: String) -> CGImage? {
    let url = URL(fileURLWithPath: path) as CFURL
    guard let src = CGImageSourceCreateWithURL(url, nil) else { return nil }
    return CGImageSourceCreateImageAtIndex(src, 0, nil)
}
let args = CommandLine.arguments
guard args.count >= 4 else { fputs("usage: encode <framesDir> <fps> <out.mp4>\n", stderr); exit(1) }
let dir = args[1]; let fps = Int(args[2]) ?? 60; let outPath = args[3]
let fm = FileManager.default
guard let all = try? fm.contentsOfDirectory(atPath: dir) else { fputs("bad dir\n", stderr); exit(2) }
let files = all.filter({ $0.hasSuffix(".jpg") || $0.hasSuffix(".png") }).sorted()
guard let firstCG = loadCG(dir + "/" + files[0]) else { fputs("no first frame\n", stderr); exit(3) }
let w = firstCG.width, h = firstCG.height
try? fm.removeItem(atPath: outPath)
let outURL = URL(fileURLWithPath: outPath)
guard let writer = try? AVAssetWriter(outputURL: outURL, fileType: .mp4) else { fputs("writer fail\n", stderr); exit(4) }
let settings: [String: Any] = [
    AVVideoCodecKey: AVVideoCodecType.h264,
    AVVideoWidthKey: w,
    AVVideoHeightKey: h,
    AVVideoCompressionPropertiesKey: [
        AVVideoAverageBitRateKey: 12_000_000,
        AVVideoProfileLevelKey: AVVideoProfileLevelH264HighAutoLevel,
        AVVideoExpectedSourceFrameRateKey: fps,
        AVVideoMaxKeyFrameIntervalKey: fps * 2,
        AVVideoAllowFrameReorderingKey: false
    ] as [String: Any]
]
let input = AVAssetWriterInput(mediaType: .video, outputSettings: settings)
input.expectsMediaDataInRealTime = false
let attrs: [String: Any] = [
    kCVPixelBufferPixelFormatTypeKey as String: kCVPixelFormatType_32BGRA,
    kCVPixelBufferWidthKey as String: w,
    kCVPixelBufferHeightKey as String: h,
    kCVPixelBufferCGImageCompatibilityKey as String: true,
    kCVPixelBufferCGBitmapContextCompatibilityKey as String: true
]
let adaptor = AVAssetWriterInputPixelBufferAdaptor(assetWriterInput: input, sourcePixelBufferAttributes: attrs)
guard writer.canAdd(input) else { fputs("cannot add input\n", stderr); exit(5) }
writer.add(input)
guard writer.startWriting() else { fputs("start writing failed: \(String(describing: writer.error))\n", stderr); exit(6) }
writer.startSession(atSourceTime: .zero)
guard let pool = adaptor.pixelBufferPool else { fputs("no pool\n", stderr); exit(7) }
let colorSpace = CGColorSpaceCreateDeviceRGB()
var appended = 0
for (i, f) in files.enumerated() {
    guard let cg = loadCG(dir + "/" + f) else { continue }
    while !input.isReadyForMoreMediaData { usleep(1000) }
    var pb: CVPixelBuffer?
    guard CVPixelBufferPoolCreatePixelBuffer(nil, pool, &pb) == kCVReturnSuccess, let buf = pb else { fputs("pb fail\n", stderr); exit(8) }
    CVPixelBufferLockBaseAddress(buf, [])
    guard let base = CVPixelBufferGetBaseAddress(buf) else { exit(9) }
    let stride = CVPixelBufferGetBytesPerRow(buf)
    if let ctx = CGContext(data: base, width: w, height: h, bitsPerComponent: 8, bytesPerRow: stride, space: colorSpace, bitmapInfo: CGImageAlphaInfo.premultipliedFirst.rawValue | CGBitmapInfo.byteOrder32Little.rawValue) {
        ctx.clear(CGRect(x: 0, y: 0, width: w, height: h))
        // Bitmap context origin is bottom-left; drawing CGImage directly renders upright in the encoded video.
        ctx.draw(cg, in: CGRect(x: 0, y: 0, width: w, height: h))
    }
    CVPixelBufferUnlockBaseAddress(buf, [])
    let t = CMTime(value: CMTimeValue(i), timescale: CMTimeScale(fps))
    if !adaptor.append(buf, withPresentationTime: t) {
        fputs("append failed at \(i): \(String(describing: writer.error))\n", stderr); exit(10)
    }
    appended += 1
}
input.markAsFinished()
let sem = DispatchSemaphore(value: 0)
writer.finishWriting { sem.signal() }
sem.wait()
if writer.status == .completed { print("OK \(appended) frames \(w)x\(h) @\(fps) -> \(outPath)") } else { fputs("finish failed: \(String(describing: writer.error))\n", stderr); exit(11) }
