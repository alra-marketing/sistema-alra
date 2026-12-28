# Sistema Alra

Sistema de gestão da Alra Marketing. Desde dezembro de 2026, o fluxo de conteúdo (planejamento, criação, aprovação do cliente e publicação) fica no **Pode Postar**. O Sistema Alra cuida da visão geral da agência, da revisão das planilhas de pauta, das captações, dos clientes e da gestão. Ele lê o Pode Postar e o Drive para mostrar tudo num lugar só.

- **Endereço:** https://sistema-alra.vercel.app
- **Site:** página única (`index.html`) servida pela Vercel (time `alramarketing1`, projeto `sistema-alra`). Todo push no `main` publica sozinho.
- **Banco e login:** Supabase, organização Alra Marketing, projeto `sistema-alra` (veja `MIGRACAO.md`).
- **Modo demonstração:** `/?demo=1` abre o sistema com dados de exemplo, sem usar o banco. Use para testar qualquer mudança antes de publicar.

## O que o sistema mostra

**Menu:** Início, Revisão de planilhas, Newsletters, Captações, Clientes, Cliente novo, Mapa de processos, Prospecção (Time A), Tráfego e Configurações. A aba Financeiro de mídia dentro de Tráfego (Diretoria e tráfego) e Dashboards (Diretoria e Head) seguem a regra por time.

**Visão única:** toda a equipe com acesso vê o mesmo menu, o mesmo Início, todos os clientes e pode escolher a unidade (Matriz ou Wellness). Só muda o que se vê: editar cadastros, gerir usuários, backup e o cofre de Acessos dos clientes continuam restritos como antes.

**Início**
- *Dashboard de conteúdo* e *Status dos conteúdos* (Pode Postar): cartões compactos; o mouse por cima mostra uma prévia e o clique abre a seção inteira.
- *Alertas* (Pode Postar): falha na publicação, conteúdo em aprovação com a data passada ou nos próximos 2 dias e pedidos de ajuste do cliente. Só aparece quando há algo.
- *Sua fila no Pode Postar*: tarefas abertas da pessoa logada.
- *Próximos envios para aprovação* (só gestão e planejamento): checklist Pautado → Feito → Enviado por cliente. Marca sozinho pelo Pode Postar quando possível (Pautado: há conteúdos para todo o escopo do período; Feito: todos com mídia; Enviado: todos em aprovação, aprovados ou publicados). Cada célula tem comentários.
- *Escopo × entregue* (só gestão e planejamento): posts previstos no escopo de cada cliente comparados com os conteúdos criados no Pode Postar, no mês atual ou no próximo.
- *Captações dos próximos 7 dias* e *Primeiros passos*.

**Revisão de planilhas** (abaixo do Início no menu): por cliente com feed no escopo e por mês. *+ Adicionar cliente* inclui outro cliente e o ícone de lixeira ao lado do nome exclui (campo `planRev` no cliente: true = incluído à mão, false = excluído; marcas e comentários ficam guardados). Adicionar/excluir é da gestão e do planejamento.
1. O João faz a planilha "Pauta <Mês> <Ano> - <Cliente>.xlsx" em `CLIENTE/PLANEJAMENTO/2027/<NN - Mês>/` e marca **Planilha feita** (marca sozinho quando a leitura do Drive estiver ligada e a planilha estiver preenchida).
2. A Mari revisa e marca **Revisada · ok para pautar**.
- O botão **Trocar de mês** avança para o mês seguinte; o botão da pasta abre direto a pasta 2027 do cliente.
- Cada planilha tem comentários (planejamento e gestão escrevem; cada um apaga só o que escreveu).

**Dashboards** (Diretoria e Head): *Dashboard de conteúdo* e *Status dos conteúdos* do Pode Postar abertos por inteiro, *Desempenho individual* pelas tarefas do Pode Postar (por pessoa e por mês: abertas, atrasadas, vencem em 7 dias, concluídas no mês, % no prazo e tarefas de ajuste, com a lista das atrasadas) (a aba Relatórios saiu em 15/12/2026). O Pode Postar não informa a data de conclusão da tarefa; o sistema anota quando vê cada tarefa concluída pela primeira vez (`docs` col `pp`, id `conclusoes`), então o "no prazo" vale a partir de 15/12/2026.

