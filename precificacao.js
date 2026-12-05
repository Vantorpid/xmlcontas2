// Tabela de precificação: tudo fica só na memória da página (nada é salvo).
(() => {
  const $ = id => document.getElementById(id);
  const num = v => { const raw = String(v).trim(); const n = parseFloat(raw.includes(',') ? raw.replace(/\./g, '').replace(',', '.') : raw); return isFinite(n) ? n : 0; };
  const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
  const brl = v => v.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
  const f2 = v => v.toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  const tx = (e, t) => { const n = e && e.getElementsByTagNameNS('*', t)[0]; return n ? n.textContent.trim() : ''; };
  const tags = (e, t) => [...e.getElementsByTagNameNS('*', t)];
  let nota = null, cte = null, rows = [], chaveEnvio = "", enviando = false, importando = false;

  const sec = document.createElement('section');
  sec.id = 'v-precificacao'; sec.hidden = true;
  sec.innerHTML = `
    <h1>Tabela de precificação</h1>
    <p class="mut">Solte o XML ou ZIP da nota de compra e, se tiver, o da transportadora (CT-e). Nada fica salvo: ao recarregar a página, tudo some.</p>
    <div id="pz" class="glass zona" tabindex="0" role="button">Solte os XMLs ou ZIPs aqui ou clique para escolher<br><small id="ps"></small></div>
    <input id="pa" type="file" accept=".xml,.zip" multiple hidden>
    <div id="pw" class="mut" role="status"></div>
    <div id="p-alerta-fiscal" class="p-alerta-fiscal" role="status" hidden></div>
    <div class="ctl glass">
      <label>Lucro desejado sobre venda (%)<input id="pg" class="campo" inputmode="decimal" placeholder="0"></label>
      <label>Frete da transportadora (R$)<input id="pf" class="campo" inputmode="decimal" placeholder="0,00"></label>
      <label>Multiplicador da nota (ex.: 2,5)<input id="pn" class="campo" inputmode="decimal" placeholder="1"></label>
      <label>Markup geral (%)<input id="pm" class="campo" inputmode="decimal" placeholder="0"></label>
      <label class="chkl"><input id="pv" type="checkbox"> Mostrar composição</label>
      <label class="chkl"><input id="p99" type="checkbox"> Arredondar para final ,99</label>
      <div class="p-acoes">
        <button id="p-enviar" class="pri" type="button">➤ Enviar precificação</button>
        <div class="p-secundarias"><button id="px" type="button">↓ Baixar Excel</button><button id="p-imprimir" type="button">Imprimir</button><button id="pe" type="button">CSV</button></div>
        <button id="pl" type="button">Nova precificação</button>
        <div id="p-envio-status" role="status" aria-live="polite"></div>
      </div>
    </div>
    <details class="p-ajuda"><summary>Como funcionam os cálculos</summary><p class="mut">Markup automático = margem ÷ (100 − margem) × 100. O frete integra o custo antes do markup. Lucro desejado é a sua meta; markup manual altera o preço sem mudar essa meta. A margem real mostra o resultado. Apague o markup individual para voltar ao automático. Edite o preço final para fixá-lo; apague o campo para voltar ao cálculo. O arredondamento automático sobe para o próximo final ,99 e respeita preços manuais.</p></details>
    <div id="p-resumo" class="p-resumo" hidden></div>
    <div class="wrap glass p-tabela"><table id="tp"><thead></thead><tbody></tbody><tfoot></tfoot></table><p id="p-vazio" class="p-vazio">Importe uma nota XML ou ZIP para começar a precificação.</p></div>`;
  document.querySelector('main').append(sec);

  // Ausência de destaque não prova ausência de tributo no custo. Apenas sinaliza revisão.
  function revisarTributos(d) {
    const imposto = tags(d, 'imposto')[0];
    const grupos = ['ICMS', 'PIS', 'COFINS'];
    if (!imposto) return 'Grupo de impostos ausente no XML';
    const ausentes = grupos.filter(t => !tags(imposto, t).length);
    const destacados = ['vICMS', 'vPIS', 'vCOFINS'].some(t => tags(imposto,t).some(e => Number(e.textContent) > 0));
    const motivos = [];
    if (ausentes.length) motivos.push('Sem grupo: ' + ausentes.join(', '));
    if (!destacados) motivos.push('ICMS próprio, PIS e COFINS sem valor positivo destacado');
    return motivos.join('; ');
  }
  function lerNota(doc) {
    const inf = doc.getElementsByTagNameNS('*', 'infNFe')[0];
    const itens = tags(doc, 'det').map(d => {
      const g = t => parseFloat(tx(d, t)) || 0;
      return { ean: [tx(d,'cEAN'),tx(d,'cEANTrib')].find(v => /^\d{8,14}$/.test(v)) || '', c: tx(d, 'cProd'), nome: tx(d, 'xProd'), ncm: tx(d, 'NCM'), un: tx(d, 'uCom'), qtd: g('qCom'),
        alertaFiscal: revisarTributos(d), prod: g('vProd'), ipi: g('vIPI'), st: g('vICMSST') + g('vFCPST'), frete: g('vFrete'), seg: g('vSeg'),
        outro: g('vOutro'), desc: g('vDesc'), emb: g('vICMS') + g('vPIS') + g('vCOFINS') };
    });
    // Se frete, seguro, outras despesas ou desconto vierem só no total da nota, rateia pelos itens.
    const tot = k => parseFloat(tx(doc.getElementsByTagNameNS('*', 'ICMSTot')[0], 'v' + k)) || 0;
    const sp = itens.reduce((s, i) => s + i.prod, 0) || 1;
    for (const [campo, k] of [['frete', 'Frete'], ['seg', 'Seg'], ['outro', 'Outro'], ['desc', 'Desc']]) {
      if (!tx(doc.getElementsByTagNameNS('*', 'ICMSTot')[0], 'v' + k)) continue;
      const resto = tot(k) - itens.reduce((s, i) => s + i[campo], 0);
      if (Math.abs(resto) > 0.005) itens.forEach(i => { i[campo] += resto * i.prod / sp; });
    }
    return { chave: (inf.getAttribute('Id') || '').replace('NFe', ''), numero: tx(doc, 'nNF'),
      emitente: tx(doc.getElementsByTagNameNS('*', 'emit')[0], 'xNome'), total: parseFloat(tx(doc, 'vNF')) || 0, itens };
  }

  function lerCte(doc) {
    return { numero: tx(doc, 'nCT'), transp: tx(doc.getElementsByTagNameNS('*', 'emit')[0], 'xNome'),
      valor: parseFloat(tx(doc, 'vTPrest')) || 0, chaves: tags(doc, 'infNFe').map(e => tx(e, 'chave')) };
  }

  async function receber(files) {
    if (enviando || importando || (typeof window.importacaoOcupada === 'function' && window.importacaoOcupada())) return;
    importando = true;
    $('p-envio-status').textContent='';
    $('pw').textContent='Processando arquivos…';
    const av = [], notasLidas = [], ctesLidos = [];
    pintar();
    try {
      if (typeof window.processarXML !== 'function') throw new Error('Importador não carregado. Atualize a página (Ctrl+F5) e confira importacao-v821.js no GitHub.');
      const tarefa = window.processarXML([...files], (texto, nome, count) => {
        $('pw').textContent=`Processando XML ${count}…`;
        const doc = new DOMParser().parseFromString(texto, 'application/xml');
        if (doc.getElementsByTagName('parsererror').length) throw new Error('XML inválido');
        if (doc.getElementsByTagNameNS('*', 'infCte')[0]) { ctesLidos.push(lerCte(doc)); }
        else if (doc.getElementsByTagNameNS('*', 'infNFe')[0]) {
          const lida = lerNota(doc); notasLidas.push(lida);
          const s = lida.itens.reduce((a, i) => a + i.prod + i.ipi + i.st + i.frete + i.seg + i.outro - i.desc, 0);
          if (Math.abs(s - lida.total) > 0.05) av.push(`Aviso: os itens somam ${brl(s)} e o total da nota é ${brl(lida.total)}. Confira.`);
        } else throw new Error('não é NF-e nem CT-e');
      });
      files = null;
      const resultado = await tarefa;
      av.push(...resultado.erros);
      if (!resultado.count && !av.length) av.push('Nenhum XML encontrado.');
    } catch(e) { $('pw').textContent=e.message; return; }
    finally { importando = false; pintar(); }
    const unicas = [...new Map(notasLidas.map(n=>[n.chave || n.numero+'|'+n.emitente,n])).values()];
    if (unicas.length) {
      let escolhida = unicas[0];
      if (unicas.length > 1) {
        const escolha = prompt('Escolha a nota para precificar (digite o número da opção):\n'+unicas.map((n,i)=>`${i+1}. NF ${n.numero} — ${n.emitente}`).join('\n'));
        if (escolha === null || !/^\d+$/.test(escolha.trim()) || !unicas[Number(escolha)-1]) { $('pw').textContent='Importação cancelada: escolha uma nota válida.'; return; }
        escolhida = unicas[Number(escolha)-1];
      }
      nota = escolhida; cte = null; $('pf').value=''; montar();
    }
    if (ctesLidos.length) {
      const compativeis = ctesLidos.filter(c=>nota && c.chaves.includes(nota.chave));
      const escolhido = compativeis.length === 1 ? compativeis[0] : ctesLidos.length === 1 && (!nota || !ctesLidos[0].chaves.length) ? ctesLidos[0] : null;
      if (escolhido) { cte=escolhido; $('pf').value=f2(cte.valor); }
      else av.push('CT-e não aplicado automaticamente: confira o frete da nota selecionada.');
    }
    if (cte && nota && cte.chaves.length && !cte.chaves.includes(nota.chave)) av.push('Atenção: este CT-e não cita a nota carregada.');
    $('pw').textContent = av.join(' | '); pintar();
  }

  const markupDe = g => 100 * g / (100 - g);
  function montar() {
    const H = [['Código / NCM','p-cod'], ['Descrição','p-desc'], ['Qtd.','p-qtd'], ['Custo unit.','p-custo'],
      ['Lucro desejado %','p-margem'], ['Markup %','p-markup'], ['Preço final unit.','p-preco'], ['Custo total','p-total'], ['Lucro total','p-lucro'], ['Margem real %','p-real']];
    $('tp').tHead.innerHTML = '<tr>' + H.map(([h,c]) => `<th scope="col" class="${c}">${h}</th>`).join('') + '</tr>';
    const tb = $('tp').tBodies[0]; tb.replaceChildren(); rows = [];
    nota.itens.forEach(i => {
      const tr = document.createElement('tr'), td = H.map(([h,c]) => {
        const x = document.createElement('td'); x.className = c; x.dataset.label = h; tr.append(x); return x;
      });
      td[0].textContent = i.c; const ncm = document.createElement('small'); ncm.textContent = i.ncm; td[0].append(ncm);
      td[1].textContent = i.nome;
      if (i.alertaFiscal) {
        const flag = document.createElement('small'); flag.className = 'p-flag-fiscal';
        flag.textContent = '⚑ Conferir tributos'; flag.title = i.alertaFiscal;
        td[1].append(flag);
      }
      const campos = ['Lucro desejado', 'Markup'].map((nome, j) => {
        const inp = document.createElement('input'); inp.className = 'campo pct'; inp.inputMode = 'decimal';
        inp.setAttribute('aria-label', `${nome} percentual de ${i.nome}`); td[4+j].append(inp); return inp;
      });
      const detalhe = document.createElement('tr'); detalhe.className = 'comp p-detalhe';
      const dc = document.createElement('td'); dc.colSpan = H.length; detalhe.append(dc);
      const grade = document.createElement('div'); grade.className = 'p-composicao'; dc.append(grade);
      const valores = ['Produto', 'IPI', 'ICMS-ST + FCP-ST', 'Frete', 'Seguro', 'Outras despesas', 'Desconto', 'ICMS + PIS + COFINS (inclusos)'].map(nome => {
        const box = document.createElement('div'), label = document.createElement('small'), val = document.createElement('strong');
        label.textContent = nome; box.append(label,val); grade.append(box); return val;
      });
      const preco = document.createElement('input'); preco.className = 'campo p-editar-preco'; preco.inputMode = 'decimal';
      preco.setAttribute('aria-label', `Preço final unitário de ${i.nome}`); td[6].append(preco);
      const r = {td, campos, valores, preco, meta: null, markup: null, manualPreco: null};
      preco.oninput = () => { r.manualPreco = preco.value.trim() === '' ? null : Math.max(0,num(preco.value)); pintar(); };
      preco.onblur = () => { if(r.manualPreco !== null) preco.value = f2(r.pu); };

      campos.forEach((inp,j) => inp.oninput = () => {
        const v = inp.value.trim();
        if (j === 0) r.meta = v === '' ? null : clamp(num(v),0,99.99);
        else { r.markup = v === '' ? null : num(v); r.manualPreco = null; preco.value = ''; }
        pintar();
      });
      rows.push(r); tb.append(tr, detalhe);
    });
  }

  function pintar() {
    $('ps').textContent = [nota && `Nota ${nota.numero}: ${nota.emitente}`, cte && `CT-e ${cte.numero}: ${cte.transp}`].filter(Boolean).join('   |   ') || 'Aguardando XML';
    const G = clamp(num($('pg').value),0,99.99), auto = markupDe(G);
    const M = $('pm').value.trim() === '' ? auto : Math.max(0,num($('pm').value));
    $('pm').placeholder = f2(auto); $('pm').classList.toggle('sobre',$('pm').value.trim() !== '');
    $('p-vazio').hidden = !!nota; $('p-resumo').hidden = !nota;
    const alerta = $('p-alerta-fiscal');
    const pendentes = nota ? nota.itens.filter(i => i.alertaFiscal) : [];
    alerta.hidden = !pendentes.length;
    alerta.replaceChildren();
    if (pendentes.length) {
      const titulo = document.createElement('strong');
      titulo.textContent = `⚑ Atenção fiscal — ${pendentes.length} de ${nota.itens.length} itens para conferir`;
      const texto = document.createElement('p');
      texto.textContent = 'Há grupos tributários ausentes ou ICMS próprio, PIS e COFINS sem destaque positivo. Isso pode ser normal (isenção, Simples Nacional, substituição tributária etc.). O XML foi carregado normalmente. Confira o custo com o fornecedor ou contador; nenhum imposto foi acrescentado por estimativa.';
      const detalhes = document.createElement('details'), resumo = document.createElement('summary');
      resumo.textContent = 'Ver itens e motivos'; detalhes.append(resumo);
      const lista = document.createElement('ul');
      pendentes.forEach(i => { const li = document.createElement('li'); li.textContent = `${i.c} — ${i.nome}: ${i.alertaFiscal}`; lista.append(li); });
      detalhes.append(lista); alerta.append(titulo, texto, detalhes);
    }
    ['p-enviar','px','pe','p-imprimir'].forEach(id => $(id).disabled = !nota || enviando || importando);
    $('pl').disabled = enviando || importando;
    if (!nota) return;
    const N = clamp(num($('pn').value) || 1,1,100), F = Math.max(0,num($('pf').value));
    const soma = nota.itens.reduce((s,i)=>s+i.prod*N,0) || 1;
    let tc=0,tv=0;
    nota.itens.forEach((i,k)=>{
      const r=rows[k], t=r.td, q=i.qtd, prod=i.prod*N;
      const ext=(i.ipi+i.st+i.seg+i.outro-i.desc)*N, fr=i.frete*N+F*prod/soma;
      const custo=prod+ext+fr, cu=q?custo/q:0;
      const desejada=r.meta ?? G;
      const base=r.markup ?? (r.meta !== null ? markupDe(desejada) : M);
      let cents=Math.max(0,Math.round(cu*(1+base/100)*100));
      if ($('p99').checked && cents>0) cents=Math.ceil((cents-99)/100)*100+99;
      const pu=r.manualPreco === null ? cents/100 : Math.round(r.manualPreco*100)/100;
      const p=cu>0?100*(pu/cu-1):0;
      r.preco.placeholder=f2(pu); r.preco.classList.toggle('sobre',r.manualPreco!==null);
      if(r.manualPreco===null) r.preco.value='';
      const margem=pu>0?100*(pu-cu)/pu:0;
      t[2].textContent=`${q.toLocaleString('pt-BR')} ${i.un}`; t[3].textContent=brl(cu);
      t[7].textContent=brl(custo); t[8].textContent=brl(pu*q-custo); t[9].textContent=f2(margem)+'%';
      r.campos.forEach((inp,j)=>{
        const v=j===0?desejada:p; const manual=j===0?r.meta:r.markup;
        inp.placeholder=f2(v); inp.classList.toggle('sobre',manual !== null);
        if(j===1 && document.activeElement!==inp) inp.value = r.manualPreco!==null || manual!==null ? f2(p) : '';
        else if(manual === null && document.activeElement!==inp) inp.value='';
      });
      [prod,i.ipi*N,i.st*N,fr,i.seg*N,i.outro*N,-i.desc*N,i.emb*N].forEach((v,j)=>r.valores[j].textContent=q?brl(v/q):'—');
      Object.assign(r,{q,cu,p,pu,custo,margem,desejada}); tc+=custo; tv+=pu*q;
    });
    $('p-resumo').innerHTML = [['Custo total',brl(tc)],['Venda total',brl(tv)],['Lucro bruto',brl(tv-tc)],['Margem real',f2(tv>0?100*(tv-tc)/tv:0)+'%']].map(([l,v])=>`<div class="glass"><small>${l}</small><strong>${v}</strong></div>`).join('');
  }

  // CSV para Excel (separador ;, vírgula decimal, acentos ok). Texto que começa com = + - @ é neutralizado.
  function exportar() {
    if (!nota) return;
    const s = v => `"${String(v).replace(/^[=+\-@\t\r]/, "'$&").replace(/"/g, '""')}"`;
    const t = v => /^\d+$/.test(v) ? `="${v}"` : s(v);
    const d = v => v.toFixed(2).replace('.', ',');
    const L = [['Código', 'Código de barras', 'Descrição', 'Custo unit.', 'Qtd', 'Un', 'Preço final unit.', 'Margem %'].map(s).join(';')];
    nota.itens.forEach((i, k) => {
      const r = rows[k];
      L.push([t(i.c), t(i.ean), s(i.nome), d(r.cu), String(r.q).replace('.', ','), s(i.un), d(r.pu), d(r.margem)].join(';'));
    });
    const tc=rows.reduce((a,r)=>a+r.custo,0), tv=rows.reduce((a,r)=>a+r.pu*r.q,0);
    L.push('', ...[['Custo total',tc],['Venda total',tv],['Lucro bruto',tv-tc],['Margem real (%)',tv>0?100*(tv-tc)/tv:0]].map(([label,value])=>['','','','','',s(label),d(value),''].join(';')));
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob(['\ufeff' + L.join('\r\n')], { type: 'text/csv;charset=utf-8' }));
    a.download = `precificacao-nota-${nota.numero}.csv`; a.click(); URL.revokeObjectURL(a.href);
  }

  function gerarExcel() {
    if (!nota) return null;
    const esc = v => String(v).replace(/[\x00-\x08\x0B\x0C\x0E-\x1F]/g,'').replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;');
    const cell = (v,style='Texto',type='String',extra='') => `<Cell ss:StyleID="${style}" ${extra}><Data ss:Type="${type}">${esc(v)}</Data></Cell>`;
    const row = (cells, height) => `<Row${height ? ` ss:AutoFitHeight="0" ss:Height="${height}"` : ''}>${cells.join('')}</Row>`;
    // Reserva altura para descrições longas, inclusive palavras sem espaços.
    const altura = nome => {
      const linhas = String(nome).split(/\r?\n/).reduce((sum, linha) => {
        let n = 1, usados = 0;
        for (const palavra of linha.split(/\s+/)) {
          const tamanho = [...palavra].length;
          if (usados && usados + 1 + tamanho > 33) { n++; usados = 0; }
          if (usados) usados++;
          usados += tamanho;
          while (usados > 33) { n++; usados -= 33; }
        }
        return sum + n;
      }, 0);
      return Math.min(400, Math.max(19, linhas * 13 + 5));
    };
    const tc=rows.reduce((a,r)=>a+r.custo,0), tv=rows.reduce((a,r)=>a+r.pu*r.q,0);
    const total=tv-tc, margem=tv>0?total/tv:0;
    const xml=`<?xml version="1.0" encoding="UTF-8"?><?mso-application progid="Excel.Sheet"?>
<Workbook xmlns="urn:schemas-microsoft-com:office:spreadsheet" xmlns:ss="urn:schemas-microsoft-com:office:spreadsheet" xmlns:x="urn:schemas-microsoft-com:office:excel">
<Styles>
<Style ss:ID="Default" ss:Name="Normal"><Font ss:FontName="Calibri" ss:Size="10"/><Alignment ss:Vertical="Center"/></Style>
<Style ss:ID="Titulo"><Font ss:Bold="1" ss:Size="14" ss:Color="#24201E"/><Borders><Border ss:Position="Bottom" ss:LineStyle="Continuous" ss:Weight="1" ss:Color="#B0B0B0"/></Borders></Style>
<Style ss:ID="Cab"><Alignment ss:Vertical="Center" ss:WrapText="1"/><Font ss:Bold="1" ss:Color="#23150B"/><Interior ss:Color="#F2F2F2" ss:Pattern="Solid"/><Borders><Border ss:Position="Bottom" ss:LineStyle="Continuous" ss:Weight="1" ss:Color="#B0B0B0"/></Borders></Style>
<Style ss:ID="Texto"><Alignment ss:Vertical="Center" ss:WrapText="1"/></Style>
<Style ss:ID="Preco"><Font ss:Bold="1"/><NumberFormat ss:Format="&quot;R$&quot; #,##0.00"/></Style>
<Style ss:ID="Percentual"><NumberFormat ss:Format="0.00%"/></Style>
<Style ss:ID="Total"><Font ss:Bold="1" ss:Color="#24201E"/><Borders><Border ss:Position="Bottom" ss:LineStyle="Continuous" ss:Weight="1" ss:Color="#B0B0B0"/></Borders><NumberFormat ss:Format="&quot;R$&quot; #,##0.00"/></Style>
</Styles><Worksheet ss:Name="Preços"><Table>
${[60,94,265,76,40,30,94,70].map(w=>`<Column ss:Width="${w}"/>`).join('')}
${row([cell('PRECIFICAÇÃO — NF '+nota.numero,'Titulo','String','ss:MergeAcross="7"')],24)}
${row([cell(nota.emitente,'Texto','String','ss:MergeAcross="7"')],altura(nota.emitente))}
${row([cell('Chave de acesso NF-e: '+(nota.chave || 'Não informada'),'Texto','String','ss:MergeAcross="7"')],19)}<Row/>
${row(['Código','Código de barras','Descrição','Custo unit.','Qtd','Un','Preço final unit.','Margem %'].map(v=>cell(v,'Cab')),24)}
${nota.itens.map((i,k)=>row([cell(i.c),cell(i.ean || '—'),cell(i.nome),cell(rows[k].cu,'Preco','Number'),cell(rows[k].q,'Texto','Number'),cell(i.un),cell(rows[k].pu,'Preco','Number'),cell(rows[k].margem/100,'Percentual','Number')],altura(i.nome))).join('')}
<Row/>${row(['CUSTO TOTAL','VENDA TOTAL','LUCRO BRUTO','MARGEM REAL'].map(v=>cell(v,'Cab','String','ss:MergeAcross="1"')),23)}
${row([tc,tv,total,margem].map((v,k)=>cell(k===3?v:Math.round(v*100)/100,k===3?'Percentual':'Total','Number','ss:MergeAcross="1"')),23)}
</Table>
<x:WorksheetOptions>
  <x:PageSetup>
    <x:Layout x:Orientation="Landscape"/>
    <x:Header x:Margin="0.1"/>
    <x:Footer x:Margin="0.1"/>
    <x:PageMargins x:Bottom="0.25" x:Left="0.25" x:Right="0.25" x:Top="0.25"/>
  </x:PageSetup>
  <x:FitToPage/>
  <x:Print>
    <x:PaperSizeIndex>9</x:PaperSizeIndex>
    <x:FitWidth>1</x:FitWidth>
    <x:FitHeight>1</x:FitHeight>
  </x:Print>
</x:WorksheetOptions>
</Worksheet></Workbook>`;
    return new File([xml],`precificacao-nota-${nota.numero.replace(/[^0-9]/g,'') || 'sem-numero'}.xml`,{type:'application/vnd.ms-excel'});
  }
  function exportarExcel() {
    const arquivo = gerarExcel(); if (!arquivo) return;
    const a = document.createElement('a'); a.href = URL.createObjectURL(arquivo);
    a.download = arquivo.name; a.click(); setTimeout(()=>URL.revokeObjectURL(a.href),1000);
  }
  // Code 128 C: pares numéricos, checksum módulo 103 e barras vetoriais.
  const code128 = ["212222","222122","222221","121223","121322","131222","122213","122312","132212","221213","221312","231212","112232","122132","122231","113222","123122","123221","223211","221132","221231","213212","223112","312131","311222","321122","321221","312212","322112","322211","212123","212321","232121","111323","131123","131321","112313","132113","132311","211313","231113","231311","112133","112331","132131","113123","113321","133121","313121","211331","231131","213113","213311","213131","311123","311321","331121","312113","312311","332111","314111","221411","431111","111224","111422","121124","121421","141122","141221","112214","112412","122114","122411","142112","142211","241211","221114","413111","241112","134111","111242","121142","121241","114212","124112","124211","411212","421112","421211","212141","214121","412121","111143","111341","131141","114113","114311","411113","411311","113141","114131","311141","411131","211412","211214","211232","2331112"];
  function barrasNFe(doc, chave, y) {
    if (!/^\d{44}$/.test(chave)) return false;
    const dados = chave.match(/../g).map(Number);
    const checksum = (105 + dados.reduce((s,v,i)=>s+v*(i+1),0)) % 103;
    const simbolos = [105,...dados,checksum,106];
    const modulo = 0.45, altura = 12;
    // 277 módulos mais zonas de silêncio de 10 módulos em cada lado.
    const largura = simbolos.reduce((s,v)=>s+[...code128[v]].reduce((a,w)=>a+Number(w),0),0)*modulo;
    let x = (297-largura)/2;
    doc.setFillColor(255); doc.rect(x-10*modulo,y,largura+20*modulo,altura,'F');
    doc.setFillColor(0);
    for (const v of simbolos) [...code128[v]].forEach((w,j)=>{
      const l=Number(w)*modulo;
      if(j%2===0) doc.rect(x,y,l,altura,'F');
      x+=l;
    });
    return true;
  }
  // PDF A4 paisagem, com código de barras escaneável da chave NF-e.
  function gerarPDF() {
    if (!nota) return null;
    if (!window.jspdf?.jsPDF) throw new Error('Biblioteca PDF indisponível. Recarregue a página.');
    const {jsPDF}=window.jspdf;
    const tc=rows.reduce((a,r)=>a+r.custo,0), tv=rows.reduce((a,r)=>a+r.pu*r.q,0);
    const total=tv-tc, margem=tv>0?100*total/tv:0;
    const temChave=/^\d{44}$/.test(nota.chave);
    const dados=nota.itens.map((i,k)=>{const r=rows[k];return [i.c,i.ean||'—',i.nome,brl(r.cu),String(r.q).replace('.',','),i.un,brl(r.pu),f2(r.margem)+'%'];});
    let doc;
    for (const tamanho of [10,9,8,7]) {
      doc=new jsPDF({orientation:'landscape',unit:'mm',format:'a4',compress:true});
      if(typeof doc.autoTable!=='function') throw new Error('Biblioteca de tabela PDF indisponível.');
      doc.setFont('helvetica','normal');doc.setFontSize(9);
      const fornecedor=doc.splitTextToSize('Fornecedor: '+nota.emitente,281);
      const chaveY=23+fornecedor.length*4;
      const inicio=chaveY+(temChave?18:5);
      doc.autoTable({startY:inicio,margin:{top:inicio,left:8,right:8,bottom:25},head:[['Código','EAN','Descrição','Custo unit.','Qtd.','Un.','Preço final unit.','Margem %']],body:dados,theme:'plain',showHead:'everyPage',rowPageBreak:'avoid',styles:{font:'helvetica',fontSize:tamanho,cellPadding:tamanho<=8?0.8:1.1,overflow:'linebreak',textColor:25,lineColor:215,lineWidth:0.1},headStyles:{fillColor:245,textColor:20,fontStyle:'bold'},columnStyles:{0:{cellWidth:20},1:{cellWidth:32},2:{cellWidth:101},3:{cellWidth:31,halign:'right'},4:{cellWidth:17,halign:'right'},5:{cellWidth:13},6:{cellWidth:42,halign:'right',fontStyle:'bold'},7:{cellWidth:25,halign:'right'}},didDrawPage:()=>{
        doc.setTextColor(25);doc.setFont('helvetica','bold');doc.setFontSize(15);doc.text('LOJÃO FÊNIX | PRECIFICAÇÃO',8,12);doc.text('NF-e '+nota.numero,289,12,{align:'right'});
        doc.setDrawColor(130);doc.line(8,15,289,15);doc.setFont('helvetica','normal');doc.setFontSize(9);doc.text(fornecedor,8,20);doc.text('Chave de acesso NF-e: '+(nota.chave||'Não informada'),8,chaveY);
        if(temChave) barrasNFe(doc,nota.chave,chaveY+2);
      }});
      if(doc.getNumberOfPages()===1 || tamanho===7) break;
    }
    const paginas=doc.getNumberOfPages();
    for(let i=1;i<=paginas;i++){doc.setPage(i);doc.setFont('helvetica','normal');doc.setFontSize(8);doc.setTextColor(90);doc.text('Lojão Fênix | Controle interno',8,204);doc.text(i+'/'+paginas,289,204,{align:'right'});}
    doc.setPage(paginas);doc.setDrawColor(130);doc.line(8,188,289,188);
    const resumo=[['CUSTO TOTAL',brl(tc)],['VENDA TOTAL',brl(tv)],['LUCRO BRUTO',brl(total)],['MARGEM REAL',f2(margem)+'%']];
    resumo.forEach(([label,valor],i)=>{const x=8+(i+1)*281/4;doc.setTextColor(80);doc.setFont('helvetica','normal');doc.setFontSize(8);doc.text(label,x,192,{align:'right'});doc.setTextColor(20);doc.setFont('helvetica','bold');doc.setFontSize(11);doc.text(valor,x,198,{align:'right'});});
    return new File([doc.output('arraybuffer')],`precificacao-nota-${nota.numero.replace(/[^0-9]/g,'')||'sem-numero'}.pdf`,{type:'application/pdf'});
  }
  function imprimir() {
    if (!nota) return;
    try { const arquivo=gerarPDF(); const url=URL.createObjectURL(arquivo); const w=window.open(url,'_blank'); if(!w) { URL.revokeObjectURL(url); throw new Error('Permita a abertura de janelas para imprimir.'); } setTimeout(()=>URL.revokeObjectURL(url),120000); }
    catch(e){ $('p-envio-status').textContent=e.message; }
  }
  function pedirChave() {
    return new Promise(resolve => {
      const dlg=document.createElement('dialog'); dlg.className='p-dialog glass';
      dlg.innerHTML='<form method="dialog"><h2>Autorizar envio</h2><label>Chave de envio<input class="campo" type="password" autocomplete="off" required autofocus></label><div><button type="button" class="p-cancelar">Cancelar</button><button class="pri" value="ok">Continuar</button></div></form>';
      sec.append(dlg); const campo=dlg.querySelector('input');
      dlg.querySelector('.p-cancelar').onclick=()=>dlg.close('cancel');
      dlg.addEventListener('close',()=>{const v=dlg.returnValue==='ok'?campo.value:''; campo.value=''; dlg.remove(); resolve(v);},{once:true});
      dlg.showModal();
    });
  }
  async function enviar() {
    if (!nota || enviando || importando) return;
    if (!chaveEnvio) chaveEnvio = await pedirChave();
    if (!chaveEnvio) return;
    const status=$('p-envio-status');
    let arquivo; try { arquivo=gerarPDF(); } catch(e) { status.textContent=e.message; return; }
    const form=new FormData(); form.append('arquivo',arquivo); form.append('chave',chaveEnvio);
    form.append('legenda',`Lojão Fênix — NF ${nota.numero}\n${nota.emitente}\n${nota.itens.length} produtos\nChave de acesso NF-e: ${nota.chave || 'Não informada'}`);
    enviando=true; pintar(); status.textContent='Enviando…'; status.dataset.estado='';
    try {
      const res=await fetch('https://fenix-precificacoes.brenoljfenix.workers.dev/',{method:'POST',body:form});
      const data=await res.json();
      if(res.status===403) chaveEnvio='';
      if(!res.ok || !data.ok) throw new Error(data.erro || 'Envio não confirmado');
      status.textContent='✓ Precificação enviada ao Telegram.'; status.dataset.estado='ok';
    } catch(e) { status.textContent='Envio não confirmado: '+e.message+'. Confira o grupo antes de repetir.'; status.dataset.estado='erro'; }
    finally { enviando=false; pintar(); }
  }
  $('p-enviar').onclick=enviar;
  $('p-imprimir').onclick=imprimir;
  $('px').onclick=exportarExcel;
  $('p99').onchange=pintar;
  ['pg', 'pn', 'pf', 'pm'].forEach(id => { $(id).oninput = pintar; });
  $('pv').onchange = e => $('tp').classList.toggle('ver', e.target.checked);
  $('pe').onclick = exportar;
  $('pl').onclick = () => {
    nota = cte = null; rows = []; $('p99').checked=false; $('pv').checked=false; $('tp').classList.remove('ver'); $('pa').value=''; $('p-envio-status').textContent=''; $('p-envio-status').dataset.estado='';
    ['pg', 'pn', 'pf', 'pm'].forEach(id => { $(id).value = ''; });
    $('tp').tHead.replaceChildren(); $('tp').tBodies[0].replaceChildren(); $('pw').textContent = ''; pintar();
  };
  $('pz').onclick = () => { if (!importando && !(typeof window.importacaoOcupada === 'function' && window.importacaoOcupada())) $('pa').click(); };
  $('pz').onkeydown = e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); $('pz').click(); } };
  $('pa').onchange = () => { receber([...$('pa').files]); $('pa').value = ''; };

  // Nesta tela o "soltar" é só daqui: impede o importador do calendário de receber estes XMLs.
  ['dragenter', 'dragover', 'dragleave', 'drop'].forEach(tp => addEventListener(tp, e => {
    if (location.hash !== '#precificacao' || !e.dataTransfer || ![...e.dataTransfer.types].includes('Files')) return;
    e.stopPropagation(); e.preventDefault();
    $('pz').classList.toggle('on', tp === 'dragenter' || tp === 'dragover');
    if (tp === 'drop') receber([...e.dataTransfer.files]);
  }, true));
  pintar();
})();
