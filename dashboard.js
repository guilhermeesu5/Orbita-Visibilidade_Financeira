/* Órbita · painel de gastos.
   Começa vazio: o usuário adiciona contas por documento (PDF, XLSX, CSV) ou lançamentos manuais. */

const inicioDoDia = (data) => new Date(data.getFullYear(), data.getMonth(), data.getDate());

/* Os períodos contam para trás a partir do lançamento mais recente, assim uma fatura antiga também aparece. */
let dataDeReferencia = inicioDoDia(new Date());
const DIA_MS = 86_400_000;
let metaMensal = 6000;

const CATEGORIAS = {
  moradia:     { nome: 'Moradia',      cor: '#7c5cff', grupo: 'essencial' },
  mercado:     { nome: 'Mercado',      cor: '#6cf3a3', grupo: 'essencial' },
  transporte:  { nome: 'Transporte',   cor: '#5eb8ff', grupo: 'essencial' },
  saude:       { nome: 'Saúde',        cor: '#9be7ff', grupo: 'essencial' },
  restaurante: { nome: 'Restaurantes', cor: '#ff7a90', grupo: 'desejo' },
  delivery:    { nome: 'Delivery',     cor: '#ffc46b', grupo: 'desejo' },
  compras:     { nome: 'Compras',      cor: '#c4b5fd', grupo: 'desejo' },
  assinaturas: { nome: 'Assinaturas',  cor: '#e879f9', grupo: 'desejo' },
  lazer:       { nome: 'Lazer',        cor: '#a3a3ff', grupo: 'desejo' },
  pets:        { nome: 'Pets',         cor: '#f9a8d4', grupo: 'essencial' },
  vestuario:   { nome: 'Vestuário',    cor: '#818cf8', grupo: 'desejo' },
  viagens:     { nome: 'Viagens',      cor: '#22d3ee', grupo: 'desejo' },
  renda:       { nome: 'Renda',        cor: '#6cf3a3', grupo: 'renda' },
  ajuste:      { nome: 'Estornos e créditos', cor: '#a79cbd', grupo: 'ajuste' },
};

const PALAVRAS_CHAVE = [
  [/pet ?shop|cobasi|petz|petlove|veterin|ra[cç][aã]o/i, 'pets'],
  [/renner|riachuelo|c&a|zara|hering|shein|centauro|netshoes|youcom|roupa|cal[cç]ado/i, 'vestuario'],
  [/decolar|latam|gol linhas|azul linhas|airbnb|booking|hotel|123 ?milhas|passagem|rodovi[aá]ria/i, 'viagens'],
  [/aluguel|condom|luz|enel|sabesp|internet/i, 'moradia'],
  [/mercado|carrefour|pão de açúcar|atacad|assai/i, 'mercado'],
  [/uber|99|posto|shell|ipiranga|metr/i, 'transporte'],
  [/farm|drogas|droga raia|unimed|clínica/i, 'saude'],
  [/ifood|rappi|delivery/i, 'delivery'],
  [/netflix|spotify|disney|prime|icloud|academia|smart fit/i, 'assinaturas'],
  [/restaurante|bar|caf|starbucks|outback/i, 'restaurante'],
  [/cinema|ingresso|show|steam/i, 'lazer'],
  [/salário|salario|pix recebido|freela|transfer[eê]ncia recebida/i, 'renda'],
];

const contas = [];

const estado = { periodo: 30, busca: '' };

/* ---------- Utilidades ---------- */

const moeda = new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL', maximumFractionDigits: 0 });
const moedaExata = new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' });
const dataCurta = new Intl.DateTimeFormat('pt-BR', { day: '2-digit', month: 'short' });
const dataDiaMes = new Intl.DateTimeFormat('pt-BR', { day: '2-digit', month: '2-digit' });
const nomeDoMes = new Intl.DateTimeFormat('pt-BR', { month: 'long' });
const $ = (seletor) => document.querySelector(seletor);
const soma = (lista) => lista.reduce((total, t) => total + t.valor, 0);
const diasAtras = (dias) => new Date(dataDeReferencia.getTime() - dias * DIA_MS);
const reduzMovimento = matchMedia('(prefers-reduced-motion: reduce)').matches;

/* Estorno, cashback e contestação devolvem dinheiro, mas não são renda. */
const DEVOLUCAO = /estorno|cashback|contesta|reembolso|ajuste|cr[eé]dito em confian/i;

function categorizar(descricao, valor) {
  if (valor > 0) return DEVOLUCAO.test(descricao) ? 'ajuste' : 'renda';
  const encontrada = PALAVRAS_CHAVE.find(([regra]) => regra.test(descricao));
  return encontrada ? encontrada[1] : 'compras';
}

/* Textos vindos de arquivos vão para a tela e para o banco: tira < e > para não virar HTML. */
const limparTexto = (texto) => String(texto).replace(/[<>]/g, '').trim();

const comCategoria = (t) => {
  const descricao = limparTexto(t.descricao);
  return { ...t, descricao, categoria: t.categoria || categorizar(descricao, t.valor) };
};

/* Salva no navegador sem travar a tela; se falhar, avisa e o painel segue com o que está na memória. */
function persistir(promessa) {
  Promise.resolve(promessa).catch((erro) => mostrarAviso(`Não foi possível salvar no banco: ${erro.message}`));
}

let transacoes = [];

