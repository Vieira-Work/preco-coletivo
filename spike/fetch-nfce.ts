/**
 * spike/fetch-nfce.ts — throwaway spike script
 * Plain GET of a real SP NFC-e QR URL to test if the HTML is directly scrape-able.
 * Run with: deno run --allow-net --allow-write spike/fetch-nfce.ts
 * Or: npx ts-node spike/fetch-nfce.ts
 */

const urls = [
  "https://www.nfce.fazenda.sp.gov.br/NFCeConsultaPublica/Paginas/ConsultaQRCode.aspx?p=35261003843785000233652020000916541001718311%7C2%7C1%7C1%7C2fb2370b95c094080d4f136e75ac15265de65231",
];

// chave = first 44 digits of the "p" param
function extractChave(url: string): string {
  const p = new URL(url).searchParams.get("p") ?? "";
  return p.split("|")[0].slice(0, 44);
}

for (const url of urls) {
  const chave = extractChave(url);
  console.log(`Fetching chave=${chave}...`);
  const res = await fetch(url, {
    headers: {
      "User-Agent":
        "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36",
      Accept: "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8",
      "Accept-Language": "pt-BR,pt;q=0.9,en;q=0.8",
    },
  });
  console.log(`  Status: ${res.status}`);
  const body = await res.text();
  const outPath = `spike/fixtures/${chave}.html`;
  await Deno.writeTextFile(outPath, body);
  console.log(`  Saved ${body.length} bytes to ${outPath}`);
}
