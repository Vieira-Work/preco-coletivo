import Foundation
import Capacitor
import WebKit

/// Plugin nativo que busca a nota do RJ num WKWebView escondido (mecanismo
/// validado no spike do gate: WebKit passa no F5 Shape e permite ler o DOM).
///
/// IMPORTANTE: ao adicionar este arquivo, confirme que ele está no target "App"
/// do Xcode (File inspector → Target Membership). O projeto do Capacitor lista
/// os arquivos explicitamente, então um .swift novo pode não entrar sozinho.
@objc(RjIngestPlugin)
public class RjIngestPlugin: CAPPlugin, CAPBridgedPlugin {
    public let identifier = "RjIngestPlugin"
    public let jsName = "RjIngest"
    public let pluginMethods: [CAPPluginMethod] = [
        CAPPluginMethod(name: "fetchNota", returnType: CAPPluginReturnPromise)
    ]

    private var hiddenWebView: WKWebView?
    private var navDelegate: FetchNavDelegate?

    @objc func fetchNota(_ call: CAPPluginCall) {
        guard let urlString = call.getString("qrUrl"), let url = URL(string: urlString) else {
            call.reject("qrUrl ausente ou inválida", "BAD_ARGS")
            return
        }
        let timeoutMs = call.getInt("timeoutMs") ?? 30000

        DispatchQueue.main.async { [weak self] in
            guard let self = self else { return }
            let wv = WKWebView(frame: CGRect(x: 0, y: 0, width: 1, height: 1))
            wv.alpha = 0.02  // escondido, mas na hierarquia (evita throttling)
            let del = FetchNavDelegate(call: call) { [weak self] in
                self?.hiddenWebView?.removeFromSuperview()
                self?.hiddenWebView = nil
                self?.navDelegate = nil
            }
            wv.navigationDelegate = del
            self.bridge?.viewController?.view.addSubview(wv)
            self.hiddenWebView = wv
            self.navDelegate = del
            wv.load(URLRequest(url: url))

            // Estados que devolvem o XML da NF-e (ex.: PE) não são lidos pelo JS
            // da WebView; busca o XML por rede nativa se a WebView não resolver.
            del.scheduleNativeXmlFallback(url: url)

            DispatchQueue.main.asyncAfter(deadline: .now() + .milliseconds(timeoutMs)) {
                del.fireTimeout()
            }
        }
    }
}

/// Delegate de navegação: decide pelo texto e devolve o outerHTML, uma vez só.
private class FetchNavDelegate: NSObject, WKNavigationDelegate {
    private let call: CAPPluginCall
    private let cleanup: () -> Void
    private var settled = false
    private var inspecting = false

    init(call: CAPPluginCall, cleanup: @escaping () -> Void) {
        self.call = call
        self.cleanup = cleanup
    }

    func webView(_ webView: WKWebView, didFinish navigation: WKNavigation!) {
        inspectPage(webView)
    }

    // O conteúdo pode aparecer depois de didFinish. Consulte o DOM até a nota
    // estar pronta; innerText depende da visibilidade e da capitalização dos títulos.
    private func inspectPage(_ webView: WKWebView) {
        guard !settled, !inspecting else { return }
        inspecting = true
        webView.evaluateJavaScript(Self.pageProbe) { [weak self, weak webView] result, _ in
            guard let self = self else { return }
            self.inspecting = false
            guard !self.settled, let webView = webView else { return }
            let page = result as? [String: Any]
            if page?["status"] as? String == "blocked" {
                self.reject("A SEFAZ bloqueou a consulta.", "SEFAZ_BLOCKED")
            } else if let html = page?["html"] as? String {
                self.resolve(["html": html])
            } else {
                DispatchQueue.main.asyncAfter(deadline: .now() + .milliseconds(300)) { [weak self, weak webView] in
                    guard let webView = webView else { return }
                    self?.inspectPage(webView)
                }
            }
        }
    }

