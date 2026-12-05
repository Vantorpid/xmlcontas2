# Sistema de Gestão Fênix

**Documento de continuidade técnica — 05/12/2026**  
**Versão de referência: frontend V8 + Worker V8.1 PDF; V8.2 preparada para teste**  
**Próxima etapa: V9 — financeiro centralizado e autenticação.**

## 1. Objetivo e estado atual

Sistema interno do Lojão Fênix, com três lojas (Pérola, Setor 9 e Jardim Brasília), para precificar mercadorias, compartilhar relatórios e organizar contas a pagar a partir de NF-e. Prioridades: simplicidade para o funcionário, segurança dos dados, reaproveitamento do código existente e custo zero dentro das cotas gratuitas.

- Site atual: https://vantorpid.github.io/xmlcontas2/
- Repositório: https://github.com/vantorpid/xmlcontas2 (inferido do endereço publicado; confirmar acesso e branch antes de editar).
- Worker: https://fenix-precificacoes.brenoljfenix.workers.dev/
- Grupo privado do Telegram: Fênix Precificações. Bot já criado e configurado.
- O usuário confirmou o envio real de PDF ao Telegram após atualizar o Worker para V8.1. Não houve auditoria independente da versão publicada.
- Banco D1, autenticação individual, sincronização financeira e migração ainda não implementados.

## 2. Arquivos de referência

Guardar junto a este documento, preferencialmente também nos arquivos do Projeto do ChatGPT:

| Arquivo | Papel |
|---|---|
| `fenix_v8_zip_pdf.zip` | Base do frontend V8; contém também um Worker antigo que NÃO deve substituir o V8.1. |
| `fenix_v81_worker.zip` | Worker atualizado, com correção do envio PDF. |
| `index.html` | Estrutura e menu; carrega bibliotecas e scripts. |
| `style.css` | Estilo global Liquid Glass, preto e laranja. |
| `app.js` | Notas, vencimentos, importação, navegação e armazenamento local. |
| `importacao.js` | Leitura de XML e extração de ZIP no navegador. |
| `precificacao.js` | Cálculos, tela de preços, geração de arquivos e envio ao Worker. |
| `precificacao.css` | Estilo específico da precificação. |
| `worker.js` | Backend Cloudflare; manter separado do frontend publicado. |

Antes de cada alteração, comparar com os arquivos efetivamente em produção. Não reconstruir a aplicação a partir de versões antigas. Preservar uma cópia funcional V8/V8.1 e fazer commits pequenos, reversíveis.

## 3. Funcionalidades que devem ser preservadas

### Precificação

- Entrada por XML ou ZIP do ERP, por seletor ou arrastar e soltar. Selecionar uma NF-e quando o ZIP contiver várias; CT-e pode complementar o frete.
- Multiplicador decimal da nota (1,5; 2; 2,5; 3 etc.) altera custos, nunca quantidades. Frete externo informado separadamente não é multiplicado.
- Composição de custo: produto, IPI, ICMS-ST/FCP-ST, frete, seguro, outras despesas e descontos conforme dados do XML. ICMS próprio, PIS e COFINS não são somados novamente como custos destacados. Não implementar créditos tributários ou impostos sobre venda sem pedido específico.
- Alerta fiscal de conferência quando dados tributários estão ausentes/zerados segundo a heurística atual; isso não prova erro fiscal nem ausência de imposto embutido.
- Margem desejada (meta), markup editável e margem real são distintos. Alterar markup manual não altera a meta. Preço manual recalcula markup efetivo e margem real. Preço automático pode ser arredondado para cima até final ,99; preço manual tem prioridade.
- Lucro bruto é preço de venda menos custo de aquisição, não lucro líquido empresarial. Não incluir despesas operacionais por padrão.
- Controles no topo: lucro acima do multiplicador, frete acima do markup; composição e arredondamento empilhados; botão principal laranja Enviar precificação; Excel, CSV, Imprimir e Nova precificação como ações secundárias.
- Nova precificação limpa a nota em processamento, não o calendário de contas a pagar.
- Visual responsivo, preto/laranja, efeito vidro, sem reflexo circular branco acompanhando o mouse; composição abaixo dos produtos, sem rolagem horizontal desnecessária.

