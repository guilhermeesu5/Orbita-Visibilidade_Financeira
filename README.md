# Órbita · Visibilidade Financeira

Painel de análise de gastos para quem quer descobrir para onde vai o próprio dinheiro. Você envia a fatura do cartão ou o extrato do banco (ou digita os valores à mão) e o Órbita transforma tudo em insights claros: onde você mais gasta, o que subiu, quanto sobra e onde dá para economizar.

Tudo roda no navegador: nenhum arquivo é enviado para servidor, e os dados ficam salvos só no seu computador.

## Funcionalidades

- **Várias contas:** cartões de crédito e contas bancárias lado a lado, cada uma com nome e cor. Dá para tirar uma conta da análise com um clique.
- **Importação de documentos:** lê faturas e extratos em **PDF, XLSX e CSV**. O leitor encontra as colunas de data, descrição e valor pelo cabeçalho e acerta os sinais sozinho, mesmo em faturas que imprimem as compras como valores positivos.
- **Sem documento:** quem prefere não enviar arquivos pode lançar renda e gastos manualmente.
- **Conversor de documentos:** transforma o arquivo de qualquer banco no padrão `Data;Descrição;Valor`, com prévia e ajuste das colunas.
- **Insights automáticos:**
  - saldo do período, entradas, saídas, taxa de poupança e gasto médio por dia;
  - gastos por categoria comparados com o período anterior;
  - regra 50 · 30 · 20 (essenciais, desejos e poupança);
  - mapa de calor dos dias mais caros, com o detalhe de cada dia;
  - vazamentos silenciosos: assinaturas e pequenos gastos somados por ano;
  - entradas e saídas dos últimos 6 meses e ranking de estabelecimentos.
- **Meta do mês editável**, com projeção de quanto você vai gastar até o fim do mês.
- **Classificação inteligente:** pagamento de fatura não conta duas vezes, e estornos e cashback não contam como renda.
- **Dados salvos no navegador** (localStorage), com botão para apagar tudo.
- **Responsivo:** funciona no celular, com a barra lateral em formato de gaveta.

## Como usar

O painel é feito em HTML, CSS e JavaScript puros, sem instalação. Como ele carrega arquivos separados, abra por um servidor local:

```bash
python -m http.server 5510
```

Depois acesse `http://localhost:5510/dashboard.html`.

1. Clique em **Importar extrato** e escolha **Fatura do cartão** ou **Extrato do banco**.
2. Envie o arquivo ou preencha os lançamentos na aba **Preencher sem documento**.
3. Veja os insights na hora. Na próxima visita, os dados continuam lá.

A pasta [`exemplos/`](exemplos/) tem faturas e extratos fictícios para testar.

## Formatos aceitos

| Formato | Como é lido |
|---|---|
| **CSV / TXT** | Separado por `;`, `,` ou tab. Valores como `1.234,56` ou `1234.56`. |
| **XLSX / XLS** | Qualquer aba, com ou sem cabeçalho (biblioteca SheetJS). |
| **PDF** | Linhas no formato `dd/mm  DESCRIÇÃO  1.234,56` (biblioteca pdf.js). PDFs escaneados (imagem) não são suportados. |

As bibliotecas de XLSX e PDF só são baixadas na primeira vez que alguém envia um desses formatos.

## Estrutura

```
dashboard.html          a tela do painel
dashboard.js            regras do painel, gráficos e insights
leitor-de-extrato.js    leitura de CSV, XLSX e PDF
conversor.js            conversor de documentos para o padrão
api.js                  salvamento no navegador (localStorage)
reset.css, styles.css   reset, variáveis e imports
styles/                 um CSS por seção
exemplos/               documentos fictícios para teste
```

## Tecnologias

HTML, CSS e JavaScript puros · Poppins · SheetJS · pdf.js · localStorage

## Privacidade

Os documentos são lidos no próprio navegador e nunca saem do seu computador. Os dados ficam no armazenamento local do navegador e podem ser apagados a qualquer momento pelo botão **Apagar dados salvos**.
