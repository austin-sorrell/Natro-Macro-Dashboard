import SwiftUI
import WebKit

@main
struct DashboardApp: App {
    var body: some Scene {
        WindowGroup { Dashboard() }
    }
}

enum Page: String, CaseIterable, Identifiable {
    case overview, analytics = "my-analytics", live, graphs
    case accounts = "macro-accounts", fleet = "fleet-activity", events = "event-logs"
    case hardware, releases, linked = "linked-accounts", resources

    var id: String { rawValue }
    var title: String {
        self == .analytics ? "Analytics" : rawValue.replacingOccurrences(of: "-", with: " ").capitalized
    }
    var symbol: String {
        switch self {
        case .overview: "house"
        case .analytics: "chart.bar"
        case .live: "video"
        case .graphs: "photo.stack"
        case .accounts: "person.2"
        case .fleet: "waveform.path.ecg"
        case .events: "list.bullet.rectangle"
        case .hardware: "desktopcomputer"
        case .releases: "shippingbox"
        case .linked: "link"
        case .resources: "books.vertical"
        }
    }
}

@MainActor
final class Browser: NSObject, ObservableObject, WKNavigationDelegate, WKScriptMessageHandler {
    @Published var page = Page.overview
    @Published var failure: String?
    @Published var loading = false
    @Published var download: URL?
    let web = WKWebView()
    private var server: URL?

    override init() {
        super.init()
        web.navigationDelegate = self
        web.scrollView.contentInsetAdjustmentBehavior = .never
        web.allowsBackForwardNavigationGestures = true
        let controller = web.configuration.userContentController
        controller.add(self, name: "route")
        let script = """
        const style = document.createElement('style');
        style.textContent = '.phone-tabs,.sidebar,.breadcrumbs .toggle{display:none!important} html:root{--dock-space:0px;--safe-top:0px;--safe-bottom:0px;--safe-left:0px;--safe-right:0px} .shell .workspace{margin-left:0!important}';
        document.head.appendChild(style);
        function syncRoute() { window.webkit.messageHandlers.route.postMessage(location.hash.slice(1) || 'overview'); }
        window.addEventListener('hashchange', syncRoute);
        syncRoute();
        """
        controller.addUserScript(WKUserScript(source: script, injectionTime: .atDocumentEnd, forMainFrameOnly: true))
    }

    func connect(_ url: URL) {
        server = url
        failure = nil
        loading = true
        web.load(URLRequest(url: URL(string: "#" + page.rawValue, relativeTo: url)!.absoluteURL))
    }

    func select(_ target: Page) {
        page = target
        if let server, failure != nil || web.url == nil {
            connect(server)
        } else {
            web.evaluateJavaScript("location.hash = '#\(target.rawValue)'; window.scrollTo(0,0)")
        }
    }

    func userContentController(_ controller: WKUserContentController, didReceive message: WKScriptMessage) {
        if message.frameInfo.isMainFrame, let route = message.body as? String, let target = Page(rawValue: route) {
            page = target
        }
    }

    func webView(_ webView: WKWebView, decidePolicyFor action: WKNavigationAction,
                 decisionHandler: @escaping (WKNavigationActionPolicy) -> Void) {
        guard let url = action.request.url else { decisionHandler(.cancel); return }
        let local = url.scheme == "https" && url.host == server?.host && (url.port ?? 443) == (server?.port ?? 443)
        if local && action.shouldPerformDownload {
            decisionHandler(.cancel)
            save(url)
        } else if local || url.host == "discord.com" && url.scheme == "https" {
            decisionHandler(.allow)
        } else {
            decisionHandler(.cancel)
            if action.navigationType == .linkActivated && url.scheme == "https" {
                UIApplication.shared.open(url)
            }
        }
    }

    private func save(_ url: URL) {
        Task {
            do {
                let cookies = await web.configuration.websiteDataStore.httpCookieStore.allCookies()
                let config = URLSessionConfiguration.ephemeral
                config.httpCookieStorage?.setCookies(cookies, for: url, mainDocumentURL: server)
                let session = URLSession(configuration: config)
                defer { session.finishTasksAndInvalidate() }
                let (file, response) = try await session.download(from: url)
                guard response.mimeType?.hasPrefix("image/") == true else { throw URLError(.badServerResponse) }
                let ext = response.mimeType == "image/jpeg" ? "jpg" : "png"
                let destination = FileManager.default.temporaryDirectory.appendingPathComponent(UUID().uuidString + "." + ext)
                try FileManager.default.moveItem(at: file, to: destination)
                download = destination
            } catch { failure = "The image download failed. Check your connection and try again." }
        }
    }