/* ---------- Consultas ---------- */

function noIntervalo(inicioDias, fimDias) {
  const contasAtivas = new Set(contas.filter((c) => c.ativa).map((c) => c.id));
  const inicio = diasAtras(inicioDias), fim = diasAtras(fimDias);
  return transacoes.filter((t) => contasAtivas.has(t.conta) && t.data > inicio && t.data <= fim);
}

const doPeriodo = () => noIntervalo(estado.periodo, 0);
const doPeriodoAnterior = () => noIntervalo(estado.periodo * 2, estado.periodo);
const saidas = (lista) => lista.filter((t) => t.valor < 0);
const entradas = (lista) => lista.filter((t) => t.categoria === 'renda');

function agruparPor(lista, chave) {
  return lista.reduce((grupos, t) => {
    grupos[t[chave]] = (grupos[t[chave]] || 0) + Math.abs(t.valor);
    return grupos;
  }, {});
}

/* ---------- Renderização ---------- */

function animarNumero(elemento, valorFinal, formatar) {
  if (reduzMovimento) { elemento.textContent = formatar(valorFinal); return; }
  const inicio = performance.now(), duracao = 900;
  const passo = (agora) => {
    const progresso = Math.min((agora - inicio) / duracao, 1);
    const suavizado = 1 - Math.pow(1 - progresso, 3);
    elemento.textContent = formatar(valorFinal * suavizado);
    if (progresso < 1) requestAnimationFrame(passo);
  };
  requestAnimationFrame(passo);
}

function renderizarContas() {
  $('#lista-contas').innerHTML = contas.map((c) => {
    const gasto = soma(saidas(transacoes.filter((t) => t.conta === c.id && t.data > diasAtras(estado.periodo))));
    return `<li><button class="conta ${c.ativa ? '' : 'conta--desligada'}" data-conta="${c.id}" aria-haspopup="menu">
      <span class="conta__cor" style="background:${c.cor}"></span>
      <span class="conta__nome">${c.nome}<span class="conta__tipo">${c.tipo}</span></span>
      <span class="conta__valor">${moeda.format(Math.abs(gasto))}</span>
    </button></li>`;
  }).join('') || '<li class="lateral__vazio">Nenhuma conta ainda.</li>';
}

function renderizarHeroi(periodo) {
  const totalEntradas = soma(entradas(periodo));
  const totalSaidas = Math.abs(soma(saidas(periodo)));
  const sobra = totalEntradas - totalSaidas;
  const taxa = totalEntradas ? (sobra / totalEntradas) * 100 : 0;

  animarNumero($('#kpi-sobra'), sobra, moeda.format);
  animarNumero($('#kpi-entradas'), totalEntradas, moeda.format);
  animarNumero($('#kpi-saidas'), totalSaidas, moeda.format);
  animarNumero($('#kpi-diario'), totalSaidas / estado.periodo, moeda.format);
  $('#kpi-poupanca').textContent = `${taxa.toFixed(0)}%`;
  $('#kpi-poupanca').classList.toggle('metrica__valor--negativo', sobra < 0);
  $('#heroi-rotulo').textContent = sobra < 0 ? 'Faltou no período' : 'Sobrou no período';
  $('#heroi-periodo').textContent = `${dataDiaMes.format(diasAtras(estado.periodo - 1))} a ${dataDiaMes.format(dataDeReferencia)}`;

  $('#heroi-veredito').innerHTML = !totalEntradas
    ? 'Ainda não há entradas neste período. <strong>Adicione sua renda</strong> para ver quanto sobra.'
    : sobra < 0
    ? `Você gastou <strong class="destaque-negativo">${moeda.format(-sobra)} a mais</strong> do que entrou. Comece cortando as categorias que mais subiram.`
    : taxa >= 20
    ? `Você guardou <strong>${taxa.toFixed(0)}% do que entrou</strong>. Acima dos 20% recomendados: continue assim.`
    : `Você guardou ${taxa.toFixed(0)}% do que entrou. O ideal é <strong>20% ou mais</strong>: veja abaixo onde cortar.`;
}

function renderizarCategorias(periodo, anterior) {
  const atual = agruparPor(saidas(periodo), 'categoria');
  const antes = agruparPor(saidas(anterior), 'categoria');
  const total = Object.values(atual).reduce((a, b) => a + b, 0) || 1;
  const ordenadas = Object.entries(atual).sort(([, a], [, b]) => b - a);

  const circunferencia = 2 * Math.PI * 48;
  let deslocamento = 0;
  $('#rosca').innerHTML = ordenadas.map(([id, valor]) => {
    const fatia = (valor / total) * circunferencia;
    const svg = `<circle class="rosca__fatia" data-categoria="${id}" cx="60" cy="60" r="48" stroke="${CATEGORIAS[id].cor}"
      stroke-dasharray="${Math.max(fatia - 1.5, 0)} ${circunferencia}" stroke-dashoffset="${-deslocamento}"></circle>`;
    deslocamento += fatia;
    return svg;
  }).join('');

  $('#lista-categorias').innerHTML = ordenadas.slice(0, 6).map(([id, valor]) => {
    const variacao = antes[id] ? ((valor - antes[id]) / antes[id]) * 100 : 0;
    const sinal = variacao > 0 ? '↑' : '↓';
    return `<li class="categoria" data-categoria="${id}">
      <span class="categoria__cor" style="background:${CATEGORIAS[id].cor}"></span>
      <span>${CATEGORIAS[id].nome} <small class="rotulo">${((valor / total) * 100).toFixed(0)}%</small></span>
      <span class="categoria__valor">${moeda.format(valor)}</span>
      <span class="variacao ${variacao > 0 ? 'variacao--sobe' : ''}">${antes[id] ? `${sinal} ${Math.abs(variacao).toFixed(0)}%` : 'novo'}</span>
    </li>`;
  }).join('');
}

