# Novidades

O PageFang segue o [Versionamento Semântico](https://semver.org/lang/pt-BR/). Enquanto a versão começar com 0, tudo ainda pode mudar.

## 0.5.0 (2027-01-01)

- Páginas de PDF viram imagens JPG ou PNG. Escolha as páginas e uma resolução para tela ou para impressão. Cada imagem é aberta de novo e comparada com a página antes do download.
- No celular, dá para compartilhar as imagens direto com outro aplicativo.
- Um jeito de avisar um problema ou sugerir algo, pelas issues públicas do GitHub. Nada é enviado sozinho, e nada sobre o seu documento é preenchido.

## 0.4.1 (2027-01-01)

- Firefox: depois de recarregar a página, Dividir mostra o campo da opção escolhida.

## 0.4.0 (2027-01-01)

- Abre PDFs que não pedem senha mas têm restrições, como não editar. Ele avisa antes, porque o arquivo novo não terá essas restrições. PDFs que pedem senha continuam recusados.

## 0.3.0 (2027-01-01)

- Diminuir agora cabe em um limite: escreva o tamanho máximo permitido, e ele usa a força mais suave que chegar lá. Se as páginas fossem ficar difíceis de ler, ele avisa e para antes disso.
- Dividir agora faz partes de até um tamanho, como 5 MB cada.
- Fotos viram PDF. Cada JPG ou PNG é uma página, com a qualidade original, sem o local, a data e a câmera gravados nela. Também dá para juntar fotos com PDFs.
- Juntar e dividir mantêm marcadores, título e autor.
- Depois de criar um PDF, um botão já leva para Diminuir.
- Nova seção sobre o que o PageFang não faz, e por quê.

## 0.2.0 (2027-01-01)

- Uma página para cada ferramenta: diminuir, juntar, dividir e organizar, com passo a passo e respostas. A ferramenta funciona ali mesmo.
- Três artigos: como saber se um site envia o seu PDF, o PageFang medido contra o Ghostscript e o que um PDF pode perder.
- As atualizações não se misturam mais com os arquivos salvos para uso sem internet.
- Mapa do site, regras para robôs e dados estruturados, para que buscadores e assistentes de IA encontrem as páginas.

## 0.1.4 (2027-01-01)

- As novidades abrem em uma janela na mesma página, em vez de uma página separada.
- A seção do autor e o crédito no rodapé saíram da página.

## 0.1.3 (2027-01-01)

Primeira versão sem o rótulo de beta.

- Nova página de novidades no site, em inglês, português e espanhol.
- Seção do autor mais curta, com link para o site dele, e rodapé mais simples.
- Feito com Blood 0.0.30. O motor compilado é idêntico, byte a byte, ao da 0.1.0-beta.2.

## 0.1.0-beta.2 (2027-01-01)

O PDFang agora é **PageFang**, em [pagefang.com](https://pagefang.com). O motor funciona exatamente como antes.

- Nome, logo, imagens de compartilhamento e vídeos novos.
- Servido pela Cloudflare como arquivos estáticos. O endereço antigo no github.io deixa de funcionar.
- A regra que bloqueia conexões com outros servidores agora também vale para os processos que leem o PDF.
- Os arquivos baixados terminam em `-pagefang.pdf`.

## 0.1.0-beta.1 (2026-12-31)

Primeiro beta público.

- **Diminuir** em três forças, com comparação de antes e depois.
- **Juntar** arquivos em qualquer ordem, com trechos de páginas para cada um.
- **Dividir** por trechos, a cada tantas páginas ou uma página por arquivo, em ZIP.
- **Organizar:** reordenar, girar e apagar páginas, com desfazer e refazer.
- Cada arquivo novo é relido e comparado com o original antes de o download ser oferecido.
- Funciona sem internet depois da primeira visita. Inglês, português e espanhol.

Limites conhecidos:

- PDFs protegidos não são abertos.
- Juntar e dividir não levam marcadores nem campos de formulário editáveis. A página avisa antes.
- Não foi testado em um celular de verdade.
