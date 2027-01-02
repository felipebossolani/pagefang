# PageFang

[English](README.md) · [Português](README.pt-BR.md) · [Español](README.es.md)

Diminua, junte, divida e organize PDFs, e transforme fotos em PDF e páginas em imagens, no navegador, sem enviar o arquivo. O motor é escrito em [Blood](https://github.com/anomalyco/blood) e roda como WebAssembly.

Antes se chamava PDFang.

![O nome PageFang PDF, com duas presas mordendo uma folha de papel](web/cards/pt-BR.png)

**[Abrir o PageFang](https://pagefang.com/pt-br/)** · [Ver o vídeo](docs/media/pagefang-pt-BR.mp4) · [Como funciona](docs/how-it-works.pt-BR.md)

**Situação:** versão inicial. Todas as ferramentas funcionam, inclusive sem internet. Veja as [novidades](changelog/pt-BR.md).

![Um PDF é solto na página e mordido por duas presas. Depois, sem internet, fotos viram PDF e páginas viram JPG](docs/media/pagefang-pt-BR.gif)

## O que ele faz

- **Diminuir:** **Mordiscada** não muda nenhum pixel. **Mordida** leva as imagens a cerca de 150 dpi. **Até a última gota** vai a cerca de 100 dpi, e as fotos ficam menos nítidas. Ou escreva um limite de tamanho, e ele usa a força mais suave que couber.
- **Juntar:** vários arquivos, em qualquer ordem, com as páginas que você quiser de cada um.
- **Dividir:** trechos escolhidos, a cada tantas páginas, um arquivo por página ou partes de até um tamanho, em um ZIP.
- **Organizar:** arraste, gire e apague páginas, com desfazer e refazer. Funciona com mouse, toque e teclado.
- **Fotos em PDF:** JPG e PNG, uma por página, com a qualidade original e sem os dados de local e câmera gravados nelas.
- **PDF para JPG ou PNG:** as páginas que você escolher, para tela ou impressão. Cada imagem é aberta de novo e comparada com a página desenhada. Se o JPG fosse borrar texto colorido, aquela página sai em PNG.
- Em um PDF, texto, vetores e fontes nunca viram imagem. Formulários, marcadores, links, anexos e tags continuam no arquivo.
- Quando algo não pode ir junto ao juntar ou dividir, como anexos e formulários, a página avisa antes de começar.
- Antes de oferecer o download, ele relê o arquivo novo, compara com o original e desenha algumas páginas dos dois. Se algo não bater, não há download.
- Arquivos assinados ou com restrições exigem sua confirmação. Os que pedem senha e os danificados são recusados, com o motivo.
- O próprio navegador impede a página e seus processos auxiliares de buscar ou enviar dados a qualquer outro servidor; essa regra não cobre links em que você clica, extensões do navegador nem WebRTC.
- Sem envio, conta, cookies, anúncios ou analytics. Em inglês, português e espanhol.

## Feedback

Achou um problema ou sentiu falta de algo? [Abra uma issue](https://github.com/felipebossolani/pagefang/issues/new/choose). As issues são públicas, então não anexe documentos particulares. Os links do site preenchem só a versão, o idioma, a ferramenta e o erro.

## Como rodar

Você precisa de Node.js 22 ou mais novo, clang 16 ou mais novo, wasm-ld e **Blood 0.0.30** (versão fixa).

| Comando | O que faz |
|---|---|
| `npm ci` | Instala as ferramentas de desenvolvimento |
| `npm run build:engine` | Compila o motor para WebAssembly |
| `npm run build:web` | Monta o site em `dist/` |
| `npm run serve` | Serve em http://localhost:4173 |
| `npm test` | Testa o motor com qpdf e Poppler |
| `npm run test:browser` | Testa a página em navegadores reais |

## Números

- Motor: 331 KB com gzip, sem imports de WASM.
- Dos 2.616 arquivos do corpus veraPDF, 2.610 passaram em todas as forças e 6 foram recusados com motivo (danificados ou que não são PDF).

Mais em [suporte a PDF](docs/pdf-support.md), [medições](docs/benchmarks.md) e [decisões](docs/decisions.md), em inglês.

## Créditos

Criado por Felipe Bossolani: [X](https://x.com/felipebossolani), [GitHub](https://github.com/felipebossolani).

As prévias, e as imagens feitas das páginas, são desenhadas pelo [PDF.js](https://github.com/mozilla/pdf.js). Fonte [Archivo](https://github.com/Omnibus-Type/Archivo).

## Licença

[MIT](LICENSE), copyright 2026 Felipe Bossolani. As licenças de terceiros estão em [THIRD-PARTY-LICENSES.md](THIRD-PARTY-LICENSES.md).