function renderizarMapaDeCalor(periodo) {
  const dias = Math.min(estado.periodo, 35);
  gastosPorDia = {};
  saidas(periodo).filter((t) => t.categoria !== 'moradia').forEach((t) => {
    (gastosPorDia[t.data.toDateString()] ||= []).push(t);
  });
  const porDia = Object.fromEntries(Object.entries(gastosPorDia).map(([dia, lista]) => [dia, Math.abs(soma(lista))]));
  mediaDiaria = Object.values(porDia).reduce((a, b) => a + b, 0) / dias;

  const datas = Array.from({ length: dias }, (_, i) => diasAtras(dias - 1 - i));
  const maximo = Math.max(...datas.map((d) => porDia[d.toDateString()] || 0), 1);
  const vazias = Array.from({ length: datas[0].getDay() }, () => '<span class="calor__celula calor__celula--vazia"></span>');
  const cabecalho = ['D', 'S', 'T', 'Q', 'Q', 'S', 'S'].map((d) => `<span class="calor__dia-semana">${d}</span>`);

  const celulas = datas.map((data) => {
    const valor = porDia[data.toDateString()] || 0;
    const nivel = valor ? Math.ceil((valor / maximo) * 4) : 0;
    return `<span class="calor__celula" data-nivel="${nivel}" data-dia="${data.toDateString()}" tabindex="0"
      aria-label="${dataCurta.format(data)}: ${moeda.format(valor)}"></span>`;
  });

  $('#mapa-calor').innerHTML = [...cabecalho, ...vazias, ...celulas].join('');

  const [diaMaisCaro, valorMaisCaro] = Object.entries(porDia).sort(([, a], [, b]) => b - a)[0] || [];
  $('#calor-nota').innerHTML = diaMaisCaro
    ? `Pico em <strong>${dataCurta.format(new Date(diaMaisCaro))}</strong>: ${moeda.format(valorMaisCaro)} num só dia.`
    : 'Sem gastos no período.';
}

let gastosPorDia = {};
let mediaDiaria = 0;
const dataLonga = new Intl.DateTimeFormat('pt-BR', { weekday: 'long', day: 'numeric', month: 'long' });

function conteudoDaDica(chaveDia) {
  const lista = (gastosPorDia[chaveDia] || []).toSorted((a, b) => a.valor - b.valor);
  const total = Math.abs(soma(lista));
  const comparacao = mediaDiaria ? total / mediaDiaria : 0;
  const resumo = !total ? 'Nenhum gasto. Dia zerado 👏'
    : comparacao >= 1.2 ? `${comparacao.toFixed(1)}× a sua média diária`
    : comparacao <= 0.8 ? 'Abaixo da sua média diária' : 'Na sua média diária';

  const itens = lista.slice(0, 4).map((t) => `
    <li class="dica__item">
      <span class="etiqueta" style="--cor:${CATEGORIAS[t.categoria].cor}">${t.descricao}</span>
      <span>${moedaExata.format(Math.abs(t.valor))}</span>
    </li>`).join('');
  const restante = lista.length > 4 ? `<li class="dica__mais">+ ${lista.length - 4} outros gastos</li>` : '';

  return `<p class="dica__data">${dataLonga.format(new Date(chaveDia))}</p>
    <p class="dica__total">${moedaExata.format(total)}</p>
    <p class="dica__resumo ${comparacao >= 1.2 ? 'dica__resumo--alto' : ''}">${resumo}</p>
    ${itens ? `<ul class="dica__lista">${itens}${restante}</ul>` : ''}`;
}

function mostrarDica(celula) {
  const dica = $('#dica-calor');
  const cartao = celula.closest('.cartao').getBoundingClientRect();
  const alvo = celula.getBoundingClientRect();
  dica.innerHTML = conteudoDaDica(celula.dataset.dia);
  const largura = dica.offsetWidth;
  const esquerda = Math.min(Math.max(alvo.left - cartao.left + alvo.width / 2 - largura / 2, 8), cartao.width - largura - 8);
  dica.style.left = `${esquerda}px`;
  dica.style.top = `${alvo.top - cartao.top - dica.offsetHeight - 10}px`;
  dica.classList.add('dica--visivel');
}

const esconderDica = () => $('#dica-calor').classList.remove('dica--visivel');