    func webView(_ webView: WKWebView, didFinish navigation: WKNavigation!) { loading = false }
    func webView(_ webView: WKWebView, didFailProvisionalNavigation navigation: WKNavigation!, withError error: Error) {
        if (error as NSError).code == NSURLErrorCancelled { return }
        loading = false
        failure = error.localizedDescription
    }
    func webView(_ webView: WKWebView, didFail navigation: WKNavigation!, withError error: Error) {
        self.webView(webView, didFailProvisionalNavigation: navigation, withError: error)
    }
    func webViewWebContentProcessDidTerminate(_ webView: WKWebView) { webView.reload() }
}

struct WebContent: UIViewRepresentable {
    let web: WKWebView
    func makeUIView(context: Context) -> WKWebView { web }
    func updateUIView(_ uiView: WKWebView, context: Context) {}
}

struct Dashboard: View {
    @StateObject private var browser = Browser()
    @AppStorage("dashboardURL") private var address = ""
    @State private var editing = false
    @State private var draft = ""

    private var validated: URL? {
        guard let url = URL(string: draft.trimmingCharacters(in: .whitespacesAndNewlines)),
              url.scheme == "https", url.host?.hasSuffix(".ts.net") == true,
              url.user == nil, url.password == nil, url.query == nil,
              url.path.isEmpty || url.path == "/" else { return nil }
        var parts = URLComponents(url: url, resolvingAgainstBaseURL: false)
        parts?.fragment = nil
        parts?.path = "/"
        return parts?.url
    }

    var body: some View {
        WebContent(web: browser.web)
            .safeAreaInset(edge: .bottom, spacing: 0) { navigation }
            .overlay {
                if browser.loading { ProgressView().padding().glassEffect() }
                if let failure = browser.failure {
                    VStack(spacing: 18) {
                        Text(failure).multilineTextAlignment(.center)
                        Button("Retry") { browser.select(browser.page) }.buttonStyle(.glassProminent)
                        Button("Change server") { editServer() }.buttonStyle(.glass)
                    }.padding().frame(maxWidth: .infinity, maxHeight: .infinity).background(.background)
                }
            }
            .onAppear {
                if let url = URL(string: address), !address.isEmpty { browser.connect(url) }
                else { editServer() }
            }
            .sheet(isPresented: $editing) {
                NavigationStack {
                    Form {
                        Section("Private Tailscale HTTPS address") {
                            TextField("https://your-pc.example.ts.net:8443", text: $draft)
                                .keyboardType(.URL).textInputAutocapitalization(.never).autocorrectionDisabled()
                        }
                        Button("Connect") {
                            guard let url = validated else { return }
                            address = url.absoluteString
                            editing = false
                            browser.connect(url)
                        }.disabled(validated == nil)
                    }.navigationTitle("Dashboard")
                }.interactiveDismissDisabled(address.isEmpty)
            }
            .sheet(isPresented: Binding(get: { browser.download != nil }, set: { if !$0 { browser.download = nil } })) {
                if let url = browser.download {
                    ShareLink(item: url) { Label("Save or share image", systemImage: "square.and.arrow.up") }
                        .buttonStyle(.glassProminent).presentationDetents([.medium])
                }
            }
    }

    private func editServer() { draft = address; editing = true }

    private var navigation: some View {
        HStack(spacing: 0) {
            ForEach(Page.allCases.prefix(4)) { tab in
                Button { browser.select(tab) } label: {
                    item(tab.title, tab.symbol, active: browser.page == tab)
                }.accessibilityAddTraits(browser.page == tab ? .isSelected : [])
            }
            Menu {
                ForEach(Page.allCases.dropFirst(4)) { tab in
                    Button(tab.title, systemImage: tab.symbol) { browser.select(tab) }
                }
                Divider()
                Button("Reload", systemImage: "arrow.clockwise") { browser.web.reload() }
                Button("Change server", systemImage: "network") { editServer() }
            } label: {
                item("More", "ellipsis", active: !Page.allCases.prefix(4).contains(browser.page))
            }
        }
        .buttonStyle(.plain)
        .padding(5)
        .glassEffect(.regular, in: Capsule())
        .frame(maxWidth: 540)
        .padding(.horizontal, 10)
        .padding(.vertical, 5)
    }

    private func item(_ title: String, _ symbol: String, active: Bool) -> some View {
        VStack(spacing: 4) {
            Image(systemName: symbol).font(.headline).symbolVariant(active ? .fill : .none)
            Text(title).font(.caption2).lineLimit(1).minimumScaleFactor(0.7)
        }
        .frame(maxWidth: .infinity, minHeight: 48)
        .foregroundStyle(active ? Color.accentColor : Color.primary)
        .background(active ? Color.primary.opacity(0.09) : Color.clear, in: Capsule())
        .contentShape(Rectangle())
    }
}
