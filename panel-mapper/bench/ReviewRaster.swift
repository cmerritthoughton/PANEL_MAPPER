// Developer-only local review raster. It does not invoke recognition.
import Foundation
import CoreGraphics
import ImageIO
import UniformTypeIdentifiers
@main struct ReviewRaster {
    static func main() throws {
        let args=CommandLine.arguments
        guard args.count>=4 else { throw PDFIngestionError.invalid("Usage: review-raster PDF output-dir page...") }
        let dir=URL(fileURLWithPath:args[2])
        let wanted=Set(args.dropFirst(3).compactMap(Int.init))
        try FileManager.default.createDirectory(at:dir,withIntermediateDirectories:true)
        var metadata:[SourcePageMetadata]=[]
        try LocalPDFDecoder.forEachPage(at:URL(fileURLWithPath:args[1])) { page in
            metadata.append(page.metadata)
            guard wanted.contains(page.metadata.page) else { return }
            try page.withRaster(maxLongEdge:1600) { raster in
                let data=Data(raster.bytes)
                guard let provider=CGDataProvider(data:data as CFData),
                      let image=CGImage(width:raster.width,height:raster.height,bitsPerComponent:8,bitsPerPixel:8,bytesPerRow:raster.stride,space:CGColorSpaceCreateDeviceGray(),bitmapInfo:CGBitmapInfo(rawValue:0),provider:provider,decode:nil,shouldInterpolate:false,intent:.defaultIntent),
                      let dest=CGImageDestinationCreateWithURL(dir.appendingPathComponent("\(page.metadata.page).png") as CFURL,UTType.png.identifier as CFString,1,nil)
                else { throw PDFIngestionError.invalid("Cannot create local review raster") }
                CGImageDestinationAddImage(dest,image,nil)
                guard CGImageDestinationFinalize(dest) else { throw PDFIngestionError.invalid("Cannot finish local review raster") }
            }
        }
        guard wanted.isSubset(of:Set(metadata.map(\.page))) else { throw PDFIngestionError.invalid("Review page out of range") }
        let encoder=JSONEncoder();encoder.outputFormatting=[.prettyPrinted,.sortedKeys]
        try encoder.encode(metadata).write(to:dir.appendingPathComponent("metadata.json"))
    }
}
