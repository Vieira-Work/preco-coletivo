package org.precocoletivo.app;

import android.os.Handler;
import android.os.Looper;
import android.view.ViewGroup;
import android.webkit.WebResourceError;
import android.webkit.WebResourceRequest;
import android.webkit.WebView;
import android.webkit.WebViewClient;

import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

import org.json.JSONTokener;

/**
 * Porta Android do RjIngest (iOS/Swift). Abre um WebView escondido, carrega a
 * URL do QR e devolve o outerHTML quando a nota carrega — para SP e RJ.
 *
 * ATENÇÃO: a WebView do Android é Chromium e pode NÃO passar no anti-bot
 * F5 Shape da SEFAZ-RJ como o WKWebView do iOS. SP tende a funcionar; RJ é
 * incerto e só o teste em aparelho confirma.
 */
@CapacitorPlugin(name = "RjIngest")
public class RjIngestPlugin extends Plugin {

    private WebView hiddenWebView;
    private boolean settled = false;
    private final Handler main = new Handler(Looper.getMainLooper());

    @PluginMethod
    public void fetchNota(final PluginCall call) {
        final String qrUrl = call.getString("qrUrl");
        if (qrUrl == null || qrUrl.isEmpty()) {
            call.reject("qrUrl ausente ou inválida", "BAD_ARGS");
            return;
        }
        final long timeoutMs = call.getInt("timeoutMs", 30000).longValue();
        settled = false;

        main.post(() -> {
            final WebView wv = new WebView(getContext());
            wv.getSettings().setJavaScriptEnabled(true);
            wv.getSettings().setDomStorageEnabled(true);
            // 1x1px, anexado à hierarquia (evita throttling de WebView fora da tela).
            ViewGroup root = getActivity().findViewById(android.R.id.content);
            root.addView(wv, 1, 1);
            wv.setAlpha(0.02f);
            hiddenWebView = wv;

            wv.setWebViewClient(new WebViewClient() {
                @Override
                public void onPageFinished(WebView view, String url) {
                    view.evaluateJavascript("document.body.innerText", raw -> {
                        if (settled) return;
                        String text = unquote(raw);
                        if (text.toLowerCase().contains("bloqueia acessos")) {
                            rejectOnce(call, "A SEFAZ bloqueou a consulta.", "SEFAZ_BLOCKED");
                        } else if (text.contains("Chave de acesso") && text.contains("CNPJ")) {
                            view.evaluateJavascript("document.documentElement.outerHTML", html -> {
                                if (settled) return;
                                JSObject out = new JSObject();
                                out.put("html", unquote(html));
                                resolveOnce(call, out);
                            });
                        }
                        // senão: página intermediária (auto-submit JSF) — espera o próximo onPageFinished.
                    });
                }

                @Override
                public void onReceivedError(WebView view, WebResourceRequest request, WebResourceError error) {
                    if (request.isForMainFrame()) {
                        rejectOnce(call, "Falha de navegação.", "NAV_FAILED");
                    }
                }
            });

            wv.loadUrl(qrUrl);
            main.postDelayed(() -> rejectOnce(call, "Tempo esgotado ao carregar a nota.", "TIMEOUT"), timeoutMs);
        });
    }

    private void resolveOnce(PluginCall call, JSObject data) {
        if (settled) return;
        settled = true;
        call.resolve(data);
        cleanup();
    }

    private void rejectOnce(PluginCall call, String msg, String code) {
        if (settled) return;
        settled = true;
        call.reject(msg, code);
        cleanup();
    }

    private void cleanup() {
        main.post(() -> {
            if (hiddenWebView != null) {
                ViewGroup parent = (ViewGroup) hiddenWebView.getParent();
                if (parent != null) parent.removeView(hiddenWebView);
                hiddenWebView.destroy();
                hiddenWebView = null;
            }
        });
    }

    // evaluateJavascript devolve a string JSON-encoded; decodifica para o texto cru.
    private String unquote(String raw) {
        if (raw == null || raw.isEmpty() || raw.equals("null")) return "";
        try {
            Object v = new JSONTokener(raw).nextValue();
            return (v instanceof String) ? (String) v : "";
        } catch (Exception e) {
            return "";
        }
    }
}
