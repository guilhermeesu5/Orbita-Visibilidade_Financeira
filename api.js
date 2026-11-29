/* Guarda contas, lançamentos e meta no próprio navegador (localStorage).
   Os dados continuam lá ao fechar e abrir a página, neste navegador e neste endereço. */

const Api = (() => {
  const CHAVE = 'orbita:dados';
  let disponivel = false;

  const paraTextoDeData = (data) =>
    [data.getFullYear(), data.getMonth() + 1, data.getDate()].map((n) => String(n).padStart(2, '0')).join('-');

  const deTextoDeData = (texto) => {
    const [ano, mes, dia] = texto.split('-').map(Number);
    return new Date(ano, mes - 1, dia);
  };

  const vazio = () => ({ contas: [], transacoes: [], metaMensal: null });

  function ler() {
    try {
      return { ...vazio(), ...JSON.parse(localStorage.getItem(CHAVE)) };
    } catch {
      return vazio();
    }
  }

  function gravar(alterar) {
    if (!disponivel) return;
    const dados = ler();
    alterar(dados);
    try {
      localStorage.setItem(CHAVE, JSON.stringify(dados));
    } catch {
      throw new Error('o navegador ficou sem espaço para guardar os dados');
    }
  }

  /* Promessas para manter a mesma forma de uso de um back-end, caso ele volte um dia. */
  async function carregar() {
    try {
      localStorage.setItem(`${CHAVE}:teste`, '1');
      localStorage.removeItem(`${CHAVE}:teste`);
      disponivel = true;
    } catch {
      return null; // navegação privada ou armazenamento bloqueado
    }
    const dados = ler();
    return { ...dados, transacoes: dados.transacoes.map((t) => ({ ...t, data: deTextoDeData(t.data) })) };
  }

  const salvarConta = async ({ id, nome, tipo, cor, ativa }) => gravar((dados) => {
    const conta = { id, nome, tipo, cor, ativa };
    const indice = dados.contas.findIndex((c) => c.id === id);
    if (indice >= 0) dados.contas[indice] = conta;
    else dados.contas.push(conta);
  });

  const salvarTransacoes = async (contaId, lista) => gravar((dados) => {
    dados.transacoes.push(...lista.map(({ data, descricao, valor, categoria }) =>
      ({ conta: contaId, data: paraTextoDeData(data), descricao, valor, categoria })));
  });

  const salvarMeta = async (valor) => gravar((dados) => { dados.metaMensal = valor; });

  const apagarTudo = async () => { localStorage.removeItem(CHAVE); };

  return { carregar, salvarConta, salvarTransacoes, salvarMeta, apagarTudo, estaConectado: () => disponivel };
})();
