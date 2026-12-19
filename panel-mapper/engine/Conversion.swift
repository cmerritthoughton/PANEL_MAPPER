// PM-05: reusable synchronous offline engine. Call on a worker thread in a GUI.
import Foundation
import JavaScriptCore
import Darwin

enum ConversionError: Error, CustomStringConvertible {
    case invalid(String), cancelled
    var description: String {
        switch self { case .invalid(let message): return message
        case .cancelled: return "Conversion cancelled." }
    }
}
final class CancellationToken: @unchecked Sendable {
    private let lock = NSLock()
    private var value = false
    func cancel() { lock.lock(); value = true; lock.unlock() }
    var cancelled: Bool { lock.lock(); defer { lock.unlock() }; return value }
}
struct ConversionProgress: Codable {
    let phase: String
    let completed: Int
    let total: Int
}
struct MappingIssue: Codable {
    let page: Int
    let feature: String
    let category: String
    let status: String
    let reason: String
}
struct MappingReport: Codable {
    let version: Int
    let pageCount: Int
    let issues: [MappingIssue]
}
struct RenderMeasurement: Codable {
    let page: Int
    let ids: [String]
    let method: String
    let maxError: Double
}
struct PanelIdentity: Codable {
    let sourceId: String?
    let nativeId: String
    let order: Int
    let geometryStatus: String
    let borderStatus: String
    let bleedStatus: String
}
struct PageSummary: Codable {
    let page: Int
    let kind: String
    let status: String
    let method: String
    let reasonCodes: [String]
    let panels: [PanelIdentity]
    let maximumNormalizedEdgeError: Double?
}
struct Opportunity: Codable {
    let category: String
    let status: String
    let feature: String
    let occurrences: Int
    let pages: Int
}
struct ConversionSummary: Encodable {
    let version = 1
    let pageCount: Int
    let recoveredPages: Int
    let elapsedMs: Double
    let peakRSSMiB: Double
    let pages: [PageSummary]
    let opportunities: [Opportunity]
}
private struct ContractOutput {
    let archive: Data
    let report: Data
    let decodedReport: MappingReport
    let measurements: [RenderMeasurement]
}

// JavaScriptCore is a JS-only environment: no browser, filesystem or network objects.
// The upstream writer uses the browser UTF-8 encoder. Supply only that primitive;
// the unused reader decoder explicitly fails if invoked, not a second ZIP implementation.
private let encodingBridge = """
globalThis.TextEncoder = class {
  encode(value = "") {
    const out = [];
    for (const char of String(value)) {
      let cp = char.codePointAt(0);
      if (cp >= 0xd800 && cp <= 0xdfff) cp = 0xfffd;
      if (cp < 0x80) out.push(cp);
      else if (cp < 0x800) out.push(0xc0 | cp >> 6, 0x80 | cp & 63);
      else if (cp < 0x10000) out.push(0xe0 | cp >> 12, 0x80 | cp >> 6 & 63, 0x80 | cp & 63);
      else out.push(0xf0 | cp >> 18, 0x80 | cp >> 12 & 63, 0x80 | cp >> 6 & 63, 0x80 | cp & 63);
    }
    return Uint8Array.from(out);
  }
};
globalThis.TextDecoder = class { decode() { throw new Error("Reader unavailable in export-only runtime."); } };
"""
private func runContract(script: String, pages: [PageRecognition], direction: ReadingDirection,
                         title: String, fitPageSizes: Bool, cancelled: @escaping () -> Bool,
                         progress: @escaping (ConversionProgress) -> Void) throws -> ContractOutput {
    guard let context = JSContext() else { throw ConversionError.invalid("Cannot initialize local project writer.") }
    context.exceptionHandler = { ctx, exception in ctx?.exception = exception }
    func check() throws {
        if cancelled() { throw ConversionError.cancelled }
        if let exception = context.exception, !exception.isUndefined {
            throw ConversionError.invalid("Project export: " + (exception.toString() ?? "Unknown error"))
        }
    }
    context.evaluateScript(encodingBridge); try check()
    context.evaluateScript(script); try check()
    let cancelBlock: @convention(block) () -> Bool = { cancelled() }
    let progressBlock: @convention(block) (Int, Int) -> Void = { count, total in
        progress(ConversionProgress(phase:"mapping",completed:count,total:total))
    }
    context.setObject(cancelBlock, forKeyedSubscript:"mapperCancelled" as NSString)
    context.setObject(progressBlock, forKeyedSubscript:"mapperProgress" as NSString)
    let encoded = try JSONEncoder().encode(pages)
    context.setObject(String(decoding:encoded,as:UTF8.self),forKeyedSubscript:"mapperPages" as NSString)
    context.setObject(title,forKeyedSubscript:"mapperTitle" as NSString)
    context.setObject(direction.rawValue,forKeyedSubscript:"mapperDirection" as NSString)
    context.setObject(fitPageSizes ? "fit":"strict",forKeyedSubscript:"mapperPageSizePolicy" as NSString)
    let result = context.evaluateScript("""
        PanelMapperExport.exportProject(JSON.parse(mapperPages), {
          title: mapperTitle, direction: mapperDirection, pageSizePolicy: mapperPageSizePolicy,
          isCancelled: () => mapperCancelled(),
          onPage: (n,total) => mapperProgress(n,total)
        })
        """)
    try check()
    guard let result, let archive = result.forProperty("archive"),
          let reportValue = result.forProperty("report"),
          let measurements = result.forProperty("measurements"),
          let stringify = context.objectForKeyedSubscript("JSON")?.forProperty("stringify"),
          let reportText = stringify.call(withArguments:[reportValue])?.toString(),
          let measurementsText = stringify.call(withArguments:[measurements])?.toString()
    else { throw ConversionError.invalid("Missing canonical export result.") }
    try check()
    // Copy the bytes before another JavaScript call can invalidate the typed-array pointer.
    var exception: JSValueRef?
    let js = context.jsGlobalContextRef!
    let object = archive.jsValueRef!
    let length = JSObjectGetTypedArrayByteLength(js, object, &exception)
    guard exception == nil, length > 0,
          let bytes = JSObjectGetTypedArrayBytesPtr(js, object, &exception), exception == nil
    else { throw ConversionError.invalid("Invalid canonical ZIP bytes.") }
    let data = Data(bytes:bytes,count:length)
    let reportData = Data(reportText.utf8)
    let decoder = JSONDecoder()
    return ContractOutput(archive:data,report:reportData,
        decodedReport:try decoder.decode(MappingReport.self,from:reportData),
        measurements:try decoder.decode([RenderMeasurement].self,from:Data(measurementsText.utf8)))
}

