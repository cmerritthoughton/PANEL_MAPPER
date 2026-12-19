import AppKit
import SwiftUI

// Separate local application; never launches or edits the existing Creator automatically.
@MainActor final class MapperDelegate: NSObject, NSApplicationDelegate, NSWindowDelegate {
    let session = MapperSession()
    private var window: NSWindow!
    private var terminating = false

    func applicationDidFinishLaunching(_ notification: Notification) {
        let host = NSHostingController(rootView:MapperView(session:session))
        window = NSWindow(contentViewController:host)
        window.title = "Panel Mapper"
        window.styleMask = [.titled,.closable,.miniaturizable]
        window.isReleasedWhenClosed = false
        window.delegate = self
        window.center()
        window.makeKeyAndOrderFront(nil)
        session.onTerminal = { [weak self] in
            guard let self, self.terminating else { return }
            NSApp.reply(toApplicationShouldTerminate:true)
        }
        let mainMenu = NSMenu()
        let appItem = NSMenuItem()
        let appMenu = NSMenu()
        appMenu.addItem(withTitle:"About Panel Mapper",action:#selector(NSApplication.orderFrontStandardAboutPanel(_:)),keyEquivalent:"")
        appMenu.addItem(.separator())
        appMenu.addItem(withTitle:"Quit Panel Mapper",action:#selector(NSApplication.terminate(_:)),keyEquivalent:"q")
        appItem.submenu = appMenu
        mainMenu.addItem(appItem)
        // Native text editing commands keep keyboard shortcuts available in the name field.
        let edit = NSMenuItem(); let editMenu = NSMenu(title:"Edit")
        editMenu.addItem(withTitle:"Undo",action:Selector(("undo:")),keyEquivalent:"z")
        editMenu.addItem(withTitle:"Redo",action:Selector(("redo:")),keyEquivalent:"Z")
        editMenu.addItem(.separator())
        editMenu.addItem(withTitle:"Cut",action:#selector(NSText.cut(_:)),keyEquivalent:"x")
        editMenu.addItem(withTitle:"Copy",action:#selector(NSText.copy(_:)),keyEquivalent:"c")
        editMenu.addItem(withTitle:"Paste",action:#selector(NSText.paste(_:)),keyEquivalent:"v")
        editMenu.addItem(withTitle:"Select All",action:#selector(NSText.selectAll(_:)),keyEquivalent:"a")
        edit.submenu = editMenu; mainMenu.addItem(edit)
        NSApp.mainMenu = mainMenu
        NSApp.activate(ignoringOtherApps:true)
    }
    func applicationShouldHandleReopen(_ sender: NSApplication, hasVisibleWindows flag: Bool) -> Bool {
        if !flag { window?.makeKeyAndOrderFront(nil) }
        return true
    }
    func windowShouldClose(_ sender: NSWindow) -> Bool {
        if session.busy { session.cancel(); return false }
        return true
    }
    func applicationShouldTerminateAfterLastWindowClosed(_ sender: NSApplication) -> Bool { true }
    func applicationShouldTerminate(_ sender: NSApplication) -> NSApplication.TerminateReply {
        guard session.busy else { return .terminateNow }
        terminating = true; session.cancel()
        return .terminateLater
    }
}

@main struct MapperApplication {
    @MainActor static func main() {
        // Developer acceptance mode: exercise the same packaged resource and engine
        // without a window server. Only the explicit flag invokes this local conversion.
        let args = Array(CommandLine.arguments.dropFirst())
        if args.first == "--verify-package" {
            do {
                guard (args.count == 3 || (args.count == 4 && args[3] == "--fit-page-sizes")), let script = Bundle.main.url(forResource:"panel-mapper-contract",withExtension:"js")
                else { throw ConversionError.invalid("Usage: --verify-package input.pdf output.panel-foundry.zip [--fit-page-sizes]") }
                let result = try ConversionEngine.convert(input:URL(fileURLWithPath:args[1]),output:URL(fileURLWithPath:args[2]),
                    contractScript:String(contentsOf:script,encoding:.utf8),fitPageSizes:args.count == 4)
                print(String(decoding:try JSONEncoder().encode(result),as:UTF8.self))
                return
            } catch {
                FileHandle.standardError.write(Data((String(describing:error)+"\n").utf8)); exit(1)
            }
        }
        let app = NSApplication.shared
        let delegate = MapperDelegate()
        app.delegate = delegate
        app.setActivationPolicy(.regular)
        app.run()
    }
}