### Exportação e Telegram

- CSV e Excel continuam disponíveis para download. Enviar precificação transmite apenas PDF, gerado em memória, sem download intermediário.
- PDF econômico para impressão: A4 paisagem, margens estreitas, fundo branco, descrições com quebra de linha, preço unitário destacado, lucro bruto total no final. Priorizar legibilidade em notas extensas.
- Identificar fornecedor, número da NF-e, chave de acesso de 44 dígitos e EAN numérico dos produtos quando informado. Não gerar código de barras gráfico. Chave da NF-e não é linha digitável de boleto.
- Legenda do Telegram inclui número da nota, fornecedor, quantidade de itens e chave de acesso.
- Bibliotecas atuais no HTML: JSZip 3.10.1, jsPDF 3.0.4, AutoTable 5.0.2 via jsDelivr. São executadas no navegador; não requerem PHP nem servidor Node. Considerar fixar cópias locais auditadas futuramente.

## 4. Backend atual: contrato V8.1

POST multipart/form-data para a raiz do Worker com campos `arquivo` (PDF), `chave` (senha de envio) e `legenda` (texto). Sucesso JSON: `{ok:true,message_id:...}`; erros JSON com `ok:false` e `erro`. GET retorna versão `8.1-pdf`.

Variáveis na Cloudflare:

| Nome | Tipo | Observação |
|---|---|---|
| `TELEGRAM_BOT_TOKEN` | Secret | Nunca publicar ou pedir ao usuário que compartilhe. |
| `TELEGRAM_CHAT_ID` | Secret | ID do grupo, com sinal negativo obrigatório quando aplicável. |
| `CHAVE_ENVIO` | Secret | Chave compartilhada atual; não inserir em código público. |
| `SITE_ORIGIN` | Text | `https://vantorpid.github.io` (sem caminho ou barra final). |

Worker valida origem, senha, tamanho máximo de 5 MiB, nome `precificacao-nota-<numero>.pdf` (ou `sem-numero`) e assinatura `%PDF-`, depois usa Telegram `sendDocument`. CORS não é autenticação. A chave atual fica na memória da página durante a sessão; não há autenticação individual nem limitação persistente de tentativas. Não considerar esta proteção suficiente para disponibilizar dados financeiros.

## 5. Financeiro existente (localStorage)

No `app.js` da V8, chave de armazenamento `montador-nfe-v2`, objeto `{notas, lixo}`. Dados isolados por navegador/origem, sem sincronização entre computadores.

- NF-e identificada pela chave de 44 dígitos; duplicadas ignoradas; resumo `resNFe` pode ser atualizado pelo XML completo.
- Campos atuais: chave, tipo, emitente, CNPJ do emitente, número, emissão, total, parcelas, status e marcações de pagamento.
- Parcelas vêm de `dup` (`nDup`, `dVenc`, `vDup`); com parcelas, status `aceita`; sem parcelas, `pendente`.
- Calendário filtra por mês e mostra vencimentos pagos, atrasados, de hoje e em aberto. Notas podem ser removidas do calendário, descartadas ou restauradas.
- Descartar no sistema não comunica desconhecimento da operação à SEFAZ. Essa operação continua no ERP.
- Precificação e importador financeiro são atualmente independentes. Enviar PDF ainda não registra automaticamente a NF-e no financeiro.

## 6. Arquitetura proposta V9 (não implementada)

Manter GitHub como repositório. Avaliar hospedar frontend junto ao Worker na Cloudflare para simplificar autenticação e CORS e evitar depender do GitHub Pages para uso empresarial. Não migrar a produção antes de validar ambiente de teste. Cloudflare D1 como banco relacional centralizado; avaliar Cloudflare Access para autenticação sem domínio próprio, verificando compatibilidade com a hospedagem escolhida e limites atuais. Telegram continua como entrega de PDF.

