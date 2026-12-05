// Worker descartável: nunca guarda XMLs em cache persistente.
const LIM = 32 * 1024 * 1024, MAX = 300;
let confirmar;
self.onmessage = async ({data}) => {
  if (data.tipo === 'ack') { confirmar?.(); return; }
  if (data.tipo !== 'inicio') return;
  const erros = []; let bytes = 0, count = 0;
  async function entregar(nome, buffer) {
    if (count >= MAX || bytes + buffer.byteLength > LIM) throw new Error('Limite de importação atingido (300 XMLs / 32 MB)');
    bytes += buffer.byteLength; count++;
    const ack = new Promise(resolve => { confirmar = resolve; });
    self.postMessage({tipo:'xml', nome, buffer, count}, [buffer]);
    await ack; confirmar = null;
  }
  async function extrair(entrada) {
    // Um único XML por vez; não descompactar o restante antecipadamente.
    return new Promise((resolve,reject) => {
      const partes = []; let tamanho = 0, falhou = false;
      const stream = entrada.internalStream('uint8array');
      stream.on('data', chunk => {
        if (falhou) return;
        tamanho += chunk.length;
        if (bytes + tamanho > LIM) { falhou = true; stream.pause(); partes.length = 0; reject(new Error('ZIP excede 32 MB descompactados')); }
        else partes.push(chunk);
      });
      stream.on('error', err => { partes.length = 0; reject(err); });
      stream.on('end', () => {
        if (falhou) return;
        const buffer = new Uint8Array(tamanho); let pos = 0;
        for (const parte of partes) { buffer.set(parte,pos); pos += parte.length; }
        partes.length = 0; resolve(buffer.buffer);
      });
      stream.resume();
    });
  }
  const arquivos = data.files;
  for (let i=0; i<arquivos.length; i++) {
    const f = arquivos[i]; arquivos[i] = null;
    try {
      if (f.size > LIM) throw new Error('Arquivo acima de 32 MB');
      if (/\.xml$/i.test(f.name)) {
        if (count >= MAX || bytes + f.size > LIM) throw new Error('Limite de importação atingido');
        await entregar(f.name, await f.arrayBuffer());
      } else if (/\.zip$/i.test(f.name)) {
        if (!self.JSZip) importScripts('./vendor/jszip.min.js');
        const zip = await JSZip.loadAsync(await f.arrayBuffer());
        const entradas = Object.values(zip.files).filter(e => !e.dir && /\.xml$/i.test(e.name) && !e.name.startsWith('__MACOSX/'));
        if (!entradas.length) throw new Error('ZIP sem XML');
        for (const e of entradas) {
          if (count >= MAX) throw new Error('Limite de 300 XMLs atingido');
          await entregar(e.name.split('/').pop(), await extrair(e));
        }
      }
    } catch(e) { erros.push(f.name + ': ' + e.message); }
  }
  self.postMessage({tipo:'fim', erros, count});
};
