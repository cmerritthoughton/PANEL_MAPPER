// Disposable benchmark probe only, not the production PDF decoder or panel recognizer.
// Build with swiftc -O Probe.swift -framework PDFKit -framework CoreGraphics
import Foundation
import CoreGraphics
import PDFKit
import Darwin

struct Rect: Codable {
    let x: Double, y: Double, w: Double, h: Double
}
struct PageResult: Codable {
    let page: Int, widthPt: Double, heightPt: Double
    let rotation: Int32, ms: Double
    let candidates: [Rect]
}
struct Result: Codable {
    let decoder: String, mode: String, pageCount: Int, pages: [PageResult]
    let openMs: Double, peakRSSBytes: Int64
}
func clockMs() -> Double { Double(DispatchTime.now().uptimeNanoseconds) / 1_000_000 }
func normalized(_ box: CGRect, _ transform: CGAffineTransform, _ w: CGFloat, _ h: CGFloat) -> Rect {
    let r = box.applying(transform)
    return Rect(x: Double(r.minX / w), y: Double(1 - r.maxY / h), w: Double(r.width / w), h: Double(r.height / h))
}
func sorted(_ boxes: [Rect]) -> [Rect] {
    return boxes.sorted { a,b in
        if abs(a.y-b.y) > 0.015 { return a.y < b.y }
        return a.x < b.x
    }
}

// An intentionally small vector baseline. Only a stroked `re` in identity user space is
// evidence. No Form XObjects, arbitrary paths, nested matrices or clipping interpretation yet.
final class ScanState {
    var pending: [CGRect] = [], stroked: [CGRect] = []
}
let rectangleCallback: CGPDFOperatorCallback = { scanner, info in
    guard let info else { return }
    var x: CGFloat = 0, y: CGFloat = 0, w: CGFloat = 0, h: CGFloat = 0
    if CGPDFScannerPopNumber(scanner, &h) && CGPDFScannerPopNumber(scanner, &w)
       && CGPDFScannerPopNumber(scanner, &y) && CGPDFScannerPopNumber(scanner, &x) {
        Unmanaged<ScanState>.fromOpaque(info).takeUnretainedValue().pending.append(CGRect(x:x,y:y,width:w,height:h).standardized)
    }
}
let strokeCallback: CGPDFOperatorCallback = { _, info in
    guard let info else { return }; let s = Unmanaged<ScanState>.fromOpaque(info).takeUnretainedValue()
    s.stroked.append(contentsOf:s.pending); s.pending.removeAll(keepingCapacity:true)
}
let clearCallback: CGPDFOperatorCallback = { _, info in
    guard let info else { return }; Unmanaged<ScanState>.fromOpaque(info).takeUnretainedValue().pending.removeAll(keepingCapacity:true)
}
func vector(_ page: CGPDFPage, _ w: CGFloat, _ h: CGFloat) -> [Rect] {
    guard let table = CGPDFOperatorTableCreate() else { return [] }
    let stream = CGPDFContentStreamCreateWithPage(page)
    defer { CGPDFOperatorTableRelease(table); CGPDFContentStreamRelease(stream) }
    CGPDFOperatorTableSetCallback(table, "re", rectangleCallback)
    for op in ["S","s","B","B*","b","b*"] { CGPDFOperatorTableSetCallback(table, op, strokeCallback) }
    for op in ["f","F","f*","n"] { CGPDFOperatorTableSetCallback(table, op, clearCallback) }
    let state = ScanState()
    let info = Unmanaged.passUnretained(state).toOpaque()
    let scanner = CGPDFScannerCreate(stream, table, info)
    defer { CGPDFScannerRelease(scanner) }
    guard CGPDFScannerScan(scanner) else { return [] }
    let t = page.getDrawingTransform(.cropBox,rect:CGRect(x:0,y:0,width:w,height:h),rotate:0,preserveAspectRatio:true)
    return sorted(state.stroked.map { normalized($0,t,w,h) }.filter { $0.w >= 0.08 && $0.h >= 0.08 })
}