function renderizarRegra(periodo) {
  const renda = soma(entradas(periodo));
  if (!renda) {
    $('#regra').innerHTML = '<li class="cartao__nota">Adicione sua renda (salário, freelas) para comparar seus gastos com a regra 50 · 30 · 20.</li>';
    return;
  }
  const porGrupo = saidas(periodo).reduce((grupos, t) => {
    const grupo = CATEGORIAS[t.categoria].grupo;
    grupos[grupo] = (grupos[grupo] || 0) + Math.abs(t.valor);
    return grupos;
  }, {});
  const poupado = Math.max(renda - (porGrupo.essencial || 0) - (porGrupo.desejo || 0), 0);

  const linhas = [
    { nome: 'Essenciais', dica: 'moradia, mercado, saúde', valor: porGrupo.essencial || 0, alvo: 50, limite: true },
    { nome: 'Desejos', dica: 'lazer, delivery, compras', valor: porGrupo.desejo || 0, alvo: 30, limite: true },
    { nome: 'Poupança', dica: 'o que sobrou', valor: poupado, alvo: 20, limite: false },
  ];

  $('#regra').innerHTML = linhas.map(({ nome, dica, valor, alvo, limite }) => {
    const percentual = (valor / renda) * 100;
    const estourou = limite ? percentual > alvo : percentual < alvo;
    return `<li>
      <div class="regra__topo">
        <span class="regra__nome">${nome}<small>${dica}</small></span>
        <span class="regra__percentual">${percentual.toFixed(0)}% <small>/ ${alvo}%</small></span>
      </div>
      <div class="barra">
        <span class="barra__preenchimento ${estourou ? 'barra__preenchimento--alerta' : ''}" style="--progresso:${Math.min(percentual / 100, 1)}"></span>
        <i class="regra__alvo" style="left:${alvo}%"></i>
      </div>
    </li>`;
  }).join('');
}

function renderizarVazamentos(periodo) {
  const assinaturas = Object.entries(agruparPor(saidas(periodo).filter((t) => t.categoria === 'assinaturas'), 'descricao'));
  const pequenos = saidas(periodo).filter((t) => Math.abs(t.valor) < 30 && t.categoria !== 'assinaturas');
  const fatorAnual = 365 / estado.periodo;

  const itens = [
    ...assinaturas.map(([nome, valor]) => ({ nome, detalhe: 'assinatura recorrente', valor })),
    { nome: `${pequenos.length} gastos abaixo de R$ 30`, detalhe: 'cafés, corridas curtas', valor: Math.abs(soma(pequenos)) },
  ].sort((a, b) => b.valor - a.valor);

  const totalAnual = itens.reduce((t, i) => t + i.valor, 0) * fatorAnual;
  animarNumero($('#vazamento-total'), totalAnual, moeda.format);

  $('#lista-vazamentos').innerHTML = itens.slice(0, 5).map((i) =>
    `<li class="vazamento"><span>${i.nome}<small>${i.detalhe}</small></span><span>${moeda.format(i.valor * fatorAnual)}</span></li>`
  ).join('');
}

function renderizarTendencia() {
  const meses = Array.from({ length: 6 }, (_, i) => new Date(dataDeReferencia.getFullYear(), dataDeReferencia.getMonth() - 5 + i, 1));
  const contasAtivas = new Set(contas.filter((c) => c.ativa).map((c) => c.id));
  const nomeMes = new Intl.DateTimeFormat('pt-BR', { month: 'short' });

  const resumo = meses.map((mes) => {
    const doMes = transacoes.filter((t) => contasAtivas.has(t.conta)
      && t.data.getMonth() === mes.getMonth() && t.data.getFullYear() === mes.getFullYear());
    return { mes, entrada: soma(entradas(doMes)), saida: Math.abs(soma(saidas(doMes))) };
  });
  const maximo = Math.max(...resumo.flatMap((r) => [r.entrada, r.saida]), 1);

  $('#tendencia').innerHTML = resumo.map(({ mes, entrada, saida }, i) => `
    <div class="tendencia__mes ${i === 5 ? 'tendencia__mes--atual' : ''}">
      <div class="tendencia__barras">
        <span class="tendencia__barra tendencia__barra--entrada" style="height:${(entrada / maximo) * 100}%; transition-delay:${i * 60}ms" title="Entradas ${moeda.format(entrada)}"></span>
        <span class="tendencia__barra tendencia__barra--saida" style="height:${(saida / maximo) * 100}%; transition-delay:${i * 60 + 30}ms" title="Saídas ${moeda.format(saida)}"></span>
      </div>
      <span class="tendencia__rotulo">${nomeMes.format(mes).replace('.', '')}</span>
    </div>`).join('');
}

function renderizarRanking(periodo) {
  const ranking = Object.entries(agruparPor(saidas(periodo).filter((t) => t.categoria !== 'moradia'), 'descricao'))
    .sort(([, a], [, b]) => b - a).slice(0, 5);
  const maior = ranking[0]?.[1] || 1;

  $('#ranking').innerHTML = ranking.map(([nome, valor]) => `
    <li class="ranking__item">
      <span class="ranking__nome">${nome}</span>
      <span class="ranking__valor">${moeda.format(valor)}</span>
      <div class="barra"><span class="barra__preenchimento" style="--progresso:${valor / maior}"></span></div>
    </li>`).join('');
}

