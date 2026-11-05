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

import org.json.JSONObject;
import org.json.JSONTokener;

/**
 * Porta Android do RjIngest (iOS/Swift). Abre um WebView escondido, carrega a
 * URL do QR e devolve o conteúdo da nota quando ela carrega.
 *
 * Trata as duas famílias de portal: a página HTML (SP, RJ) e o XML canônico da
 * NF-e (PE e demais estados no SVRS). O mesmo probe JS de iOS é usado aqui, em
 * polling, e devolve {status, html}.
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
                    probe(view, call);
                }

                @Override
                public void onReceivedError(WebView view, WebResourceRequest request, WebResourceError error) {
                    if (request.isForMainFrame()) {
                        rejectOnce(call, "Falha de navegação.", "NAV_FAILED");
                    }
                }
            });

            wv.loadUrl(qrUrl);
            // Estados que devolvem o XML da NF-e (ex.: PE) não são lidos pelo JS
            // da WebView; busca o XML por rede nativa se a WebView não resolver.
            main.postDelayed(() -> nativeXmlFallback(qrUrl, call), 3000);
            main.postDelayed(() -> rejectOnce(call, "Tempo esgotado ao carregar a nota.", "TIMEOUT"), timeoutMs);
        });
    }

    /**
     * Busca o XML da NF-e por rede nativa (mesmo IP do aparelho). Pula o RJ, que
     * exige o WebView pelo anti-bot F5 Shape. HttpURLConnection não segue redirect
     * http→https sozinho, então tratamos o 3xx manualmente (PE vai de http para
     * https:444).
     */
    private void nativeXmlFallback(final String qrUrl, final PluginCall call) {
        if (settled) return;
        try {
            if ("consultadfe.fazenda.rj.gov.br".equals(new java.net.URI(qrUrl).getHost())) return;
        } catch (Exception e) { return; }
        new Thread(() -> {
            try {
                String current = qrUrl;
                String body = "";
                for (int i = 0; i < 4 && !settled; i++) {
                    java.net.HttpURLConnection conn =
                        (java.net.HttpURLConnection) new java.net.URL(current).openConnection();
                    conn.setInstanceFollowRedirects(false);
                    conn.setConnectTimeout(15000);
                    conn.setReadTimeout(15000);
                    conn.setRequestProperty("User-Agent", "Mozilla/5.0 (Linux; Android)");
                    int code = conn.getResponseCode();
                    if (code >= 300 && code < 400) {
                        String loc = conn.getHeaderField("Location");
                        conn.disconnect();
                        if (loc == null) break;
                        current = new java.net.URL(new java.net.URL(current), loc).toString();
                        continue;
                    }
                    java.io.InputStream is = conn.getInputStream();
                    java.io.ByteArrayOutputStream bos = new java.io.ByteArrayOutputStream();
                    byte[] buf = new byte[8192];
                    int n;
                    while ((n = is.read(buf)) != -1) bos.write(buf, 0, n);
                    body = bos.toString("UTF-8");
                    conn.disconnect();
                    break;
                }
                final String b = body;
                if (!settled && (b.contains("<infNFe") || b.contains("<nfeProc"))) {
                    JSObject out = new JSObject();
                    out.put("html", b);
                    main.post(() -> resolveOnce(call, out));
                }
            } catch (Exception e) {
                // ignora; a WebView ou o timeout tratam
            }
        }).start();
    }

    // O conteúdo pode aparecer depois de onPageFinished (auto-submit JSF, render
    // assíncrono, fetch do XML). Roda o probe em polling até a nota ficar pronta.
    private void probe(final WebView view, final PluginCall call) {
        if (settled) return;
        view.evaluateJavascript(PAGE_PROBE, result -> {
            if (settled) return;
            try {
                Object v = new JSONTokener(result == null ? "" : result).nextValue();
                if (v instanceof JSONObject) {
                    JSONObject obj = (JSONObject) v;
                    String status = obj.optString("status", "");
                    if ("blocked".equals(status)) {
                        rejectOnce(call, "A SEFAZ bloqueou a consulta.", "SEFAZ_BLOCKED");
                        return;
                    }
                    if (obj.has("html")) {
                        JSObject out = new JSObject();
                        out.put("html", obj.optString("html", ""));
                        resolveOnce(call, out);
                        return;
                    }
                }
            } catch (Exception e) {
                // trata como "waiting" e tenta de novo
            }
            main.postDelayed(() -> probe(view, call), 300);
        });
    }

    // Probe único (mesma lógica do iOS): detecta bloqueio, família HTML (SP/RJ)
    // e família XML (PE etc.), devolvendo {status:'blocked'|'ready'|'waiting', html?}.
    private static final String PAGE_PROBE =
        "(function(){"
      + "  var text=((document.body&&document.body.innerText)||'').toLowerCase();"
      + "  if(text.indexOf('bloqueia acessos')>=0||text.indexOf('the requested url was rejected')>=0||((document.title||'').trim().toLowerCase()==='request rejected')){return {status:'blocked'};}"
      + "  var chaveEl=document.querySelector('.chave');"
      + "  var key=((chaveEl&&chaveEl.textContent)||'').replace(/\\s/g,'');"
      + "  if(/^\\d{44}$/.test(key)&&document.querySelector('#u20')&&document.querySelector('#tabResult')){return {status:'ready',html:document.documentElement.outerHTML};}"
      + "  var hasNfe=function(s){return /<infNFe[\\s>]/i.test(s)||/<nfeProc[\\s>]/i.test(s);};"
      + "  try{var serialized=new XMLSerializer().serializeToString(document);if(hasNfe(serialized)){return {status:'ready',html:serialized};}}catch(e){}"
      + "  if(!window.__nfceXml){window.__nfceXml='pending';fetch(location.href,{credentials:'include'}).then(function(r){return r.text();}).then(function(t){window.__nfceXmlText=t;window.__nfceXml='done';}).catch(function(){window.__nfceXml='error';});}"
      + "  if(window.__nfceXml==='done'&&hasNfe(window.__nfceXmlText||'')){return {status:'ready',html:window.__nfceXmlText};}"
      + "  return {status:'waiting'};"
      + "})()";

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
}
