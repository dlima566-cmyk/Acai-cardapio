# Cardápio Açaí & Cremes (fora da Muse)

Site/cardápio de vendas de açaí e cremes, hospedado de graça no GitHub Pages.
Sem faixa de plataforma: o cliente abre o link e vê só o cardápio.

- `index.html` + `styles.css` + `app.js` — a página (leve, mobile-first).
- `config.json` — nome da loja, WhatsApp, preços, itens e entrega.
  É esse arquivo que o painel do dono edita.

## Como o dono edita preços e nomes

1. Abra o cardápio e toque em **Área do dono** no rodapé (ou abra o link com `#dono` no final).
2. Cole a chave de acesso do GitHub (token fine-grained, só deste repositório,
   permissão **Contents: Read and write**). A chave fica guardada só no aparelho do dono.
3. Altere o que quiser e toque em **Salvar alterações**. Vale pra todos os clientes
   em 1–2 minutos. Cliente sem a chave não consegue editar nada.

Nunca compartilhe a chave/token com ninguém, nem no chat.

## Publicação (GitHub Pages, grátis)

Repositório público `dlima566-cmyk/Acai-cardapio`, branch `main`.
Em **Settings → Pages**, fonte **Deploy from a branch**, branch `main`, pasta `/ (root)`.
Endereço: https://dlima566-cmyk.github.io/Acai-cardapio/