function gerarInsights(periodo, anterior) {
  const atual = agruparPor(saidas(periodo), 'categoria');
  const antes = agruparPor(saidas(anterior), 'categoria');
  const insights = [];

  const maiorAlta = Object.keys(atual)
    .map((id) => ({ id, diferenca: atual[id] - (antes[id] || 0) }))
    .sort((a, b) => b.diferenca - a.diferenca)[0];
  if (maiorAlta?.diferenca > 0 && Object.keys(antes).length) {
    insights.push({ tipo: 'alerta', titulo: `${CATEGORIAS[maiorAlta.id].nome} subiu ${moeda.format(maiorAlta.diferenca)}`,
      texto: 'Foi a categoria que mais cresceu em relação ao período anterior. Defina um teto semanal para ela.' });
  }

  const gastos = saidas(periodo).filter((t) => t.categoria !== 'moradia');
  const fimDeSemana = gastos.filter((t) => [0, 6].includes(t.data.getDay()));
  const mediaFds = Math.abs(soma(fimDeSemana)) / Math.max(new Set(fimDeSemana.map((t) => t.data.toDateString())).size, 1);
  const semana = gastos.filter((t) => ![0, 6].includes(t.data.getDay()));
  const mediaSemana = Math.abs(soma(semana)) / Math.max(new Set(semana.map((t) => t.data.toDateString())).size, 1);
  if (mediaFds > mediaSemana) {
    insights.push({ tipo: 'neutro', titulo: `No fim de semana você gasta ${(mediaFds / mediaSemana).toFixed(1)}× mais por dia`,
      texto: `${moeda.format(mediaFds)} por dia contra ${moeda.format(mediaSemana)} durante a semana. Planeje o sábado antes dele chegar.` });
  }

  const delivery = atual.delivery || 0;
  const economia = delivery * 0.4 * (365 / estado.periodo);
  if (delivery) insights.push({ tipo: 'bom', titulo: `Cozinhar 2× por semana renderia ${moeda.format(economia)} no ano`,
    texto: 'Trocando parte do delivery por mercado, que custa em média 60% menos por refeição.' });

  return insights.slice(0, 3);
}

function renderizarInsights(periodo, anterior) {
  const insights = gerarInsights(periodo, anterior);
  $('#insights-contagem').textContent = `${insights.length} sinais`;
  $('#lista-insights').innerHTML = insights.map((i) => `
    <li class="insight insight--${i.tipo}">
      <div><p class="insight__titulo">${i.titulo}</p><p class="insight__texto">${i.texto}</p></div>
    </li>`).join('');
}

function renderizarMeta() {
  const inicioDoMes = new Date(dataDeReferencia.getFullYear(), dataDeReferencia.getMonth(), 1);
  const contasAtivas = new Set(contas.filter((c) => c.ativa).map((c) => c.id));
  const gastoMes = Math.abs(soma(saidas(transacoes.filter((t) => contasAtivas.has(t.conta) && t.data >= inicioDoMes))));
  const diasNoMes = new Date(dataDeReferencia.getFullYear(), dataDeReferencia.getMonth() + 1, 0).getDate();
  const projecao = (gastoMes / dataDeReferencia.getDate()) * diasNoMes;
  const proporcao = gastoMes / metaMensal;

  $('#meta-periodo').textContent = `Gastos de 1 a ${dataDeReferencia.getDate()} de ${nomeDoMes.format(dataDeReferencia)}`;
  $('#meta-gasto').textContent = moeda.format(gastoMes);
  $('#meta-limite').textContent = moeda.format(metaMensal);
  const barra = $('#meta-barra');
  barra.style.setProperty('--progresso', Math.min(proporcao, 1));
  barra.classList.toggle('barra__preenchimento--alerta', projecao > metaMensal);
  $('#meta-dica').textContent = projecao > metaMensal
    ? `No ritmo atual, fecha o mês em ${moeda.format(projecao)}.`
    : `Projeção: ${moeda.format(projecao)}. Dentro da meta.`;
}

function renderizarTabela(periodo) {
  const termo = estado.busca.toLowerCase();
  const nomeConta = Object.fromEntries(contas.map((c) => [c.id, c.nome]));
  const linhas = periodo
    .filter((t) => `${t.descricao} ${CATEGORIAS[t.categoria].nome}`.toLowerCase().includes(termo))
    .sort((a, b) => b.data - a.data)
    .slice(0, 12);

  $('#tabela-corpo').innerHTML = linhas.map((t) => `
    <tr>
      <td>${dataCurta.format(t.data)}</td>
      <td>${t.descricao}</td>
      <td class="tabela__opcional"><span class="etiqueta" style="--cor:${CATEGORIAS[t.categoria].cor}">${CATEGORIAS[t.categoria].nome}</span></td>
      <td class="tabela__opcional">${nomeConta[t.conta]}</td>
      <td class="tabela__valor ${t.valor > 0 ? 'tabela__valor--entrada' : ''}">${moedaExata.format(t.valor)}</td>
    </tr>`).join('') || '<tr><td colspan="5">Nenhuma movimentação encontrada.</td></tr>';
}

function atualizarDataDeReferencia() {
  const maisRecente = Math.max(...transacoes.map((t) => t.data.getTime()));
  dataDeReferencia = transacoes.length ? inicioDoDia(new Date(maisRecente)) : inicioDoDia(new Date());
}

function renderizarTudo() {
  atualizarDataDeReferencia();
  document.body.classList.toggle('sem-dados', transacoes.length === 0);
  const periodo = doPeriodo();
  const anterior = doPeriodoAnterior();
  renderizarContas();
  renderizarHeroi(periodo);
  renderizarCategorias(periodo, anterior);
  renderizarInsights(periodo, anterior);
  renderizarMapaDeCalor(periodo);
  renderizarRegra(periodo);
  renderizarVazamentos(periodo);
  renderizarTendencia();
  renderizarRanking(periodo);
  renderizarTabela(periodo);
  renderizarMeta();
}

