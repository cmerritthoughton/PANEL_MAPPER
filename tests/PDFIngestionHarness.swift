import Foundation
import CoreGraphics

struct Summary: Codable {
    let metadata: SourcePageMetadata
    let vector: VectorEvidence
    let rasterWidth: Int?
    let rasterHeight: Int?
    let darkPixels: Int?
}
@main struct Harness {
    static func main() throws {
        let args=CommandLine.arguments
        let url=URL(fileURLWithPath:args[2])
        do {
            if args[1]=="encrypt" {
                let properties = [kCGPDFContextOwnerPassword:"owner-test", kCGPDFContextUserPassword:"user-test"] as CFDictionary
                var box=CGRect(x:0,y:0,width:576,height:720)
                guard let ctx=CGContext(url as CFURL,mediaBox:&box,properties) else { fatalError("Encryption fixture failed") }
                ctx.beginPDFPage(nil); ctx.endPDFPage(); ctx.closePDF(); return
            }
            var visited=0
            var cancellationChecks=0
            var retained:DecodedPage?
            if args[1]=="roundtrip" {
                guard let doc=CGPDFDocument(url as CFURL) else { fatalError("cannot open test") }
                for i in 1...doc.numberOfPages {
                    let page=doc.page(at:i)!
                    let c=try PageCoordinates(page:page,index:i)
                    let b=c.metadata.cropBox
                    for p in [CGPoint(x:b.x,y:b.y),CGPoint(x:b.x+b.width,y:b.y+b.height),CGPoint(x:b.x+b.width*0.37,y:b.y+b.height*0.63)] {
                        let q=p.applying(c.toNormalized).applying(c.toPDF)
                        precondition(abs(p.x-q.x)<1e-8 && abs(p.y-q.y)<1e-8,"round trip failed")
                    }
                }
            }
            var result:[Summary]=[]
            try LocalPDFDecoder.forEachPage(at:url,cancelled:{
                cancellationChecks += 1
                return (args[1]=="cancel" && visited>=1) || (args[1]=="cancel-scan" && cancellationChecks>=5)
            }) { page in
                visited += 1
                retained=page
                if args[1]=="invalid-raster" { try page.withRaster(maxLongEdge:2049) { _ in } }
                var width:Int?,height:Int?,dark:Int?
                if args[1]=="raster" || page.vector.requiresRaster {
                    try page.withRaster(maxLongEdge:512) { raster in
                        width=raster.width; height=raster.height
                        dark=raster.bytes.filter{$0<160}.count
                    }
                }
                result.append(Summary(metadata:page.metadata,vector:page.vector,rasterWidth:width,rasterHeight:height,darkPixels:dark))
            }
            if let retained {
                do { try retained.withRaster { _ in }; fatalError("expired page was usable") }
                catch PDFIngestionError.invalid(let message) { precondition(message.contains("no longer available")) }
            }
            print(String(decoding:try JSONEncoder().encode(result),as:UTF8.self))
        } catch {
            FileHandle.standardError.write(Data("\(error)\n".utf8)); exit(1)
        }
    }
}
