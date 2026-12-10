// Vercel Cron (plano Hobby: 1x por dia) — chama a Edge Function
// enviar-lembretes todo dia às 09:00 de Brasília (12:00 UTC, ver
// vercel.json). A Vercel manda Authorization: Bearer <CRON_SECRET>
// automaticamente quando a variável CRON_SECRET existe no projeto;
// sem ela, ninguém dispara por aqui. O mesmo valor de CRON_SECRET
// precisa estar nos Secrets da Edge Function no Supabase, porque
// este endpoint repassa o segredo no header x-cron-secret.
//
// Para testar à mão (sem esperar o agendamento): chame a URL com o
// header Authorization: Bearer <CRON_SECRET>.

export default async function handler(req: Request): Promise<Response> {
  const secret = process.env.CRON_SECRET;
  const auth = req.headers.get("authorization");
  if (!secret || auth !== `Bearer ${secret}`) {
    return new Response("Não autorizado.", { status: 401 });
  }

  const supabaseUrl =
    process.env.SUPABASE_URL ?? process.env.VITE_SUPABASE_URL;
  const anonKey =
    process.env.SUPABASE_ANON_KEY ?? process.env.VITE_SUPABASE_ANON_KEY;
  if (!supabaseUrl || !anonKey) {
    return new Response("Supabase não configurado na Vercel.", {
      status: 500,
    });
  }

  const resp = await fetch(`${supabaseUrl}/functions/v1/enviar-lembretes`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      apikey: anonKey,
      "x-cron-secret": secret,
    },
    body: JSON.stringify({}),
  });
  const texto = await resp.text();
  return new Response(texto, {
    status: resp.status,
    headers: { "Content-Type": "application/json" },
  });
}