/* ---------- Importação ---------- */

function mostrarAviso(mensagem) {
  const aviso = $('#aviso');
  aviso.textContent = mensagem;
  aviso.classList.add('aviso--visivel');
  setTimeout(() => aviso.classList.remove('aviso--visivel'), 3200);
}

/* ---------- Menu e edição de conta ---------- */

let contaSelecionada = null;

function abrirMenuConta(botao) {
  const menu = $('#menu-conta');
  const conta = contas.find((c) => c.id === botao.dataset.conta);
  if (contaSelecionada === conta.id && menu.classList.contains('menu--aberto')) { fecharMenuConta(); return; }

  contaSelecionada = conta.id;
  $('#menu-alternar').textContent = conta.ativa ? 'Deixar fora das contas' : 'Incluir nas contas';
  const alvo = botao.getBoundingClientRect();
  const lateral = botao.closest('.lateral').getBoundingClientRect();
  menu.style.top = `${alvo.bottom - lateral.top + 6}px`;
  menu.style.left = `${alvo.left - lateral.left}px`;
  menu.style.width = `${alvo.width}px`;
  menu.classList.add('menu--aberto');
  menu.querySelector('button').focus();
}

function fecharMenuConta() {
  $('#menu-conta').classList.remove('menu--aberto');
}

const CORES_DE_CONTA = ['#6cf3a3', '#a78bfa', '#ffc46b', '#5eb8ff', '#ff7a90', '#e879f9', '#9be7ff', '#f4f1fb'];
let lancamentosPendentes = [];

function abrirEdicao(contaExistente = null) {
  const nova = !contaExistente;
  if (nova) contaSelecionada = null;
  const conta = contaExistente
    || { nome: '', tipo: 'Cartão de crédito', cor: CORES_DE_CONTA[contas.length % CORES_DE_CONTA.length] };
  const formulario = $('#form-editar');
  $('#salvar-conta').textContent = nova ? 'Adicionar conta' : 'Salvar alterações';
  formulario.reset();
  formulario.classList.toggle('modal__conteudo--escolhendo', nova);
  lancamentosPendentes = [];
  renderizarPendentes();
  $('#cores-conta').innerHTML = CORES_DE_CONTA.map((cor) => `
    <label class="amostra" style="--cor:${cor}">
      <input type="radio" name="cor" value="${cor}" ${cor === conta.cor ? 'checked' : ''} aria-label="Cor ${cor}">
    </label>`).join('');
  formulario.nome.value = conta.nome;
  formulario.tipo.value = conta.tipo;
  formulario.querySelector('[name="data"]').valueAsDate = new Date();
  trocarAba('documento');
  atualizarPrevia();
  $('#modal-editar').showModal();
}

function atualizarPrevia() {
  const formulario = $('#form-editar');
  $('#previa-nome').textContent = formulario.nome.value || 'Nova conta';
  const escolhendo = formulario.classList.contains('modal__conteudo--escolhendo');
  const ehCartao = formulario.tipo.value === 'Cartão de crédito';
  $('#previa-tipo').textContent = escolhendo ? 'Escolha o tipo de documento' : formulario.tipo.value;
  $('#previa-cor').style.background = formulario.cor.value;
  if (!$('#editar-arquivo').files.length) {
    $('#editar-soltar-texto').textContent = ehCartao ? 'Arraste a fatura do cartão aqui' : 'Arraste o extrato do banco aqui';
  }
}

function escolherTipo(tipo) {
  const formulario = $('#form-editar');
  formulario.tipo.value = tipo;
  formulario.classList.remove('modal__conteudo--escolhendo');
  atualizarPrevia();
  formulario.nome.focus();
}

function trocarAba(aba) {
  document.querySelectorAll('[data-aba]').forEach((botao) => {
    const ativa = botao.dataset.aba === aba;
    botao.classList.toggle('abas__opcao--ativa', ativa);
    botao.setAttribute('aria-selected', ativa);
  });
  document.querySelectorAll('[data-painel]').forEach((painel) => { painel.hidden = painel.dataset.painel !== aba; });
}

function adicionarLancamento() {
  const formulario = $('#form-editar');
  const campo = (nome) => formulario.querySelector(`[name="${nome}"]`);
  const valor = Number(campo('valor').value);
  if (!campo('descricao').value) { campo('descricao').focus(); return; }
  if (!valor) { campo('valor').focus(); return; }

  const categoria = campo('categoria').value;
  lancamentosPendentes.push({
    descricao: campo('descricao').value,
    categoria,
    data: campo('data').value ? new Date(`${campo('data').value}T00:00`) : inicioDoDia(new Date()),
    valor: categoria === 'renda' ? Math.abs(valor) : -Math.abs(valor),
  });
  campo('descricao').value = '';
  campo('valor').value = '';
  campo('descricao').focus();
  renderizarPendentes();
}

