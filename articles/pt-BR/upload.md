# Como saber se um site envia o seu PDF

**Resposta curta:** abra a ferramenta, desligue a internet e use um arquivo sem importância. Se ela continuar funcionando, aquele trabalho foi feito no seu aparelho. Se parar, o site precisa de um servidor, e é provável que o seu PDF vá para lá.

## O teste de um minuto

1. Abra a ferramenta de PDF e espere a página terminar de carregar.
2. Desligue o Wi-Fi. No celular, use o modo avião.
3. Escolha um PDF de teste, não um contrato de verdade, e use a ferramenta.
4. Se o novo arquivo aparecer, nenhum servidor participou.

Esse teste tem uma brecha. A página poderia trabalhar sem internet e mandar o arquivo quando a conexão voltasse. O próximo teste cobre isso.

## O teste da aba de rede

1. No computador, aperte F12 e abra a aba **Rede** (Network). No Mac, aperte Option, Command e I.
2. Carregue a ferramenta e limpe a lista.
3. Escolha um PDF de teste com alguns megabytes e use a ferramenta.
4. Procure um pedido que envia dados, marcado como POST ou PUT, com mais ou menos o tamanho do seu arquivo.

Pedidos pequenos, que só buscam partes da página, são normais. Um pedido tão pesado quanto o seu PDF é o envio.

## O que as frases do site querem dizer

- **"Arquivos apagados depois de uma hora"** quer dizer que eles foram enviados.
- **"Conexão segura"** quer dizer que ninguém lê o arquivo no caminho. O site recebe do mesmo jeito.
- **"Processado no seu navegador"** é uma promessa que você confere com os dois testes acima.

## O que esses testes não provam

Eles mostram o que aconteceu daquela vez. O site pode mudar amanhã, e uma extensão do navegador pode ler páginas por conta própria. Para um documento muito sensível, um programa instalado em um computador sem internet ainda é a escolha mais segura.

## Como o PageFang se sai

O PageFang funciona sem internet depois da primeira visita, então passa no primeiro teste. No segundo, você vê a página carregar as próprias peças e nenhum pedido com o seu documento. A página também leva uma regra que faz o navegador recusar conexões com qualquer outro servidor, e o [código-fonte](https://github.com/felipebossolani/pagefang) é público.

Não acredite, confira. Faça os dois testes com a gente.
