// PM-02: local source decoding only. No panel inference or project serialization.
import Foundation
import CoreGraphics

enum PDFIngestionError: Error, CustomStringConvertible {
    case invalid(String), cancelled
    var description: String {
        switch self { case .invalid(let message): return message
        case .cancelled: return "PDF ingestion cancelled." }
    }
}

struct PDFPoint: Codable, Equatable {
    let x: Double, y: Double
    init(_ p: CGPoint) { x = p.x; y = p.y }
}
struct PDFBox: Codable, Equatable {
    let x: Double, y: Double, width: Double, height: Double
    init(_ r: CGRect) { x = r.minX; y = r.minY; width = r.width; height = r.height }
}
struct SourcePageMetadata: Codable {
    let page: Int, widthPt: Double, heightPt: Double, rotation: Int
    let mediaBox: PDFBox, cropBox: PDFBox
    let userUnit: Double
}
struct PageCoordinates {
    let metadata: SourcePageMetadata
    let toNormalized: CGAffineTransform
    var toPDF: CGAffineTransform { toNormalized.inverted() }

    init(page: CGPDFPage, index: Int) throws {
        let media = page.getBoxRect(.mediaBox).standardized
        let crop = page.getBoxRect(.cropBox).standardized.intersection(media)
        func valid(_ r: CGRect) -> Bool {
            !r.isNull && [r.minX,r.minY,r.maxX,r.maxY,r.width,r.height].allSatisfy(\.isFinite)
                && r.width > 0 && r.height > 0
        }
        guard valid(media), valid(crop) else { throw PDFIngestionError.invalid("Invalid page boxes on PDF page \(index).") }
        let rotation = Int((page.rotationAngle % 360 + 360) % 360)
        guard rotation % 90 == 0 else { throw PDFIngestionError.invalid("Unsupported rotation on PDF page \(index).") }
        var unit: CGFloat = 1
        if let dictionary = page.dictionary {
            if !CGPDFDictionaryGetNumber(dictionary, "UserUnit", &unit) { unit = 1 }
        }
        guard unit.isFinite, unit > 0 else { throw PDFIngestionError.invalid("Invalid UserUnit on PDF page \(index).") }
        let w = rotation % 180 == 0 ? crop.width : crop.height
        let h = rotation % 180 == 0 ? crop.height : crop.width
        guard (w*unit).isFinite, (h*unit).isFinite else { throw PDFIngestionError.invalid("Invalid physical size on PDF page \(index).") }
        metadata = SourcePageMetadata(page:index,widthPt:w*unit,heightPt:h*unit,rotation:rotation,
                                      mediaBox:PDFBox(media),cropBox:PDFBox(crop),userUnit:unit)
        let x = crop.minX, y = crop.minY, cw = crop.width, ch = crop.height
        // PDF coordinates: bottom-left. Display: rotated clockwise, top-left.
        switch rotation {
        case 90: toNormalized = CGAffineTransform(a:0,b:1/cw,c:1/ch,d:0,tx:-y/ch,ty:-x/cw)
        case 180: toNormalized = CGAffineTransform(a:-1/cw,b:0,c:0,d:1/ch,tx:1+x/cw,ty:-y/ch)
        case 270: toNormalized = CGAffineTransform(a:0,b:-1/cw,c:-1/ch,d:0,tx:1+y/ch,ty:1+x/cw)
        default: toNormalized = CGAffineTransform(a:1/cw,b:0,c:0,d:-1/ch,tx:-x/cw,ty:1+y/ch)
        }
    }
}