**Clientes → ficha:** abas Visão geral, Pode Postar, Informações do cliente, Checklist de entrada, Orientações, Alinhamentos e Acessos (Materiais, Pautas, Captações, Feedbacks e o Link de aprovação saíram em 15/12/2026; as captações continuam no menu Captações). **Aba Pode Postar:** situação dos conteúdos, próximos posts, pedidos de ajuste com o comentário do cliente e métricas dos últimos 90 dias.

**Cliente novo** (menu Gestão, e também como aba "Checklist de entrada" na ficha do cliente): checklist de entrada em 5 etapas (Sistema Alra, Google Drive, Pode Postar, primeira planilha e tráfego, se houver no escopo), mais a conferência final (`conferir.py`). Os itens do cadastro conferem sozinhos (status Ativo, segmento, contato com WhatsApp, pasta do Drive, antecedência, escopo, responsáveis, cliente ligado ao Pode Postar e conta de mídia); os outros são marcados à mão e ficam em `clientes.entrada`. Status, segmento, contato, WhatsApp, pasta do Drive e antecedência podem ser preenchidos ali mesmo; escopo e responsáveis pelo botão "Editar cadastro e escopo". A "Ficha para as automações" mostra redes, serviços, feed, vídeos e responsáveis, com "Falta" no que não estiver preenchido. Lembrete fixo: o nome do cliente tem que ser igual no Sistema Alra, no Pode Postar e nos grupos dos quadros.

**Tipo de contrato** (no cadastro do cliente): *Contrato padrão* (recorrente, escopo mensal: entra em checklist de envios, escopo × entregue e revisão de planilhas) ou *Serviço único* (campo `tipo: "projeto"`, com nome do serviço, entregáveis, início e entrega final; não gera pautas mensais e tem um checklist de entrada próprio, mais curto). Ex.: a Aline é serviço único (Identidade Visual). O escopo do contrato padrão tem **Reels** (Instagram/Facebook, por semana, quinzena ou mês), que conta no escopo × entregue.

**Newsletters** (menu Trabalho): newsletters quinzenais do LinkedIn, postadas à mão (fora do Pode Postar). As edições saem do escopo do cliente (LinkedIn › Newsletter, quinzenal: 1ª e 3ª semana do mês no dia contratado) e a data de uma edição pode ser trocada. Por edição: tema, link do Google Docs (o documento fica na pasta de planejamento do cliente no Drive, junto com a planilha do mês; botão "Pasta de planejamento"), etapas *Escrita* (planejamento) → *Revisada* (revisão interna) → *Postada* (Luiza, gestora, com o link do post no LinkedIn) e comentários. Cada etapa guarda quem marcou e quando; desmarcar uma etapa desmarca as seguintes. *+ Adicionar cliente* (escolhe cliente, dia, frequência, data final opcional e pasta) liga a newsletter no escopo do cliente; em cada cartão, *Editar* muda esses dados e *Excluir cliente* desliga a newsletter (documentos e histórico ficam guardados). Adicionar/editar/excluir é da gestão e do planejamento. O cadastro do cliente ganha a aba *Newsletter* (as newsletters não aparecem no Início). Newsletters não contam no Escopo × entregue nem no checklist automático do Pode Postar. Clientes em 15/12/2026: Aplo (qui), Felipe (qui), Scivita (ter) e Branca Adaime (qua), quinzenais, e Marcos Próspero (mensal, qua, só até março/2027: o campo `fim` no escopo da newsletter para de gerar edições depois da data). Cada cliente pode ter uma pasta própria das newsletters (*Trocar pasta*, campo `nlPasta`; sem ela, o botão abre a pasta de planejamento): Scivita usa a pasta NEWSLETTERS; Aplo, Felipe, Marcos e Branca usam a pasta NEWSLETTER de cada um. Branca ganhou a pasta NEWSLETTER (criada em 15/12/2026). Dentro de cada pasta das newsletters há uma subpasta por mês (2027-01 Janeiro, 2027-02 Fevereiro, 2027-03 Março) com os Google Docs de janeiro a março/2027 já criados e ligados às edições (Scivita: um documento por mês, "FEV/27 - Newsletters", no padrão da Mariana; o "JAN/27 - Newsletters" dela ficou na raiz da pasta). Dados em `clientes.newsletters`.