enum ConversionEngine {
    typealias Recognizer = (DecodedPage, ReadingDirection, () -> Bool) throws -> PageRecognition
    // Only failures inside recognition are recoverable. Invalid PDF metadata/trim,
    // source access, serializer/validation and I/O failures remain fatal.
    static func convert(input: URL, output: URL, contractScript: String, direction: ReadingDirection = .ltr,
                        title: String = "Mapped comic", fitPageSizes: Bool = false, token: CancellationToken = CancellationToken(),
                        progress: @escaping (ConversionProgress) -> Void = { _ in },
                        recognize: Recognizer = { try PanelRecognizer.recognize($0,direction:$1,cancelled:$2) }) throws -> ConversionSummary {
        let started = DispatchTime.now().uptimeNanoseconds
        let cancelled = { token.cancelled }
        func check() throws { if cancelled() { throw ConversionError.cancelled } }
        try check()
        let destinations = try outputURLs(output)
        // No source path, PDF bytes, text, raster or artwork enters this persisted summary.
        var pages: [PageRecognition] = [], recovered: Set<Int> = [], total = 0
        do {
            try LocalPDFDecoder.forEachPage(at:input,cancelled:cancelled,onDocument:{ n in
                total = n
                progress(ConversionProgress(phase:"recognition",completed:0,total:n))
            }) { page in
                try check()
                do {
                    pages.append(try recognize(page,direction,cancelled))
                } catch PDFIngestionError.cancelled {
                    throw ConversionError.cancelled
                } catch ConversionError.cancelled {
                    throw ConversionError.cancelled
                } catch {
                    try check()
                    let m = page.metadata
                    recovered.insert(m.page)
                    let panel = RecognizedPanel(id:"p1",order:1,bounds:.page,geometryStatus:"inferred",
                        evidence:"fallback",borderPresent:false,borderStatus:"inferred",trimEdges:[],bleedStatus:"unknown")
                    pages.append(PageRecognition(page:m.page,widthPt:m.widthPt,heightPt:m.heightPt,rotation:m.rotation,
                        direction:direction,kind:"unframed",panels:[panel],margins:nil,gutters:[],
                        diagnostics:["page_recognition_failed_placeholder"],rasterUsed:false))
                }
                progress(ConversionProgress(phase:"recognition",completed:pages.count,total:total))
                try check()
            }
        } catch PDFIngestionError.cancelled { throw ConversionError.cancelled }
        guard pages.count == total else { throw ConversionError.invalid("Incomplete source page sequence.") }
        try check()
        progress(ConversionProgress(phase:"mapping",completed:0,total:total))
        let mapped = try runContract(script:contractScript,pages:pages,direction:direction,title:title,fitPageSizes:fitPageSizes,cancelled:cancelled,progress:progress)
        try check()
        guard mapped.decodedReport.pageCount == total, mapped.measurements.count == total else {
            throw ConversionError.invalid("Incomplete mapped page sequence.")
        }
        let issues = Dictionary(grouping:mapped.decodedReport.issues,by:{ $0.page })
        var pageSummaries: [PageSummary] = []
        for (obs,m) in zip(pages,mapped.measurements) {
            guard obs.page == m.page, m.ids.count == max(1,obs.panels.count),
                  Set(m.ids).count == m.ids.count else { throw ConversionError.invalid("Invalid mapped panel identities.") }
            let pageIssues = issues[obs.page] ?? []
            let status = recovered.contains(obs.page) ? "recovered" :
                pageIssues.contains{ $0.status == "approximate" || $0.status == "unsupported" } ? "approximate" :
                obs.kind != "framed" || pageIssues.contains{ $0.status == "inferred" } ? "inferred" : "observed"
            let identities = m.ids.enumerated().map { i, id -> PanelIdentity in
                let p = obs.panels.indices.contains(i) ? obs.panels[i] : nil
                return PanelIdentity(sourceId:recovered.contains(obs.page) ? nil : p?.id,nativeId:id,order:i+1,
                    geometryStatus:p?.geometryStatus ?? "inferred",borderStatus:p?.borderStatus ?? "inferred",bleedStatus:p?.bleedStatus ?? "unknown")
            }
            pageSummaries.append(PageSummary(page:obs.page,kind:obs.kind,status:status,method:m.method,
                reasonCodes:obs.diagnostics + (pageIssues.contains{$0.feature == "page size" && $0.category == "source"} ? ["page_size_fitted_to_dominant_trim"]:[]),panels:identities,maximumNormalizedEdgeError:obs.kind == "framed" ? m.maxError : nil))
        }
        // Aggregate by stable category/status/feature family, not numeric panel ordinal or prose.
        struct Key: Hashable { let category: String; let status: String; let feature: String }
        let grouped = Dictionary(grouping:mapped.decodedReport.issues) { issue in
            let feature = issue.feature.hasPrefix("panel ") ? "panel " + (issue.feature.split(separator:" ").last.map(String.init) ?? "geometry")
                : issue.feature.hasPrefix("gutter ") ? "gutter" : issue.feature == "recognition" ? issue.reason : issue.feature
            return Key(category:issue.category,status:issue.status,feature:feature)
        }
        let opportunities = grouped.map { k, values in
            Opportunity(category:k.category,status:k.status,feature:k.feature,occurrences:values.count,pages:Set(values.map(\.page)).count)
        }.sorted { a,b in
            if a.pages != b.pages { return a.pages > b.pages }
            return [a.category,a.status,a.feature].joined(separator:"|") < [b.category,b.status,b.feature].joined(separator:"|")
        }
        progress(ConversionProgress(phase:"publishing",completed:0,total:total))
        try check()
        var usage = rusage(); getrusage(RUSAGE_SELF,&usage)
        let summary = ConversionSummary(pageCount:total,recoveredPages:recovered.count,
            elapsedMs:Double(DispatchTime.now().uptimeNanoseconds-started)/1e6,
            peakRSSMiB:Double(usage.ru_maxrss)/(1024*1024),pages:pageSummaries,opportunities:opportunities)
        let encoder = JSONEncoder(); encoder.outputFormatting = [.sortedKeys]
        try publish([mapped.archive,mapped.report,try encoder.encode(summary)],to:destinations,check:check)
        // Final exclusive link is the commit point. Cancellation after it is not a failed job.
        progress(ConversionProgress(phase:"complete",completed:total,total:total))
        return summary
    }
    private static func outputURLs(_ output: URL) throws -> [URL] {
        let suffix = ".panel-foundry.zip"
        guard output.isFileURL, output.lastPathComponent.hasSuffix(suffix) else {
            throw ConversionError.invalid("Output must end with " + suffix)
        }
        let parent = output.deletingLastPathComponent()
        let stem = String(output.lastPathComponent.dropLast(suffix.count))
        guard !stem.isEmpty else { throw ConversionError.invalid("Choose a named output file.") }
        let destinations = [output,parent.appendingPathComponent(stem+".panel-mapper-report.json"),
            parent.appendingPathComponent(stem+".panel-mapper-summary.json")]
        for dest in destinations {
            if FileManager.default.fileExists(atPath:dest.path) { throw ConversionError.invalid("Output already exists; choose another name.") }
        }
        return destinations
    }
    private static func publish(_ data: [Data], to urls: [URL], check: () throws -> Void) throws {
        let fm = FileManager.default
        let temp = urls[0].deletingLastPathComponent().appendingPathComponent(".mapper-export-"+UUID().uuidString,isDirectory:true)
        try fm.createDirectory(at:temp,withIntermediateDirectories:false,attributes:[.posixPermissions:0o700])
        defer { try? fm.removeItem(at:temp) }
        var staged:[URL] = [], published:[URL] = []
        for (i,bytes) in data.enumerated() {
            try check()
            let file = temp.appendingPathComponent(String(i))
            try bytes.write(to:file,options:.withoutOverwriting)
            staged.append(file)
        }
        do {
            // Publish report and summary first, archive last. Never replace an existing name.
            for i in [1,2,0] {
                try check()
                try fm.linkItem(at:staged[i],to:urls[i])
                published.append(urls[i])
            }
        } catch {
            for file in published.reversed() { try? fm.removeItem(at:file) }
            throw error
        }
    }
}