struct PathEvidence: Codable {
    let paint: String
    // Path control points are normalized but can lie beyond the visible crop. Not panel bounds.
    let points: [PDFPoint]
    let clippedOrUncertain: Bool
    let rectangleEligible: Bool
}
struct VectorEvidence: Codable {
    var paths: [PathEvidence] = []
    var textShowOperators = 0
    var externalObjectOperators = 0
    var incomplete = false
    var requiresRaster: Bool { incomplete || externalObjectOperators > 0 || paths.isEmpty }
}
private final class ScanState {
    let coordinates: PageCoordinates
    let cancelled: () -> Bool
    var evidence = VectorEvidence()
    var matrix = CGAffineTransform.identity
    var stack: [(CGAffineTransform,Bool)] = []
    var points: [PDFPoint] = []
    var rectangleEligible = true
    var subpaths = 0
    var clip = false
    var dropped = false
    var operations = 0
    var pointTotal = 0
    init(_ coordinates: PageCoordinates, _ cancelled: @escaping () -> Bool) {
        self.coordinates = coordinates; self.cancelled = cancelled
    }
    func active() -> Bool {
        operations += 1
        if operations > 100_000 || cancelled() { evidence.incomplete = true; return false }
        return true
    }
    func append(_ point: CGPoint) {
        guard points.count < 4096, pointTotal < 100_000 else { dropped = true; evidence.incomplete = true; return }
        let p = point.applying(matrix).applying(coordinates.toNormalized)
        guard p.x.isFinite, p.y.isFinite else { dropped = true; evidence.incomplete = true; return }
        points.append(PDFPoint(p)); pointTotal += 1
    }
    func paint(_ kind: String) {
        if kind != "unpainted" && !points.isEmpty && !dropped && evidence.paths.count < 4096 {
            evidence.paths.append(PathEvidence(paint:kind,points:points,clippedOrUncertain:clip,rectangleEligible:rectangleEligible && subpaths == 1))
        } else if evidence.paths.count >= 4096 { evidence.incomplete = true }
        points.removeAll(keepingCapacity:true); dropped = false; rectangleEligible = true; subpaths = 0
    }
}
private func state(_ scanner: CGPDFScannerRef?, _ info: UnsafeMutableRawPointer?) -> ScanState? {
    guard let info else { return nil }
    let s = Unmanaged<ScanState>.fromOpaque(info).takeUnretainedValue()
    if s.active() { return s }
    if let scanner { CGPDFScannerStop(scanner) }
    return nil
}
private func numbers(_ scanner: CGPDFScannerRef?, _ count: Int) -> [CGFloat]? {
    guard let scanner else { return nil }
    var values = [CGFloat](repeating:0,count:count)
    for i in values.indices.reversed() {
        guard CGPDFScannerPopNumber(scanner,&values[i]), values[i].isFinite else { return nil }
    }
    return values
}
private let rectOp: CGPDFOperatorCallback = { scanner,info in
    guard let s = state(scanner,info) else { return }
    guard let v = numbers(scanner,4) else { s.evidence.incomplete=true; return }
    s.subpaths += 1
    let x=v[0], y=v[1], w=v[2], h=v[3]
    for p in [CGPoint(x:x,y:y),CGPoint(x:x+w,y:y),CGPoint(x:x+w,y:y+h),CGPoint(x:x,y:y+h),CGPoint(x:x,y:y)] { s.append(p) }
}
private let moveOp: CGPDFOperatorCallback = { scanner,info in
    guard let s=state(scanner,info),let v=numbers(scanner,2) else { return }
    s.subpaths += 1; s.append(CGPoint(x:v[0],y:v[1]))
}
private let closePathOp: CGPDFOperatorCallback = { scanner,info in
    guard let s=state(scanner,info),s.subpaths==1,let p=s.points.first else { return }
    if s.points.last != p {
        guard s.points.count<4096,s.pointTotal<100_000 else { s.dropped=true; s.evidence.incomplete=true; return }
        s.points.append(p); s.pointTotal += 1
    }
}
private let pointOp: CGPDFOperatorCallback = { scanner,info in
    guard let s = state(scanner,info) else { return }
    guard let v = numbers(scanner,2) else { s.evidence.incomplete=true; return }
    s.append(CGPoint(x:v[0],y:v[1]))
}
private let curveOp: CGPDFOperatorCallback = { scanner,info in
    guard let s = state(scanner,info) else { return }
    guard let v = numbers(scanner,6) else { s.evidence.incomplete=true; return }
    s.rectangleEligible=false
    for i in stride(from:0,to:6,by:2) { s.append(CGPoint(x:v[i],y:v[i+1])) }
}
private let shortCurveOp: CGPDFOperatorCallback = { scanner,info in
    guard let s = state(scanner,info) else { return }
    guard let v = numbers(scanner,4) else { s.evidence.incomplete=true; return }
    s.rectangleEligible=false
    for i in stride(from:0,to:4,by:2) { s.append(CGPoint(x:v[i],y:v[i+1])) }
}
private let matrixOp: CGPDFOperatorCallback = { scanner,info in
    guard let s = state(scanner,info) else { return }
    guard let v = numbers(scanner,6) else { s.evidence.incomplete=true; return }
    let m = CGAffineTransform(a:v[0],b:v[1],c:v[2],d:v[3],tx:v[4],ty:v[5])
    s.matrix = m.concatenating(s.matrix)
}
private let pushOp: CGPDFOperatorCallback = { scanner,info in
    guard let s = state(scanner,info) else { return }
    if s.stack.count < 256 { s.stack.append((s.matrix,s.clip)) }
    else { s.evidence.incomplete = true; s.dropped = true }
}
private let popOp: CGPDFOperatorCallback = { scanner,info in
    guard let s = state(scanner,info) else { return }
    if let saved = s.stack.popLast() { (s.matrix,s.clip) = saved }
    else { s.evidence.incomplete = true }
}
private let strokeOp: CGPDFOperatorCallback = { scanner,info in state(scanner,info)?.paint("stroke") }
private let fillOp: CGPDFOperatorCallback = { scanner,info in state(scanner,info)?.paint("fill") }
private let bothOp: CGPDFOperatorCallback = { scanner,info in state(scanner,info)?.paint("fillStroke") }
private let clearOp: CGPDFOperatorCallback = { scanner,info in state(scanner,info)?.paint("unpainted") }
private let clipOp: CGPDFOperatorCallback = { scanner,info in
    if let s = state(scanner,info) { s.clip = true; s.evidence.incomplete = true }
}
private let textOp: CGPDFOperatorCallback = { scanner,info in state(scanner,info)?.evidence.textShowOperators += 1 }
private let objectOp: CGPDFOperatorCallback = { scanner,info in state(scanner,info)?.evidence.externalObjectOperators += 1 }
private func scan(_ page: CGPDFPage, _ coordinates: PageCoordinates, _ cancelled: @escaping () -> Bool) -> VectorEvidence {
    let s=ScanState(coordinates,cancelled)
    guard let table=CGPDFOperatorTableCreate() else { s.evidence.incomplete=true; return s.evidence }
    let stream=CGPDFContentStreamCreateWithPage(page)
    defer { CGPDFOperatorTableRelease(table); CGPDFContentStreamRelease(stream) }
    for (op,callback) in [("re",rectOp),("m",moveOp),("l",pointOp),("h",closePathOp),("c",curveOp),("v",shortCurveOp),("y",shortCurveOp),
                          ("cm",matrixOp),("q",pushOp),("Q",popOp),("S",strokeOp),("s",strokeOp),
                          ("f",fillOp),("F",fillOp),("f*",fillOp),("B",bothOp),("B*",bothOp),("b",bothOp),("b*",bothOp),
                          ("n",clearOp),("W",clipOp),("W*",clipOp),("Tj",textOp),("TJ",textOp),("'",textOp),("\"",textOp),("Do",objectOp),("BI",objectOp)] {
        CGPDFOperatorTableSetCallback(table,op,callback)
    }
    let scanner=CGPDFScannerCreate(stream,table,Unmanaged.passUnretained(s).toOpaque())
    defer { CGPDFScannerRelease(scanner) }
    if !CGPDFScannerScan(scanner) { s.evidence.incomplete=true }
    if !s.stack.isEmpty { s.evidence.incomplete=true }
    return s.evidence
}

