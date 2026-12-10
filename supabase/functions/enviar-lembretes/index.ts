// Edge Function: envio automático de lembretes de vencimento por e-mail (Gmail SMTP).
//
// Modos (POST JSON):
//   {}                          -> rotina diária (cron): envia os lembretes de hoje
//   { "manual": true }          -> "Enviar lembretes de hoje" (painel, fora do agendamento)
//   { "teste": true, "destinatario": "voce@email.com", "cobranca_id": 123 }
//                               -> e-mail de teste para o próprio Lucas (momento 'teste')
//
// Regras:
// - Só envia a rotina/manual se config_lembretes.geral_ativo for true.
//   O modo teste funciona mesmo com o geral desligado (é só uma prévia real).
// - Um e-mail por contrato + competência por dia (aluguel, condomínio e
//   IPTU da mesma competência vão juntos numa só fatura).
// - Nunca duplica: antes de enviar, confere envios_lembrete por
//   cobranca_id + momento com status 'enviado' ou 'ignorado'.
//   Rodar 2x no mesmo dia não reenvia nada.
// - Contratos com lembretes ligados mas sem e-mail da inquilina são
//   registrados como 'ignorado' com o motivo, para aparecer no histórico.
// - Envio via Gmail SMTP (smtp.gmail.com:465, SSL) com os secrets
//   GMAIL_USER e GMAIL_APP_PASSWORD (senha de app do Google — nunca
//   vai para o código; ver README, seção "Lembretes por e-mail").
// - Autorização: o agendador manda o header x-cron-secret com o valor
//   do secret CRON_SECRET; o painel manda o JWT do admin logado
//   (Authorization Bearer) e a função confere papel = 'admin' no banco.
//
// Deploy: Supabase Dashboard -> Edge Functions -> Deploy (ou `supabase
// functions deploy enviar-lembretes`), depois configurar os Secrets
// GMAIL_USER, GMAIL_APP_PASSWORD e CRON_SECRET.

import { createClient, type SupabaseClient } from "npm:@supabase/supabase-js@2.120.0";
import nodemailer from "npm:nodemailer@6.10.1";
import QRCode from "npm:qrcode@1.5.4";

const PORTAL_URL = "https://lucas-admin.vercel.app/portal";
const ROTULO_TIPO: Record<string, string> = {
  aluguel: "Aluguel",
  condominio: "Condomínio",
  iptu: "IPTU",
  consumo: "Consumo",
  outros: "Outros",
};

type Momento = "antes" | "dia" | "depois";

interface ConfigLembretes {
  id: number;
  geral_ativo: boolean;
  dias_antes: number;
  enviar_no_dia: boolean;
  dias_depois: number;
  assunto: string;
  corpo: string;
  assinatura: string;
}

interface Cobranca {
  id: number;
  contrato_id: number;
  competencia: string;
  tipo: string;
  descricao: string;
  valor: number;
  vencimento: string;
  status: string;
}

interface Contrato {
  id: number;
  imovel_id: number;
  inquilino_nome: string;
  inquilino_email: string | null;
  codigo_portal: string | null;
  lembretes_ativos: boolean;
  status: string;
}

interface Boleto {
  id: number;
  cobranca_id: number | null;
  pix_copia_cola: string | null;
  status: string;
}

// ------------------------------------------------------------------ datas
/** Hoje em YYYY-MM-DD no fuso de São Paulo (o servidor roda em UTC). */
export function hojeSaoPaulo(): string {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "America/Sao_Paulo",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(new Date());
}

/** Soma N dias a uma data YYYY-MM-DD e devolve YYYY-MM-DD. Conta em UTC
 * para não depender do fuso do servidor. */
export function somarDiasISO(iso: string, dias: number): string {
  const [ano, mes, dia] = iso.slice(0, 10).split("-").map(Number);
  const d = new Date(Date.UTC(ano, mes - 1, dia + dias));
  return d.toISOString().slice(0, 10);
}

/**
 * Qual momento se aplica a esta cobrança hoje (null = nenhum).
 * Prioridade: 'dia' ganha de 'antes' e 'depois' quando caem no mesmo dia
 * (ex.: dias_antes = 0 ou dias_depois = 0).
 */