Referência de cotas Free discutidas: Workers 100 mil requisições/dia; D1 5 milhões de linhas lidas/dia, 100 mil linhas escritas/dia, 5 GB totais. São limites sujeitos a mudanças e há outros limites por banco/execução. Conferir antes da implementação:
- https://developers.cloudflare.com/d1/platform/pricing/
- https://developers.cloudflare.com/d1/platform/limits/
- https://developers.cloudflare.com/workers/platform/limits/
- https://developers.cloudflare.com/cloudflare-one/
- https://docs.github.com/en/pages/getting-started-with-github-pages/github-pages-limits

### Modelo de dados inicial sugerido (a validar)

| Entidade | Informações |
|---|---|
| lojas | ID, nome, CNPJ destinatário conforme cadastro real |
| usuarios | ID da identidade autenticada, nome, papel, lojas autorizadas |
| notas | chave única, número, emitente/CNPJ, destinatário/loja, emissão, total fiscal em centavos, status de revisão, origem, datas de criação/alteração |
| parcelas | ID, nota, identificador da duplicata, vencimento, valor em centavos, situação, pagamento e responsável |
| envios | ID de operação, nota, estado de envio, ID da mensagem Telegram, tentativas, erro e data |
| auditoria | usuário, ação, entidade, horário, alterações pertinentes |

Usar chaves e CNPJs como texto; dinheiro em centavos inteiros; datas de vencimento como YYYY-MM-DD e regra de hoje no fuso America/Sao_Paulo. Não alterar os valores fiscais por causa do multiplicador gerencial. Não guardar XML/PDF integral no D1 por padrão. Definir armazenamento privado separado se necessário.

### Fluxo desejado

1. Funcionário autentica, importa ZIP/XML e precifica normalmente.
2. Ao clicar Enviar precificação, servidor valida identidade, loja, NF-e e dados financeiros; grava nota e parcelas de forma idempotente.
3. Com duplicatas válidas: alimentar Vencimentos. Sem duplicatas: encaminhar para revisão manual, sem presumir dívida. XML incompleto ou divergente também deve permitir revisão.
4. Enviar PDF ao Telegram. Registrar resultado e distinguir na interface sucesso financeiro de sucesso do envio.
5. Se Telegram falhar após gravação, permitir reenviar PDF sem duplicar nota ou parcelas. Se resposta do Telegram se perder, informar estado incerto e evitar repetição cega.
6. Administrador pode registrar parcelas manualmente, indicar compra à vista, revisar divergências e registrar pagamentos. Não sobrescrever pagamentos existentes em reimportações.

### Segurança obrigatória antes de produção financeira

- Identidade individual e papéis verificados no servidor em todas as rotas. Funcionário: precificar, enviar e importar dentro das lojas autorizadas; gerente: permissões a definir; administrador: financeiro e usuários. Não confiar somente em menu escondido ou CORS.
- Validar tokens de identidade no backend; parametrizar SQL; limitar tamanho e frequência de requisições; validar arquivos/ZIPs, valores e datas; evitar logs com segredos ou dados fiscais completos.
- Segredos somente na Cloudflare. Nada de tokens, senhas, notas reais, dumps de banco ou arquivos privados no GitHub público.
- Backups e teste de restauração; trilha de auditoria; proteção contra duplicidade e concorrência; testes de isolamento de lojas. Não apagar localStorage antes de verificar migração e backup.
- Evitar alteração destrutiva no Worker que já funciona: criar ambiente separado para V9 e manter possibilidade de rollback.

## 7. Roadmap em ordem sugerida

- [x] Precificador e importação ZIP/XML.
- [x] PDF e envio Telegram (sucesso relatado pelo usuário).
- [ ] Guardar baseline V8 + Worker V8.1, confirmar arquivos publicados.
- [ ] Criar D1 de teste `fenix-financeiro` (ou `fenix-financeiro-dev`) e Worker de desenvolvimento separado; decidir schema antes de executar migração SQL.
- [ ] Definir usuários, papéis, lojas e autenticação; testar acessos não autorizados.
- [ ] Implementar API financeira e transações idempotentes; testes com NF-e fictícias.
- [ ] Exportar e migrar localStorage dos computadores, reconciliando notas, lixo, parcelas e pagamentos; testar em cópia.
- [ ] Conectar botão Enviar precificação ao registro financeiro sem quebrar envio de PDF.
- [ ] Criar tela Sem duplicatas, lançamento manual e histórico.
- [ ] Painel financeiro centralizado, filtros por loja, hoje, vencidos, próximos dias e pagamentos; backups e auditoria.
- [ ] Validar em ambiente de teste, publicar e monitorar cotas.

