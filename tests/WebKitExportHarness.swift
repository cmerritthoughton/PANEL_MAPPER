// Developer-only packaging smoke test. Local in-memory WebKit, no Creator install/UI or network.
import AppKit
import WebKit
import Foundation

final class ExportHarness: NSObject, WKNavigationDelegate {
    let web: WKWebView
    let script: String
    let pages: Any
    var done=false
    var errorMessage:String?
    init(script:String,pages:Any) {
        self.script=script;self.pages=pages
        let config=WKWebViewConfiguration()
        config.websiteDataStore = .nonPersistent()
        web=WKWebView(frame:NSRect(x:0,y:0,width:320,height:240),configuration:config)
        super.init()
        web.navigationDelegate=self
    }
    func webView(_ webView:WKWebView,didFinish navigation:WKNavigation!) {
        web.evaluateJavaScript(script) { [self] _,error in
            if let error { errorMessage=error.localizedDescription;done=true;return }
            web.callAsyncJavaScript("""
                const r=PanelMapperExport.exportProject(pages,{title:"WebKit export"});
                return JSON.stringify({project:r.project,report:r.report,archive:Array.from(r.archive)});
                """,arguments:["pages":pages],in:nil,in:.page) { [self] result in
                switch result {
                case .success(let value):
                    if let json=value as? String { print(json) }
                    else { errorMessage="Unexpected WebKit result" }
                case .failure(let error):errorMessage=error.localizedDescription
                }
                done=true
            }
        }
    }
    func webView(_ webView: WKWebView, didFail navigation: WKNavigation!, withError error: Error) {
        errorMessage=error.localizedDescription;done=true
    }
    func webViewWebContentProcessDidTerminate(_ webView:WKWebView) {
        errorMessage="WebKit content process terminated";done=true
    }
}
@main struct Main {
    static func main() throws {
        guard CommandLine.arguments.count==3 else { exit(2) }
        _ = NSApplication.shared
        let script=try String(contentsOfFile:CommandLine.arguments[1],encoding:.utf8)
        let pages=try JSONSerialization.jsonObject(with:Data(contentsOf:URL(fileURLWithPath:CommandLine.arguments[2])))
        let harness=ExportHarness(script:script,pages:pages)
        harness.web.loadHTMLString("<!doctype html><meta charset='utf-8'><meta http-equiv='Content-Security-Policy' content=\"default-src 'none'; script-src 'unsafe-inline'\"><title>Local export test</title>",baseURL:nil)
        let deadline=Date().addingTimeInterval(15)
        while !harness.done && Date()<deadline { RunLoop.main.run(until:Date().addingTimeInterval(0.02)) }
        if let error=harness.errorMessage { FileHandle.standardError.write(Data("\(error)\n".utf8));exit(1) }
        if !harness.done { FileHandle.standardError.write(Data("WebKit export timed out\n".utf8));exit(1) }
    }
}