export function momentoDaCobranca(
  vencimento: string,
  cfg: { dias_antes: number; enviar_no_dia: boolean; dias_depois: number },
  hoje: string,
): Momento | null {
  if (vencimento === hoje && cfg.enviar_no_dia) return "dia";
  if (somarDiasISO(vencimento, -Number(cfg.dias_antes)) === hoje) return "antes";
  if (somarDiasISO(vencimento, Number(cfg.dias_depois)) === hoje) return "depois";
  return null;
}

// ------------------------------------------------------------------ texto
/** "1820" -> "1.820,00" (sem o "R$": o modelo já traz o "R$"). */
export function formatarValor(valor: number): string {
  return Number(valor).toLocaleString("pt-BR", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
}

/** "2027-01-12" -> "12/01/2027". */
export function formatarDataBR(iso: string): string {
  const m = iso.slice(0, 10).match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!m) return iso;
  return `${m[3]}/${m[2]}/${m[1]}`;
}

/** Troca {{inquilino}}, {{imovel}}, {{valor}}, {{vencimento}} e {{pix}}. */
export function aplicarModelo(
  texto: string,
  vars: Record<string, string>,
): string {
  let out = texto;
  for (const [chave, valor] of Object.entries(vars)) {
    out = out.split(`{{${chave}}}`).join(valor);
  }
  return out;
}

