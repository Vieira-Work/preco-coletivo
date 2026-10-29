# Consulta RJ: anti-bot da SEFAZ (F5 Shape)

Atualizado em 29/10/2026 após investigação ao vivo. **Corrige o diagnóstico
anterior**, que atribuía o bloqueio a "headless vs. visível" e concluía que era
preciso um navegador com interface. A causa é mais ampla e adaptativa.

## Como o portal se comporta

O endpoint `https://consultadfe.fazenda.rj.gov.br/consultaNFCe/QRCode?p=...`
responde **sempre HTTP 200**. O corpo é que varia:

- **Página de bloqueio** — texto "...bloqueia acessos provenientes desses
  endereços IP..." + "Número de ID é: <...>". É o que `curl`/`fetch` cru recebe.
- **Página JSF intermediária** — tem `window.onload` que auto-clica
  `#btSubmitQRCode` e um script `/TSPD/?type=18`/`?type=21` (marca do **F5 Shape
  / BIG-IP bot-defense**). Não é a nota ainda.
- **A nota** — só depois de um POST do form (ver fluxo abaixo).

O bloqueio é decidido por **múltiplos sinais cumulativos**, não por um só:

| Sinal | Evidência observada |
| --- | --- |
| **User-Agent** | Sem UA de navegador → página de bloqueio na hora. Necessário, não suficiente. |
| **Fingerprint do navegador** | Mesmo IP/máquina/instante: **Arc bloqueia, Chrome passa**. Prova que não é só IP. |
| **Comportamento / volume** | Um IP limpo funcionou e, após ~5 requisições automatizadas rápidas, passou a ser bloqueado mesmo com UA correto. |
| **Reputação de IP** | Faixas de datacenter e alguns residenciais de operadoras BR já entram marcados. |

Conclusão: o sistema foi desenhado para **liberar navegador mainstream real
(Chrome), em ritmo humano, de IP não-listado** e barrar o resto. Não existe um
"header mágico" que torne o scraping server-side estável.

## Fluxo HTTP que retorna a nota (quando o IP/fingerprint estão limpos)

Funciona por HTTP puro, sem browser, **enquanto o IP não estiver flagado**:

1. `GET` do QR **com User-Agent de navegador** → página JSF + cookies
   (`JSESSIONID` + `TS*` do BIG-IP, setados pelo servidor, sem precisar de JS).
2. Extrair `javax.faces.ViewState` e o `action` (que inclui `;jsessionid=...`).
3. `POST` do form (`p`, `ViewState`, `formulario`, `btSubmitQRCode`, demais
   campos vazios) carregando os cookies → **302**.
4. Seguir o 302 → `.../resultadoQRCode2.faces?cid=1` com os mesmos cookies → HTML
   da nota.

Validado em 29/10/2026 com a nota `33261010988303000380650030003311521446992329`
(MATRIZ FARMACIA ELIZABET EDERLI LTDA, R$ 45,99). **Observado flagando o IP de
teste após poucas requisições** — por isso o fluxo acima é frágil para uso
contínuo no servidor.

## Implicação para o código e a arquitetura

- `server/nfce/repository.ts::fetchNfceHtml` agora envia um User-Agent de
  navegador (primeiro gate) e mantém a detecção de `SEFAZ_IP_BLOCKED` como
  salvaguarda. Isso **não** implementa o fluxo GET→POST JSF do RJ, porque o
  scraping server-side do RJ é intrinsecamente frágil (ver acima).
- **Caminho robusto: ingestão no cliente.** O Chrome do próprio usuário busca a
  nota (IP residencial dele, fingerprint real, um acesso por vez — exatamente o
  perfil que o F5 Shape libera) e envia o HTML/dados parseados ao backend. O
  servidor nunca toca a SEFAZ-RJ. (Em desenho; ver brainstorming.)

## Segurança

Nunca reutilizar cookies pessoais nem expor um navegador acessível publicamente.
Se algum fallback com navegador for integrado: limitar concorrência, isolar
sessões, validar o destino das navegações e a chave da nota retornada, e tratar
a página de bloqueio como falha mesmo com HTTP 200.
