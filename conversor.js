/* Conversor: lê o documento do banco, deixa o usuário conferir as colunas e baixa o CSV no padrão do Órbita. */

let extracaoDoConversor = null;
let nomeDoArquivoConvertido = '';

const CAMPOS_DO_CONVERSOR = [['data', 'Data'], ['descricao', 'Descrição'], ['valor', 'Valor']];

function abrirConversor() {
  extracaoDoConversor = null;
  $('#form-converter').reset();
  $('#conversor-texto').textContent = 'Arraste o documento do banco aqui';
  $('#conversor-resultado').hidden = true;
  $('#conversor-baixar').disabled = true;
  $('#modal-converter').showModal();
}

async function carregarNoConversor(arquivo) {
  if (!arquivo) return;
  try {
    extracaoDoConversor = await LeitorDeExtrato.extrair(arquivo);
    nomeDoArquivoConvertido = arquivo.name.replace(/\.[^.]+$/, '');
    renderizarColunasDoConversor();
    const lancamentos = LeitorDeExtrato.montar(extracaoDoConversor, { hoje: new Date() });
    $('#conversor-inverter').checked = LeitorDeExtrato.precisaInverterSinal(lancamentos);
    atualizarConversor();
  } catch (erro) {
    mostrarAviso(`Não foi possível ler o arquivo: ${erro.message}`);
  }
}

function renderizarColunasDoConversor() {
  const area = $('#conversor-colunas');
  if (extracaoDoConversor.tipo !== 'tabela') {
    area.innerHTML = '<p class="cartao__nota">PDF: as linhas no formato <strong>dd/mm · descrição · valor</strong> são reconhecidas automaticamente.</p>';
    return;
  }

  const { cabecalho, linhas } = extracaoDoConversor;
  const nomes = cabecalho || (linhas[0] || []).map((_, i) => `Coluna ${i + 1}`);
  const detectadas = extracaoDoConversor.colunas || {};
  area.innerHTML = CAMPOS_DO_CONVERSOR.map(([campo, rotulo]) => `
    <label class="grupo__campo">
      <span class="grupo__rotulo">${rotulo}</span>
      <select class="campo" data-coluna="${campo}">
        <option value="-1">Detectar automaticamente</option>
        ${nomes.map((nome, i) => `<option value="${i}" ${detectadas[campo] === i ? 'selected' : ''}>${nome}</option>`).join('')}
      </select>
    </label>`).join('');
}

function colunasEscolhidas() {
  if (extracaoDoConversor.tipo !== 'tabela') return undefined;
  return Object.fromEntries([...document.querySelectorAll('[data-coluna]')]
    .map((seletor) => [seletor.dataset.coluna, Number(seletor.value)]));
}

function lancamentosDoConversor() {
  const lancamentos = LeitorDeExtrato.montar(extracaoDoConversor, { hoje: new Date(), colunas: colunasEscolhidas() });
  return LeitorDeExtrato.ajustar(lancamentos, { inverter: $('#conversor-inverter').checked });
}

function atualizarConversor() {
  const lancamentos = lancamentosDoConversor();
  const gastos = lancamentos.filter((l) => l.valor < 0).length;

  $('#conversor-resultado').hidden = false;
  $('#conversor-baixar').disabled = !lancamentos.length;
  $('#conversor-resumo').innerHTML = lancamentos.length
    ? `<strong>${lancamentos.length} lançamentos</strong> reconhecidos · ${gastos} gastos · ${lancamentos.length - gastos} créditos`
    : 'Nenhum lançamento reconhecido. Escolha as colunas de data, descrição e valor acima.';

  $('#conversor-previa').innerHTML = lancamentos.slice(0, 8).map((l) => `
    <tr>
      <td>${dataCurta.format(l.data)}</td>
      <td>${l.descricao}</td>
      <td class="tabela__valor ${l.valor > 0 ? 'tabela__valor--entrada' : ''}">${moedaExata.format(l.valor)}</td>
    </tr>`).join('');
}

function baixarCsvConvertido() {
  const arquivo = new Blob([`﻿${LeitorDeExtrato.paraCsv(lancamentosDoConversor())}`], { type: 'text/csv;charset=utf-8' });
  const link = Object.assign(document.createElement('a'), {
    href: URL.createObjectURL(arquivo),
    download: `${nomeDoArquivoConvertido}-padrao-orbita.csv`,
  });
  link.click();
  URL.revokeObjectURL(link.href);
  mostrarAviso('CSV no padrão do Órbita baixado');
}

function ligarConversor() {
  const entrada = $('#conversor-arquivo');
  ligarAreaSoltar($('#conversor-area'), entrada, $('#conversor-texto'));
  entrada.addEventListener('change', () => carregarNoConversor(entrada.files[0]));

  $('#abrir-conversor').addEventListener('click', abrirConversor);
  $('#conversor-baixar').addEventListener('click', baixarCsvConvertido);
  $('#form-converter').addEventListener('change', (evento) => {
    if (evento.target !== entrada && extracaoDoConversor) atualizarConversor();
  });
}

ligarConversor();