function esc(s: string): string {
  return s
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

export interface DadosEmail {
  inquilino: string;
  imovel: string;
  competencia: string;
  vencimento: string; // YYYY-MM-DD da cobrança principal
  itens: Cobranca[];
  totalAPagar: number;
  pix: string | null;
  codigoPortal: string | null;
}

export interface EmailMontado {
  assunto: string;
  html: string;
  texto: string;
}

/**
 * Monta o e-mail a partir do modelo salvo + a fatura da competência.
 * O QR Code vai como imagem inline (cid:qrcode-pix) quando há Pix;
 * o anexo com esse CID é criado na hora de enviar.
 * (O painel tem a mesma montagem em src/lib/emailLembrete.ts para a
 * prévia — ao mudar o layout aqui, mude lá também.)
 */
export function montarEmail(
  cfg: ConfigLembretes,
  dados: DadosEmail,
): EmailMontado {
  const vars = {
    inquilino: dados.inquilino,
    imovel: dados.imovel,
    valor: formatarValor(dados.totalAPagar),
    vencimento: formatarDataBR(dados.vencimento),
    pix: dados.pix ?? "Pix ainda não gerado — gere o boleto no painel.",
  };
  const assunto = aplicarModelo(cfg.assunto, vars);
  const corpo = aplicarModelo(cfg.corpo, vars);

  const linhas = dados.itens
    .map((c) => {
      const pago = c.status === "pago";
      return `<tr><td>${esc(ROTULO_TIPO[c.tipo] ?? c.tipo)}</td><td>${esc(c.descricao)}</td><td style="text-align:right">R$ ${formatarValor(Number(c.valor))}</td><td style="text-align:right">${pago ? "Pago" : "A pagar"}</td></tr>`;
    })
    .join("");

  const pixHtml = dados.pix
    ? `<h3 style="margin:16px 0 8px">Pague com Pix</h3>
<p style="margin:0 0 8px">Escaneie o QR Code com o app do seu banco:</p>
<p style="margin:0 0 8px"><img src="cid:qrcode-pix" alt="QR Code Pix" width="220" height="220"></p>
<p style="margin:0 0 4px">Ou copie o código Pix (copia e cola):</p>
<p style="margin:0;background:#f2f2f2;padding:8px;word-break:break-all;font-family:monospace;font-size:12px">${esc(dados.pix)}</p>`
    : `<h3 style="margin:16px 0 8px">Pagamento</h3>
<p style="margin:0">O Pix desta cobrança ainda não foi gerado. Fale com a administração para receber o código Pix.</p>`;

  const portalHtml = dados.codigoPortal
    ? `<p style="margin:16px 0 0">Acompanhe suas cobranças no Portal do Inquilino: <a href="${PORTAL_URL}">${PORTAL_URL}</a><br>Seu código de acesso é <strong>${esc(dados.codigoPortal)}</strong>.</p>`
    : `<p style="margin:16px 0 0">Acompanhe suas cobranças no Portal do Inquilino: <a href="${PORTAL_URL}">${PORTAL_URL}</a></p>`;

  const html = `<div style="font-family:Arial,sans-serif;font-size:14px;color:#222;max-width:560px">
<p>${esc(corpo).replace(/\n/g, "<br>")}</p>
<h3 style="margin:16px 0 8px">Fatura — competência ${esc(dados.competencia)} (vencimento ${formatarDataBR(dados.vencimento)})</h3>
<table style="width:100%;border-collapse:collapse">
<thead><tr><th style="text-align:left;border-bottom:1px solid #ccc;padding:4px 0">Item</th><th style="text-align:left;border-bottom:1px solid #ccc;padding:4px 0">Descrição</th><th style="text-align:right;border-bottom:1px solid #ccc;padding:4px 0">Valor</th><th style="text-align:right;border-bottom:1px solid #ccc;padding:4px 0">Situação</th></tr></thead>
<tbody>${linhas}</tbody>
<tfoot><tr><td colspan="2" style="padding:8px 0 0"><strong>Total a pagar</strong></td><td style="text-align:right;padding:8px 0 0"><strong>R$ ${formatarValor(dados.totalAPagar)}</strong></td><td></td></tr></tfoot>
</table>
${pixHtml}
${portalHtml}
<p style="margin:16px 0 0;color:#555">${esc(cfg.assinatura)}</p>
</div>`;

  const textoItens = dados.itens
    .map((c) => `- ${ROTULO_TIPO[c.tipo] ?? c.tipo}: ${c.descricao} — R$ ${formatarValor(Number(c.valor))} (${c.status === "pago" ? "Pago" : "A pagar"})`)
    .join("\n");
  const texto = `${corpo}

Fatura — competência ${dados.competencia} (vencimento ${formatarDataBR(dados.vencimento)})
${textoItens}
Total a pagar: R$ ${formatarValor(dados.totalAPagar)}
${dados.pix ? `\nPix copia e cola:\n${dados.pix}` : "\nO Pix desta cobrança ainda não foi gerado."}
\nPortal do Inquilino: ${PORTAL_URL}${dados.codigoPortal ? ` (seu código: ${dados.codigoPortal})` : ""}
\n${cfg.assinatura}`;

  return { assunto, html, texto };
}

// ------------------------------------------------------------------ e-mail
function criarTransportador() {
  const user = Deno.env.get("GMAIL_USER");
  const pass = Deno.env.get("GMAIL_APP_PASSWORD");
  if (!user || !pass) {
    throw new Error(
      "Falta configurar a senha de app do Gmail: defina os secrets GMAIL_USER e GMAIL_APP_PASSWORD na Edge Function (Supabase Dashboard → Edge Functions → Secrets). Sem eles, nenhum e-mail é enviado.",
    );
  }
  return {
    transporter: nodemailer.createTransport({
      host: "smtp.gmail.com",
      port: 465,
      secure: true,
      auth: { user, pass },
    }),
    from: user,
  };
}

async function enviarEmail(
  para: string,
  email: EmailMontado,
  qrDataUrl: string | null,
): Promise<void> {
  const { transporter, from } = criarTransportador();
  const anexos = qrDataUrl
    ? [{
      filename: "pix-qrcode.png",
      content: qrDataUrl.split(",")[1],
      encoding: "base64",
      cid: "qrcode-pix",
    }]
    : [];
  await transporter.sendMail({
    from: `"Lucas Imóveis X" <${from}>`,
    to: para,
    subject: email.assunto,
    text: email.texto,
    html: email.html,
    attachments: anexos,
  });
}

async function qrDoPix(pix: string | null): Promise<string | null> {
  if (!pix) return null;
  try {
    return await QRCode.toDataURL(pix, {
      errorCorrectionLevel: "M",
      margin: 2,
      width: 320,
    });
  } catch {
    return null; // sem QR, o e-mail segue com o copia e cola
  }
}

// ------------------------------------------------------------------ auth
const CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers":
    "authorization, x-client-info, apikey, content-type, x-cron-secret",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...CORS, "Content-Type": "application/json" },
  });
}

