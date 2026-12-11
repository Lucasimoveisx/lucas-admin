# Administração de Locações — Clone Standalone (Lucas Imóveis X)

Clone fora do Muse do Dashboard de Administração: app web próprio, com
link para abrir no Safari/celular de cada pessoa, login próprio por papel
e banco de dados no Supabase.

**Começa com o banco vazio.** Nenhum imóvel, contrato, pessoa ou chave Pix
vem cadastrado — você cadastra tudo do zero, com os dados reais.

## O que tem

- **3 áreas:** administrador (Lucas, responsável, + Alice), locador
  (proprietário — só os próprios imóveis, recebimentos, repasses e
  chamados) e inquilino (só o próprio contrato, cobranças com Pix e
  chamados). O Portal do Inquilino entra só com o código do contrato.
- **Login** por e-mail e senha (Supabase Auth), sessão, e bloqueio após
  5 erros por 15 minutos (login e código do portal).
- **Convites:** o Lucas gera um código (vale 7 dias, uso único) na aba
  **Gerenciador de acessos** e manda o link — a pessoa cria a própria conta
  com e-mail e senha (mínimo 8 caracteres, letra e número) e o perfil
  nasce com o papel do convite (administração, locador ou inquilino).
  O Lucas **não precisa criar a conta de ninguém** — só a primeira
  conta dele, de responsável. O Portal do Inquilino continua separado:
  entra só com o código do contrato, sem criar conta.
- **Gerenciador de acessos:** todos os usuários numa só tela — nome,
  e-mail, papel, ativo/inativo e último acesso — com reenvio de convite,
  e-mail de redefinição de senha e ativar/desativar. Trocar a senha de
  outra pessoa diretamente não é possível daqui (exige Edge Function
  com `service_role`).
- **Ver como inquilina:** em cada contrato, botão que abre a
  pré-visualização do Portal como a inquilina vê (só leitura — não
  paga, não abre chamado, não altera nada) e registra na auditoria.
- **Ver como proprietário:** em cada contrato de locação (ativo ou
  aguardando chaves), botão que abre a pré-visualização da área do
  proprietário como ele vê (só leitura — não edita, não cria, não
  altera nada) e registra na auditoria. Se a conta do proprietário
  ainda não foi vinculada, a prévia mostra só este contrato e avisa.
- **Anexos de contrato:** na aba **Anexos**, os PDFs dos contratos ficam
  guardados numa pasta por inquilina, só a administração vê. O PDF é
  lido no navegador com pdf.js (nada vai para serviço externo) e o
  sistema preenche imóvel e contrato — com tela de revisão e validações
  (caução = 3× aluguel, taxa 10% a partir do 2º aluguel, vigência e
  vencimento) — e nada é salvo sem você confirmar na revisão. A
  comissão da intermediação é mostrada só para conferência. Dá para
  guardar também **termos** (ex.: termo de ciência da moradora, termo
  do armário), de preferência vinculados ao contrato de locação.
- **Vários contratos por imóvel:** um imóvel pode ter locação,
  administração e intermediação ao mesmo tempo, um de cada tipo. Só a
  locação gera cobranças, lembretes, código de portal e eventos de
  chaves/laudo na agenda; administração e intermediação são só
  documentos. Duas locações no mesmo período continuam bloqueadas.
- **Cadastro automático com opção manual:** na revisão da leitura do
  PDF, o botão **Cadastrar automaticamente** cria o imóvel (ou
  reutiliza o que já existe, sem duplicar) e o contrato com o tipo
  detectado, e guarda o anexo vinculado. O contrato nasce desligado
  ("aguardando chaves"). A opção manual — **Salvar anexo e aplicar aos
  formulários** — continua sempre ao lado: a escolha é sua.
- **Interruptor Ativo / Aguardando chaves:** o contrato nasce desligado
  e só vira ativo na entrega das chaves — ligue no formulário ou no
  interruptor da lista de contratos. O interruptor (do contrato e do
  imóvel) sempre pede confirmação ("Tem certeza?") antes de ligar ou
  desligar, para não acontecer por acidente. Só a locação ativa gera cobranças,
  lembretes e portal; a aguardando chaves gera só o evento de entrega
  das chaves na agenda. Imóvel também tem interruptor Ativo/Inativo na
  lista (só marcação: imóvel inativo continua podendo receber contrato).