## 8. Como trabalhar nas próximas conversas do Projeto ChatGPT

Manter este documento e os ZIPs de referência nos arquivos do Projeto. Abrir uma conversa por módulo, informar qual versão está em produção e atualizar este MD ao concluir mudanças. Não assumir que toda conversa nova terá acesso exato a todo código de uma conversa anterior. Solicitar os arquivos atualizados se faltarem.

Sugestões de chats:
- 01 — Banco de dados e backend (começar aqui)
- 02 — Login e segurança
- 03 — Financeiro e vencimentos
- 04 — Precificador
- 05 — Interface e CSS
- 06 — Telegram e integrações

Mensagem inicial sugerida:

> Leia o PROJETO.md e os ZIPs V8 e Worker V8.1 anexados a este Projeto. Vamos iniciar a V9 pelo Cloudflare D1, em ambiente de teste separado, sem alterar o Worker de produção que já envia PDFs. Quero instruções passo a passo pelo navegador, dentro do plano gratuito. Primeiro vamos definir o banco, o modelo de dados e a segurança. Não avance para a migração de dados reais nem para alterações no precificador antes de validar esta etapa. Preserve as funcionalidades existentes e informe o que foi realmente testado.

## 9. Registro de versões

| Versão | Mudança |
|---|---|
| V1–V4 | Integração menu, custos de notas partidas, multiplicador decimal, markup, composição, alerta fiscal e independência da meta de lucro. |
| V5–V6 | Preço editável, arredondamento ,99, exportação simplificada, impressão paisagem; evolução do CSS Liquid Glass. |
| V7 | Integração Telegram, controles no topo, planilha econômica, EAN e chave da NF-e. |
| V8 | ZIP no navegador, PDF no envio/impressão, CSV e Excel mantidos. |
| V8.1 | Worker corrigido para aceitar PDF; envio real confirmado pelo usuário. |
| V9 | Proposta de financeiro centralizado; ainda não implementada. |

**Manutenção:** atualizar data, versão, decisões, arquivos alterados, testes executados e pendências a cada entrega. Não incluir credenciais neste documento.

## 10. V9.0 — base de desenvolvimento (04/12/2026)
- Escopo revisado: somente um operador no Jardim Brasília e um administrador inicialmente. As demais unidades não operam o sistema; lojas identificam despesas quando aplicável. Não presumir destinatário pelo local do operador.
- Entrega: schema.sql e Worker isolado de diagnóstico. Nenhuma alteração no frontend ou Worker V8.1. Implantação do diagnóstico confirmada posteriormente pelo usuário (ver seção 11).
- Schema inicial: lojas, usuarios, notas, parcelas, envios, auditoria; centavos inteiros, chave única e duplicata única por nota. Loja pode ficar indefinida para revisão. CNPJs reais e usuários ainda não cadastrados.
- Próxima etapa: autenticação Cloudflare Access e autorização no backend, validação de XML/datas e dados, API idempotente, integração e migração. Não usar dados reais antes disso. Worker diagnóstico não oferece rotas financeiras.
- Testes locais: SQLite com chaves estrangeiras habilitadas, criação repetida do schema, unicidade e restrições de valores, e verificação sintática do Worker via Node. Não equivalem a testes em D1 remoto.

