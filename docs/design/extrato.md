# Extrato — sistema visual (v3)

Fonte da verdade dos tokens em `app/globals.css` (bloco `:root` / `.dark`). Este arquivo
explica as decisões; os valores vivem só no CSS.

## Ideia
O app parece um extrato bancário bem composto: papel frio, tinta marinho, um único azul de
ação e números tabulares. O trilho de navegação em marinho é o único elemento "de marca".
Todo o resto fica quieto: bloco branco com fio fino, sem sombra, sem gradiente.

## Cor
| papel | claro | escuro |
|---|---|---|
| fundo / bloco / muted | `#F3F5F8` / `#FFFFFF` / `#EAEEF3` | `#0B1220` / `#111A2B` / `#182339` |
| texto / texto secundário | `#0E1A2B` / `#5C6B7E` | `#E8EEF6` / `#93A4BA` |
| trilho (marinho) | `#0B2A4A` | `#08101D` |
| ação (cobalto) | `#1856C6` (hover `#12429A`) | `#6B9CFF` |
| entrada / saída | `#0F7B4F` / `#C42B2B` | `#3DD68C` / `#FF6B6B` |
| gráficos 1–6 | azul, verde-água, violeta, âmbar, cinza, cinza-claro (sem categoria) | idem, mais claros |

## Tipo
IBM Plex Sans (400/500/600/700) para tudo; IBM Plex Mono só em tokens (caminho de convite).
Escala: 11 / 12 / 13 / 14 / 16 / 20 / 28 / 40 px. Dígitos tabulares no corpo inteiro.
`Valor`: símbolo e centavos a ~55–62% do tamanho, em cinza; sinal `−` explícito (U+2212).
Rótulos de dado (`.mlabel`) em caixa normal, 12px, peso 500 — nada de caixa-alta espaçada.

## Layout
Desktop: trilho de 240px + conteúdo com máximo de 1280px. Cabeçalho da página: título à
esquerda, ação primária à direita. O painel abre com o bloco de três indicadores separados
por fio. Celular: header marinho (marca + espaço) e barra inferior branca com o `+` em cobalto.
Raios: 8 / 12 / 16 px. Tudo alinhado à esquerda.

## Regras
- Uma moldura só (`.bloco`); nunca caixa dentro de caixa.
- Cor de ação só em botões primários, item ativo do trilho e medidores.
- Elevação só no que flutua: folha, diálogo, popover.
- Gráficos com eixo em reais curtos ("17 mil", "−8,5 mil") e tooltip em `R$`.