- **Imóveis e contratos:** cadastro, vigência, dia de vencimento, caução.
- **Taxa de administração:** 10% — só a partir do 2º aluguel recebido
  (configurável por contrato, vale para o painel e para os repasses).
- **Geração mensal:** respeita a vigência do contrato, com pró-rata no
  1º e no último mês. **IPTU é parcela a confirmar** — não gera sozinho
  até você confirmar no imóvel.
- **Pix copia e cola real (BR Code/EMV)** com QR Code e download em PNG,
  chave validada e normalizada por tipo (CPF/CNPJ/telefone/e-mail/
  aleatória). **O boleto bancário é simulado** — sem convênio, não
  compensa em banco. O dinheiro do Pix vai direto para a conta da
  chave Pix do proprietário cadastrado.
- **Chamados** com protocolo, prioridade e classificação pela Lei do
  Inquilinato (arts. 22/23): a administração recebe, classifica e
  direciona — não orça, não contrata e não gerencia obra.
- **Contas de consumo** (luz, água, gás, internet, telefone): leituras
  anterior/atual com datas, consumo e tarifa calculados, vencimento, e
  **calculadora proporcional** em 3 métodos — pró-rata por dias de
  ocupação, por leitura do medidor e por rateio (percentual ou partes) —
  com a conta explicada e registrada.
- **Lembretes por e-mail:** botão liga/desliga geral e por contrato
  (começa **desligado**), dias antes / no dia / dias depois, modelo
  de e-mail editável, prévia do e-mail com fatura, Pix e QR Code,
  e-mail de teste e histórico de envios. O disparo é feito pela Edge
  Function `enviar-lembretes` todo dia às 09:00 pelo Vercel Cron
  (ver abaixo) — para enviar de verdade, falta só a senha de app do
  Gmail nos secrets da função.
- **Backup:** exportar JSON com checksum SHA-256 e restaurar com
  conferência de integridade. Senhas e sessões nunca entram no backup.
- **Auditoria:** trilha das operações sensíveis (criar, gerar Pix,
  exportar backup etc.).
- **Segurança (RLS):** cada papel só vê os próprios dados no banco.

## Passo a passo

### 1. Criar o projeto no Supabase

1. Crie uma conta grátis em https://supabase.com e clique em
   **New project**.
2. Escolha um nome (ex.: `lucas-imoveis-admin`) e uma senha forte para
   o banco. Guarde essa senha — ela é do banco, não é login do sistema.
3. Espere o projeto ficar pronto (alguns minutos).

### 2. Rodar as migrations (criar as tabelas)

1. No Supabase, abra **SQL Editor** (menu lateral) > **New query**.
2. Copie todo o conteúdo de `supabase/migrations/0001_initial.sql`
   deste projeto, cole e clique em **Run**.
3. Repita o passo com `supabase/migrations/0002_convites.sql` — é
   ela que cria a tabela `convites` e as funções de validação e
   resgate (`consultar_convite` / `resgatar_convite`). Sem ela, a
   aba de convites mostra "nenhum convite" e o cadastro por código
   não funciona.
4. Repita o passo com `supabase/migrations/0003_tipo_imovel.sql` —
   ela adiciona os tipos de imóvel (apartamento, kitnet, casa,
   sobrado, cobertura, comercial, galpão, terreno) e os campos
   opcionais vagas e quartos. Pode rodar mais de uma vez sem erro.
   O sistema funciona mesmo antes dela: o cadastro de imóvel salva
   sem os campos novos e avisa na tela.
5. Repita o passo com `supabase/migrations/0004_portal_anonimo.sql` —
   ela cria a função `consultar_portal`, que faz o Portal do
   Inquilino funcionar sem login: valida o código do contrato e
   devolve só os dados daquele contrato (cobranças, Pix e chamados).
   Sem ela, o Portal sempre responde "Código inválido". Pode rodar
   mais de uma vez sem erro.
6. Repita o passo com `supabase/migrations/0005_anexos_contrato.sql` —
   ela cria o bucket privado `contratos` (Storage) e a tabela
   `anexos_contrato`, além da coluna `ultimo_acesso` em `profiles`.
   Sem ela, a aba **Anexos** avisa que a pasta ainda não existe e o
   upload não funciona — mas a leitura do PDF e a pré-visualização
   do Portal continuam funcionando. Pode rodar mais de uma vez sem
   erro.