struct Run {
    var left: Int, right: Int, top: Int, bottom: Int
    var center: Int { (top+bottom)/2 }
}
// A basic classical raster baseline: long dark horizontal runs, merge nearby rows,
// pair lines with evidence down their two sides. Deliberately does not infer occluded panels.
func raster(_ page: CGPDFPage, _ wp: CGFloat, _ hp: CGFloat) -> [Rect] {
    let scale = min(1.0, 1000/max(wp,hp))
    let w=max(1,Int((wp*scale).rounded())), h=max(1,Int((hp*scale).rounded()))
    guard let ctx=CGContext(data:nil,width:w,height:h,bitsPerComponent:8,bytesPerRow:w,space:CGColorSpaceCreateDeviceGray(),bitmapInfo:CGImageAlphaInfo.none.rawValue) else {return []}
    ctx.setFillColor(gray:1,alpha:1);ctx.fill(CGRect(x:0,y:0,width:w,height:h))
    ctx.concatenate(page.getDrawingTransform(.cropBox,rect:CGRect(x:0,y:0,width:w,height:h),rotate:0,preserveAspectRatio:true))
    ctx.drawPDFPage(page)
    guard let data=ctx.data else{return []}
    let bytes=data.assumingMemoryBound(to:UInt8.self),stride=ctx.bytesPerRow
    func dark(_ x:Int,_ y:Int)->Bool { x>=0&&x<w&&y>=0&&y<h&&bytes[y*stride+x]<160 }
    var runs:[Run]=[]
    let minRun=max(12,Int(Double(w)*0.08))
    for y in 0..<h {
        var x=0
        while x<w {
            if !dark(x,y){x+=1;continue}
            let a=x
            while x<w && dark(x,y){x+=1}
            let b=x-1
            if b-a>=minRun {
                if let i=runs.lastIndex(where:{ y-$0.bottom<=2 && abs($0.left-a)<=3 && abs($0.right-b)<=3 }) {
                    runs[i].bottom=y
                } else {runs.append(Run(left:a,right:b,top:y,bottom:y))}
            }
        }
    }
    // Saturated fills produce very thick runs; not a border. Bounded candidate count to avoid
    // spending quadratic time on noisy pages in this baseline.
    let lines=Array(runs.filter{$0.bottom-$0.top<=8}.prefix(256))
    func sideSupport(_ x:Int,_ a:Int,_ b:Int)->Double {
        let step=max(1,(b-a)/100); var good=0,n=0
        for y in strideThrough(a,b,step){n+=1;if (-3...3).contains(where:{dark(x+$0,y)}){good+=1}}
        return n>0 ? Double(good)/Double(n):0
    }
    var boxes:[Rect]=[]
    for i in lines.indices { for j in lines.indices where j>i {
        let a=lines[i],b=lines[j],y0=a.center,y1=b.center
        if y1-y0 < max(8,Int(Double(h)*0.08)) || abs(a.left-b.left)>4 || abs(a.right-b.right)>4{continue}
        let x0=(a.left+b.left)/2,x1=(a.right+b.right)/2
        if sideSupport(x0,y0,y1)<0.98 || sideSupport(x1,y0,y1)<0.98{continue}
        let r=Rect(x:Double(x0)/Double(w),y:Double(y0)/Double(h),w:Double(x1-x0)/Double(w),h:Double(y1-y0)/Double(h))
        if !boxes.contains(where:{abs($0.x-r.x)<0.008&&abs($0.y-r.y)<0.008&&abs($0.w-r.w)<0.008&&abs($0.h-r.h)<0.008}) {boxes.append(r)}
    }}
    return sorted(boxes)
}
func strideThrough(_ a:Int,_ b:Int,_ step:Int)->[Int] {Array(Swift.stride(from:a,through:b,by:step))}

func run() throws {
    let args=CommandLine.arguments
    guard args.count==4,["core","pdfkit"].contains(args[1]),["metadata","vector","raster"].contains(args[2]) else {
        throw NSError(domain:"Probe usage: Probe core|pdfkit metadata|vector|raster file.pdf",code:1)
    }
    let decoder=args[1],mode=args[2],url=URL(fileURLWithPath:args[3])
    let start=clockMs()
    let core=decoder=="core" ? CGPDFDocument(url as CFURL) : nil
    let kit=decoder=="pdfkit" ? PDFDocument(url:url) : nil
    guard let count=core?.numberOfPages ?? kit?.pageCount,count>0 else {throw NSError(domain:"Unreadable PDF",code:2)}
    if core?.isEncrypted == true && core?.isUnlocked == false || kit?.isLocked == true {throw NSError(domain:"Locked PDF",code:3)}
    let open=clockMs()-start
    var results:[PageResult]=[]
    for index in 1...count {
        let result:PageResult=try autoreleasepool {
            let start=clockMs()
            guard let page=core?.page(at:index) ?? kit?.page(at:index-1)?.pageRef else {throw NSError(domain:"Missing PDF page",code:index)}
            let b=page.getBoxRect(.cropBox),rot=((page.rotationAngle%360)+360)%360
            let w=rot%180==0 ? b.width : b.height,h=rot%180==0 ? b.height : b.width
            var candidates:[Rect]=[]
            if mode=="vector" {candidates=vector(page,w,h)}
            if mode=="raster" {candidates=raster(page,w,h)}
            // Both baselines use a declared full-page placeholder when no border evidence exists.
            if mode != "metadata" && candidates.isEmpty {candidates=[Rect(x:0,y:0,w:1,h:1)]}
            return PageResult(page:index,widthPt:Double(w),heightPt:Double(h),rotation:rot,ms:clockMs()-start,candidates:candidates)
        }
        results.append(result)
    }
    var usage=rusage();getrusage(RUSAGE_SELF,&usage)
    let result=Result(decoder:decoder,mode:mode,pageCount:count,pages:results,openMs:open,peakRSSBytes:Int64(usage.ru_maxrss))
    let encoder=JSONEncoder();encoder.outputFormatting=[.sortedKeys];FileHandle.standardOutput.write(try encoder.encode(result))
}
do {try run()} catch {FileHandle.standardError.write(Data("\(error)\n".utf8));exit(1)}
