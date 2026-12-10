// Testes das regras puras da função (sem banco e sem SMTP).
// Rodar: deno test --allow-net --allow-env
import { assertEquals, assertStringIncludes } from "jsr:@std/assert@1";
import {
  somarDiasISO,
  momentoDaCobranca,
  aplicarModelo,
  formatarValor,
  formatarDataBR,
  montarEmail,
  hojeSaoPaulo,
} from "./index.ts";
import QRCode from "qrcode";

const CFG = {
  id: 1,
  geral_ativo: true,
  dias_antes: 5,
  enviar_no_dia: true,
  dias_depois: 1,
  assunto: "Lembrete — {{imovel}} vence {{vencimento}}",
  corpo: "Olá {{inquilino}}, o aluguel de {{imovel}} no valor de R$ {{valor}} vence em {{vencimento}}. Pix copia e cola: {{pix}}",
  assinatura: "Lucas Imóveis X — Administração de Locações",
};

Deno.test("hojeSaoPaulo devolve YYYY-MM-DD", () => {
  assertEquals(/^\d{4}-\d{2}-\d{2}$/.test(hojeSaoPaulo()), true);
});

Deno.test("somarDiasISO atravessa mês e ano", () => {
  assertEquals(somarDiasISO("2027-01-12", -5), "2027-01-07");
  assertEquals(somarDiasISO("2027-01-01", -1), "2026-12-31");
  assertEquals(somarDiasISO("2027-01-12", 1), "2027-01-13");
  assertEquals(somarDiasISO("2026-12-31", 1), "2027-01-01");
});

Deno.test("momentoDaCobranca: antes / dia / depois / nenhum", () => {
  assertEquals(momentoDaCobranca("2027-01-12", CFG, "2027-01-07"), "antes");
  assertEquals(momentoDaCobranca("2027-01-12", CFG, "2027-01-12"), "dia");
  assertEquals(momentoDaCobranca("2027-01-12", CFG, "2027-01-13"), "depois");
  assertEquals(momentoDaCobranca("2027-01-12", CFG, "2027-01-08"), null);
  assertEquals(momentoDaCobranca("2027-01-12", CFG, "2027-01-14"), null);
});

Deno.test("momentoDaCobranca: 'dia' ganha quando dias_antes/dias_depois é 0", () => {
  const cfg0 = { ...CFG, dias_antes: 0, dias_depois: 0 };
  assertEquals(momentoDaCobranca("2027-01-12", cfg0, "2027-01-12"), "dia");
});

Deno.test("momentoDaCobranca: sem enviar_no_dia, o dia do vencimento não dispara", () => {
  const cfg = { ...CFG, enviar_no_dia: false };
  assertEquals(momentoDaCobranca("2027-01-12", cfg, "2027-01-12"), null);
  assertEquals(momentoDaCobranca("2027-01-12", cfg, "2027-01-07"), "antes");
});

Deno.test("aplicarModelo troca todos os placeholders", () => {
  assertEquals(
    aplicarModelo("Olá {{inquilino}}, {{imovel}} R$ {{valor}} em {{vencimento}}: {{pix}}", {
      inquilino: "Suelyn",
      imovel: "Ap. 307",
      valor: "2.240,00",
      vencimento: "12/01/2027",
      pix: "00020126PIX",
    }),
    "Olá Suelyn, Ap. 307 R$ 2.240,00 em 12/01/2027: 00020126PIX",
  );
});

Deno.test("formatarValor e formatarDataBR em pt-BR", () => {
  assertEquals(formatarValor(2240), "2.240,00");
  assertEquals(formatarValor(1820.5), "1.820,50");
  assertEquals(formatarDataBR("2027-01-12"), "12/01/2027");
});

Deno.test("montarEmail: fatura, total, Pix, QR (cid) e portal", () => {
  const email = montarEmail(CFG, {
    inquilino: "Suelyn Damaceno da Silva",
    imovel: "Ap. 307 — Residencial Algodoeiro",
    competencia: "2027-01",
    vencimento: "2027-01-12",
    itens: [
      { id: 1, contrato_id: 1, competencia: "2027-01", tipo: "aluguel", descricao: "Aluguel mensal", valor: 1820, vencimento: "2027-01-12", status: "pendente" },
      { id: 2, contrato_id: 1, competencia: "2027-01", tipo: "condominio", descricao: "Condomínio ordinário", valor: 420, vencimento: "2027-01-12", status: "pendente" },
    ],
    totalAPagar: 2240,
    pix: "00020126580014BR.GOV.BCB.PIX0136123e4567",
    codigoPortal: "ABC123",
  });
  assertEquals(email.assunto, "Lembrete — Ap. 307 — Residencial Algodoeiro vence 12/01/2027");
  assertStringIncludes(email.html, "R$ 1.820,00");
  assertStringIncludes(email.html, "R$ 420,00");
  assertStringIncludes(email.html, "R$ 2.240,00");
  assertStringIncludes(email.html, "cid:qrcode-pix");
  assertStringIncludes(email.html, "00020126580014BR.GOV.BCB.PIX0136123e4567");
  assertStringIncludes(email.html, "https://lucas-admin.vercel.app/portal");
  assertStringIncludes(email.html, "ABC123");
  assertStringIncludes(email.texto, "Total a pagar: R$ 2.240,00");
});

Deno.test("montarEmail: sem Pix, avisa que o Pix ainda não foi gerado", () => {
  const email = montarEmail(CFG, {
    inquilino: "Suelyn",
    imovel: "Ap. 307",
    competencia: "2027-01",
    vencimento: "2027-01-12",
    itens: [
      { id: 1, contrato_id: 1, competencia: "2027-01", tipo: "aluguel", descricao: "Aluguel mensal", valor: 1820, vencimento: "2027-01-12", status: "pendente" },
    ],
    totalAPagar: 1820,
    pix: null,
    codigoPortal: null,
  });
  assertStringIncludes(email.html, "Pix desta cobrança ainda não foi gerado");
  assertEquals(email.html.includes("cid:qrcode-pix"), false);
});

Deno.test("QR Code do Pix gera data URL PNG válida", async () => {
  const url = await QRCode.toDataURL("00020126580014BR.GOV.BCB.PIX0136123e4567", {
    errorCorrectionLevel: "M",
    margin: 2,
    width: 320,
  });
  assertEquals(url.startsWith("data:image/png;base64,"), true);
  assertEquals(url.length > 1000, true);
});