// Raster lifetime is scoped to the supplied closure. Pixel rows use top-left origin.
struct RasterView {
    let width: Int, height: Int, stride: Int
    let bytes: UnsafeBufferPointer<UInt8>
}
private final class PageLease {
    var page: CGPDFPage?
    init(_ page: CGPDFPage) { self.page = page }
}

struct DecodedPage {
    let metadata: SourcePageMetadata
    let vector: VectorEvidence
    fileprivate let lease: PageLease
    fileprivate let cancelled: () -> Bool

    func withRaster<T>(maxLongEdge: Int = 1000, analysisScale: Double = 1, _ body: (RasterView) throws -> T) throws -> T {
        guard !cancelled() else { throw PDFIngestionError.cancelled }
        guard let page=lease.page else { throw PDFIngestionError.invalid("Decoded page is no longer available; render within the visit callback.") }
        guard (1...2048).contains(maxLongEdge) else { throw PDFIngestionError.invalid("Raster long edge must be 1–2048 pixels.") }
        let w=metadata.widthPt,h=metadata.heightPt
        guard analysisScale.isFinite, (1...2).contains(analysisScale) else {
            throw PDFIngestionError.invalid("Analysis scale must be 1–2.")
        }
        // Physical-point baseline (at most maxLongEdge pixels), with explicit bounded supersampling.
        let scale=min(analysisScale,Double(maxLongEdge)*analysisScale/max(w,h),2048/max(w,h))
        let width=max(1,Int((w*scale).rounded())), height=max(1,Int((h*scale).rounded()))
        guard let ctx=CGContext(data:nil,width:width,height:height,bitsPerComponent:8,bytesPerRow:width,
                                space:CGColorSpaceCreateDeviceGray(),bitmapInfo:CGImageAlphaInfo.none.rawValue) else {
            throw PDFIngestionError.invalid("Cannot allocate raster for PDF page \(metadata.page).")
        }
        let rect=CGRect(x:0,y:0,width:width,height:height)
        ctx.setFillColor(gray:1,alpha:1); ctx.fill(rect)
        // CGPDFPage.getDrawingTransform can center an unscaled page in a larger
        // destination. Apply supersampling in the context instead, so the
        // normalized displayed coordinates are identical at every resolution.
        let baseScale=min(1,Double(maxLongEdge)/max(w,h))
        let baseWidth=max(1,Int((w*baseScale).rounded())),baseHeight=max(1,Int((h*baseScale).rounded()))
        ctx.scaleBy(x:Double(width)/Double(baseWidth),y:Double(height)/Double(baseHeight))
        let baseRect=CGRect(x:0,y:0,width:baseWidth,height:baseHeight)
        ctx.concatenate(page.getDrawingTransform(.cropBox,rect:baseRect,rotate:0,preserveAspectRatio:true))
        ctx.drawPDFPage(page)
        guard !cancelled() else { throw PDFIngestionError.cancelled }
        guard let data=ctx.data else { throw PDFIngestionError.invalid("Cannot read raster pixels.") }
        // CGContext owns the buffer; retain it until the callback returns.
        return try withExtendedLifetime(ctx) {
            try body(RasterView(width:width,height:height,stride:ctx.bytesPerRow,
                bytes:UnsafeBufferPointer(start:data.assumingMemoryBound(to:UInt8.self),count:ctx.bytesPerRow*height)))
        }
    }
}

