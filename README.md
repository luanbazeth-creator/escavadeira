# 3ª Geração Terraplenagem

Sistema web mobile-first para organizar clientes, agendamentos, serviços, máquinas, horas trabalhadas, pagamentos, manutenção e estoque.

## Estrutura dos arquivos

| Arquivo | Para que serve | Quando abrir |
|---|---|---|
| `index.html` | Estrutura das telas, textos, campos e janelas | Para mudar conteúdo, criar/retirar campos ou reorganizar telas |
| `style.css` | Cores, fontes, tamanhos, cartões, botões e adaptação para celular | Para mudar aparência, espaçamento ou responsividade |
| `app.js` | Cadastros, cálculos, pagamentos, estoque, navegação e salvamento | Para mudar o funcionamento do sistema |
| `assets/` | Imagens usadas no site | Para trocar a imagem/logo da empresa |
| `MAPA_DO_CODIGO.md` | Guia rápido com a localização de cada funcionalidade | Para descobrir onde mexer antes de editar |

## Como abrir e editar

1. Extraia o ZIP para uma pasta.
2. No Visual Studio Code, escolha **Arquivo → Abrir Pasta** e selecione `escava_pro`.
3. No lado esquerdo, abra o arquivo que deseja editar.
4. Para visualizar o site, clique com o botão direito em `index.html` e escolha **Open with Live Server** (com a extensão Live Server instalada).

## Como os dados são guardados

Esta versão utiliza `localStorage` do navegador. Os dados ficam no aparelho e navegador usados; não existe sincronização automática entre celulares ou computadores. Para uso compartilhado, será necessário conectar Firebase Authentication e Cloud Firestore e configurar regras de segurança.

## Regras importantes desta versão

- Ao cadastrar um cliente novo, o sistema também cria um registro inicial com status **Agendado**. O dono pode completar máquina, operador, horímetro e valores depois, editando o serviço.
- O cadastro inicial do agendamento usa a data atual e começa com horas e valores zerados.
- O intervalo inicial de lembrete de óleo das máquinas está configurado em **250 horas**.
- O estoque da Hyundai mantém os sete filtros originais. A Sany tem sete itens próprios (o refil de diesel usa duas unidades por troca). Selecione a máquina na aba Estoque. Os saldos comuns antigos permanecem na Hyundai para não duplicar inventário; os dois filtros de cabine da versão anterior são transferidos à Sany. Confira os saldos físicos da Sany antes de usar.
- Na aba de pagamentos, é possível registrar recebimentos parciais. O saldo da parcela diminui conforme o valor recebido; a parcela só fica paga quando o saldo chega a zero.
- Parcelas vencidas e não quitadas são identificadas quando o site é aberto/atualizado. Não há notificações push ou mensagens automáticas fora do navegador.

## Antes de alterar

- Faça uma cópia da pasta antes de mudanças grandes.
- Altere o HTML no `index.html`, o visual no `style.css` e as regras no `app.js`.
- Evite apagar IDs e atributos `data-*` do HTML sem conferir o JavaScript: muitos deles conectam botões e telas às funções.
- Depois de alterar o JavaScript, teste cadastro, edição, agendamento, pagamentos, estoque e navegação.

- Aba Operadores: informe o nome, selecione uma máquina e registre horas ou consulte seu estoque. A escolha fica salva neste navegador e preenche os novos lançamentos. Não é login nem controle de permissões.

## Lucros por máquina

Acesse **Lucros** no menu inferior ou no cartão da máquina. Escolha CASE, Hyundai, Sany ou outra máquina cadastrada. Cada lançamento tem data, horas, valor da hora, litros e preço por litro de diesel e óleo, além de outros gastos opcionais. O resultado estimado é o faturamento bruto menos os custos registrados. É possível aproveitar as horas de um serviço atendido ou de um registro de horas existente (cópia dos dados, não sincronização automática). Evite lançar duas vezes as mesmas horas, inclusive se constarem em serviço e registro de horas distintos. O histórico permite edição, exclusão, filtro mensal e total acumulado. Lançamentos financeiros não alteram horímetro, estoque ou contas a receber. O resultado não equivale necessariamente a caixa recebido e só inclui despesas informadas. Os dados são locais e entram no backup JSON existente.
