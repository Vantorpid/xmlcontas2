export default {
  async fetch(request, env) {
    const origin = request.headers.get('Origin');
    const permitido = String(env.SITE_ORIGIN || '').trim().replace(/\/$/,'');
    const cors = origin && origin === permitido ? {'Access-Control-Allow-Origin':origin,'Vary':'Origin','Access-Control-Allow-Methods':'POST, OPTIONS','Access-Control-Allow-Headers':'Content-Type'} : {};
    const json = (data,status=200) => new Response(JSON.stringify(data),{status,headers:{...cors,'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store'}});
    if(request.method==='GET') return json({ok:true,servico:'Fênix — envio de precificação'});
    if(!permitido || origin!==permitido) return json({ok:false,erro:'Origem não autorizada'},403);
    if(request.method==='OPTIONS') return new Response(null,{status:204,headers:cors});
    if(request.method!=='POST') return json({ok:false,erro:'Método inválido'},405);
    if(!env.CHAVE_ENVIO || !env.TELEGRAM_BOT_TOKEN || !env.TELEGRAM_CHAT_ID) return json({ok:false,erro:'Servidor não configurado'},503);
    try {
      if(Number(request.headers.get('Content-Length'))>6*1024*1024) return json({ok:false,erro:'Arquivo muito grande'},413);
      const form=await request.formData();
      if(form.get('chave')!==env.CHAVE_ENVIO) return json({ok:false,erro:'Chave de envio incorreta'},403);
      const arquivo=form.get('arquivo');
      if(!(arquivo instanceof File) || !arquivo.size || arquivo.size>5*1024*1024 || !/^precificacao-nota-(\d+|sem-numero)\.pdf$/.test(arquivo.name)) return json({ok:false,erro:'Arquivo inválido ou acima de 5 MB'},400);
      if(arquivo.type !== 'application/pdf' || new TextDecoder().decode(await arquivo.slice(0,5).arrayBuffer()) !== '%PDF-') return json({ok:false,erro:'Envie um PDF válido'},400);
      const dados=new FormData(); dados.append('chat_id',String(env.TELEGRAM_CHAT_ID).trim()); dados.append('document',arquivo,arquivo.name); dados.append('caption',String(form.get('legenda')||'Precificação Fênix').slice(0,900));
      const res=await fetch(`https://api.telegram.org/bot${env.TELEGRAM_BOT_TOKEN}/sendDocument`,{method:'POST',body:dados});
      const resultado=await res.json();
      if(!res.ok || !resultado.ok) return json({ok:false,erro:'Telegram recusou o envio (código '+(resultado.error_code||res.status)+')'},502);
      return json({ok:true,message_id:resultado.result.message_id});
    } catch { return json({ok:false,erro:'Falha na comunicação com o serviço'},502); }
  }
};
