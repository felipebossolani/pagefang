# PageFang e Ghostscript, medidos nos mesmos arquivos

**Resposta curta:** em escaneados e fotos, o Ghostscript gerou arquivos cerca de 22% menores que a força padrão do PageFang. O PageFang ficou mais perto do original. O Ghostscript é um programa que você instala e usa pelo terminal. O PageFang abre no navegador.

O Ghostscript é gratuito, existe há décadas e trabalha por dentro de muitas ferramentas de PDF. Comparamos o ajuste **/ebook** dele, que mira cerca de 150 dpi, com duas forças do PageFang: Mordida, também perto de 150 dpi, e Até a última gota, perto de 100 dpi.

## Tamanho do arquivo, em MB

| Arquivo | Antes | Mordida | Última gota | Ghostscript |
|---|---|---|---|---|
| Contrato escaneado, 6 páginas | 12,82 | 2,04 | 0,74 | 1,57 |
| Guia ilustrado, 8 páginas | 14,72 | 1,44 | 0,53 | 1,12 |
| Só texto, 200 páginas | 0,07 | 0,04 | 0,04 | 0,10 |
| Imagens sem compressão, 3 páginas | 22,83 | 0,16 | 0,03 | 1,81 |

Até a última gota é menor nos quatro porque guarda menos detalhe. Não é um método melhor.

## Diferença visual

A mudança média por cor, de 0 a 255, na página que mais mudou. Quanto menor, mais perto do original.

| Arquivo | Mordida | Última gota | Ghostscript |
|---|---|---|---|
| Contrato escaneado | 4,31 | 6,27 | 6,82 |
| Guia ilustrado | 3,58 | 3,52 | 4,55 |
| Só texto | 0,00 | 0,00 | 0,00 |
| Imagens sem compressão | 0,98 | 1,16 | 1,16 |

## Tempo, em segundos

| Arquivo | Mordida | Última gota | Ghostscript |
|---|---|---|---|
| Contrato escaneado | 1,40 | 1,04 | 0,77 |
| Guia ilustrado | 1,46 | 0,86 | 0,93 |
| Só texto | 0,02 | 0,05 | 0,47 |
| Imagens sem compressão | 1,54 | 1,00 | 1,68 |

Esses tempos são só do motor do PageFang. No navegador, comparar as páginas antes do download leva mais tempo e não entra nesta conta.

## Quando usar cada um

- **Ghostscript:** muitos arquivos de uma vez, scripts, imagens CMYK para gráfica ou o menor escaneado em 150 dpi.
- **PageFang:** um arquivo agora, nada para instalar e um antes e depois para você julgar com os próprios olhos.

## Como medimos

Linux, Ryzen 5 5600G, mediana de três execuções, com documentos que nós mesmos geramos. Quatro arquivos são uma amostra pequena, e os seus vão dar outros números. O script e o método estão no [repositório](https://github.com/felipebossolani/pagefang/blob/main/docs/benchmarks.md), em inglês, para você repetir. Não medimos outros sites de PDF, então não afirmamos nada sobre eles.
