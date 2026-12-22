import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { resumoCaucao } from '../src/lib/caucao.ts'
import { competenciaDoVencimento, metodoCondominioDe } from '../src/lib/condominio.ts'
import { chamadoAtrasado } from '../src/lib/chamados.ts'

// Caução: fonte única, só parcela depositada do mesmo contrato conta.
assert.deepEqual(
  resumoCaucao({ id: 1, caucao_valor: 5460 }, [
    { contrato_id: 1, status: 'depositada', valor: 1460 },
    { contrato_id: 1, status: 'depositada', valor: 2000 },
    { contrato_id: 1, status: 'prevista', valor: 2000 },
    { contrato_id: 2, status: 'depositada', valor: 9999 },
  ]),
  { total: 5460, depositado: 3460, falta: 2000, excedente: 0, quitada: false },
)
assert.equal(resumoCaucao({ id: 1, caucao_valor: 100 }, [{ contrato_id: 1, status: 'depositada', valor: 120 }]).excedente, 20)

// Condomínio defasado: vencimento jan/2027, defasagem 1 => competência dez/2026.
assert.equal(competenciaDoVencimento('2027-01-10', 1), '2026-12')
assert.equal(competenciaDoVencimento('2026-12-10', 1), '2026-11')
assert.equal(metodoCondominioDe({ condominio_metodo: 'defasado_sem_estimativa' }), 'defasado_sem_estimativa')
assert.equal(metodoCondominioDe({ condominio_metodo: 'invalido' }), 'ciclo_proporcional')

// Chamado agendado/em andamento nunca é atrasado, mesmo se a data passou.
for (const status_acompanhamento of ['agendado', 'em_andamento', 'direcionado', 'aguardando_agendamento']) {
  assert.equal(chamadoAtrasado({ status_acompanhamento, data_agendamento: '2026-12-20' }, '2026-12-21'), false)
}
assert.equal(chamadoAtrasado({ status_acompanhamento: 'registrado', data_proximo_passo: '2026-12-20' }, '2026-12-21'), true)

// Agenda: chamado ignora estado antigo; seguro: regex \b real, sem U+0008.
const agenda = readFileSync(new URL('../src/lib/agenda.ts', import.meta.url), 'utf8')
assert.match(agenda, /ev\.categoria === 'chamado'/)
const seguros = readFileSync(new URL('../src/lib/seguros.ts', import.meta.url), 'utf8')
assert.equal(seguros.includes('\u0008'), false)
assert.equal(seguros.includes('\\bpago\\b'), true)
assert.match(seguros, /saldoAssistenciaSeguro/)

// Migration 0023 é aditiva/idempotente e não apaga dados.
const migration = readFileSync(new URL('../supabase/migrations/0023_reforma_campos_estruturados.sql', import.meta.url), 'utf8')
assert.match(migration, /add column if not exists data_agendamento_fim/)
assert.match(migration, /add column if not exists assistencia_saldo/)
assert.match(migration, /add column if not exists condominio_defasagem_meses/)
assert.doesNotMatch(migration, /\b(drop table|truncate|delete from)\b/i)

console.log('test-reforma: OK')
