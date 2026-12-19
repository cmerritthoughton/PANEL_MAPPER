// Test/benchmark entry point for the actual production recognition interface.
import Foundation
import Darwin

struct RecognitionRun: Codable {
    let pages:[PageRecognition]
    let recognitionMs:[Double]
    let elapsedMs:Double
    let peakRSSMiB:Double
}
@main struct RecognitionProbe {
    static func main() {
        do { try run() } catch {
            FileHandle.standardError.write(Data("\(error)\n".utf8)); exit(1)
        }
    }
    static func run() throws {
        let args=CommandLine.arguments
        guard args.count>=3,let direction=ReadingDirection(rawValue:args[1]) else {
            throw PDFIngestionError.invalid("Usage: recognition <ltr|rtl> <local PDF> [cancel]")
        }
        let start=DispatchTime.now().uptimeNanoseconds
        var pages:[PageRecognition]=[],times:[Double]=[]
        var checks=0
        let cancelled = { () -> Bool in
            checks += 1
            return args.count>3 && args[3]=="cancel" && checks>5
        }
        try LocalPDFDecoder.forEachPage(at:URL(fileURLWithPath:args[2])) { page in
            let t=DispatchTime.now().uptimeNanoseconds
            pages.append(try PanelRecognizer.recognize(page,direction:direction,cancelled:cancelled))
            times.append(Double(DispatchTime.now().uptimeNanoseconds-t)/1e6)
        }
        var usage=rusage();getrusage(RUSAGE_SELF,&usage)
        let result=RecognitionRun(pages:pages,recognitionMs:times,
            elapsedMs:Double(DispatchTime.now().uptimeNanoseconds-start)/1e6,peakRSSMiB:Double(usage.ru_maxrss)/(1024*1024))
        let encoder=JSONEncoder();encoder.outputFormatting=[.sortedKeys]
        FileHandle.standardOutput.write(try encoder.encode(result))
    }
}