function renderizarPendentes() {
  $('#lista-pendentes').innerHTML = lancamentosPendentes.map((l, indice) => `
    <li class="pendente">
      <span class="etiqueta" style="--cor:${CATEGORIAS[l.categoria].cor}">${l.descricao}</span>
      <span class="pendente__data">${dataCurta.format(l.data)}</span>
      <span class="${l.valor > 0 ? 'tabela__valor--entrada' : ''}">${moedaExata.format(l.valor)}</span>
      <button type="button" class="pendente__remover" data-remover="${indice}" aria-label="Remover ${l.descricao}">×</button>
    </li>`).join('') || '<li class="pendente pendente--vazio">Nenhum lançamento ainda. Comece pela sua renda e pelos gastos fixos.</li>';
}

async function salvarEdicao() {
  const formulario = $('#form-editar');
  const nova = !contaSelecionada;
  const conta = nova ? { id: `conta-${Date.now()}`, ativa: true } : contas.find((c) => c.id === contaSelecionada);
  if (nova) contas.push(conta);
  const arquivo = $('#editar-arquivo').files[0];
  let doArquivo = [];
  if (arquivo) {
    try {
      mostrarAviso(`Lendo ${arquivo.name}…`);
      const linhas = await LeitorDeExtrato.ler(arquivo, { hoje: new Date() });
      doArquivo = linhas.map((l) => comCategoria({ ...l, conta: conta.id }));
    } catch (erro) {
      mostrarAviso(`Não foi possível ler o arquivo: ${erro.message}`);
    }
  }
  const manuais = lancamentosPendentes.map((l) => comCategoria({ ...l, conta: conta.id }));

  Object.assign(conta, { nome: limparTexto(formulario.nome.value), tipo: formulario.tipo.value, cor: formulario.cor.value });
  transacoes = [...transacoes, ...doArquivo, ...manuais];
  renderizarTudo();
  persistir(Api.salvarConta(conta).then(() => Api.salvarTransacoes(conta.id, [...doArquivo, ...manuais])));

  const novas = doArquivo.length + manuais.length;
  const acao = nova ? 'adicionada' : 'atualizada';
  mostrarAviso(novas ? `${conta.nome} ${acao} · ${novas} ${novas === 1 ? "lançamento adicionado" : "lançamentos adicionados"}` : `${conta.nome} ${acao}`);
}

function ligarAreaSoltar(area, entrada, texto) {
  const mostrarArquivo = () => { texto.textContent = entrada.files[0]?.name || texto.textContent; };
  entrada.addEventListener('change', mostrarArquivo);
  area.addEventListener('dragover', (e) => { e.preventDefault(); area.classList.add('soltar--ativo'); });
  area.addEventListener('dragleave', () => area.classList.remove('soltar--ativo'));
  area.addEventListener('drop', (e) => {
    e.preventDefault();
    area.classList.remove('soltar--ativo');
    entrada.files = e.dataTransfer.files;
    entrada.dispatchEvent(new Event('change'));
  });
}

/* ---------- Meta do mês ---------- */

function ligarEdicaoDaMeta() {
  const campo = $('#meta-campo');
  const limite = $('#meta-limite');
  const botao = $('#editar-meta');

  const alternarEdicao = (editando) => {
    campo.hidden = !editando;
    limite.hidden = editando;
    botao.textContent = editando ? '✓ Salvar' : '✎ Editar';
    if (editando) { campo.value = metaMensal; campo.select(); }
  };

  const salvar = () => {
    if (campo.hidden) return;
    const valor = Number(campo.value);
    if (valor > 0 && valor !== metaMensal) {
      metaMensal = valor;
      persistir(Api.salvarMeta(valor));
      renderizarMeta();
      mostrarAviso(`Meta do mês: ${moeda.format(valor)}`);
    }
    alternarEdicao(false);
  };

  botao.addEventListener('mousedown', (evento) => evento.preventDefault());
  botao.addEventListener('click', () => (campo.hidden ? alternarEdicao(true) : salvar()));
  limite.addEventListener('click', () => alternarEdicao(true));
  campo.addEventListener('blur', salvar);
  campo.addEventListener('keydown', (evento) => {
    if (evento.key === 'Enter') salvar();
    if (evento.key === 'Escape') alternarEdicao(false);
  });
}

/* ---------- Apagar dados ---------- */

async function apagarDadosSalvos() {
  if (!confirm('Apagar todas as contas, lançamentos e a meta salvos neste navegador? Isso não pode ser desfeito.')) return;
  await Api.apagarTudo();
  contas.length = 0;
  transacoes = [];
  metaMensal = 6000;
  renderizarTudo();
  mostrarAviso('Dados apagados deste navegador');
}

/* ---------- Gaveta lateral (celular) ---------- */

function alternarLateral(aberta) {
  $('#lateral').classList.toggle('lateral--aberta', aberta);
  $('#fundo-lateral').classList.toggle('fundo-lateral--visivel', aberta);
  $('#abrir-lateral').setAttribute('aria-expanded', aberta);
  if (aberta) $('#fechar-lateral').focus();
  else fecharMenuConta();
}

function ligarLateral() {
  $('#abrir-lateral').addEventListener('click', () => alternarLateral(true));
  $('#fechar-lateral').addEventListener('click', () => alternarLateral(false));
  $('#fundo-lateral').addEventListener('click', () => alternarLateral(false));
  document.addEventListener('keydown', (evento) => { if (evento.key === 'Escape') alternarLateral(false); });
  // Abrir uma janela a partir da gaveta fecha a gaveta antes.
  $('#lateral').addEventListener('click', (evento) => {
    if (evento.target.closest('[data-nova-conta], [data-acao="editar"]')) alternarLateral(false);
  });
}

