import Foundation
import Darwin

@main struct MapperCLI {
    static func main() {
        let token = CancellationToken()
        signal(SIGINT,SIG_IGN); signal(SIGTERM,SIG_IGN)
        let interrupt = DispatchSource.makeSignalSource(signal:SIGINT,queue:.global())
        let terminate = DispatchSource.makeSignalSource(signal:SIGTERM,queue:.global())
        interrupt.setEventHandler { token.cancel() }; terminate.setEventHandler { token.cancel() }
        interrupt.resume(); terminate.resume()
        defer { interrupt.cancel(); terminate.cancel() }
        do { try run(token) }
        catch ConversionError.cancelled { stderr("Conversion cancelled."); exit(130) }
        catch { stderr(String(describing:error)); exit(1) }
    }
    static func stderr(_ message:String) { FileHandle.standardError.write(Data((message+"\n").utf8)) }
    static func run(_ token: CancellationToken) throws {
        let args = Array(CommandLine.arguments.dropFirst())
        let usage = "Usage: panel-mapper <local.pdf> <output.panel-foundry.zip> [--direction ltr|rtl] [--title TITLE] [--contract local.js] [--page-sizes strict|fit]"
        if args == ["--help"] { print(usage); return }
        guard args.count >= 2 else { throw ConversionError.invalid(usage) }
        let input = URL(fileURLWithPath:args[0]), output = URL(fileURLWithPath:args[1])
        var direction = ReadingDirection.ltr, title = "Mapped comic", fitPageSizes = false
        var contract = URL(fileURLWithPath:CommandLine.arguments[0]).standardizedFileURL.deletingLastPathComponent().appendingPathComponent("panel-mapper-contract.js")
        #if MAPPER_TESTING
        var failPage = 0, cancelPage = 0, cancelMappingPage = 0
        var collision: String?
        #endif
        var i = 2
        while i < args.count {
            guard i+1 < args.count else { throw ConversionError.invalid(usage) }
            let value = args[i+1]
            switch args[i] {
            case "--direction":
                guard let d = ReadingDirection(rawValue:value) else { throw ConversionError.invalid("Direction must be ltr or rtl.") }
                direction=d
            case "--title": title=value
            case "--page-sizes":
                guard ["strict","fit"].contains(value) else { throw ConversionError.invalid("Page sizes must be strict or fit.") }
                fitPageSizes = value == "fit"
            case "--contract": contract=URL(fileURLWithPath:value)
            #if MAPPER_TESTING
            case "--test-fail-page": failPage=Int(value) ?? 0
            case "--test-cancel-page": cancelPage=Int(value) ?? 0
            case "--test-cancel-mapping-page": cancelMappingPage=Int(value) ?? 0
            case "--test-create-collision": collision=value
            #endif
            default: throw ConversionError.invalid(usage)
            }
            i+=2
        }
        let script = try String(contentsOf:contract,encoding:.utf8)
        let encoder = JSONEncoder(); encoder.outputFormatting=[.sortedKeys]
        let progress: (ConversionProgress)->Void = { event in
            if let data = try? encoder.encode(event) { stderr(String(decoding:data,as:UTF8.self)) }
            #if MAPPER_TESTING
            if event.phase == "recognition" && cancelPage > 0 && event.completed == cancelPage { token.cancel() }
            if event.phase == "mapping" && cancelMappingPage > 0 && event.completed == cancelMappingPage { token.cancel() }
            if event.phase == "publishing", let collision {
                _ = FileManager.default.createFile(atPath:collision,contents:Data("late collision".utf8))
            }
            #endif
        }
        let summary = try ConversionEngine.convert(input:input,output:output,contractScript:script,direction:direction,title:title,fitPageSizes:fitPageSizes,token:token,progress:progress,recognize:{ page,dir,cancelled in
            #if MAPPER_TESTING
            if page.metadata.page == failPage { throw ConversionError.invalid("Synthetic recognition failure.") }
            #endif
            return try PanelRecognizer.recognize(page,direction:dir,cancelled:cancelled)
        })
        print(String(decoding:try encoder.encode(summary),as:UTF8.self))
    }
}