7. Repita o passo com `supabase/migrations/0007_agenda.sql` — ela
   cria as tabelas da agenda (`tarefas_agenda`, `agenda_conclusoes`
   e `agenda_config`). Sem ela, a aba **Agenda** mostra só os eventos
   automáticos e avisa que falta rodá-la — concluir, ignorar, adiar
   e criar tarefas ficam desligados. Pode rodar mais de uma vez sem
   erro.
8. Repita o passo com `supabase/migrations/0008_multiplos_contratos_termos.sql`
   — ela adiciona o tipo do contrato (`locacao`, `administracao`,
   `intermediacao`), o estado "aguardando chaves" e o interruptor
   Ativo/Inativo do imóvel, e libera o tipo "termo" nos anexos. Rode
   ANTES de publicar o código novo. Pode rodar mais de uma vez sem
   erro. Sem ela, o cadastro de contrato salva sem o tipo e avisa na
   tela, e o interruptor do imóvel não funciona.
9. Confira que as tabelas foram criadas em **Table Editor** e que o
   RLS está ativado (as policies estão nas migrations).

> Alternativa com CLI: `npm i -g supabase`, `supabase link --project-ref
> SEU-REF`, `supabase db push`.

### 3. Criar só a primeira conta (a do Lucas, responsável)

O Lucas **não precisa criar a conta de cada pessoa** — só a primeira,
a dele. Todo o resto entra por convite (passo 9).

1. Em **Authentication > Users**, clique em **Add user** e crie o
   usuário do Lucas com e-mail e senha. A senha mínima é de
   8 caracteres, com letra e número.
2. Copie o **UUID** desse usuário.
3. Em **Table Editor > profiles**, crie uma linha com esse UUID
   (`id`), nome, telefone, e-mail e `papel = admin`,
   `responsavel = true`.
4. Só o responsável restaura backup e gerencia acessos.

> Dica: em **Authentication > Providers > Email**, deixe a
> confirmação de e-mail como você preferir. Se ela estiver ligada,
> quem se cadastra por convite confirma o e-mail e depois volta
> com o mesmo código para concluir (o sistema guarda o código e
> mostra o botão "Já confirmei meu e-mail"). Se estiver desligada,
> o cadastro termina na hora.

### 4. Configurar o `.env`

```bash
cp .env.example .env
```

Preencha com os dados do **seu** projeto (Supabase > Project Settings
> API):

```
VITE_SUPABASE_URL=https://SEU-PROJETO.supabase.co
VITE_SUPABASE_ANON_KEY=SUA-CHAVE-ANON-PUBLICA
```

Nunca commite o `.env` nem compartilhe a chave `service_role` — ela
não é usada neste app e nunca vai para o navegador.

### 5. Rodar localmente

```bash
npm install
npm run dev
```

