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

    init(call: CAPPluginCall, cleanup: @escaping () -> Void) {
        self.call = call
        self.cleanup = cleanup
    }

    func webView(_ webView: WKWebView, didFinish navigation: WKNavigation!) {
        webView.evaluateJavaScript("document.body.innerText") { [weak self] result, _ in
            guard let self = self, !self.settled else { return }
            let text = (result as? String) ?? ""
            if text.range(of: "bloqueia acessos", options: .caseInsensitive) != nil {
                self.reject("A SEFAZ bloqueou a consulta.", "SEFAZ_BLOCKED")
            } else if text.contains("Chave de acesso") && text.contains("CNPJ") {
                webView.evaluateJavaScript("document.documentElement.outerHTML") { html, _ in
                    guard !self.settled else { return }
                    self.resolve(["html": (html as? String) ?? ""])
                }
            }
            // senão: página intermediária (auto-submit JSF) — espera o próximo didFinish.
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
