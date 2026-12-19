import AppKit
import Combine
import UniformTypeIdentifiers

// Main-thread state only; the same synchronous engine runs on a background queue.
// A job captures its input/options and owns a token. Controls are disabled until the
// terminal result arrives, including after a cancellation request.
@MainActor final class MapperSession: ObservableObject {
    @Published private(set) var input: URL?
    @Published private(set) var folder: URL?
    @Published var stem = ""
    @Published var direction = ReadingDirection.ltr
    @Published var fitPageSizes = true
    @Published private(set) var busy = false
    @Published private(set) var cancelling = false
    @Published private(set) var phase = "Ready"
    @Published private(set) var message = "Choose a PDF and an output folder."
    @Published private(set) var fraction: Double = 0
    @Published private(set) var indeterminate = false
    @Published private(set) var completedURL: URL?
    @Published private(set) var summary: ConversionSummary?
    @Published private(set) var errorMessage: String?
    private var token: CancellationToken?
    var onTerminal: (() -> Void)?

    static func output(in folder: URL, stem: String) throws -> URL {
        let name = stem.trimmingCharacters(in:.whitespacesAndNewlines)
        guard folder.isFileURL, !name.isEmpty, name != ".", name != "..",
              !name.contains("/"), !name.contains(":"), !name.contains("\0"),
              name.utf8.count <= 220 else {
            throw ConversionError.invalid("Enter a valid file name (without a path or extension).")
        }
        let suffix = ".panel-foundry.zip"
        let base = name.hasSuffix(suffix) ? String(name.dropLast(suffix.count)) : name
        guard !base.isEmpty, base != ".", base != ".." else {
            throw ConversionError.invalid("Enter a name for the mapped project.")
        }
        return folder.appendingPathComponent(base+suffix,isDirectory:false)
    }

    var canMap: Bool {
        guard !busy, input != nil, let folder else { return false }
        return (try? Self.output(in:folder,stem:stem)) != nil
    }
    var outputName: String? {
        guard let folder else { return nil }
        return (try? Self.output(in:folder,stem:stem))?.lastPathComponent
    }

    func choosePDF() {
        guard !busy else { return }
        let panel = NSOpenPanel()
        panel.title = "Choose a comic PDF"
        panel.prompt = "Choose PDF"
        panel.allowedContentTypes = [.pdf]
        panel.canChooseFiles = true; panel.canChooseDirectories = false
        panel.allowsMultipleSelection = false
        guard panel.runModal() == .OK, let url = panel.url else { return }
        selectPDF(url)
    }
    func chooseFolder() {
        guard !busy else { return }
        let panel = NSOpenPanel()
        panel.title = "Choose output folder"
        panel.prompt = "Choose Folder"
        panel.canChooseFiles = false; panel.canChooseDirectories = true
        panel.canCreateDirectories = true; panel.allowsMultipleSelection = false
        if let folder { panel.directoryURL = folder }
        guard panel.runModal() == .OK, let url = panel.url else { return }
        selectFolder(url)
    }
    func selectPDF(_ url: URL) {
        guard !busy else { return }
        input = url
        stem = url.deletingPathExtension().lastPathComponent + "-map"
        clearResult()
    }
    func selectFolder(_ url: URL) {
        guard !busy else { return }
        folder = url; clearResult()
    }
    private func clearResult() {
        completedURL = nil; summary = nil; errorMessage = nil; fraction = 0
        phase = "Ready"; message = canMap ? "Ready to map the PDF." : "Choose a PDF and an output folder."
    }
    func cancel() {
        guard busy, !cancelling else { return }
        cancelling = true
        phase = "Cancelling…"; message = "Waiting for the current operation to stop."
        token?.cancel()
    }
    func start(contractURL: URL? = Bundle.main.url(forResource:"panel-mapper-contract",withExtension:"js")) {
        guard canMap, let input, let folder else { return }
        clearResult()
        do {
            guard let contractURL else { throw ConversionError.invalid("The packaged project writer is missing. Rebuild or reinstall Panel Mapper.") }
            let output = try Self.output(in:folder,stem:stem)
            let title = String(output.lastPathComponent.dropLast(".panel-foundry.zip".count))
            let direction = self.direction
            let fitPageSizes = self.fitPageSizes
            let jobToken = CancellationToken()
            token = jobToken; busy = true; cancelling = false; fraction = 0
            indeterminate = true; phase = "Opening PDF…"; message = "Reading local document."
            DispatchQueue.global(qos:.userInitiated).async { [weak self] in
                let sourceScope = input.startAccessingSecurityScopedResource()
                let targetScope = folder.startAccessingSecurityScopedResource()
                defer {
                    if sourceScope { input.stopAccessingSecurityScopedResource() }
                    if targetScope { folder.stopAccessingSecurityScopedResource() }
                }
                let result: Result<ConversionSummary,Error>
                do {
                    let script = try String(contentsOf:contractURL,encoding:.utf8)
                    result = .success(try ConversionEngine.convert(input:input,output:output,contractScript:script,
                        direction:direction,title:title,fitPageSizes:fitPageSizes,token:jobToken,progress:{ event in
                            DispatchQueue.main.async { [weak self] in self?.update(event,token:jobToken) }
                        }))
                } catch { result = .failure(error) }
                DispatchQueue.main.async { [weak self] in self?.finish(result,output:output,token:jobToken) }
            }
        } catch { finishError(error) }
    }
    private func update(_ event: ConversionProgress, token jobToken: CancellationToken) {
        guard token === jobToken, busy, !cancelling else { return }
        let part = event.total > 0 ? min(1,max(0,Double(event.completed)/Double(event.total))) : 0
        indeterminate = false
        switch event.phase {
        case "recognition":
            phase = "Recognizing panels"; fraction = part*0.7
            message = "Page \(event.completed) of \(event.total)"
        case "mapping":
            phase = "Building editable layouts"; fraction = 0.7+part*0.25
            message = "Page \(event.completed) of \(event.total)"
        case "publishing":
            phase = "Saving project and reports…"; fraction = 0.95; indeterminate = true
            message = "Writing to the selected folder."
        default: break // Completion is announced only after the result arrives.
        }
    }
    private func finish(_ result: Result<ConversionSummary,Error>, output: URL, token jobToken: CancellationToken) {
        guard token === jobToken else { return }
        busy = false; cancelling = false; token = nil; indeterminate = false
        switch result {
        case .success(let value):
            summary = value; completedURL = output; fraction = 1; phase = "Mapping complete"
            let flagged = value.pages.filter { $0.status != "observed" }.count
            let fitted = value.pages.filter { $0.reasonCodes.contains("page_size_fitted_to_dominant_trim") }.count
            message = "\(value.pageCount) pages saved · \(flagged) flagged for review" + (fitted>0 ? " · \(fitted) resized to fit":"")
        case .failure(let error): finishError(error)
        }
        onTerminal?()
    }
    private func finishError(_ error: Error) {
        completedURL = nil; summary = nil; indeterminate = false; fraction = 0
        if case ConversionError.cancelled = error {
            phase = "Cancelled"; message = "No new project was saved."; errorMessage = nil
        } else {
            phase = "Unable to map"; message = "Review the error and try again."
            errorMessage = String(describing:error)
        }
    }
    func revealOutput() {
        guard let completedURL, !busy else { return }
        NSWorkspace.shared.activateFileViewerSelecting([completedURL])
    }
}