/** Agendador (x-cron-secret) ou admin logado (JWT). Qualquer outro: 401. */
async function autorizar(req: Request, admin: SupabaseClient) {
  const cronSecret = Deno.env.get("CRON_SECRET");
  const recebido = req.headers.get("x-cron-secret");
  if (cronSecret && recebido && recebido === cronSecret) {
    return { origem: "cron" as const };
  }
  const auth = req.headers.get("authorization") ?? "";
  const token = auth.replace(/^Bearer\s+/i, "");
  if (token) {
    const { data } = await admin.auth.getUser(token);
    if (data.user) {
      const { data: perfil } = await admin
        .from("profiles")
        .select("papel")
        .eq("id", data.user.id)
        .single();
      if (perfil?.papel === "admin") return { origem: "painel" as const };
    }
  }
  return null;
}

// ------------------------------------------------------------------ rotina
interface Resumo {
  modo: string;
  enviados: number;
  erros: number;
  ignorados: number;
  detalhes: Array<{
    cobranca_id: number | null;
    contrato_id: number | null;
    destinatario: string;
    momento: string;
    status: string;
    erro?: string;
  }>;
}

if (import.meta.main) {
Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: CORS });
  if (req.method !== "POST") return json({ ok: false, erro: "Use POST." }, 405);

  const url = Deno.env.get("SUPABASE_URL");
  const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  if (!url || !serviceKey) {
    return json({ ok: false, erro: "Supabase não configurado na função." }, 500);
  }
  const admin = createClient(url, serviceKey, {
    auth: { autoRefreshToken: false, persistSession: false },
  });

  const auth = await autorizar(req, admin);
  if (!auth) {
    return json({ ok: false, erro: "Não autorizado." }, 401);
  }

  const body = await req.json().catch(() => ({})) as {
    teste?: boolean;
    manual?: boolean;
    destinatario?: string;
    cobranca_id?: number;
  };
  const modo = body.teste ? "teste" : body.manual ? "manual" : "cron";

  try {
    const { data: cfg } = await admin
      .from("config_lembretes")
      .select("*")
      .limit(1)
      .single();
    const config = cfg as ConfigLembretes | null;

    // ---------------- modo teste: prévia real, só para o próprio Lucas
    if (body.teste) {
      const destinatario = (body.destinatario || "").trim() ||
        Deno.env.get("GMAIL_USER") || "";
      if (!destinatario) {
        return json({
          ok: false,
          erro: "Informe o e-mail de destino do teste.",
        }, 400);
      }
      if (!config) {
        return json({
          ok: false,
          erro: "Ainda não há ajustes de lembrete salvos. Salve os ajustes na aba Lembretes antes de testar.",
        }, 400);
      }
      let dados: DadosEmail;
      let cobrancaId: number | null = null;
      let contratoId: number | null = null;
      if (body.cobranca_id) {
        const { data: cob } = await admin
          .from("cobrancas")
          .select("*")
          .eq("id", Number(body.cobranca_id))
          .single();
        if (!cob) {
          return json({ ok: false, erro: "Cobrança não encontrada." }, 400);
        }
        const c = cob as Cobranca;
        cobrancaId = c.id;
        contratoId = c.contrato_id;
        const { data: cont } = await admin
          .from("contratos")
          .select("*")
          .eq("id", c.contrato_id)
          .single();
        const { data: imv } = await admin
          .from("imoveis")
          .select("*")
          .eq("id", (cont as Contrato | null)?.imovel_id ?? -1)
          .single();
        const { data: itens } = await admin
          .from("cobrancas")
          .select("*")
          .eq("contrato_id", c.contrato_id)
          .eq("competencia", c.competencia)
          .neq("status", "cancelado")
          .order("id");
        const { data: bol } = await admin
          .from("boletos")
          .select("*")
          .eq("cobranca_id", c.id)
          .eq("status", "ativo")
          .not("pix_copia_cola", "is", null)
          .limit(1)
          .single();
        const lista = (itens ?? []) as Cobranca[];
        dados = {
          inquilino: (cont as Contrato | null)?.inquilino_nome ?? "Inquilino(a)",
          imovel: (imv as { titulo?: string } | null)?.titulo ?? "Imóvel",
          competencia: c.competencia,
          vencimento: c.vencimento,
          itens: lista,
          totalAPagar: lista
            .filter((i) => i.status !== "pago")
            .reduce((s, i) => s + Number(i.valor), 0),
          pix: (bol as Boleto | null)?.pix_copia_cola ?? null,
          codigoPortal: (cont as Contrato | null)?.codigo_portal ?? null,
        };
      } else {
        // Sem cobrança escolhida: exemplo claro, para ver o layout.
        dados = {
          inquilino: "Maria da Silva (exemplo)",
          imovel: "Ap. 307 — Residencial Algodoeiro (exemplo)",
          competencia: "2027-01",
          vencimento: somarDiasISO(hojeSaoPaulo(), 5),
          itens: [
            { id: 0, contrato_id: 0, competencia: "2027-01", tipo: "aluguel", descricao: "Aluguel mensal", valor: 1820, vencimento: somarDiasISO(hojeSaoPaulo(), 5), status: "pendente" },
            { id: 0, contrato_id: 0, competencia: "2027-01", tipo: "condominio", descricao: "Condomínio ordinário", valor: 420, vencimento: somarDiasISO(hojeSaoPaulo(), 5), status: "pendente" },
          ],
          totalAPagar: 2240,
          pix: null,
          codigoPortal: "ABC123",
        };
      }
      const email = montarEmail(config, dados);
      const qr = await qrDoPix(dados.pix);
      let status = "enviado";
      let erro: string | undefined;
      try {
        await enviarEmail(destinatario, email, qr);
      } catch (e) {
        status = "erro";
        erro = e instanceof Error ? e.message : String(e);
      }
      await admin.from("envios_lembrete").insert({
        cobranca_id: cobrancaId,
        contrato_id: contratoId,
        destinatario,
        momento: "teste",
        status,
        erro: erro ?? null,
      });
      if (status === "erro") {
        return json({ ok: false, modo, erro }, 500);
      }
      return json({ ok: true, modo, enviados: 1, para: destinatario });
    }

    // ---------------- rotina / manual: só com o geral ligado
    if (!config || !config.geral_ativo) {
      return json({
        ok: true,
        modo,
        enviados: 0,
        erros: 0,
        ignorados: 0,
        motivo: "Envio geral desligado — ligue o interruptor na aba Lembretes para enviar.",
        detalhes: [],
      });
    }
    const hoje = hojeSaoPaulo();
    const resumo: Resumo = { modo, enviados: 0, erros: 0, ignorados: 0, detalhes: [] };

    const { data: contratosData } = await admin
      .from("contratos")
      .select("*")
      .eq("status", "ativo")
      .eq("lembretes_ativos", true);
    const contratos = (contratosData ?? []) as Contrato[];
    if (!contratos.length) {
      return json({ ...resumo, ok: true, motivo: "Nenhum contrato com lembretes ligados." });
    }
    const contratoIds = contratos.map((c) => c.id);

    const { data: cobrancasData } = await admin
      .from("cobrancas")
      .select("*")
      .in("contrato_id", contratoIds)
      .eq("status", "pendente");
    const pendentes = (cobrancasData ?? []) as Cobranca[];

    // Já processadas hoje (enviado/ignorado): não reenviar nem duplicar.
    const { data: jaData } = await admin
      .from("envios_lembrete")
      .select("cobranca_id, momento, status")
      .in("cobranca_id", pendentes.map((c) => c.id))
      .in("status", ["enviado", "ignorado"]);
    const jaProcessadas = new Set(
      ((jaData ?? []) as Array<{ cobranca_id: number; momento: string }>).map(
        (r) => `${r.cobranca_id}|${r.momento}`,
      ),
    );

    // Agrupa por contrato + competência: um e-mail só por fatura.
    const grupos = new Map<string, Cobranca[]>();
    for (const c of pendentes) {
      const chave = `${c.contrato_id}|${c.competencia}`;
      const lista = grupos.get(chave) ?? [];
      lista.push(c);
      grupos.set(chave, lista);
    }

    const { data: imoveisData } = await admin
      .from("imoveis")
      .select("id, titulo")
      .in("id", contratos.map((c) => c.imovel_id));
    const tituloImovel = new Map<number, string>(
      ((imoveisData ?? []) as Array<{ id: number; titulo: string }>).map((i) => [i.id, i.titulo]),
    );

    const todasCobrancasIds = pendentes.map((c) => c.id);
    const { data: boletosData } = await admin
      .from("boletos")
      .select("*")
      .in("cobranca_id", todasCobrancasIds)
      .eq("status", "ativo")
      .not("pix_copia_cola", "is", null);
    const boletoPorCobranca = new Map<number, Boleto>();
    for (const b of (boletosData ?? []) as Boleto[]) {
      if (b.cobranca_id != null && !boletoPorCobranca.has(b.cobranca_id)) {
        boletoPorCobranca.set(b.cobranca_id, b);
      }
    }

    for (const [chave, itens] of grupos) {
      const [contratoIdStr] = chave.split("|");
      const contratoId = Number(contratoIdStr);
      const contrato = contratos.find((c) => c.id === contratoId);
      if (!contrato) continue;
      // Momento do grupo: 'dia' ganha de 'antes' e 'depois'.
      const momentos = itens
        .map((c) => momentoDaCobranca(c.vencimento, config, hoje))
        .filter((m): m is Momento => m !== null);
      if (!momentos.length) continue;
      const momento: Momento = momentos.includes("dia")
        ? "dia"
        : momentos.includes("antes")
        ? "antes"
        : "depois";
      const gatilho = itens.find((c) =>
        momentoDaCobranca(c.vencimento, config, hoje) === momento
      ) ?? itens[0];

      // Já enviado/ignorado para alguma cobrança do grupo neste momento?
      if (itens.some((c) => jaProcessadas.has(`${c.id}|${momento}`))) continue;

      const emailDestino = (contrato.inquilino_email || "").trim();
      if (!emailDestino) {
        await admin.from("envios_lembrete").insert({
          cobranca_id: gatilho.id,
          contrato_id: contrato.id,
          destinatario: "(sem e-mail cadastrado)",
          momento,
          status: "ignorado",
          erro: "Contrato com lembretes ligados, mas sem e-mail da inquilina cadastrado. Cadastre o e-mail no contrato.",
        });
        resumo.ignorados++;
        resumo.detalhes.push({
          cobranca_id: gatilho.id,
          contrato_id: contrato.id,
          destinatario: "(sem e-mail cadastrado)",
          momento,
          status: "ignorado",
          erro: "Sem e-mail da inquilina.",
        });
        continue;
      }

      // Fatura completa da competência (inclui itens já pagos, marcados).
      const { data: faturaData } = await admin
        .from("cobrancas")
        .select("*")
        .eq("contrato_id", contrato.id)
        .eq("competencia", gatilho.competencia)
        .neq("status", "cancelado")
        .order("id");
      const fatura = (faturaData ?? []) as Cobranca[];
      const total = fatura
        .filter((i) => i.status !== "pago")
        .reduce((s, i) => s + Number(i.valor), 0);
      const boleto = boletoPorCobranca.get(gatilho.id) ??
        itens.map((i) => boletoPorCobranca.get(i.id)).find(Boolean) ??
        null;
      const pix = boleto?.pix_copia_cola ?? null;

      const email = montarEmail(config, {
        inquilino: contrato.inquilino_nome,
        imovel: tituloImovel.get(contrato.imovel_id) ?? "Imóvel",
        competencia: gatilho.competencia,
        vencimento: gatilho.vencimento,
        itens: fatura,
        totalAPagar: total,
        pix,
        codigoPortal: contrato.codigo_portal,
      });
      const qr = await qrDoPix(pix);
      let status = "enviado";
      let erro: string | undefined;
      try {
        await enviarEmail(emailDestino, email, qr);
        resumo.enviados++;
      } catch (e) {
        status = "erro";
        erro = e instanceof Error ? e.message : String(e);
        resumo.erros++;
      }
      await admin.from("envios_lembrete").insert({
        cobranca_id: gatilho.id,
        contrato_id: contrato.id,
        destinatario: emailDestino,
        momento,
        status,
        erro: erro ?? null,
      });
      resumo.detalhes.push({
        cobranca_id: gatilho.id,
        contrato_id: contrato.id,
        destinatario: emailDestino,
        momento,
        status,
        erro,
      });
    }

    return json({ ok: true, ...resumo });
  } catch (e) {
    const msg = e instanceof Error ? e.message : String(e);
    return json({ ok: false, modo, erro: msg }, 500);
  }
});
}
