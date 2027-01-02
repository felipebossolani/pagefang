# Como o PageFang funciona

[English](how-it-works.md) · [Português](how-it-works.pt-BR.md) · [Español](how-it-works.es.md)

Toda ferramenta segue os mesmos três passos: solte o arquivo, diga o que quer e baixe o resultado. Os documentos mostrados aqui são inventados.

**[Veja tudo em um minuto](media/how-it-works-pt-BR.mp4)**

## Diminuir PDF

1. Solte um PDF na página ou escolha o arquivo.
2. Escolha a força. **Mordida** é a padrão e serve para ler e imprimir no dia a dia. Se o site tem limite de tamanho, escolha **Caber em um limite** e escreva o valor.
3. Deslize entre antes e depois, em 100%, e baixe.

[Abrir esta ferramenta](https://pagefang.com/pt-br/diminuir-pdf/)

![Gravação da ferramenta: Diminuir PDF](media/how-shrink-pt-BR.gif)

## Juntar PDF

1. Solte todos os arquivos de uma vez. Fotos podem ir junto com PDFs.
2. Arraste para ordenar ou use as setas. Para usar só algumas páginas de um arquivo, escreva assim: `1-3, 5`.
3. Clique em **Juntar** e baixe um PDF só.

[Abrir esta ferramenta](https://pagefang.com/pt-br/juntar-pdf/)

![Gravação da ferramenta: Juntar PDF](media/how-merge-pt-BR.gif)

## Dividir PDF

1. Solte um PDF e escolha **Dividir**.
2. Escreva as páginas. Cada trecho vira um arquivo: `1-3, 5` gera dois. Também dá para cortar a cada tantas páginas, gerar um arquivo por página ou definir o tamanho máximo de cada parte.
3. Clique em **Dividir**. Vários arquivos vêm em um ZIP.

[Abrir esta ferramenta](https://pagefang.com/pt-br/dividir-pdf/)

![Gravação da ferramenta: Dividir PDF](media/how-split-pt-BR.gif)

## Organizar páginas

1. Solte um PDF e escolha **Organizar**.
2. Arraste as páginas para reordenar. Selecione uma ou mais para girar ou apagar. Todo passo pode ser desfeito, e tudo funciona também pelo teclado.
3. Clique em **Criar o novo PDF** e baixe.

[Abrir esta ferramenta](https://pagefang.com/pt-br/organizar-pdf/)

![Gravação da ferramenta: Organizar páginas](media/how-organize-pt-BR.gif)

## JPG para PDF

1. Solte fotos JPG ou PNG. No celular, escolha direto da galeria.
2. Coloque na ordem e gire as que estiverem deitadas.
3. Clique em **Criar o PDF**. Cada foto vira uma página, com a qualidade original e sem o local e a câmera gravados nela.

[Abrir esta ferramenta](https://pagefang.com/pt-br/jpg-para-pdf/)

![Gravação da ferramenta: JPG para PDF](media/how-photos-pt-BR.gif)

## PDF para JPG

1. Solte um PDF e escolha **Para JPG**.
2. Escreva as páginas ou deixe vazio para todas. Escolha JPG ou PNG, e tela ou impressão.
3. Clique em **Criar as imagens**. No celular, também dá para compartilhar direto com outro aplicativo.

[Abrir esta ferramenta](https://pagefang.com/pt-br/pdf-para-jpg/)

![Gravação da ferramenta: PDF para JPG](media/how-images-pt-BR.gif)

## O que acontece com o seu arquivo

1. **O navegador abre.** A página lê o arquivo no seu aparelho. Ele não é enviado, e o navegador impede a página de se conectar a outros servidores.
2. **O motor trabalha.** O motor é escrito em Blood e roda como WebAssembly em um worker separado. Se ele falhar ou ficar sem memória, só esse worker para. O arquivo original nunca é alterado.
3. **O resultado é conferido.** A página lê o novo PDF de volta e compara com o original. Depois desenha uma amostra de páginas dos dois com o PDF.js e compara. Imagens feitas de páginas são abertas de novo e comparadas com o desenho.
4. **Você baixa.** Se uma conferência falhar, não há download, e a página diz o motivo. O resultado lista o que foi conferido e o que não foi.

O que é mantido, deixado de fora ou recusado está em [PDF support](pdf-support.md), em inglês. Algo não funcionou? [Conte para a gente](https://github.com/felipebossolani/pagefang/issues/new/choose).
