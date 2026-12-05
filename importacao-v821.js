// Importação sequencial: apenas um XML bruto chega à página de cada vez.
(() => {
  let ocupado = false;
  const base = document.currentScript?.src || document.baseURI;
  const url = new URL('importacao-worker.js?v=821', base);
  window.importacaoOcupada = () => ocupado;
  window.processarXML = async function(files, consumir) {
    if (ocupado) throw new Error('Aguarde a importação atual terminar.');
    ocupado = true;
    let worker, timer;
    try {
      worker = new Worker(url);
      return await new Promise((resolve,reject) => {
        const erros = [];
        const prazo = () => { clearTimeout(timer); timer = setTimeout(() => reject(new Error('Importação excedeu o tempo de espera.')), 180000); };
        worker.onerror = () => reject(new Error('Falha no importador. Confira se os arquivos da V8.2.1 foram publicados.'));
        worker.onmessageerror = () => reject(new Error('Falha na transferência do XML.'));
        worker.onmessage = ({data}) => {
          prazo();
          if (data.tipo === 'xml') {
            try { consumir(new TextDecoder().decode(data.buffer), data.nome, data.count); }
            catch(e) { erros.push(data.nome + ': ' + e.message); }
            finally { data.buffer = null; worker.postMessage({tipo:'ack'}); }
          } else if (data.tipo === 'fim') resolve({erros: [...data.erros, ...erros], count:data.count});
        };
        prazo();
        worker.postMessage({tipo:'inicio', files});
        files = null;
      });
    } finally {
      clearTimeout(timer);
      if (worker) { worker.onmessage = worker.onerror = worker.onmessageerror = null; worker.terminate(); }
      ocupado = false;
    }
  };
})();
