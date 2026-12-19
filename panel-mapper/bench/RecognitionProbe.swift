// Test/benchmark entry point for the actual production recognition interface.
import Foundation
import Darwin

struct RecognitionRun: Codable {
    let pages:[PageRecognition]
    let recognitionMs:[Double]
    let elapsedMs:Double
    let peakRSSMiB:Double
    let rasterPasses:[[RasterPassMeasurement]]
}
@main struct RecognitionProbe {
    static func main() {
        do { try run() } catch {
            FileHandle.standardError.write(Data("\(error)\n".utf8)); exit(1)
        }
    }
    static func run() throws {
        let args=CommandLine.arguments
        if args.count==2 && args[1]=="--test-refinement" {
            // Original synthetic hypotheses: adjacent baseline tier corroborates a
            // horizontal cut, while an unrelated vertical cut has no counterpart.
            let upper=PanelBounds(x:0.1,y:0.1,w:0.38,h:0.38)
            let lower=PanelBounds(x:0.1,y:0.5,w:0.38,h:0.38)
            let full=PanelBounds(x:0.5,y:0.1,w:0.38,h:0.78)
            let r1=PanelBounds(x:0.5,y:0.1,w:0.38,h:0.38),r2=PanelBounds(x:0.5,y:0.5,w:0.38,h:0.38)
            let false1=PanelBounds(x:0.1,y:0.1,w:0.18,h:0.38),false2=PanelBounds(x:0.3,y:0.1,w:0.18,h:0.38)
            let old=[upper,lower,full]
            let accepted=PanelRecognizer.corroboratedRefinement(old,[false1,false2,lower,r1,r2])
            let rejected=PanelRecognizer.corroboratedRefinement(old,[false1,false2,lower,full])
            let lost=PanelRecognizer.corroboratedRefinement(old,[false1,false2,r1,r2])
            guard PanelRecognizer.hasMixedSpan(old),accepted==[upper,lower,r1,r2],rejected==nil,lost==nil else {
                throw PDFIngestionError.invalid("Refinement regression")
            }
            print("ok")
            return
        }
        guard args.count>=3,let direction=ReadingDirection(rawValue:args[1]) else {
            throw PDFIngestionError.invalid("Usage: recognition <ltr|rtl> <local PDF> [cancel]")
        }
        let start=DispatchTime.now().uptimeNanoseconds
        var pages:[PageRecognition]=[],times:[Double]=[],passes:[[RasterPassMeasurement]]=[]
        var resolution:RecognitionResolution = .adaptive
        var selected:Set<Int>?
        for arg in args.dropFirst(3) {
            if arg == "cancel" { continue }
            if arg.hasPrefix("--pages=") {
                let tokens=arg.dropFirst(8).split(separator:",",omittingEmptySubsequences:false)
                let values=tokens.compactMap { Int($0) }
                guard !values.isEmpty,values.count==tokens.count,values.allSatisfy({$0>0}) else { throw PDFIngestionError.invalid("Invalid benchmark page selection") }
                selected=Set(values)
            } else if let r=RecognitionResolution(rawValue:arg) { resolution=r }
            else { throw PDFIngestionError.invalid("Unknown benchmark option") }
        }
        var checks=0
        let cancelled = { () -> Bool in
            checks += 1
            return args.dropFirst(3).contains("cancel") && checks>5
        }
        try LocalPDFDecoder.forEachPage(at:URL(fileURLWithPath:args[2])) { page in
            if let selected=selected, !selected.contains(page.metadata.page) { return }
            let t=DispatchTime.now().uptimeNanoseconds
            var pagePasses:[RasterPassMeasurement]=[]
            pages.append(try PanelRecognizer.recognize(page,direction:direction,cancelled:cancelled,resolution:resolution,onRasterPass:{pagePasses.append($0)}))
            passes.append(pagePasses)
            times.append(Double(DispatchTime.now().uptimeNanoseconds-t)/1e6)
        }
        if let selected=selected, Set(pages.map(\.page)) != selected { throw PDFIngestionError.invalid("Benchmark page selection out of range") }
        var usage=rusage();getrusage(RUSAGE_SELF,&usage)
        let result=RecognitionRun(pages:pages,recognitionMs:times,
            elapsedMs:Double(DispatchTime.now().uptimeNanoseconds-start)/1e6,peakRSSMiB:Double(usage.ru_maxrss)/(1024*1024),rasterPasses:passes)
        let encoder=JSONEncoder();encoder.outputFormatting=[.sortedKeys]
        FileHandle.standardOutput.write(try encoder.encode(result))
    }
}