/* ---------- Eventos ---------- */

function ligarEventos() {
  document.querySelectorAll('[data-nova-conta]').forEach((botao) => botao.addEventListener('click', () => abrirEdicao()));

  document.querySelectorAll('[data-periodo]').forEach((botao) => botao.addEventListener('click', () => {
    document.querySelector('.segmentado__opcao--ativa').classList.remove('segmentado__opcao--ativa');
    botao.classList.add('segmentado__opcao--ativa');
    estado.periodo = Number(botao.dataset.periodo);
    renderizarTudo();
  }));

  $('#lista-contas').addEventListener('click', (evento) => {
    const botao = evento.target.closest('[data-conta]');
    if (botao) abrirMenuConta(botao);
  });

  $('#menu-conta').addEventListener('click', (evento) => {
    const acao = evento.target.closest('[data-acao]')?.dataset.acao;
    const conta = contas.find((c) => c.id === contaSelecionada);
    if (!acao || !conta) return;
    fecharMenuConta();
    if (acao === 'alternar') {
      conta.ativa = !conta.ativa;
      persistir(Api.salvarConta(conta));
      renderizarTudo();
      mostrarAviso(conta.ativa ? `${conta.nome} voltou para as contas` : `${conta.nome} ficou fora das contas`);
    }
    if (acao === 'editar') abrirEdicao(conta);
  });

  document.addEventListener('click', (evento) => {
    if (!evento.target.closest('#menu-conta, [data-conta]')) fecharMenuConta();
  });
  document.addEventListener('keydown', (evento) => { if (evento.key === 'Escape') fecharMenuConta(); });

  ligarEdicaoDaMeta();
  $('#apagar-dados').addEventListener('click', apagarDadosSalvos);
  ligarLateral();

  const formEdicao = $('#form-editar');
  formEdicao.addEventListener('submit', (evento) => {
    if (evento.submitter?.value === 'salvar') salvarEdicao();
  });
  formEdicao.addEventListener('input', atualizarPrevia);
  formEdicao.addEventListener('click', (evento) => {
    const aba = evento.target.closest('[data-aba]')?.dataset.aba;
    if (aba) trocarAba(aba);
    const tipo = evento.target.closest('[data-escolher-tipo]')?.dataset.escolherTipo;
    if (tipo) escolherTipo(tipo);
    const remover = evento.target.closest('[data-remover]');
    if (remover) { lancamentosPendentes.splice(Number(remover.dataset.remover), 1); renderizarPendentes(); }
  });
  $('#adicionar-lancamento').addEventListener('click', adicionarLancamento);
  formEdicao.querySelector('[name="valor"]').addEventListener('keydown', (evento) => {
    if (evento.key === 'Enter') { evento.preventDefault(); adicionarLancamento(); }
  });
  ligarAreaSoltar($('#editar-area-soltar'), $('#editar-arquivo'), $('#editar-soltar-texto'));

  $('#busca').addEventListener('input', (evento) => {
    estado.busca = evento.target.value;
    renderizarTabela(doPeriodo());
  });

  const mapaCalor = $('#mapa-calor');
  const aoEntrarNaCelula = (evento) => {
    const celula = evento.target.closest('[data-dia]');
    if (celula) mostrarDica(celula);
  };
  mapaCalor.addEventListener('mouseover', aoEntrarNaCelula);
  mapaCalor.addEventListener('focusin', aoEntrarNaCelula);
  mapaCalor.addEventListener('mouseleave', esconderDica);
  mapaCalor.addEventListener('focusout', esconderDica);

  const rosca = $('#rosca');
  $('#lista-categorias').addEventListener('mouseover', (evento) => {
    const item = evento.target.closest('[data-categoria]');
    if (!item) return;
    rosca.classList.add('rosca--focada');
    rosca.querySelectorAll('.rosca__fatia').forEach((f) =>
      f.classList.toggle('rosca__fatia--ativa', f.dataset.categoria === item.dataset.categoria));
  });
  $('#lista-categorias').addEventListener('mouseleave', () => rosca.classList.remove('rosca--focada'));

}

function revelarAoRolar() {
  const observador = new IntersectionObserver((entradas) => entradas.forEach((e) => {
    if (!e.isIntersecting) return;
    e.target.classList.add('revelar--visivel');
    observador.unobserve(e.target);
  }), { threshold: 0.12 });
  document.querySelectorAll('.revelar').forEach((el, i) => {
    el.style.transitionDelay = `${Math.min(i, 6) * 60}ms`;
    observador.observe(el);
  });
}

$('#topo-data').textContent = new Intl.DateTimeFormat('pt-BR', { weekday: 'long', day: 'numeric', month: 'long' }).format(dataDeReferencia);
async function iniciar() {
  ligarEventos();
  const salvos = await Api.carregar();
  if (salvos) {
    contas.push(...salvos.contas);
    transacoes = salvos.transacoes;
    if (salvos.metaMensal) metaMensal = salvos.metaMensal;
  }
  $('#nota-dados').textContent = Api.estaConectado()
    ? 'Seus dados ficam salvos neste navegador e continuam aqui quando você voltar.'
    : 'Este navegador bloqueou o armazenamento (aba anônima?): os dados somem ao fechar a página.';
  renderizarTudo();
  revelarAoRolar();
}

iniciar();
