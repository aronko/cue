import Cocoa
import WebKit

@MainActor
final class Cue: NSObject, NSApplicationDelegate, WKUIDelegate, WKNavigationDelegate {
    let engine = Process()
    let home = URL(string:"http://127.0.0.1:18769/")!
    var reader: NSWindow!
    var remote: NSWindow?
    var quitting = false

    func applicationDidFinishLaunching(_ notification: Notification) {
        let menu = NSMenu()
        func submenu(_ title: String) -> NSMenu {
            let sub = NSMenu(title:title)
            menu.addItem(withTitle:title,action:nil,keyEquivalent:"").submenu = sub
            return sub
        }
        let app = submenu("Cue")
        app.addItem(withTitle:"Hide Cue",action:#selector(NSApplication.hide(_:)),keyEquivalent:"h")
        app.addItem(withTitle:"Quit Cue",action:#selector(NSApplication.terminate(_:)),keyEquivalent:"q")
        let edit = submenu("Edit")
        for (title,selector,key) in [("Undo","undo:","z"),("Cut","cut:","x"),("Copy","copy:","c"),("Paste","paste:","v"),("Select All","selectAll:","a")] {
            edit.addItem(withTitle:title,action:NSSelectorFromString(selector),keyEquivalent:key)
        }
        let window = submenu("Window")
        window.addItem(withTitle:"Minimize",action:#selector(NSWindow.miniaturize(_:)),keyEquivalent:"m")
        window.addItem(withTitle:"Close",action:#selector(NSWindow.performClose(_:)),keyEquivalent:"w")
        NSApp.windowsMenu = window
        NSApp.mainMenu = menu
        NSApp.activate(ignoringOtherApps:true)
        let resources = Bundle.main.resourceURL!
        engine.currentDirectoryURL = resources
        engine.executableURL = resources.appendingPathComponent("engine/engine")
        engine.environment = ["CUE_PORT":"18769","HOME":NSHomeDirectory(),"PATH":"/usr/bin:/bin","LANG":"en_US.UTF-8"]
        engine.terminationHandler = { _ in
            DispatchQueue.main.async { if !self.quitting {self.fail("Cue’s local speech service stopped. Check that port 18769 is free, then reopen Cue.")} }
        }
        do { try engine.run() } catch { fail(error.localizedDescription); return }
        waitForEngine(80)
    }

    func fail(_ message:String) {
        quitting = true
        let alert = NSAlert()
        alert.messageText = "Cue could not run"
        alert.informativeText = message
        alert.runModal()
        NSApp.terminate(nil)
    }

    func waitForEngine(_ attempts:Int) {
        guard !quitting else { return }
        guard attempts > 0 else { fail("Timed out starting the speech service."); return }
        URLSession.shared.dataTask(with:URLRequest(url:home,cachePolicy:.reloadIgnoringLocalCacheData,timeoutInterval:1)) { data,_,_ in
            DispatchQueue.main.async {
                if let data, String(decoding:data,as:UTF8.self).contains("Cue • Voice prompter"), self.engine.isRunning {
                    self.reader = self.makeWindow(WKWebViewConfiguration(),reader:true)
                    (self.reader.contentView as! WKWebView).load(URLRequest(url:self.home))
                } else {
                    DispatchQueue.main.asyncAfter(deadline:.now()+0.15) { self.waitForEngine(attempts-1) }
                }
            }
        }.resume()
    }

    func makeWindow(_ config:WKWebViewConfiguration, reader:Bool) -> NSWindow {
        let view = WKWebView(frame:.zero,configuration:config)
        view.uiDelegate = self
        view.navigationDelegate = self
        let win = NSWindow(contentRect:NSRect(x:0,y:0,width:reader ? 1100:680,height:740),
            styleMask:[.titled,.closable,.miniaturizable,.resizable],backing:.buffered,defer:false)
        win.title = reader ? "Cue" : "Cue Remote"
        win.minSize = NSSize(width:520,height:420)
        win.isReleasedWhenClosed = false
        win.appearance = NSAppearance(named:.darkAqua)
        win.contentView = view
        win.center()
        win.makeKeyAndOrderFront(nil)
        win.makeFirstResponder(view)
        if reader {
            NotificationCenter.default.addObserver(self,selector:#selector(closeReader),name:NSWindow.willCloseNotification,object:win)
        }
        return win
    }

    @objc func closeReader() { NSApp.terminate(nil) }

    func webView(_ webView: WKWebView, createWebViewWith configuration: WKWebViewConfiguration,
                 for action: WKNavigationAction, windowFeatures: WKWindowFeatures) -> WKWebView? {
        guard action.request.url?.absoluteString == home.absoluteString+"#remote" else {return nil}
        if let remote,remote.isVisible {remote.makeKeyAndOrderFront(nil);return nil}
        remote = makeWindow(configuration,reader:false)
        return remote?.contentView as? WKWebView
    }

    func webView(_ webView:WKWebView, decidePolicyFor action:WKNavigationAction,
                 decisionHandler:@escaping (WKNavigationActionPolicy)->Void) {
        let url = action.request.url
        decisionHandler(url?.host == home.host && url?.port == home.port && url?.scheme=="http" ? .allow:.cancel)
    }

    func applicationWillTerminate(_ notification:Notification) {
        quitting = true
        if engine.isRunning { engine.terminate() }
    }
}

MainActor.assumeIsolated {
let app = NSApplication.shared
let delegate = Cue()
app.setActivationPolicy(.regular)
app.delegate = delegate
app.run()
}
