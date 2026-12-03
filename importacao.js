// XML e ZIP: leitura local, sem enviar arquivos de origem ao servidor.
window.expandirXML = async function(files) {
  const resultado = [], erros = [];
  const LIM = 32 * 1024 * 1024, MAX = 300;
  let bytes = 0;
  for (const f of files) {
    try {
      if (f.size > LIM) throw new Error('Arquivo acima de 32 MB');
      if (/\.xml$/i.test(f.name)) {
        if (resultado.length >= MAX || bytes + f.size > LIM) throw new Error('Limite de importação atingido');
        resultado.push(f); bytes += f.size; continue;
      }
      if (!/\.zip$/i.test(f.name)) continue;
      if (!window.JSZip) throw new Error('Biblioteca ZIP indisponível. Recarregue a página.');
      const zip = await JSZip.loadAsync(f);
      const entradas = Object.values(zip.files).filter(e => !e.dir && /\.xml$/i.test(e.name) && !e.name.startsWith('__MACOSX/'));
      if (!entradas.length) throw new Error('ZIP sem XML');
      for (const e of entradas) {
        if (resultado.length >= MAX) throw new Error('Limite de 300 XMLs atingido');
        // O stream permite interromper antes de acumular conteúdo excessivo.
        const partes = await new Promise((resolve,reject) => {
          const chunks = []; let tamanho = 0, falhou = false;
          const stream = e.internalStream('uint8array');
          stream.on('data', chunk => { if (falhou) return; tamanho += chunk.length; if (bytes+tamanho > LIM) { falhou=true; stream.pause(); reject(new Error('ZIP excede 32 MB descompactados')); } else chunks.push(chunk); });
          stream.on('error', reject); stream.on('end', () => { if (!falhou) resolve(chunks); }); stream.resume();
        });
        const xml = new File(partes,e.name.split('/').pop(),{type:'application/xml'});
        resultado.push(xml); bytes += xml.size;
      }
    } catch(e) { erros.push(f.name+': '+e.message); }
  }
  return {files:resultado, erros};
};
