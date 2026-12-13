import SwiftUI
import UIKit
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

struct Slot: Identifiable, Decodable, Equatable {
    let id: String
    let name: String
}

struct AccountState: Decodable, Equatable {
    var slots: [Slot] = []
    var scope = ""
}

@MainActor
final class Browser: NSObject, ObservableObject, WKNavigationDelegate, WKScriptMessageHandler {
    @Published var modalOpen = false
    @Published var headerCovered = false
    @Published var dark = true
    @Published var page = Page.overview
    @Published var accounts = AccountState()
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
        controller.add(self, name: "theme")
        controller.add(self, name: "accounts")
        controller.add(self, name: "headerCovered")
        controller.add(self, name: "modalOpen")
        let script = """
        const style = document.createElement('style');
        style.textContent = 'html.native-accounts .page-head .selector,html.native-accounts .account-tabs,.phone-tabs,.sidebar,.breadcrumbs .toggle{display:none!important} html:root{--dock-space:calc(70px + max(34px, env(safe-area-inset-bottom, 0px)));--safe-top:0px;--safe-bottom:0px;--safe-left:0px;--safe-right:0px} .shell .workspace{margin-left:0!important}';
        // Reserve the leading side of the existing toolbar for the native picker.
        style.textContent += `
          html.native-accounts .workspace .topbar {
            position: sticky; top: 0; z-index: 12; height: 52px;
            padding: 0 12px 0 16px; background: light-dark(#edefef,#0d0e10);
          }
          html.native-accounts:not(.header-covered) .topbar .breadcrumbs { visibility: hidden; width: 0; overflow: hidden }
          html:root { scroll-padding-bottom: var(--dock-space) }
          html:root .shell .workspace {
            margin: 0; border-radius: 0; min-height: 100dvh;
            padding-bottom: var(--dock-space);
          }
          html:root .shell { padding: 0; background: var(--bg) }
          html:root .workspace .topbar { background: light-dark(#edefef,#0d0e10) }
          html:root .toast-stack { bottom: calc(var(--dock-space) + 6px) }
          html:root .image-viewer { --safe-bottom: env(safe-area-inset-bottom, 34px) }
        `;
        document.head.appendChild(style);
        let covered, modalOpen;
        function syncCover() {
            const modal = !!document.querySelector('dialog[open],.capture-dialog');
            if (modal !== modalOpen) {
                modalOpen = modal;
                window.webkit.messageHandlers.modalOpen.postMessage(modal);
            }
            const next = modal || !!document.querySelector('.topbar .popover,.notice-history');
            if (covered === next) return;
            covered = next;
            document.documentElement.classList.toggle("header-covered", next);
            window.webkit.messageHandlers.headerCovered.postMessage(next);
        }
        new MutationObserver(syncCover).observe(document.body, {subtree:true, childList:true, attributes:true, attributeFilter:['open']});
        syncCover();
        function syncRoute() { window.webkit.messageHandlers.route.postMessage(location.hash.slice(1) || 'overview'); }
        function syncTheme() { window.webkit.messageHandlers.theme.postMessage(document.documentElement.dataset.theme !== "light"); }
        new MutationObserver(syncTheme).observe(document.documentElement, {attributes:true, attributeFilter:["data-theme"]});
        syncTheme();
        window.addEventListener('hashchange', syncRoute);
        syncRoute();
        """
        controller.addUserScript(WKUserScript(source: script, injectionTime: .atDocumentEnd, forMainFrameOnly: true))
    }

    func connect(_ url: URL) {
        accounts = AccountState()
        server = url
        failure = nil
        loading = true
        web.load(URLRequest(url: URL(string: "#" + page.rawValue, relativeTo: url)!.absoluteURL))
    }

    // Keep feedback on explicit choices, away from drag previews and WebKit updates.
    private let selectionFeedback = UISelectionFeedbackGenerator()
    private var lastSelectionTime: TimeInterval = -.infinity

    private func selectionTick() {
        let now = ProcessInfo.processInfo.systemUptime
        guard now - lastSelectionTime >= 0.25 else { return }
        lastSelectionTime = now
        selectionFeedback.selectionChanged()
    }

    func select(_ target: Page) {
        if target != page { selectionTick() }
        page = target
        if let server, failure != nil || web.url == nil {
            connect(server)
        } else {
            web.evaluateJavaScript("location.hash = '#\(target.rawValue)'; window.scrollTo(0,0)")
        }
    }

    func choose(_ slot: Slot) {
        guard slot.id != accounts.scope, accounts.slots.contains(slot),
              let data = try? JSONEncoder().encode(slot.id),
              let id = String(data: data, encoding: .utf8) else { return }
        selectionTick()
        web.evaluateJavaScript("window.dispatchEvent(new CustomEvent('dashboardAccount', {detail: \(id)}))")
    }

    func userContentController(_ controller: WKUserContentController, didReceive message: WKScriptMessage) {
        guard message.frameInfo.isMainFrame, let url = message.frameInfo.request.url,
              url.host == server?.host, url.scheme == server?.scheme,
              url.port == server?.port else { return }
        if message.name == "modalOpen", let value = message.body as? Bool { modalOpen = value; return }
        if message.name == "headerCovered", let value = message.body as? Bool { headerCovered = value; return }
        if message.name == "theme", let value = message.body as? Bool { dark = value; return }
        if message.name == "accounts" {
            guard let bytes = try? JSONSerialization.data(withJSONObject: message.body, options: .fragmentsAllowed),
                  let state = try? JSONDecoder().decode(AccountState.self, from: bytes) else { return }
            if state == accounts { return }
            accounts = state
            web.evaluateJavaScript("document.documentElement.classList.toggle('native-accounts', \(!state.slots.isEmpty))")
            return
        }
        if let route = message.body as? String, let target = Page(rawValue: route) {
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

    func webView(_ webView: WKWebView, didStartProvisionalNavigation navigation: WKNavigation!) {
        accounts = AccountState()
        headerCovered = false
        modalOpen = false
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

// The selected capsule tracks the finger. Commit once on release so a drag
// across several accounts sends only one analytics request.
struct GlassStrip<Content: View>: View {
    let count: Int
    let selected: Int
    let height: CGFloat
    let onSelect: (Int) -> Void
    @ViewBuilder let content: (Int, Bool) -> Content
    @GestureState private var finger: CGFloat?
    @Environment(\.accessibilityReduceMotion) private var reduceMotion

    var body: some View {
        GeometryReader { box in
            let width = box.size.width / CGFloat(max(count, 1))
            let x = min(max(0, (finger ?? 0) - width / 2), box.size.width - width)
            let active = finger == nil ? selected : Int((x / max(1, width)).rounded())
            ZStack(alignment: .leading) {
                Capsule().fill(.primary.opacity(0.11))
                    .frame(width: width)
                    .scaleEffect(finger == nil || reduceMotion ? 1 : 1.06)
                    .offset(x: finger == nil ? CGFloat(selected) * width : x)
                    .animation(reduceMotion || finger != nil ? nil : .spring(duration: 0.32, bounce: 0.2), value: selected)
                    .animation(reduceMotion ? nil : .snappy, value: finger == nil)
                HStack(spacing: 0) {
                    ForEach(0..<count, id: \.self) { index in
                        Button { onSelect(index) } label: {
                            content(index, active == index)
                                .frame(width: width, height: height)
                                .contentShape(Rectangle())
                        }
                        .accessibilityAddTraits(selected == index ? .isSelected : [])
                    }
                }.buttonStyle(.plain)
            }
            .contentShape(Rectangle())
            .highPriorityGesture(DragGesture(minimumDistance: 7)
                .updating($finger) { value, state, _ in state = value.location.x }
                .onEnded { value in
                    let index = min(count - 1, max(0, Int(value.location.x / max(width, 1))))
                    if index != selected && index >= 0 { onSelect(index) }
                })
        }
        .frame(height: height)
        .padding(4)
        .glassEffect(.regular.interactive(), in: Capsule())
        .frame(maxWidth: 540)
        .padding(.horizontal, 12)
        .padding(.vertical, 5)
    }
}

struct AccountHeader: View {
    let state: AccountState
    let choose: (Slot) -> Void
    @State private var showingAccounts = false
    @GestureState private var translation: CGFloat = 0
    @Environment(\.accessibilityReduceMotion) private var reduceMotion

    private var selected: Int {
        state.slots.firstIndex { $0.id == state.scope } ?? 0
    }

    private func index(at distance: CGFloat) -> Int {
        min(state.slots.count - 1, max(0, selected + Int((distance / 42).rounded())))
    }

    private func pick(_ index: Int) {
        guard state.slots.indices.contains(index), index != selected else { return }
        choose(state.slots[index])
    }

    var body: some View {
        let i = index(at: translation)
        if state.slots.indices.contains(i) {
            let account = state.slots[i]
            Button { showingAccounts = true } label: {
                HStack(spacing: 9) {
                    Image(systemName: account.id == "all" ? "person.2.fill" : "person.fill")
                        .font(.system(size: 14, weight: .medium))
                        .foregroundStyle(.primary)
                        .frame(width: 32, height: 32)
                        .glassEffect(.regular.interactive(), in: Circle())
                    Text(account.name)
                        .font(.system(size: 16, weight: .semibold))
                        .lineLimit(1).truncationMode(.tail)
                        .contentTransition(.numericText(value: Double(i)))
                    if state.slots.count > 1 {
                        Image(systemName: "chevron.down")
                            .font(.system(size: 11, weight: .bold))
                            .foregroundStyle(.secondary)
                    }
                }
                .frame(maxWidth: 150, minHeight: 44, alignment: .leading)
                .contentShape(Rectangle())
            }
            .buttonStyle(.plain)
            .disabled(state.slots.count < 2)
            .accessibilityLabel("Account")
            .accessibilityValue(account.name)
            .accessibilityHint("Tap to choose an account or swipe sideways to switch.")
            .accessibilityAdjustableAction { direction in
                switch direction {
                case .increment: pick(selected + 1)
                case .decrement: pick(selected - 1)
                @unknown default: break
                }
            }
            .animation(reduceMotion ? nil : .snappy(duration: 0.22), value: i)
            .highPriorityGesture(DragGesture(minimumDistance: 10)
                .updating($translation) { value, offset, _ in
                    if abs(value.translation.width) > abs(value.translation.height) {
                        offset = value.translation.width
                    }
                }
                .onEnded { value in
                    if abs(value.translation.width) > abs(value.translation.height) {
                        pick(index(at: value.translation.width))
                    }
                })
            .popover(isPresented: $showingAccounts, arrowEdge: .top) {
                VStack(alignment: .leading, spacing: 0) {
                    ForEach(state.slots) { slot in
                        Button {
                            showingAccounts = false
                            choose(slot)
                        } label: {
                            HStack {
                                Text(slot.name).lineLimit(2)
                                Spacer()
                                if slot.id == state.scope {
                                    Image(systemName: "checkmark").foregroundStyle(Color.accentColor)
                                }
                            }
                            .padding(.horizontal, 14)
                            .frame(minHeight: 46).contentShape(Rectangle())
                        }
                        .buttonStyle(.plain)
                        .accessibilityAddTraits(slot.id == state.scope ? .isSelected : [])
                    }
                }
                .padding(6).frame(width: 232)
                .presentationCompactAdaptation(.popover)
            }
        }
    }
}

struct Dashboard: View {
    @StateObject private var browser = Browser()
    @AppStorage("dashboardURL") private var address = ""
    @State private var editing = false
    @State private var more = false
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
        // Extend the page through the home indicator, keeping controls in the safe area.
        GeometryReader { viewport in
            WebContent(web: browser.web)
                .frame(width: viewport.size.width,
                       height: viewport.size.height + viewport.safeAreaInsets.bottom)
        }
            .overlay(alignment: .topLeading) {
                if !browser.headerCovered && !browser.accounts.slots.isEmpty {
                    AccountHeader(state: browser.accounts, choose: browser.choose)
                        .padding(.leading, 16)
                        .frame(height: 52)
                }
            }
            .background((browser.dark ? Color(red: 13/255, green: 14/255, blue: 16/255)
                                       : Color(red: 237/255, green: 239/255, blue: 239/255)).ignoresSafeArea())
            .overlay(alignment: .bottom) {
                if !browser.modalOpen {
                    navigation
                }
            }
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
            .environment(\.colorScheme, browser.dark ? .dark : .light)
            .onAppear {
                if let url = URL(string: address), !address.isEmpty { browser.connect(url) }
                else { editServer() }
            }
            .sheet(isPresented: $more) {
                NavigationStack {
                    List {
                        ForEach(Page.allCases.dropFirst(4)) { tab in
                            Button(tab.title, systemImage: tab.symbol) { more = false; browser.select(tab) }
                        }
                        Section {
                            Button("Reload", systemImage: "arrow.clockwise") { more = false; browser.web.reload() }
                            Button("Change server", systemImage: "network") { more = false; editServer() }
                        }
                    }.navigationTitle("More").navigationBarTitleDisplayMode(.inline)
                }.presentationDetents([.medium, .large]).presentationDragIndicator(.visible)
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
        let tabs = Array(Page.allCases.prefix(4))
        return GlassStrip(count: 5, selected: tabs.firstIndex(of: browser.page) ?? 4,
                          height: 52, onSelect: { index in
            if index == 4 { more = true } else { browser.select(tabs[index]) }
        }) { index, active in
            let tab = index == 4 ? nil : tabs[index]
            VStack(spacing: 3) {
                Image(systemName: tab?.symbol ?? "ellipsis")
                    .font(.system(size: index == 2 ? 23 : 19, weight: .medium))
                    .symbolVariant(active ? .fill : .none)
                Text(tab?.title ?? "More").font(.caption2).lineLimit(1).minimumScaleFactor(0.7)
            }
            .foregroundStyle(active ? Color.accentColor : Color.primary)
        }
    }
}