**Tráfego** (menu Gestão): duas abas.
- *Campanhas* (recria a planilha "Check List | Campanhas" do Kevin): por mês (‹ mês ›), um bloco por cliente com a landing page (Tem LP? Sim / Não / Atualizar e o link) e as campanhas, cada uma com período (de–até), botão *No ar* (● Rodando / Parada, com aviso quando a data final passou e ela segue rodando, ou quando já começou e está parada), status dos vídeos (Não temos, Roteiro, Gravados, Editados, Publicados), links das pastas, nos estáticos, link do documento Word com os criativos (*Criativos (Word)*, com botão "Abrir documento") e observação. O topo mostra quantas campanhas estão rodando. "Copiar de <mês anterior>" traz os clientes e campanhas do mês anterior; "+ Adicionar cliente" coloca um cliente no mês (os com tráfego no escopo aparecem primeiro). Filtro geral no topo: *Vídeos* ou *Estáticos* (o selecionado fica rosa e a página mostra só aquele tipo, com os números do tipo). O cliente entra no tipo que estiver selecionado ao clicar em "+ Adicionar cliente" (o mesmo cliente pode ter campanhas nos dois). Estáticos têm status próprio (Não temos, Briefing, Em criação, Prontos, Publicados). Linhas com rolagem lateral em telas menores. Toda a equipe edita status e links; adicionar clientes, *Excluir cliente* (botão vermelho no bloco do cliente, tira o cliente e as campanhas dele daquele mês) e apagar campanhas é do tráfego e da gestão. Dados na coleção `campanhas` (um documento por cliente e mês). Dezembro/2026 foi importado da planilha (Canoas e Parobé ficaram "sem cadastro", pelo nome).
- *Financeiro de mídia*: o mesmo de antes (Diretoria e tráfego).

**Prospecção** (menu Gestão, só Time A): leads, conversas, reuniões, importação de lista (CSV), textos e controle do agente de WhatsApp, que aborda leads e atende quem chama primeiro. A tela fica em `prospeccao.js` e usa as tabelas `crm_*` e `prospec_*` do Supabase (não a tabela `docs`). A equipe edita leads; só a Diretoria muda os textos e a configuração do agente. O agente roda no Supabase (Edge Functions `prospec-rodar`, `prospec-webhook` e `prospec-conectar`), não na Vercel.

**Fora do menu (código e dados guardados):** Pauta da equipe, Kanban, Calendário, Aprovações, Publicações e Comercial. Para voltar a mostrar uma seção, tire o nome dela de `OCULTAS` no `index.html`.

**Visual:** um tema só para todos (equipe e portal do cliente): barra lateral escura, fundo cinza claro, cards off-white, rosa Alra nas seleções, fonte Montserrat. Não há mais modo escuro nem tema de Halloween.

## Integrações

| Arquivo | O que faz | Precisa de |
|---|---|---|
| `api/podepostar.js` | Lê o Pode Postar pelo servidor: dashboard e alertas (`tipo=dash`), entregas do mês para o checklist e o escopo (`tipo=entregas`), ficha do cliente (`tipo=cliente`), Sua fila (`tipo=fila`) e desempenho individual (`tipo=desempenho&mes=AAAA-MM`). Guarda os dados por 5 a 10 minutos (o Pode Postar aceita ~40 consultas por minuto). Só responde para quem está logado na equipe. | `PODEPOSTAR_TOKEN` |
| `api/planilhas.js` | Lê as planilhas de pauta no Google Drive e diz, por cliente e mês, se estão preenchidas (conta os posts com Conteúdo ou Legenda). Ignora a pasta "Já usado". | `GOOGLE_SERVICE_ACCOUNT` |
| `api/portal.js` | Portal do cliente `/c/<token>` (link antigo de aprovação). Não gera mais notificação de aprovação ou ajuste. | — |
| `api/briefing.js` | Onboarding do cliente `/o/<token>`. | — |
| `api/usuarios.js` | Acessos da equipe (só Diretoria). | `SENHA_PADRAO` |
| `api/cron-backup.js` | Backup semanal do banco no bucket privado `backups` (domingo 21h47, Brasília) e botão "Fazer backup agora". | `CRON_SECRET` |