## 11. V8.2 — importação sequencial em Web Worker (05/12/2026)
- Revisão de frontend independente da V9.0. Base: ZIP V8 enviado; versão publicada não comparada. Não sobrescrever alterações posteriores à V8 sem conciliar arquivos.
- `importacao-worker.js`: lê XML/ZIP localmente, extrai um XML por vez, mantém limites de 300 XMLs e 32 MiB acumulados e transfere ArrayBuffer sem cópia por transfer list. Aguarda confirmação antes de continuar. JSZip 3.10.1 local em `vendor/` (licença incluída), carregada somente para ZIP. O ZIP comprimido permanece temporariamente no Worker enquanto necessário.
- `importacao.js`: coordena processo descartável, bloqueia importações simultâneas, descarta referências brutas, encerra Worker em sucesso/erro/timeout de inatividade (180 s). O DOMParser continua na thread principal porque não é disponibilizado em Web Workers. Apenas dados estruturados seguem para o precificador/calendário. Em ZIP com várias notas, os candidatos estruturados ficam temporariamente disponíveis para escolha.
- `precificacao.js` e `app.js`: consomem XMLs individualmente, preservando funções de parsing, cálculos, CT-e, seleção, notas, duplicatas, exportação e Telegram. Indicador de processamento; seletor de arquivo limpo; Nova precificação permanece disponível após importação. `index.html`: retira JSZip da thread principal, versiona os scripts alterados. CSS não modificado. Nenhum arquivo do backend incluído.
- Não limpa cache geral do navegador, não apaga arquivo no computador nem dados financeiros existentes. Não força coleta de lixo. Não garante redução imediata da RAM ou ganho de velocidade; renderização e DOMParser ainda podem pesar. Não há upload do XML/ZIP original.
- Testes efetivos: Node --check nos quatro scripts; harness Node com VM, JSZip 3.10.1 real, arquivos sintéticos e structuredClone com transferência: XML direto + ZIP com dois XMLs, ordem, confirmação ACK, buffer transferido/destacado, cinco execuções isoladas, ZIP inválido, limite 32 MiB descompactados, limite 300 XMLs. Chromium/Playwright foi tentado, mas bloqueou acesso HTTP local (ERR_BLOCKED_BY_ADMINISTRATOR); portanto não houve validação ponta a ponta, medição RAM, PDF/Excel/Telegram, CT-e ou calendário em navegador.
- Implantação: publicar todos os arquivos de frontend alterados e novos juntos, manter CSS e outros arquivos existentes. Validar em ambiente de teste com notas fictícias e depois em computador da loja; manter rollback. Não tocar no Worker V8.1 nem no D1 nesta versão. A versão em produção continua sem confirmação.
- V9.0: usuário confirmou criação do D1 e resposta de diagnóstico do Worker remoto; print mostrou binding DB. Zero Trust criado e política All traffic configurada; correção de seletores de e-mail e validação de login/autorizações ainda pendentes. Operação prevista: um funcionário do Jardim Brasília, poucos cliques, sessão persistente com segurança; não vincular local de operação automaticamente à loja da despesa.

## 12. V8.2.1 — correção do carregamento do importador (05/12/2026)
- Usuário relatou TypeError `window.importacaoOcupada is not a function` em clique e drop; XML e ZIP não importavam. O erro comprova ausência da função no momento da chamada, mas não distingue cache, publicação incompleta ou falha de inicialização do script.
- Novo nome `importacao-v821.js` (carregado antes dos consumidores), URL do Worker com versão 821 e base robusta; `index.html` versiona os três scripts. `precificacao.js` e `app.js` verificam a existência das funções; clique/teclado abrem o seletor mesmo se o importador não estiver carregado; tentativa de importação nessa condição mostra instrução na tela em vez de TypeError. Trava de importação mantida. Arquivo antigo `importacao.js` pode permanecer no repositório, mas não é carregado pela nova página.
- Extração sequencial, JSZip local, limites e encerramento do Worker preservados. CSS, cálculos, exportações, Telegram, D1 e autenticação não alterados.
- Testes executados: Node --check; VM com DOM/Worker simulados verificou clique, teclado, seleção e drop com dependência ausente, mensagem de erro, URL, trava, ACK, término, reabertura do seletor e liberação da trava quando Worker falha ao iniciar. Harness do Worker com JSZip real verificou XML/ZIP, transferência, cinco execuções, ZIP inválido e limites. Chromium local novamente bloqueado (ERR_BLOCKED_BY_ADMINISTRATOR); não confirmados seletor nativo, interface completa, publicação, RAM ou exportações reais.
- Publicar pacote de frontend junto; preservar CSS atual. Validar em produção após publicação e Ctrl+F5. Se persistir, verificar aba Network para importacao-v821.js, importacao-worker.js e vendor/jszip.min.js; não modificar backend.
