# Mapa do código — 3ª Geração Terraplenagem

Use este guia como índice para encontrar cada parte sem precisar ler os arquivos inteiros.

## 1. Qual arquivo devo abrir?

- **Quero mudar o que aparece na tela:** `index.html`.
- **Quero mudar cor, tamanho, fonte ou posição:** `style.css`.
- **Quero mudar o que acontece quando clico ou salvo:** `app.js`.
- **Quero trocar a foto/logo:** substitua o arquivo dentro de `assets/`, mantendo o nome ou atualizando o caminho no HTML.

## 2. Mapa do `index.html`

As telas estão identificadas com comentários `TELA` dentro do arquivo:

| Tela | Identificador | O que contém |
|---|---|---|
| Início | `view-home` | Painel e indicadores principais |
| Clientes | `view-clientes` | Busca, filtros e lista de clientes |
| Máquinas | `view-maquinas` | Frota e horímetros |
| Inventário | `view-inventario` | Peças e filtros por máquina |
| Horas | `view-horas` | Lançamentos de horas trabalhadas |
| Manutenção | `view-manutencao` | Histórico e lembretes de manutenção |
| Perfil | `view-perfil` | Nome exibido no sistema e informações do perfil |
| Ficha do cliente | `view-cliente-perfil` | Histórico de horas, serviços e pagamentos de um cliente |

No final do HTML ficam o menu inferior, as janelas modais e a chamada do `app.js`.

**Atenção:** os valores de `id` são usados pelo JavaScript. Se mudar um `id` no HTML, procure o mesmo identificador no `app.js` e atualize os dois lados.

## 3. Mapa do `style.css`

O CSS está dividido por comentários numerados. Use a busca do VS Code (`Ctrl + F`) para localizar:

1. Cores, fontes e variáveis globais (`:root`).
2. Estrutura geral e cabeçalho.
3. Tela inicial e indicadores.
4. Cabeçalhos, botões e filtros.
5. Cartões de clientes.
6. Máquinas, horímetros e manutenção.
7. Perfil e ficha do cliente.
8. Navegação inferior e avisos.
9. Modais e campos de formulário.
10. Ajustes para tablets e telas maiores.
11. Compatibilidade e usabilidade em telas pequenas.
12. Modo celular.

As regras que aparecem mais abaixo podem sobrescrever regras anteriores. Por isso, antes de alterar um estilo, pesquise o nome da classe no arquivo inteiro e confira se ela aparece mais de uma vez.

## 4. Mapa do `app.js`

As seções principais e funções estão comentadas no próprio arquivo:

| Assunto | Procure por |
|---|---|
| Configurações e dados iniciais | `1. CONFIGURAÇÕES E DADOS INICIAIS` |
| Salvamento e migração | `2. ARMAZENAMENTO LOCAL E MIGRAÇÃO DOS DADOS` |
| Variáveis e funções auxiliares | `3. ESTADO DA APLICAÇÃO E FUNÇÕES UTILITÁRIAS` |
| Estoque por máquina | `4. INVENTÁRIO DE PEÇAS` ou `renderInventory` |
| Atualização das telas | `5. ATUALIZAÇÃO DAS TELAS` ou `renderAll` |
| Formulário de cliente | `clientForm` |
| Cadastro/edição de serviço | `jobForm` |
| Cadastro de máquina | `machineForm` |
| Lançamento de horas | `hoursForm` |
| Manutenção | `maintenanceForm` |
| Parcelas e pagamentos parciais | `installmentRemaining`, `paymentSummary`, `managePayments` |
| Ficha detalhada do cliente | `showClientProfile` |
| Botões e inicialização | `14. EVENTOS E INICIALIZAÇÃO` |

### Estoque por máquina

- `inventoryDefaults`: catálogo e unidades sugeridas por troca.
- `migrateInventory`: acrescenta itens novos preservando os dados já salvos.
- `renderInventory`, `inventoryForm` e `adjustStock`: cartões, edição e movimentações de estoque.

### Cadastro de cliente e agendamento automático

A função `clientForm` cria a ficha do cliente. Quando é um cadastro novo, ela também cria um registro em `db.jobs` com status `Agendado`. Quando o cliente é apenas editado, não cria outro agendamento.

### Pagamentos parciais

- `installmentPaidAmount`: total já recebido na parcela.
- `installmentRemaining`: saldo que falta receber.
- `installmentPaid`: verifica se o saldo chegou a zero.
- `installmentDue`: verifica se a parcela venceu e ainda não foi quitada.
- `managePayments`: interface para administrar as parcelas e registrar recebimentos.

## 5. Dicas para se localizar no Visual Studio Code

- `Ctrl + F`: procurar uma palavra no arquivo atual.
- `Ctrl + Shift + F`: procurar em todos os arquivos do projeto.
- Clique na setinha ao lado de uma função para recolher/expandir o bloco, quando o editor oferecer essa opção.
- Procure primeiro pelo nome da tela ou função indicado neste mapa; faça a alteração pequena e teste antes de continuar.

## 6. Cuidados

- Não remova `id`, `class`, `data-*` ou nomes de funções sem conferir onde são usados.
- Não apague a chave `terceira_geracao_mobile_v2` do `app.js`: ela identifica os dados locais já salvos no navegador.
- Faça backup antes de mexer na estrutura de dados ou nos pagamentos.

### Operadores

- `view-operadores`, `renderOperators`, `operatorMachine` e `saveOperatorName`: seleção local do operador e máquina.
- `hoursForm` e `jobForm`: usam a máquina e nome escolhidos como padrão nos novos registros.

## Financeiro — lucros por máquina

- `index.html`: tela `view-lucros`, acesso no menu inicial e inferior.
- `app.js`: seção `13B. FINANCEIRO`, com `profitCalc`, `profitTotals`, `renderProfits`, `profitSources`, `profitForm`. Registros em `db.profitEntries`, preservando a chave de armazenamento anterior.
- `style.css`: seção `FINANCEIRO — abas por máquina, indicadores e histórico`.