Abra o endereço que aparecer (geralmente http://localhost:5173) e
entre com o e-mail e a senha criados no passo 3.

### 6. Publicar na Vercel

1. Suba este código para um repositório no GitHub (privado).
2. Crie uma conta grátis em https://vercel.com e clique em
   **Add New > Project**, escolha o repositório.
3. Em **Environment Variables**, adicione `VITE_SUPABASE_URL` e
   `VITE_SUPABASE_ANON_KEY` com os mesmos valores do `.env`.
4. Clique em **Deploy**. A Vercel dá um link grátis, ex.:
   `lucas-admin.vercel.app` — esse é o link que você, a Alice, o
   proprietário e a inquilina abrem no celular.

### 7. Ligar um domínio (opcional)

1. Compre um domínio (ex.: Registro.br, cerca de R$ 40/ano).
2. Na Vercel, em **Settings > Domains**, adicione o domínio e siga
   as instruções de DNS que ela mostrar (um registro CNAME).
3. O certificado de segurança (HTTPS) já vem automático.

### 8. Cadastrar os dados reais

Com o sistema no ar, cadastre na aba **Imóveis** e **Contratos** os
dados reais — imóvel, proprietário, inquilino, vigência, aluguel,
conta de recebimento do proprietário com a chave Pix dele — e gere
as cobranças do mês. O código do Portal do Inquilino é gerado
automaticamente no cadastro do contrato.

> Atalho: na aba **Anexos**, leia o PDF do contrato de locação (ou de
> administração) e confirme na revisão — o botão **Cadastrar
> automaticamente** cria o imóvel (ou reutiliza o que já existe) e o
> contrato com o tipo certo, e guarda o PDF na pasta da inquilina. Se
> preferir conferir e digitar, use **Salvar anexo e aplicar aos
> formulários**. O contrato nasce desligado ("aguardando chaves") —
> ligue no interruptor da lista de contratos na entrega das chaves. O
> parcelamento do IPTU (10x de fev a nov) não está escrito no contrato
> — o sistema preenche R$ 60 e você confirma o parcelamento no imóvel.

### 9. Convites — cada pessoa cria a própria conta

1. Entre como Lucas e abra a aba **Gerenciador de acessos**.
2. Clique em **Gerar convite**, escolha o papel:
   - **Inquilino(a):** vincule o contrato dela, se já existir.
   - **Proprietário (locador):** vincule o contrato e/ou o imóvel dele.
   - **Administração:** para a Alice (ou outro administrador).
3. Opcional: preencha o e-mail permitido — aí só esse e-mail pode
   usar o código. Opcional: preencha o nome, que aparece na página
   de cadastro.
4. Copie o link (o botão já copia) e mande para a pessoa por
   WhatsApp ou e-mail — ou use o botão **Reenviar**, que abre o
   e-mail já escrito com o link e o código.
5. A pessoa abre o link (`/convite/CODIGO`), confere o papel e o
   nome do sistema, preenche nome, telefone, e-mail e senha
   (mínimo 8 caracteres, com letra e número) e clica em
   **Criar minha conta**. Pronto: o perfil nasce com o papel do
   convite e o contrato/imóvel vinculado já fica ligado a ela.
6. Na lista de convites você vê o status de cada um — **pendente,
   usado, expirado ou revogado** — e pode copiar o link, reenviar
   ou revogar. Código expirado (7 dias) ou usado não vale mais:
   gere outro.
7. Sem link, a pessoa também pode entrar em
   `/cadastro`, digitar o código e criar a conta por lá.

> Por que o convite é seguro: o código é validado no servidor
> (função `resgatar_convite`), que confere uso único, expiração,
> revogação e e-mail permitido, e só ela cria o perfil — ninguém
> consegue se dar papel de admin digitando uma URL. O envio do
> convite por e-mail, automático, ainda precisa de uma Edge
> Function (veja "O que ainda falta"). Por enquanto, o envio é o
> link copiado / e-mail aberto pelo botão Reenviar.

## Lembretes por e-mail (disparo automático)

Pronto e funcionando — falta só a senha de app do Gmail (passo 1
abaixo). O navegador não envia e-mail sozinho, por isso o disparo
vive no servidor:

- **Rotina:** Edge Function `supabase/functions/enviar-lembretes`,
  todo dia às **09:00** (horário de Brasília) pelo Vercel Cron
  (`api/cron-lembretes.ts`, agendado em `vercel.json` — `0 12 * * *`
  UTC, que é 09:00 em Brasília).
- **Controle:** na aba **Lembretes**, interruptor geral (começa
  **desligado**) e liga/desliga por contrato. Com o geral ou o do
  contrato desligado, nada é enviado. O e-mail só vai para contratos
  com e-mail da inquilina cadastrado — sem e-mail, fica registrado
  como "ignorado" no histórico, com o motivo.
- **Momentos:** dias antes do vencimento, no dia e dias depois, tudo
  configurável; modelo de e-mail (assunto, texto, assinatura)
  editável, com `{{inquilino}}`, `{{imovel}}`, `{{valor}}`,
  `{{vencimento}}` e `{{pix}}`.
- **Fatura no e-mail:** aluguel, condomínio, IPTU e outros da
  competência juntos, total a pagar, Pix copia e cola, QR Code do Pix
  como imagem dentro do e-mail e link do Portal do Inquilino com o
  código do contrato.
- **Sem duplicar:** a função confere `envios_lembrete` antes de
  enviar (cobrança + momento); rodar 2x no mesmo dia não reenvia
  nada. Um e-mail só por contrato + competência por dia.
- **Prévia e teste:** na aba Lembretes, veja o e-mail exatamente
  como a inquilina vai receber (com uma cobrança pendente real, ou
  dados de exemplo se não houver nenhuma) e mande um e-mail de teste
  para adm.lucasimoveisx@gmail.com. O botão "Enviar lembretes de
  hoje" dispara a rotina do dia na hora, sem esperar as 09:00.
- **Histórico:** a aba Lembretes mostra data, para quem, momento,
  status (enviado/erro/ignorado) e o erro, quando houver.

### Para ligar (só o Lucas faz)

1. **Criar a senha de app do Gmail** (a senha normal não serve para
   isso): entre na Conta Google do adm.lucasimoveisx@gmail.com →
   **Segurança** → ative a **verificação em duas etapas** (se ainda
   não estiver ativa) → **Senhas de app** → crie uma com o nome
   "Lucas Admin" → copie o código de 16 caracteres. Guarde esse
   código só para o passo 2 — nunca cole ele em chat, arquivo ou
   código.
2. **Configurar os secrets no Supabase** (Dashboard → projeto
   lucas-imoveis-admin → **Edge Functions** → **Secrets**):
   - `GMAIL_USER` = adm.lucasimoveisx@gmail.com
   - `GMAIL_APP_PASSWORD` = o código de 16 caracteres do passo 1
   - `CRON_SECRET` = uma senha longa inventada por você (o mesmo
     valor vai para a Vercel no passo 3)
3. **Configurar o segredo na Vercel** (Dashboard → projeto
   lucas-admin → **Settings** → **Environment Variables**):
   `CRON_SECRET` com o mesmo valor do passo 2. Sem ele, o
   agendamento não dispara.
4. **Publicar a função** (só precisa uma vez): no Supabase
   Dashboard → **Edge Functions** → **Deploy** da pasta
   `supabase/functions/enviar-lembretes` (ou `supabase functions
   deploy enviar-lembretes` no terminal). O deploy do site na Vercel
   publica sozinho o `api/cron-lembretes.ts` junto com o resto.
5. **Testar:** no painel, aba **Lembretes** → "Enviar e-mail de
   teste para mim" → confira a caixa de entrada do
   adm.lucasimoveisx@gmail.com (e o spam). Se chegar certo, ligue o
   interruptor geral.

Sem a senha de app (passo 1), a função devolve erro claro e não
envia nada — nada é enviado "meio" funcionando.

### Alternativa ao Vercel Cron (pg_cron)

Se preferir agendar direto no banco, dá para usar o pg_cron com
pg_net (no Supabase: Database → Extensions → habilitar `pg_cron` e
`pg_net`):

```sql
select cron.schedule(
  'lembretes-diarios-09h',
  '0 12 * * *',
  $$
  select net.http_post(
    url := 'https://vpxmrbchiifhdthhgydj.supabase.co/functions/v1/enviar-lembretes',
    headers := '{"Content-Type": "application/json", "apikey": "<ANON_KEY>", "x-cron-secret": "<CRON_SECRET>"}'::jsonb,
    body := '{}'::jsonb
  );
  $$
);
```

O Vercel Cron foi o escolhido porque não precisa de SQL no banco e
o plano gratuito da Vercel permite 1 agendamento por dia — exatamente
o que a rotina precisa.

## WhatsApp (semi-automático — sem API oficial)

Não há integração com a API do WhatsApp Business (fica para o
futuro). O que existe é o caminho manual, mas pronto:

- Em cada item de cobrança/lembrete da **Agenda** e em cada cobrança
  pendente do **Financeiro**, o botão **Copiar mensagem do WhatsApp**
  monta o texto pronto — saudação, nome da inquilina, imóvel, valor,
  vencimento, Pix copia e cola e link do Portal (com o código de
  acesso) — usando o mesmo modelo dos lembretes (`config_lembretes`,
  com os placeholders `{{inquilino}}`, `{{imovel}}`, `{{valor}}`,
  `{{vencimento}}`, `{{pix}}`). A mensagem aparece para conferir
  antes, e um toque copia para a área de transferência.
- Depois de colar e enviar na conversa, o botão **Registrar envio
  pelo WhatsApp** grava o envio em `envios_lembrete` com
  `canal = 'whatsapp'`, o momento correspondente
  (antes/dia/depois/manual) e status `enviado`.
- A rotina de e-mail confere `envios_lembrete` por cobrança + momento
  + status `enviado` **sem filtrar por canal**: um lembrete enviado
  por WhatsApp não gera um e-mail duplicado no mesmo momento (e
  vice-versa). A coluna `canal` (migration 0007, default `'email'`)
  não quebra os inserts da rotina de e-mail.

## Agenda (calendário automático)

A aba **Agenda** mostra, dia a dia, tudo que o administrador precisa
fazer — sem ele precisar cadastrar nada. Os eventos nascem das regras
do ciclo mensal e dos dados que já existem:

- **Cobrança:** enviar a cobrança (5 dias úteis antes do vencimento),
  dia do vencimento, tolerância (1 dia) e atraso (a partir do dia 14,
  com multa de 10%, juros de 1%/mês e IPCA).
- **Ciclo mensal:** dia 1º pedir demonstrativos de condomínio/IPTU aos
  proprietários; dias 1–2 gerar as cobranças; 5º dia útil após o
  vencimento enviar o demonstrativo ao proprietário. IPTU só de
  fevereiro a novembro — janeiro e dezembro não têm parcela.
- **Contrato:** entrega de chaves, fim do prazo de contestação do laudo
  (5 dias corridos), reajuste anual pelo índice, aviso de 30 dias e fim
  da vigência.
- **Chamado aberto** (com o responsável pela lei — locador ou
  locatário) e **lembrete de e-mail** (antes, no dia e depois do
  vencimento, conforme a aba Lembretes).

Cada item abre os detalhes com a instrução passo a passo e o atalho
para a tela relacionada. A Visão Geral mostra o resumo ("Hoje na
agenda").

**Tudo é controlável pelo Lucas — nada travado:**

- Tarefas manuais: criar, editar, excluir, concluir e adiar.
- Eventos automáticos: marcar como feito, ignorar e adiar (a regra
  continua existindo; só some das pendentes).
- Interruptores por categoria ("O que aparece na agenda"): desligar
  uma categoria esconde os avisos dela sem apagar nada.
- Filtros por categoria e por contrato; lista de concluídas/ignoradas
  com "Voltar para as pendentes".

Tabelas (migration 0007, só admin vê): `tarefas_agenda`,
`agenda_conclusoes` (feito/ignorado/adiado por chave estável do
evento) e `agenda_config` (categorias desligadas). Sem a migration, a
aba mostra só os eventos automáticos e avisa que falta rodá-la.

## Backup e restauração

- **Exportar:** na aba **Backup & Segurança**, botão **Exportar
  backup** — baixa um JSON com todos os dados e checksum SHA-256.
- **Restaurar:** o app confere integridade e versão antes de qualquer
  coisa. A restauração completa (apagar e reinserir todas as tabelas)
  precisa da `service_role` e deve ser feita por uma Edge Function
  ou pelo SQL Editor — nunca pelo navegador. Guarde o arquivo do
  backup fora do sistema.

## O que ainda falta (para deixar 100%)

- [ ] Criar o projeto Supabase do Lucas e rodar as migrations
      (0001 a 0005 e 0007).
- [ ] Criar só a primeira conta (Lucas, responsável) — o resto
      entra por convite (passo 9).
- [ ] Testar o Portal do Inquilino anônimo com um contrato real:
      digitar o código de 6 caracteres e conferir cobranças, Pix/QR
      e chamados — e conferir que ele NÃO mostra proprietário, taxa
      ou repasses. Limitação conhecida: o código tem 6 caracteres e
      o bloqueio após 5 tentativas erradas é local ao navegador
      (trocar de navegador ou limpar os dados zera o contador) —
      não trate o código como senha forte.
- [x] Edge Function de lembretes por e-mail (rotina diária).
      Falta só a senha de app do Gmail (ver seção Lembretes).
- [ ] Envio automático do convite por e-mail (hoje é copiar o link
      ou abrir o e-mail pelo botão Reenviar — precisa de Edge
      Function com Resend/Gmail para disparar sozinho).
- [ ] Edge Function de restauração de backup com `service_role`.
- [ ] Edge Function para trocar a senha de outro usuário
      diretamente (hoje só por e-mail de redefinição, pelo
      Gerenciador de acessos).
- [ ] Mover o bloqueio de login (5 erros / 15 min) para Edge Function,
      lendo a tabela `tentativas_acesso` (hoje o contador é local,
      no navegador — veja `src/lib/bloqueio.ts`).
- [ ] Testar de ponta a ponta com o primeiro cadastro real: gerar
      cobrança, gerar Pix, ler o QR Code no app do banco e conferir
      beneficiário e valor antes de confirmar.
- [ ] Ligar o domínio, se quiser um link próprio.

## Tecnologias

React 19 + Vite + TypeScript, React Router, Supabase (Postgres + Auth
+ RLS), `qrcode` para o QR Code do Pix e `pdfjs-dist` para ler os PDFs
dos contratos no navegador. Custo inicial: zero nos planos grátis do
Supabase e da Vercel.
