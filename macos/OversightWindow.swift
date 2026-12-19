import Cocoa
import WebKit

final class AppDelegate: NSObject, NSApplicationDelegate, WKNavigationDelegate {
  private var window: NSWindow?
  private let address: String

  init(address: String) {
    self.address = address
  }

  func applicationDidFinishLaunching(_ notification: Notification) {
    let frame = NSRect(x: 0, y: 0, width: 1440, height: 900)
    let window = NSWindow(
      contentRect: frame,
      styleMask: [.titled, .closable, .miniaturizable, .resizable],
      backing: .buffered,
      defer: false
    )
    window.title = "Oversight"
    window.minSize = NSSize(width: 960, height: 640)
    window.center()
    window.setFrameAutosaveName("OversightWindow")

    let web = WKWebView(frame: frame)
    web.navigationDelegate = self
    if let url = URL(string: address) {
      web.load(URLRequest(url: url))
    }
    window.contentView = web
    window.makeKeyAndOrderFront(nil)
    NSApp.activate(ignoringOtherApps: true)
    self.window = window
  }

  func applicationShouldTerminateAfterLastWindowClosed(_ sender: NSApplication) -> Bool {
    true
  }
}

let address = CommandLine.arguments.dropFirst().first ?? "http://127.0.0.1:4317"
let app = NSApplication.shared
let delegate = AppDelegate(address: address)
app.delegate = delegate
app.setActivationPolicy(.regular)
app.run()
