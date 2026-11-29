/* Lê faturas e extratos em CSV, XLSX ou PDF e devolve lançamentos { data, descricao, valor }.
   Tudo roda no navegador: as bibliotecas de XLSX e PDF só são baixadas quando necessárias. */

const LeitorDeExtrato = (() => {
  const URL_XLSX = 'https://cdn.sheetjs.com/xlsx-0.20.3/package/xlsx.mjs';
  const URL_PDF = 'https://cdn.jsdelivr.net/npm/pdfjs-dist@4.7.76/build/pdf.min.mjs';
  const URL_PDF_WORKER = 'https://cdn.jsdelivr.net/npm/pdfjs-dist@4.7.76/build/pdf.worker.min.mjs';

  const PADRAO_DATA = /(\d{4})-(\d{1,2})-(\d{1,2})|(\d{1,2})[/.-](\d{1,2})(?:[/.-](\d{2,4}))?/;
  const PADRAO_VALOR = /^\(?-?\s*(R\$)?\s*-?\s*\d{1,3}(\.?\d{3})*(,\d{2})\)?-?$|^-?\d+(\.\d{1,2})?$/;
  const PADRAO_LINHA_PDF = /^(\d{1,2}\/\d{1,2}(?:\/\d{2,4})?)\s+(.+?)\s+(-?\s*(?:R\$\s*)?-?[\d.]+,\d{2}-?)$/;

  /* Nomes de coluna mais comuns nos bancos brasileiros, do mais específico ao mais genérico. */
  const NOMES_DE_COLUNA = {
    data: [/data.*(compra|lan[cç]amento|transa)/, /^data$|^dt$|^date$/, /data/],
    descricao: [/estabelecimento|descri[cç][aã]o|hist[oó]rico|memo|detalhe/, /^lan[cç]amento$|^nome$|t[ií]tulo/],
    valor: [/valor.*(brl|r\$|real)/, /^valor$|^amount$|^quantia$/, /valor|montante/],
  };
  const COLUNA_QUE_NAO_E_DESCRICAO = /^id|_id$|final|cart[aã]o|moeda|parcela|categoria|tipo/;

  /* Linhas que não são gasto nem renda: pagar a fatura duplicaria as compras do cartão. */
  const PAGAMENTO_DE_FATURA = /pagamento.*fatura|pagto.*fatura|pagamento recebido/i;

  const normalizar = (texto) => String(texto ?? '').trim().toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '');

  function lerData(celula, hoje) {
    if (celula instanceof Date) return celula;
    const achado = String(celula ?? '').trim().match(PADRAO_DATA);
    if (!achado) return null;
    const [, anoIso, mesIso, diaIso, dia, mes, ano] = achado;
    if (anoIso) return new Date(anoIso, mesIso - 1, diaIso);
    if (mes > 12 || dia > 31) return null;

    // Faturas costumam trazer só dia/mês: usa o ano atual, ou o anterior se o mês ainda não chegou.
    let anoFinal = ano ? Number(ano.length === 2 ? `20${ano}` : ano) : hoje.getFullYear();
    if (!ano && mes - 1 > hoje.getMonth()) anoFinal -= 1;
    return new Date(anoFinal, mes - 1, dia);
  }

  function lerValor(celula) {
    if (typeof celula === 'number') return celula;
    const texto = String(celula ?? '').trim();
    if (!texto || !PADRAO_VALOR.test(texto.replace(/\s/g, ''))) return null;
    const negativo = /^\(|-/.test(texto);
    const numero = texto.includes(',')
      ? texto.replace(/[^\d,]/g, '').replace(',', '.')
      : texto.replace(/[^\d.]/g, '');
    return Number(numero) * (negativo ? -1 : 1);
  }

  /* ---------- Extração bruta: tabela (CSV/XLSX) ou texto (PDF) ---------- */

  function separarCsv(texto) {
    return texto.split(/\r?\n/).filter((linha) => linha.trim()).map((linha) => {
      const separador = linha.includes(';') ? ';' : linha.includes('\t') ? '\t' : ',';
      return linha.split(separador).map((c) => c.trim().replace(/^"|"$/g, ''));
    });
  }

  async function tabelaDoXlsx(arquivo) {
    const XLSX = await import(URL_XLSX);
    const planilha = XLSX.read(await arquivo.arrayBuffer(), { cellDates: true });
    return planilha.SheetNames.flatMap((nome) =>
      XLSX.utils.sheet_to_json(planilha.Sheets[nome], { header: 1, raw: true, defval: '' }));
  }

  /* Agrupa os pedaços de texto do PDF por altura para remontar cada linha da fatura. */
  async function linhasDoPdf(arquivo) {
    const pdfjs = await import(URL_PDF);
    pdfjs.GlobalWorkerOptions.workerSrc = URL_PDF_WORKER;
    const documento = await pdfjs.getDocument({ data: await arquivo.arrayBuffer() }).promise;
    const linhas = [];

    for (let numero = 1; numero <= documento.numPages; numero++) {
      const { items } = await (await documento.getPage(numero)).getTextContent();
      const porAltura = new Map();
      items.forEach(({ str, transform: [, , , , x, y] }) => {
        const chave = Math.round(y / 3);
        porAltura.set(chave, [...(porAltura.get(chave) || []), { x, str }]);
      });
      [...porAltura.entries()]
        .sort(([a], [b]) => b - a)
        .forEach(([, pedacos]) => linhas.push(pedacos.sort((a, b) => a.x - b.x).map((p) => p.str).join(' ')
          .replace(/\s+/g, ' ').trim()));
    }
    return linhas;
  }

  /* ---------- Colunas ---------- */

  function acharCabecalho(tabela) {
    return tabela.slice(0, 10).findIndex((linha) => {
      const nomes = linha.map(normalizar);
      return nomes.some((n) => /data|date/.test(n)) && nomes.some((n) => /valor|amount|quantia|montante/.test(n));
    });
  }

  function detectarColunas(cabecalho) {
    const nomes = cabecalho.map(normalizar);
    const achar = (campo) => {
      for (const padrao of NOMES_DE_COLUNA[campo]) {
        const indice = nomes.findIndex((nome) =>
          padrao.test(nome) && !(campo === 'descricao' && COLUNA_QUE_NAO_E_DESCRICAO.test(nome)));
        if (indice >= 0) return indice;
      }
      return -1;
    };
    return { data: achar('data'), descricao: achar('descricao'), valor: achar('valor') };
  }

  /* Sem cabeçalho: a 1ª célula com data, o 1º valor com centavos e o texto mais longo como descrição. */
  function adivinharLinha(celulas, hoje) {
    const data = celulas.map((c) => lerData(c, hoje)).find(Boolean);
    const valores = celulas.map(lerValor).filter((v) => v !== null);
    const valor = valores.find((v) => !Number.isInteger(v)) ?? valores.at(-1);
    const descricao = celulas
      .filter((c) => typeof c === 'string' && !lerData(c, hoje) && lerValor(c) === null)
      .sort((a, b) => b.length - a.length)[0];
    return data && descricao && valor ? { data, descricao: descricao.trim(), valor } : null;
  }

  function linhaPorColunas(celulas, colunas, hoje) {
    const data = lerData(celulas[colunas.data], hoje);
    const valor = lerValor(celulas[colunas.valor]);
    const descricao = String(celulas[colunas.descricao] ?? '').trim();
    return data && descricao && valor ? { data, descricao, valor } : null;
  }

  /* ---------- API ---------- */

  /* Lê o arquivo e devolve o material bruto, com as colunas detectadas (o conversor deixa o usuário corrigi-las). */
  async function extrair(arquivo) {
    const extensao = arquivo.name.split('.').pop().toLowerCase();
    if (extensao === 'pdf') return { tipo: 'texto', linhas: await linhasDoPdf(arquivo) };
    if (['xlsx', 'xls'].includes(extensao)) return comColunas(await tabelaDoXlsx(arquivo));
    if (['csv', 'txt'].includes(extensao)) return comColunas(separarCsv(await arquivo.text()));
    throw new Error(`Formato .${extensao} não suportado`);
  }

  function comColunas(tabela) {
    const indiceCabecalho = acharCabecalho(tabela);
    if (indiceCabecalho < 0) return { tipo: 'tabela', cabecalho: null, linhas: tabela, colunas: null };
    const cabecalho = tabela[indiceCabecalho].map(String);
    return { tipo: 'tabela', cabecalho, linhas: tabela.slice(indiceCabecalho + 1), colunas: detectarColunas(cabecalho) };
  }

  function montar(extracao, { hoje, colunas = extracao.colunas } = {}) {
    if (extracao.tipo === 'texto') {
      return extracao.linhas.map((linha) => linha.match(PADRAO_LINHA_PDF)).filter(Boolean)
        .map(([, data, descricao, valor]) => ({ data: lerData(data, hoje), descricao, valor: lerValor(valor) }));
    }
    const colunasValidas = colunas && Object.values(colunas).every((i) => i >= 0);
    return extracao.linhas
      .map((linha) => (colunasValidas ? linhaPorColunas(linha, colunas, hoje) : adivinharLinha(linha, hoje)))
      .filter((l) => l && !Number.isNaN(l.data.getTime()));
  }

  /* Num extrato real a maioria dos lançamentos é saída. Se a maioria vem positiva, é uma fatura
     que imprime compras sem sinal, seja qual for o tipo de conta escolhido: no painel, gasto é negativo. */
  function precisaInverterSinal(lancamentos) {
    const semPagamento = lancamentos.filter((l) => !PAGAMENTO_DE_FATURA.test(l.descricao));
    const positivos = semPagamento.filter((l) => l.valor > 0).length;
    return positivos > semPagamento.length - positivos;
  }

  function ajustar(lancamentos, { inverter = precisaInverterSinal(lancamentos) } = {}) {
    return lancamentos
      .filter((l) => !PAGAMENTO_DE_FATURA.test(l.descricao))
      .map((l) => ({ ...l, valor: inverter ? -l.valor : l.valor }));
  }

  async function ler(arquivo, { hoje }) {
    return ajustar(montar(await extrair(arquivo), { hoje }));
  }

  const formatarData = (data) => [data.getDate(), data.getMonth() + 1].map((n) => String(n).padStart(2, '0')).join('/') + `/${data.getFullYear()}`;

  /* O formato que o painel lê sem adivinhar nada. */
  function paraCsv(lancamentos) {
    const linhas = lancamentos.map((l) =>
      [formatarData(l.data), l.descricao.replaceAll(';', ','), l.valor.toFixed(2).replace('.', ',')].join(';'));
    return ['Data;Descrição;Valor', ...linhas].join('\n');
  }

  return { extrair, montar, ajustar, precisaInverterSinal, ler, paraCsv };
})();