enum LocalPDFDecoder {
    // Matches the pinned v4 contract. A test compares this limit to the upstream schema/spec.
    static let maxPages = 400
    static func forEachPage(at url: URL, cancelled: @escaping () -> Bool = { false },
                            onDocument: (Int) throws -> Void = { _ in },
                            _ visit: (DecodedPage) throws -> Void) throws {
        guard !cancelled() else { throw PDFIngestionError.cancelled }
        guard url.isFileURL, FileManager.default.isReadableFile(atPath:url.path),
              (try? url.resourceValues(forKeys:[.isRegularFileKey]).isRegularFile) == true else {
            throw PDFIngestionError.invalid("Choose a readable local PDF file.")
        }
        guard let pdf=CGPDFDocument(url as CFURL) else {
            throw PDFIngestionError.invalid("Cannot open PDF; check that it is a valid, undamaged PDF file.")
        }
        guard !pdf.isEncrypted else { throw PDFIngestionError.invalid("Encrypted PDF is unsupported; supply an authorized unencrypted copy.") }
        let count=pdf.numberOfPages
        guard (1...maxPages).contains(count) else { throw PDFIngestionError.invalid("PDF must have 1–\(maxPages) pages; found \(count).") }
        try onDocument(count)
        for i in 1...count {
            try autoreleasepool {
                guard !cancelled() else { throw PDFIngestionError.cancelled }
                guard let page=pdf.page(at:i) else { throw PDFIngestionError.invalid("Cannot read PDF page \(i).") }
                let coordinates=try PageCoordinates(page:page,index:i)
                let v=scan(page,coordinates,cancelled)
                guard !cancelled() else { throw PDFIngestionError.cancelled }
                let lease=PageLease(page)
                defer { lease.page=nil }
                try visit(DecodedPage(metadata:coordinates.metadata,vector:v,lease:lease,cancelled:cancelled))
                guard !cancelled() else { throw PDFIngestionError.cancelled }
            }
        }
    }
}