    private static let pageProbe = #"""
    (() => {
        const text = (document.body?.innerText || '').toLowerCase();
        if (text.includes('bloqueia acessos') || text.includes('the requested url was rejected') ||
            document.title.trim().toLowerCase() === 'request rejected') {
            return { status: 'blocked' };
        }
        // Família HTML (SP, RJ): a nota é uma página com marcadores de layout.
        const key = document.querySelector('.chave')?.textContent?.replace(/\s/g, '') || '';
        if (/^\d{44}$/.test(key) && document.querySelector('#u20') && document.querySelector('#tabResult')) {
            return { status: 'ready', html: document.documentElement.outerHTML };
        }
        // Família XML (PE e demais no SVRS): a resposta é o XML canônico da NF-e,
        // renderizado por uma folha XSL. Tenta serializar o próprio documento; se
        // não trouxer a NF-e, busca os bytes crus via fetch (uma vez, cacheado).
        const hasNfe = (s) => /<infNFe[\s>]/i.test(s) || /<nfeProc[\s>]/i.test(s);
        try {
            const serialized = new XMLSerializer().serializeToString(document);
            if (hasNfe(serialized)) {
                return { status: 'ready', html: serialized };
            }
        } catch (e) {}
        if (!window.__nfceXml) {
            window.__nfceXml = 'pending';
            fetch(location.href, { credentials: 'include' })
                .then((r) => r.text())
                .then((t) => { window.__nfceXmlText = t; window.__nfceXml = 'done'; })
                .catch(() => { window.__nfceXml = 'error'; });
        }
        if (window.__nfceXml === 'done' && hasNfe(window.__nfceXmlText || '')) {
            return { status: 'ready', html: window.__nfceXmlText };
        }
        return { status: 'waiting' };
    })()
    """#

    /// Busca o XML da NF-e por rede nativa (mesmo IP do aparelho). Alguns estados
    /// (ex.: PE) devolvem o XML cru, que o WKWebView não entrega via JS injetado.
    /// Dispara só depois de um tempo curto, para não concorrer com a página HTML
    /// de SP; e pula o RJ, que EXIGE o WKWebView por causa do anti-bot F5 Shape.
    func scheduleNativeXmlFallback(url: URL) {
        if url.host == "consultadfe.fazenda.rj.gov.br" { return }
        DispatchQueue.main.asyncAfter(deadline: .now() + 3.0) { [weak self] in
            guard let self = self, !self.settled else { return }
            var req = URLRequest(url: url)
            req.setValue(
                "Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15",
                forHTTPHeaderField: "User-Agent")
            URLSession.shared.dataTask(with: req) { [weak self] data, _, _ in
                guard let self = self, !self.settled, let data = data,
                      let body = String(data: data, encoding: .utf8) else { return }
                if body.range(of: "<infNFe", options: .caseInsensitive) != nil ||
                    body.range(of: "<nfeProc", options: .caseInsensitive) != nil {
                    DispatchQueue.main.async { self.resolve(["html": body]) }
                }
            }.resume()
        }
    }

    func webView(_ webView: WKWebView, didFail navigation: WKNavigation!, withError error: Error) {
        reject("Falha de navegação: \(error.localizedDescription)", "NAV_FAILED")
    }

    func webView(_ webView: WKWebView, didFailProvisionalNavigation navigation: WKNavigation!, withError error: Error) {
        reject("Falha de navegação: \(error.localizedDescription)", "NAV_FAILED")
    }

    func fireTimeout() {
        reject("Tempo esgotado ao carregar a nota.", "TIMEOUT")
    }

    private func resolve(_ data: [String: Any]) {
        guard !settled else { return }
        settled = true
        call.resolve(data)
        cleanup()
    }

    private func reject(_ msg: String, _ code: String) {
        guard !settled else { return }
        settled = true
        call.reject(msg, code)
        cleanup()
    }
}