**Ligações gravadas nos cadastros:** `clientes.ppId` (cliente no Pode Postar), `pessoas.ppId` (membro no Pode Postar, para Sua fila), `clientes.drivePlan` (pasta 2027 no Drive), `clientes.drive` (pasta do cliente). Marcações: `clientes.envios[período]` (checklist e comentários) e `clientes.planilhas["AAAA-MM"]` (revisão e comentários).

## Variáveis de ambiente na Vercel

*Settings → Environment Variables* (marque *Sensitive* nas chaves e faça um *Redeploy* depois de criar ou trocar).

| Variável | Para quê |
|---|---|
| `SUPABASE_URL`, `SUPABASE_ANON_KEY`, `SUPABASE_SERVICE_ROLE_KEY` | Banco e login (entram sozinhas ao ligar o banco ao projeto em *Storage*). |
| `CRON_SECRET` | Backup automático. |
| `SENHA_PADRAO` | Senha do primeiro acesso da equipe, com pelo menos 8 caracteres. Sem ela, liberar e redefinir acessos não funciona. |
| `PODEPOSTAR_TOKEN` | Chave do Pode Postar (token "Sistema Alra", só leitura, criado em Pode Postar → Configurações → MCP → Tokens). Está no nome de quem criou: se essa pessoa sair ou gerar de novo, troque aqui. |
| `GOOGLE_SERVICE_ACCOUNT` | Opcional. JSON inteiro da chave de uma conta de serviço do Google com a Google Drive API ativada. Compartilhe a pasta "CLIENTES ALRA ✨" com o e-mail dela como Leitor. Sem ela, o João marca a planilha à mão. |

## Notificações

O sino avisa só de captações (agendada, atualizada, realizada), comentários do cliente sobre o planejamento e onboarding respondido. Não há mais avisos de pautas, Resumo do dia ou Briefing da semana, e os relatórios diários automáticos foram desligados (os antigos continuam em Dashboards → Relatórios).

## Imagens

O sistema não guarda mais imagens: o conteúdo e as mídias ficam no Pode Postar e no Drive. A limpeza diária de imagens (`api/cron-limpeza.js`) está desligada e não precisa voltar.

## Quem entra

- Administradores iniciais ficam na tabela `admins` (ver `supabase/schema.sql`).
- Os demais entram quando a Diretoria cadastra o e-mail da pessoa em **Configurações → Usuários**.
- Clientes não têm conta: usam os links públicos de onboarding e do portal.
- Times derivados do papel: Diretoria → A, Head → B, demais → C (pode ser fixado no campo `time`).

## Colocar no ar do zero

1. **Banco:** no Supabase, abra *SQL Editor*, rode `supabase/schema.sql` e depois o arquivo de dados.
2. **Vercel:** *Add New → Project*, importe este repositório (framework *Other*) e faça o deploy.
3. **Ligar o banco:** em *Storage*, conecte o banco ao projeto e faça um novo deploy.
4. **Variáveis:** crie as da tabela acima.
5. **Endereço do login:** no Supabase, *Authentication → URL Configuration*: coloque o endereço do site em *Site URL* e em *Redirect URLs*.

## Pendências

- [ ] Deixar este repositório privado no GitHub (hoje está público e o código fica visível).
- [ ] Ligar a leitura das planilhas no Drive (`GOOGLE_SERVICE_ACCOUNT`), se for usar.
- [x] Revisão de segurança do Supabase (15/12/2026, `supabase/seguranca-20261215.sql`): funções internas fora do alcance da API; checagens de acesso só para quem está logado.
- [ ] Ligar a proteção contra senhas vazadas: Supabase → *Authentication → Providers → Email → Prevent use of leaked passwords* (pode exigir plano pago).

## Histórico

| Data | O quê |
|---|---|
| out/2026 | Reorganização por times; versão anterior no branch `v1-estavel`; cópia do banco na tabela `docs_backup_20261023`. |
| 25/11/2026 | Decisão: o conteúdo vai para o Pode Postar. |
| 14/12/2026 | Pauta da equipe, Calendário, Aprovações, Publicações e Kanban saem do menu. Início ganha o dashboard do Pode Postar, o checklist automático e o Escopo × entregue. Nova aba Revisão de planilhas. |
| 15/12/2026 | Visão única para a equipe, alertas do Pode Postar, comentários no checklist e nas planilhas, limpeza das notificações, visual novo. |
