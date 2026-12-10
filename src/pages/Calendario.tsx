import { useEffect, useState, useMemo } from 'react'
import { useNavigate } from 'react-router-dom'
import { supabase } from '@/integrations/supabase/client'
import { useAuth } from '@/contexts/AuthContext'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import {
  Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter, DialogClose,
} from '@/components/ui/dialog'
import {
  Select, SelectTrigger, SelectValue, SelectContent, SelectItem,
} from '@/components/ui/select'
import { ChevronLeft, ChevronRight, Scale, RefreshCw, Loader2, Plus, Circle, CheckCircle2 } from 'lucide-react'
import { CalendarEventDialog } from '@/components/CalendarEventDialog'
import { logActivity } from '@/lib/activityLog'
import { fmtDateLong } from '@/lib/format'
import { syncGoogleCalendar, type SyncResult } from '@/lib/googleCalendar'
import { ProcessRef } from '@/components/ProcessRef'
import { ResponsibleSelect, ResponsibleAvatars, useProfilesMap } from '@/components/ResponsibleSelect'
import { toast } from 'sonner'
import { KanbanDndContext, DroppableColumn, DraggableCard } from '@/components/DndKanban'
import { useDroppable } from '@dnd-kit/core'
import { KanbanScrollRow } from '@/components/KanbanScrollRow'
import { Badge } from '@/components/ui/badge'
import { Columns3, CalendarDays, Palette } from 'lucide-react'
import { useEventColors, EVENT_TYPES } from '@/lib/eventColors'
import { NOTION_COLORS, ncStyle } from '@/lib/notionColors'
import { Popover, PopoverTrigger, PopoverContent } from '@/components/ui/popover'
import { usePinnedView } from '@/hooks/usePinnedView'
import { useCardFields } from '@/hooks/useCardFields'
import { CardFieldsButton } from '@/components/CardFieldsButton'
import { PinViewButton } from '@/components/PinViewButton'
import { ClientCombobox } from '@/components/ClientCombobox'
import { ProcessCombobox } from '@/components/ProcessCombobox'
import { TipoPrazoCombobox } from '@/components/TipoPrazoCombobox'

type ViewMode = 'mes' | 'semana' | 'dia'

// O que aparece em cada evento do calendário (cada usuário escolhe; fica salvo no usuário).
const CAL_FIELDS = [
  { key: 'horario', label: 'Horário' },
  { key: 'responsavel', label: 'Responsável' },
  { key: 'processo', label: 'Processo vinculado (visão do dia)' },
  { key: 'tipo', label: 'Tipo do evento (visão do dia)' },
]
const CAL_DEFAULT_VISIBLE: Record<string, boolean> = { horario: true, responsavel: true, processo: true, tipo: true }

interface CalEvent {
  id: string
  type: 'tarefa' | 'prazo' | 'compromisso' | 'marketing'
  subtype?: string // tipo real da tarefa (audiência, reunião...) — define cor e rótulo
  title: string
  date: string
  time?: string | null
  responsibleIds: string[]
  status: string
  workflowStage: string
  processLabel?: string
  processNumber?: string | null
  processTitle?: string
}

const WORKFLOW_STAGES = [
  { value: 'backlog', label: 'Backlog', color: '#6E7A94' },
  { value: 'a_fazer', label: 'A Fazer', color: '#6A8FC7' },
  { value: 'fazendo', label: 'Fazendo', color: '#D9A441' },
  { value: 'aguardando', label: 'Aguardando', color: '#8577C9' },
  { value: 'concluido', label: 'Concluído', color: '#6E9C7D' },
]

// Mapeia o status próprio do Marketing (ideia→publicado) para as 5 fases genéricas do kanban combinado
function marketingToStage(status: string): string {
  if (status === 'producao') return 'fazendo'
  if (status === 'agendado') return 'aguardando'
  if (status === 'publicado') return 'concluido'
  return 'a_fazer' // ideia, roteiro
}
function stageToMarketingStatus(stage: string): string {
  if (stage === 'fazendo') return 'producao'
  if (stage === 'aguardando') return 'agendado'
  if (stage === 'concluido') return 'publicado'
  return 'ideia'
}


const MONTHS = ['Janeiro','Fevereiro','Março','Abril','Maio','Junho','Julho','Agosto','Setembro','Outubro','Novembro','Dezembro']
const WEEKDAYS_SHORT = ['Dom','Seg','Ter','Qua','Qui','Sex','Sáb']
const WEEKDAYS_FULL  = ['Domingo','Segunda','Terça','Quarta','Quinta','Sexta','Sábado']

function toYMD(d: Date) {
  return `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}-${String(d.getDate()).padStart(2,'0')}`
}
function parseYMD(s: string) {
  const [y,m,d] = s.split('-').map(Number)
  return new Date(y, m-1, d)
}
function weekStart(d: Date) {
  const c = new Date(d); c.setDate(c.getDate() - c.getDay()); return c
}
function daysInMonth(y: number, m: number) { return new Date(y, m+1, 0).getDate() }

export default function Calendario() {
  const { styleOf, labelOf, colors: evColors, setColor: setEvColor } = useEventColors()
  const navigate = useNavigate()
  const { profile } = useAuth()
  // Escritório de quem está criando: sem isso o banco usa o escritório padrão.
  const owner = profile?.tenant_id ? { tenant_id: profile.tenant_id, created_by: profile.id } : {}
  const [events, setEvents]   = useState<CalEvent[]>([])
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [syncing, setSyncing] = useState(false)
  const [quickOpen, setQuickOpen] = useState(false)
  const [qf, setQf] = useState({
    tipo: 'tarefa' as 'tarefa' | 'compromisso' | 'prazo', title: '', date: '', time: '',
    endDate: '', endTime: '', description: '', link: '', responsible_ids: [] as string[],
    subtype: 'tarefa', client_id: '', process_id: '', priority: 'media',
  })
  const [qClients, setQClients] = useState<{ id: string; name: string }[]>([])
  const [qProcesses, setQProcesses] = useState<{ id: string; title: string; number: string | null; client_id?: string | null }[]>([])
  const [firstStageId, setFirstStageId] = useState<string | null>(null)
  const [editOpen, setEditOpen] = useState(false)
  const [editTarget, setEditTarget] = useState<CalEvent | null>(null)
  const [ef, setEf] = useState({ title: '', date: '', time: '', responsible_ids: [] as string[], status: '' })
  const [view, setView]       = useState<ViewMode>('mes')
  const pinnedView = usePinnedView('calendario_view', 'mes')
  useEffect(() => { if (pinnedView.loaded && pinnedView.isPinned) setView(pinnedView.pinnedValue as ViewMode) }, [pinnedView.loaded])
  const today                  = useMemo(() => new Date(), [])
  const [cursor, setCursor]   = useState(new Date())
  const [selDate, setSelDate] = useState(toYMD(new Date()))
  const profilesMap = useProfilesMap()
  const { fields: calFields, save: saveCalFields, reset: resetCalFields } = useCardFields('calendario', CAL_DEFAULT_VISIBLE)

  const [showT, setShowT] = useState(true)
  const [showP, setShowP] = useState(true)
  const [showC, setShowC] = useState(true)
  const [showM, setShowM] = useState(true)
  const [resp, setResp]   = useState('todos')

  useEffect(() => { load() }, [])
  // Sincronização com o Google em segundo plano: ao abrir o calendário e a cada 5 minutos enquanto ele estiver aberto.
  // Fica em silêncio se não houver conta conectada (quem quiser ver o relatório usa o botão Google Agenda).
  useEffect(() => {
    let alive = true
    const run = async () => {
      try {
        const results = await syncGoogleCalendar()
        const changed = results.some(r => ((r.pulled ?? 0) + (r.updatedFromGoogle ?? 0) + (r.deletedInSystem ?? 0)) > 0)
        if (alive && changed) load()
      } catch { /* sem conexão com o Google ou falha momentânea: tenta de novo no próximo ciclo */ }
    }
    run()
    const timer = setInterval(run, 5 * 60_000)
    return () => { alive = false; clearInterval(timer) }
  }, [])
  // Listas usadas no cadastro rápido (cliente, processo e primeira etapa dos prazos)
  useEffect(() => {
    supabase.from('clients').select('id, name').order('name').then(({ data }) => setQClients((data as { id: string; name: string }[]) ?? []))
    supabase.from('processes').select('id, title, number, client_id').order('title').then(({ data }) => setQProcesses((data as { id: string; title: string; number: string | null; client_id?: string | null }[]) ?? []))
    supabase.from('deadline_stages').select('id').order('position').limit(1).then(({ data }) => setFirstStageId(data?.[0]?.id ?? null))
  }, [])

  function namesFor(ids: string[]) {
    const names = ids.map(id => profilesMap[id]?.display_name).filter(Boolean)
    return names.length > 1 ? 'Ambas' : (names[0] ?? null)
  }

  function openQuickCreate(date: string) {
    setQf({ tipo: 'tarefa', title: '', date, time: '', endDate: '', endTime: '', description: '', link: '', responsible_ids: [], subtype: 'tarefa', client_id: '', process_id: '', priority: 'media' })
    setQuickOpen(true)
  }

  async function saveQuickCreate() {
    if (!qf.title || !qf.date || saving) return
    setSaving(true)
    try {
      const procClient = qProcesses.find(p => p.id === qf.process_id)?.client_id ?? null
      const clientId = qf.client_id || procClient || null
      const processId = qf.process_id || null
      let error: { message: string } | null = null
      if (qf.tipo === 'prazo') {
        const base = {
          title: qf.title, due_date: qf.date, status: 'pendente',
          responsible_ids: qf.responsible_ids, responsible: namesFor(qf.responsible_ids), source: 'Manual',
          notes: qf.description || null, drive_url: qf.link || null,
        }
        const full = { ...base, ...owner, tipo: qf.subtype || null, client_id: clientId, process_id: processId, stage_id: firstStageId }
        ;({ error } = await supabase.from('deadlines').insert(full))
        if (error && /column|schema cache/i.test(error.message)) ({ error } = await supabase.from('deadlines').insert({ ...base, ...owner, process_id: processId }))
      } else {
        const base = {
          title: qf.title, due_date: qf.date, due_time: qf.time || null,
          end_date: qf.endDate || null, end_time: qf.endTime || null,
          description: qf.description || null, link: qf.link || null,
          type: qf.subtype || qf.tipo, status: 'pendente',
          responsible_ids: qf.responsible_ids, responsible: namesFor(qf.responsible_ids),
        }
        const full = { ...base, ...owner, priority: qf.priority, client_id: clientId, process_id: processId }
        ;({ error } = await supabase.from('tasks').insert(full))
        if (error && /column|schema cache/i.test(error.message)) ({ error } = await supabase.from('tasks').insert({ ...base, ...owner }))
      }
      if (error) { toast.error('Erro ao criar: ' + error.message); return }
      toast.success('Criado!')
      setQuickOpen(false)
      load()
    } finally {
      setSaving(false)
    }
  }

  // Pop-up de detalhes do evento (a edição abre só pelo botão "Editar" dele)
  const [viewEv, setViewEv] = useState<CalEvent | null>(null)
  function openViewEvent(ev: CalEvent) {
    if (ev.type === 'marketing') { navigate('/marketing'); return }
    setViewEv(ev)
  }

  // Bolinha: marca como feito / reabre direto da lista do dia
  async function quickToggleDone(ev: CalEvent) {
    if (ev.type === 'marketing') return
    const rawId = ev.id.replace(/^[tdm]-/, '')
    const isDeadline = ev.type === 'prazo'
    const doneStatus = isDeadline ? 'cumprido' : 'concluida'
    const next = ev.status === doneStatus ? 'pendente' : doneStatus
    const { error } = await supabase.from(isDeadline ? 'deadlines' : 'tasks').update({ status: next }).eq('id', rawId)
    if (error) { toast.error('Não foi possível atualizar: ' + error.message); return }
    logActivity(isDeadline ? 'deadline' : 'task', rawId, `Status alterado para "${next === 'pendente' ? 'Pendente' : isDeadline ? 'Cumprido' : 'Concluída'}"`)
    load()
  }

  function openEditEvent(ev: CalEvent) {
    if (ev.type === 'marketing') { navigate('/marketing'); return }
    setEditTarget(ev)
    setEf({ title: ev.title, date: ev.date, time: ev.time ?? '', responsible_ids: ev.responsibleIds, status: ev.status })
    setEditOpen(true)
  }

  async function saveEditEvent() {
    if (!editTarget || saving) return
    setSaving(true)
    try {
      const rawId = editTarget.id.replace(/^[tdm]-/, '')
      let error: { message: string } | null = null
      if (editTarget.type === 'prazo') {
        ;({ error } = await supabase.from('deadlines').update({
          title: ef.title, due_date: ef.date, status: ef.status,
          responsible_ids: ef.responsible_ids, responsible: namesFor(ef.responsible_ids),
        }).eq('id', rawId))
      } else {
        ;({ error } = await supabase.from('tasks').update({
          title: ef.title, due_date: ef.date, due_time: ef.time || null, status: ef.status,
          responsible_ids: ef.responsible_ids, responsible: namesFor(ef.responsible_ids),
        }).eq('id', rawId))
      }
      if (error) { toast.error('Não foi possível atualizar: ' + error.message); return }
      {
        // registra no histórico o que mudou, com data e hora (a linha do tempo mostra quando e por quem)
        const mudou: string[] = []
        if (ef.title !== editTarget.title) mudou.push(`título para "${ef.title}"`)
        if (ef.date !== editTarget.date) mudou.push(`data para ${ef.date.split('-').reverse().join('/')}`)
        if ((ef.time || '') !== (editTarget.time ?? '').slice(0, 5)) mudou.push(ef.time ? `horário para ${ef.time}` : 'horário removido')
        if (ef.status !== editTarget.status) mudou.push(`status para "${ef.status}"`)
        if ([...ef.responsible_ids].sort().join(',') !== [...editTarget.responsibleIds].sort().join(',')) mudou.push('responsáveis')
        if (mudou.length > 0) logActivity(editTarget.type === 'prazo' ? 'deadline' : 'task', rawId, 'Alterado: ' + mudou.join(', '))
      }
      toast.success('Atualizado!')
      setEditOpen(false)
      load()
    } finally {
      setSaving(false)
    }
  }

  // Arrastar um evento pra outro dia no Mês/Semana reagenda ele direto (sem
  // precisar abrir o dialog de edição só pra trocar a data).
  async function rescheduleEvent(evId: string, newDate: string) {
    const prefix = evId[0]
    const rawId = evId.slice(2)
    if (prefix === 't') {
      await supabase.from('tasks').update({ due_date: newDate }).eq('id', rawId)
    } else if (prefix === 'd') {
      await supabase.from('deadlines').update({ due_date: newDate }).eq('id', rawId)
    } else if (prefix === 'm') {
      await supabase.from('marketing_content').update({ scheduled_date: newDate }).eq('id', rawId)
    } else {
      return
    }
    toast.success('Data atualizada!')
    load()
  }

  async function deleteEditEvent() {
    if (!editTarget) return
    if (!confirm('Excluir este evento?')) return
    const table = editTarget.type === 'prazo' ? 'deadlines' : 'tasks'
    const rawId = editTarget.id.replace(/^[tdm]-/, '')
    const { error } = await supabase.from(table).delete().eq('id', rawId)
    if (error) { toast.error('Não foi possível excluir: ' + error.message); return }
    toast.success('Excluído')
    setEditOpen(false)
    load()
  }

  const [syncReport, setSyncReport] = useState<SyncResult[] | null>(null)
  const [syncReportOpen, setSyncReportOpen] = useState(false)

  async function handleSyncGoogle() {
    setSyncing(true)
    try {
      const results = await syncGoogleCalendar()
      setSyncReport(results)
      setSyncReportOpen(true)
      load()
    } catch (e: any) {
      toast.error(e.message ?? 'Erro ao sincronizar com o Google')
    } finally {
      setSyncing(false)
    }
  }

  async function load() {
    setLoading(true)
    const [{ data: tasks }, { data: deadlines }, { data: processes }, { data: marketing }] = await Promise.all([
      supabase.from('tasks').select('id,title,due_date,due_time,responsible_ids,status,type,process_id,workflow_stage').neq('status','cancelada'),
      supabase.from('deadlines').select('id,title,due_date,responsible_ids,status,process_id,workflow_stage').neq('status','perdido'),
      supabase.from('processes').select('id,title,number'),
      supabase.from('marketing_content').select('id,title,scheduled_date,scheduled_time,responsible_ids,status,platform').not('scheduled_date', 'is', null),
    ])
    const pm = Object.fromEntries((processes??[]).map(p=>[p.id, p.number ? `${p.number} — ${p.title}` : p.title]))
    const pn = Object.fromEntries((processes??[]).map(p=>[p.id, { number: p.number as string | null, title: p.title as string }]))
    const evs: CalEvent[] = []
    for (const t of tasks??[]) {
      if (!t.due_date) continue
      const isComp = ['compromisso','reuniao','audiencia','diligencia'].includes(t.type)
      evs.push({ id:`t-${t.id}`, type: isComp ? 'compromisso' : 'tarefa', subtype: t.type,
        title:t.title, date:t.due_date, time:t.due_time, responsibleIds: t.responsible_ids ?? [],
        status:t.status, workflowStage: t.workflow_stage ?? 'a_fazer',
        processLabel: t.process_id ? pm[t.process_id] : undefined,
        processNumber: t.process_id ? pn[t.process_id]?.number : undefined, processTitle: t.process_id ? pn[t.process_id]?.title : undefined })
    }
    for (const d of deadlines??[]) {
      if (!d.due_date) continue
      evs.push({ id:`d-${d.id}`, type:'prazo', title:d.title, date:d.due_date,
        responsibleIds: d.responsible_ids ?? [], status:d.status, workflowStage: d.workflow_stage ?? 'a_fazer',
        processLabel: d.process_id ? pm[d.process_id] : undefined,
        processNumber: d.process_id ? pn[d.process_id]?.number : undefined, processTitle: d.process_id ? pn[d.process_id]?.title : undefined })
    }
    for (const m of marketing??[]) {
      if (!m.scheduled_date) continue
      evs.push({ id:`m-${m.id}`, type:'marketing', title:`[${m.platform}] ${m.title}`, date:m.scheduled_date,
        time: m.scheduled_time, responsibleIds: m.responsible_ids ?? [], status: m.status,
        workflowStage: marketingToStage(m.status) })
    }
    setEvents(evs)
    setLoading(false)
  }

  async function moveEventStage(ev: CalEvent, newStage: string) {
    if (ev.type === 'marketing') {
      const realId = ev.id.replace(/^m-/, '')
      await supabase.from('marketing_content').update({ status: stageToMarketingStatus(newStage) }).eq('id', realId)
    } else if (ev.type === 'prazo') {
      const realId = ev.id.replace(/^d-/, '')
      const payload: { workflow_stage: string; status?: string } = { workflow_stage: newStage }
      if (newStage === 'concluido') payload.status = 'cumprido'
      else if (ev.status === 'cumprido') payload.status = 'pendente'
      await supabase.from('deadlines').update(payload).eq('id', realId)
    } else {
      const realId = ev.id.replace(/^t-/, '')
      const payload: { workflow_stage: string; status?: string } = { workflow_stage: newStage }
      if (newStage === 'concluido') payload.status = 'concluida'
      else if (ev.status === 'concluida') payload.status = 'pendente'
      await supabase.from('tasks').update(payload).eq('id', realId)
    }
    load()
  }

  const filtered = useMemo(() => events.filter(e => {
    if (!showT && e.type==='tarefa') return false
    if (!showP && e.type==='prazo') return false
    if (!showC && e.type==='compromisso') return false
    if (!showM && e.type==='marketing') return false
    if (resp !== 'todos' && !e.responsibleIds.includes(resp)) return false
    return true
  }), [events, showT, showP, showC, showM, resp])

  const byDate = useMemo(() => {
    const m: Record<string, CalEvent[]> = {}
    for (const e of filtered) { if (!m[e.date]) m[e.date]=[]; m[e.date].push(e) }
    return m
  }, [filtered])

  const [subView, setSubView] = useState<'agenda' | 'etapas'>('agenda')
  const pinnedSubView = usePinnedView('calendario_subview', 'agenda')
  useEffect(() => { if (pinnedSubView.loaded && pinnedSubView.isPinned) setSubView(pinnedSubView.pinnedValue as any) }, [pinnedSubView.loaded])

  const weekEvents = useMemo(() => {
    const ws = weekStart(cursor)
    const we = new Date(ws); we.setDate(ws.getDate() + 6)
    const wsStr = toYMD(ws), weStr = toYMD(we)
    return filtered.filter(e => e.date >= wsStr && e.date <= weStr)
  }, [filtered, cursor])

  // ── Kanban de etapas (Scrum) combinando tarefas, prazos, compromissos e marketing ──
  function StageBoard({ evs }: { evs: CalEvent[] }) {
    return (
      <KanbanDndContext onDropOnColumn={(evId, stageValue) => {
        const ev = evs.find(e => e.id === evId)
        if (ev && ev.workflowStage !== stageValue) moveEventStage(ev, stageValue)
      }}>
        <KanbanScrollRow className="gap-3 md:gap-4 pb-2">
          {WORKFLOW_STAGES.map(stage => {
            const stageEvs = evs.filter(e => e.workflowStage === stage.value)
            return (
              <div key={stage.value} className="w-full md:min-w-[240px] md:w-[240px] md:shrink-0">
                <div className="flex items-center gap-2 mb-2 px-1">
                  <div className="h-2.5 w-2.5 rounded-full shrink-0" style={{ backgroundColor: stage.color }} />
                  <span className="text-sm font-semibold">{stage.label}</span>
                  <Badge variant="secondary" className="text-[10px] ml-auto">{stageEvs.length}</Badge>
                </div>
                <DroppableColumn id={stage.value} className="space-y-2 min-h-[60px] bg-muted/20 p-2">
                  {stageEvs.map(ev => {
                    const tcs = styleOf(ev.subtype ?? ev.type)
                    return (
                      <DraggableCard key={ev.id} id={ev.id} noTouchDrag>
                        <div className="p-2.5 rounded-lg border bg-background hover:shadow-md transition-shadow cursor-pointer"
                          onClick={() => openViewEvent(ev)}>
                          <div className="flex items-center gap-1.5 mb-1">
                            <span className="text-[10px] font-bold px-2 py-0.5 rounded-full" style={{ backgroundColor: tcs.bg, color: tcs.text }}>
                              {labelOf(ev.subtype ?? ev.type)}
                            </span>
                            {ev.time && <span className="text-[10px] text-muted-foreground">{ev.time.slice(0,5)}</span>}
                          </div>
                          <p className="text-sm font-medium leading-snug">{ev.title}</p>
                          <p className="text-[10px] text-muted-foreground mt-1">{fmtDateLong(parseYMD(ev.date)).split(',')[0]}</p>
                          <ResponsibleAvatars ids={ev.responsibleIds} profilesMap={profilesMap} size="xs" />
                        </div>
                      </DraggableCard>
                    )
                  })}
                  {stageEvs.length === 0 && (
                    <p className="text-[11px] text-muted-foreground text-center py-4">Nada aqui</p>
                  )}
                </DroppableColumn>
              </div>
            )
          })}
        </KanbanScrollRow>
      </KanbanDndContext>
    )
  }

  function nav(dir: 1|-1) {
    const d = new Date(cursor)
    if (view==='mes') d.setMonth(d.getMonth()+dir)
    else if (view==='semana') d.setDate(d.getDate()+dir*7)
    else { d.setDate(d.getDate()+dir); setSelDate(toYMD(d)) }
    setCursor(d)
  }
  function goToday() { setCursor(new Date()); setSelDate(toYMD(new Date())) }

  const navLabel = () => {
    if (view==='mes') return `${MONTHS[cursor.getMonth()]} ${cursor.getFullYear()}`
    if (view==='semana') {
      const ws = weekStart(cursor), we = new Date(ws); we.setDate(ws.getDate()+6)
      return `${ws.getDate()} ${MONTHS[ws.getMonth()].slice(0,3)} — ${we.getDate()} ${MONTHS[we.getMonth()].slice(0,3)} ${we.getFullYear()}`
    }
    return fmtDateLong(parseYMD(selDate))
  }

  // ── Event pill ────────────────────────────────────────────────────────────
  function Pill({ ev, mini = false }: { ev: CalEvent; mini?: boolean }) {
    const singleProfile = ev.responsibleIds.length === 1 ? profilesMap[ev.responsibleIds[0]] : null
    const isOverdue = ev.type==='prazo' && new Date(ev.date+'T00:00:00') < today && ev.status==='pendente'
    const done = ev.status==='concluida' || ev.status==='cumprido' || ev.status==='publicado'
    const st = isOverdue ? ncStyle('red') : styleOf(ev.subtype ?? ev.type)
    void singleProfile
    // data-resp-border: borda lateral grossa na cor de quem e responsavel (2+ pessoas = cor do escritorio)
    const barColor = !calFields.responsavel || ev.responsibleIds.length === 0 ? null : (ev.responsibleIds.length === 1 ? (profilesMap[ev.responsibleIds[0]]?.color ?? '#8577C9') : '#8577C9')

    return (
      <DraggableCard id={ev.id} noTouchDrag>
        <div className={`flex items-center gap-1.5 rounded-lg border px-2 py-0.5 text-[11px] font-semibold leading-5 cursor-pointer hover:brightness-95 transition-all
          ${done ? 'opacity-40 line-through' : ''}`}
          style={{ backgroundColor: st.bg, color: st.text, borderColor: `color-mix(in srgb, ${st.dot} 38%, transparent)`, ...(barColor ? { borderLeftWidth: 5, borderLeftColor: barColor } : {}) }}
          title={ev.title}
          onClick={e => { e.stopPropagation(); openViewEvent(ev) }}>
          {!mini && ev.type !== 'marketing' && (
            <button
              type="button"
              data-bolinha
              className="shrink-0 -ml-0.5"
              title={done ? 'Reabrir' : 'Marcar como feito'}
              aria-label={done ? 'Reabrir' : 'Marcar como feito'}
              onPointerDown={e => e.stopPropagation()}
              onClick={e => { e.stopPropagation(); void quickToggleDone(ev) }}
            >
              {done ? <CheckCircle2 className="h-3.5 w-3.5 text-green-500" /> : <Circle className="h-3.5 w-3.5" />}
            </button>
          )}
          <span className="truncate flex-1 min-w-0">
            {!mini && calFields.horario && ev.time && <span className="mr-1.5 opacity-60 font-normal">{ev.time.slice(0,5)}</span>}
            {ev.title}
          </span>
        </div>
      </DraggableCard>
    )
  }

  // ── Month grid ────────────────────────────────────────────────────────────
  function MonthDayCell({ c }: { c: { d: Date; in: boolean } }) {
    const ymd = toYMD(c.d)
    const isT = ymd === toYMD(today)
    const evs = byDate[ymd] ?? []
    const MAX = 3
    const { setNodeRef, isOver } = useDroppable({ id: ymd })
    return (
      <div ref={setNodeRef}
        onClick={() => { setSelDate(ymd); setView('dia') }}
        className={`group relative min-h-[112px] p-2.5 border-r border-b border-[var(--glass-border)] cursor-pointer transition-colors
          hover:bg-[var(--glass-surface)] [&:nth-child(7n)]:border-r-0 ${!c.in ? 'bg-[var(--glass-surface)]/50' : ''} ${isT ? 'bg-primary/[0.06]' : ''} ${isOver ? 'bg-primary/10 ring-2 ring-inset ring-primary/40' : ''}`}>
        <div className="flex items-center justify-between mb-1.5">
          <span className={`text-xs font-semibold h-6 w-6 flex items-center justify-center rounded-full transition-colors
            ${isT ? 'bg-primary text-primary-foreground' : !c.in ? 'text-muted-foreground/30' : 'text-foreground hover:bg-muted'}`}>
            {c.d.getDate()}
          </span>
          <button
            onClick={e => { e.stopPropagation(); openQuickCreate(ymd) }}
            className="opacity-0 group-hover:opacity-100 h-5 w-5 rounded-md hover:bg-primary hover:text-primary-foreground flex items-center justify-center transition-all text-muted-foreground"
            title="Criar evento">
            <Plus className="h-3.5 w-3.5" />
          </button>
          {evs.length > MAX && (
            <span className="text-[9px] text-muted-foreground font-medium">+{evs.length-MAX}</span>
          )}
        </div>
        <div className="space-y-0.5">
          {evs.slice(0,MAX).map(ev => <Pill key={ev.id} ev={ev} mini />)}
        </div>
      </div>
    )
  }

  function MonthView() {
    const y = cursor.getFullYear(), m = cursor.getMonth()
    const fd = new Date(y,m,1).getDay()
    const dim = daysInMonth(y,m), dip = daysInMonth(y,m-1)
    const cells: {d:Date; in:boolean}[] = []
    for (let i=fd-1; i>=0; i--) cells.push({d:new Date(y,m-1,dip-i), in:false})
    for (let d=1; d<=dim; d++) cells.push({d:new Date(y,m,d), in:true})
    while (cells.length < 42) { const n=cells.length-fd-dim+1; cells.push({d:new Date(y,m+1,n), in:false}) }

    return (
      <KanbanDndContext onDropOnColumn={(evId, ymd) => rescheduleEvent(evId, ymd)}>
        <div className="rounded-3xl border border-[var(--glass-border)] overflow-hidden bg-card shadow-[0_20px_50px_-30px_rgba(20,33,61,0.25)] dark:shadow-[0_20px_50px_-28px_rgba(0,0,0,0.6)] dark:backdrop-blur-[24px]">
          {/* weekday headers */}
          <div className="grid grid-cols-7 border-b border-[var(--glass-border)]">
            {WEEKDAYS_SHORT.map(w => (
              <div key={w} className="py-3.5 text-center text-[11px] font-bold text-muted-foreground uppercase tracking-[0.1em]">
                {w}
              </div>
            ))}
          </div>
          {/* day cells */}
          <div className="grid grid-cols-7">
            {cells.map((c,i) => <MonthDayCell key={i} c={c} />)}
          </div>
        </div>
      </KanbanDndContext>
    )
  }

  // ── Week grid ─────────────────────────────────────────────────────────────
  function WeekMobileDayBlock({ d, i }: { d: Date; i: number }) {
    const ymd = toYMD(d), isT = ymd===toYMD(today)
    const evs = (byDate[ymd]??[]).sort((a,b)=>(a.time??'').localeCompare(b.time??''))
    const { setNodeRef, isOver } = useDroppable({ id: ymd })
    return (
      <div ref={setNodeRef} key={i} className={`rounded-2xl border border-border/60 overflow-hidden shadow-sm transition-colors ${isOver ? 'ring-2 ring-primary/40' : ''}`}>
        <div
          onClick={() => { setSelDate(ymd); setView('dia') }}
          className="w-full flex items-center gap-3 px-4 py-3 bg-muted/30 hover:bg-muted/50 transition-colors cursor-pointer"
        >
          <span className={`text-base font-bold inline-flex h-9 w-9 items-center justify-center rounded-full shrink-0 transition-colors
            ${isT ? 'bg-primary text-primary-foreground' : ''}`}>
            {d.getDate()}
          </span>
          <span className="text-sm font-medium text-muted-foreground flex-1 text-left">{WEEKDAYS_FULL[d.getDay()]}</span>
          {evs.length > 0 && (
            <span className="text-[10px] font-semibold text-muted-foreground bg-background rounded-full px-2 py-0.5">{evs.length}</span>
          )}
          <button
            onClick={e => { e.stopPropagation(); openQuickCreate(ymd) }}
            className="h-6 w-6 rounded-md hover:bg-primary hover:text-primary-foreground flex items-center justify-center transition-all text-muted-foreground shrink-0"
            title="Criar evento">
            <Plus className="h-3.5 w-3.5" />
          </button>
        </div>
        {evs.length > 0 && (
          <div className="p-2 space-y-1 bg-background">
            {evs.map(ev => <Pill key={ev.id} ev={ev} />)}
          </div>
        )}
      </div>
    )
  }

  function WeekDesktopHeaderCell({ d, i }: { d: Date; i: number }) {
    const ymd = toYMD(d), isT = ymd===toYMD(today)
    return (
      <div key={i} onClick={() => { setSelDate(ymd); setView('dia') }}
        className="py-4 text-center border-r border-border/40 last:border-r-0 cursor-pointer hover:bg-muted/30 transition-colors">
        <p className="text-[11px] font-medium text-muted-foreground mb-1">{WEEKDAYS_FULL[d.getDay()]}</p>
        <span className={`text-xl font-bold inline-flex h-10 w-10 items-center justify-center rounded-full mx-auto transition-colors
          ${isT ? 'bg-primary text-primary-foreground' : 'hover:bg-muted'}`}>
          {d.getDate()}
        </span>
      </div>
    )
  }

  function WeekDesktopDayCell({ d, i }: { d: Date; i: number }) {
    const ymd = toYMD(d)
    const evs = (byDate[ymd]??[]).sort((a,b)=>(a.time??'').localeCompare(b.time??''))
    const { setNodeRef, isOver } = useDroppable({ id: ymd })
    return (
      <div ref={setNodeRef} key={i} className={`group relative border-r border-border/40 last:border-r-0 p-2 space-y-1 cursor-pointer hover:bg-muted/10 transition-colors min-h-[80px] ${isOver ? 'bg-primary/10 ring-2 ring-inset ring-primary/40' : ''}`}
        onClick={() => { setSelDate(ymd); setView('dia') }}>
        <button
          onClick={e => { e.stopPropagation(); openQuickCreate(ymd) }}
          className="absolute top-1 right-1 opacity-0 group-hover:opacity-100 h-5 w-5 rounded-md hover:bg-primary hover:text-primary-foreground flex items-center justify-center transition-all text-muted-foreground"
          title="Criar evento">
          <Plus className="h-3.5 w-3.5" />
        </button>
        {evs.map(ev => <Pill key={ev.id} ev={ev} />)}
      </div>
    )
  }

  function WeekView() {
    const ws = weekStart(cursor)
    const days = Array.from({length:7},(_,i) => { const d=new Date(ws); d.setDate(ws.getDate()+i); return d })
    return (
      <KanbanDndContext onDropOnColumn={(evId, ymd) => rescheduleEvent(evId, ymd)}>
        {/* Mobile: lista vertical, um dia após o outro */}
        <div className="md:hidden space-y-2">
          {days.map((d,i) => <WeekMobileDayBlock key={i} d={d} i={i} />)}
        </div>

        {/* Desktop: grade de 7 colunas */}
        <div className="hidden md:block rounded-2xl border border-border/60 overflow-hidden shadow-sm">
          <div className="grid grid-cols-7 bg-muted/30">
            {days.map((d,i) => <WeekDesktopHeaderCell key={i} d={d} i={i} />)}
          </div>
          <div className="grid grid-cols-7 bg-background min-h-[360px]">
            {days.map((d,i) => <WeekDesktopDayCell key={i} d={d} i={i} />)}
          </div>
        </div>
      </KanbanDndContext>
    )
  }

  // ── Day view ──────────────────────────────────────────────────────────────
  function isOverdueEv(ev: CalEvent) {
    return ev.type==='prazo' && new Date(ev.date+'T00:00:00') < today && ev.status==='pendente'
  }

  function DayView() {
    const evs = (byDate[selDate]??[]).sort((a,b)=>(a.time??'zz').localeCompare(b.time??'zz'))
    const timed = evs.filter(e=>e.time), allDay = evs.filter(e=>!e.time)

    function EventRow({ ev }: { ev: CalEvent }) {
      const singleProfile = ev.responsibleIds.length === 1 ? profilesMap[ev.responsibleIds[0]] : null
      const tcs = isOverdueEv(ev) ? ncStyle('red') : styleOf(ev.subtype ?? ev.type)
      const isOverdue = ev.type==='prazo' && new Date(ev.date+'T00:00:00') < today && ev.status==='pendente'
      const done = ev.status==='concluida' || ev.status==='cumprido' || ev.status==='publicado'
      void singleProfile
      const dotColor = tcs.dot

      return (
        <div className={`flex items-start gap-4 p-4 rounded-2xl border border-border/50 transition-colors hover:bg-muted/20 cursor-pointer
          ${done ? 'opacity-40' : ''}`}
          onClick={() => openViewEvent(ev)}>
          {calFields.horario && ev.time && (
            <div className="text-center min-w-[48px] shrink-0">
              <p className="text-sm font-semibold text-foreground">{ev.time.slice(0,5)}</p>
            </div>
          )}
          {ev.type === 'marketing' ? (
            <div className="flex items-center mt-0.5 shrink-0">
              <div className="h-2.5 w-2.5 rounded-full" style={{backgroundColor: dotColor}} />
            </div>
          ) : (
            <button
              type="button"
              className="shrink-0 mt-0 -ml-1 p-1"
              title={done ? 'Reabrir' : 'Marcar como feito'}
              aria-label={done ? 'Reabrir' : 'Marcar como feito'}
              onClick={e => { e.stopPropagation(); void quickToggleDone(ev) }}
            >
              {done ? <CheckCircle2 className="h-5 w-5 text-green-500" /> : <Circle className="h-5 w-5" style={{ color: dotColor }} />}
            </button>
          )}
          <div className="flex-1 min-w-0">
            <p className={`text-sm font-medium ${done ? 'line-through' : ''} ${isOverdue ? 'text-red-600 dark:text-red-400' : 'text-foreground'}`}>
              {ev.title}
            </p>
            {calFields.processo && ev.processTitle && (
              <ProcessRef number={ev.processNumber} title={ev.processTitle} className="text-[11px] text-muted-foreground mt-0.5" />
            )}
          </div>
          <div className="flex items-center gap-2 shrink-0">
            {calFields.tipo && (
              <span className="text-[10px] font-bold px-2.5 py-0.5 rounded-full" style={{ backgroundColor: tcs.bg, color: tcs.text }}>
                {labelOf(ev.subtype ?? ev.type)}
              </span>
            )}
            {calFields.responsavel && <ResponsibleAvatars ids={ev.responsibleIds} profilesMap={profilesMap} />}
          </div>
        </div>
      )
    }

    if (evs.length === 0) return (
      <div className="flex flex-col items-center justify-center py-20 text-muted-foreground">
        <div className="h-14 w-14 rounded-2xl bg-muted/50 flex items-center justify-center mb-3">
          <ChevronRight className="h-6 w-6 opacity-30" />
        </div>
        <p className="text-sm font-medium">Nenhum evento neste dia</p>
        <p className="text-xs mt-1 opacity-60">Aproveite o dia livre!</p>
      </div>
    )

    return (
      <div className="space-y-5">
        {timed.length > 0 && (
          <div className="space-y-2">
            <p className="text-[11px] font-semibold text-muted-foreground uppercase tracking-widest px-1">Com horário</p>
            {timed.map(ev => <EventRow key={ev.id} ev={ev} />)}
          </div>
        )}
        {allDay.length > 0 && (
          <div className="space-y-2">
            <p className="text-[11px] font-semibold text-muted-foreground uppercase tracking-widest px-1">Dia todo</p>
            {allDay.map(ev => <EventRow key={ev.id} ev={ev} />)}
          </div>
        )}
      </div>
    )
  }

  // ── Mini month (sidebar) ──────────────────────────────────────────────────
  function MiniMonth() {
    const y = cursor.getFullYear(), m = cursor.getMonth()
    const fd = new Date(y,m,1).getDay(), dim = daysInMonth(y,m), dip = daysInMonth(y,m-1)
    const cells: (number|null)[] = Array(fd).fill(null)
    for (let d=1; d<=dim; d++) cells.push(d)

    return (
      <div className="rounded-3xl border border-[var(--glass-border)] p-5 bg-card">
        <div className="flex items-center justify-between mb-3">
          <button onClick={() => { const d=new Date(cursor); d.setMonth(d.getMonth()-1); setCursor(d) }}
            className="h-6 w-6 rounded-lg hover:bg-muted flex items-center justify-center transition-colors">
            <ChevronLeft className="h-3.5 w-3.5" />
          </button>
          <p className="text-xs font-semibold">{MONTHS[m].slice(0,3)} {y}</p>
          <button onClick={() => { const d=new Date(cursor); d.setMonth(d.getMonth()+1); setCursor(d) }}
            className="h-6 w-6 rounded-lg hover:bg-muted flex items-center justify-center transition-colors">
            <ChevronRight className="h-3.5 w-3.5" />
          </button>
        </div>
        <div className="grid grid-cols-7 gap-y-0.5">
          {['D','S','T','Q','Q','S','S'].map((d,i) => (
            <div key={i} className="text-center text-[9px] font-semibold text-muted-foreground pb-1">{d}</div>
          ))}
          {cells.map((d,i) => {
            if (!d) return <div key={i} />
            const ymd = `${y}-${String(m+1).padStart(2,'0')}-${String(d).padStart(2,'0')}`
            const isT = ymd===toYMD(today), isSel = ymd===selDate
            const hasEv = !!byDate[ymd]?.length
            return (
              <button key={i} onClick={() => { setSelDate(ymd); setCursor(parseYMD(ymd)) }}
                className={`text-[10px] h-6 w-6 mx-auto flex flex-col items-center justify-center rounded-lg transition-colors relative
                  ${isSel ? 'bg-primary text-primary-foreground' : isT ? 'bg-primary/15 text-primary font-bold' : 'hover:bg-muted text-foreground'}`}>
                {d}
                {hasEv && !isSel && (
                  <span className="absolute bottom-0.5 h-0.5 w-0.5 rounded-full bg-primary opacity-70" />
                )}
              </button>
            )
          })}
        </div>
      </div>
    )
  }

  // ── Legend ────────────────────────────────────────────────────────────────
  function Legend() {
    return (
      <div className="rounded-3xl border border-[var(--glass-border)] p-5 bg-card space-y-4">
        <div className="space-y-2">
          <p className="text-[10px] font-semibold text-muted-foreground uppercase tracking-widest">Responsável</p>
          {Object.values(profilesMap).map(p => (
            <div key={p.id} className="flex items-center gap-2.5">
              <div className="h-2 w-2 rounded-full shrink-0" style={{backgroundColor: p.color ?? '#6E7A94'}} />
              <span className="text-xs text-foreground">{p.display_name}</span>
            </div>
          ))}
          <div className="flex items-center gap-2.5">
            <div className="h-2 w-2 rounded-full shrink-0" style={{backgroundColor: '#8577C9'}} />
            <span className="text-xs text-foreground">Escritório (2+)</span>
          </div>
        </div>
        <div className="space-y-2 pt-2 border-t border-border/40">
          <p className="text-[10px] font-semibold text-muted-foreground uppercase tracking-widest">Tipo</p>
          {EVENT_TYPES.map(t => (
            <div key={t.key} className="flex items-center gap-2.5">
              <div className="h-2 w-2 rounded-sm shrink-0" style={{ backgroundColor: styleOf(t.key).dot }} />
              <span className="text-xs text-foreground">{t.label}</span>
            </div>
          ))}
        </div>
      </div>
    )
  }

  // ── Render ────────────────────────────────────────────────────────────────
  const hasSidebar = view === 'semana' || view === 'dia'

  return (
    <div className="space-y-5">

      {/* ── Top bar ── */}
      <div className="space-y-4">
        <div className="flex flex-wrap items-center gap-3">
          <div className="flex items-center gap-1 rounded-full border border-[var(--glass-border)] bg-[var(--glass-surface)] p-[3px]">
            <button onClick={() => nav(-1)} className="h-8 w-8 rounded-full hover:bg-[var(--glass-surface)] flex items-center justify-center transition-colors" aria-label="Anterior">
              <ChevronLeft className="h-4 w-4" />
            </button>
            <button onClick={() => nav(1)} className="h-8 w-8 rounded-full hover:bg-[var(--glass-surface)] flex items-center justify-center transition-colors" aria-label="Próximo">
              <ChevronRight className="h-4 w-4" />
            </button>
          </div>
          <h2 className="text-[28px] capitalize leading-none min-w-[10ch]">{navLabel()}</h2>
          <Button variant="secondary" size="sm" onClick={goToday}>Hoje</Button>

          <div className="ml-auto flex flex-wrap items-center gap-2">
            <CardFieldsButton className="h-8 rounded-full" defs={CAL_FIELDS} fields={calFields} onChange={saveCalFields} onReset={resetCalFields} />
            <div className="flex items-center gap-0.5 rounded-full border border-[var(--glass-border)] bg-[var(--glass-surface)] p-[3px]">
              {(['mes','semana','dia'] as const).map(v => (
                <button key={v} onClick={() => setView(v)} className={`px-4 h-8 rounded-full text-[13px] font-bold transition-all ${view===v ? 'bg-[var(--glass-surface)] text-foreground shadow-[inset_0_0_0_1px_var(--glass-border)]' : 'text-muted-foreground hover:text-foreground'}`}>
                  {v==='mes' ? 'Mês' : v==='semana' ? 'Semana' : 'Dia'}
                </button>
              ))}
            </div>
            {hasSidebar && (
              <div className="flex items-center gap-0.5 rounded-full border border-[var(--glass-border)] bg-[var(--glass-surface)] p-[3px]">
                <button onClick={() => setSubView('agenda')} className={`px-4 h-8 rounded-full text-[13px] font-bold transition-all ${subView==='agenda' ? 'bg-[var(--glass-surface)] text-foreground shadow-[inset_0_0_0_1px_var(--glass-border)]' : 'text-muted-foreground hover:text-foreground'} flex items-center gap-1.5`}>
                  <CalendarDays className="h-3.5 w-3.5" />Agenda
                </button>
                <button onClick={() => setSubView('etapas')} className={`px-4 h-8 rounded-full text-[13px] font-bold transition-all ${subView==='etapas' ? 'bg-[var(--glass-surface)] text-foreground shadow-[inset_0_0_0_1px_var(--glass-border)]' : 'text-muted-foreground hover:text-foreground'} flex items-center gap-1.5`}>
                  <Columns3 className="h-3.5 w-3.5" />Etapas
                </button>
              </div>
            )}
            <Button variant="outline" size="sm" onClick={handleSyncGoogle} disabled={syncing}>
              {syncing ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <RefreshCw className="h-3.5 w-3.5" />}
              {syncing ? 'Sincronizando...' : 'Google Agenda'}
            </Button>
            <Popover>
              <PopoverTrigger render={<Button variant="outline" size="sm" />}>
                <Palette className="h-3.5 w-3.5" />Cores
              </PopoverTrigger>
              <PopoverContent align="end" className="w-80 gap-4 rounded-2xl p-4">
                <div>
                  <p className="text-sm font-bold">Cores por tipo</p>
                  <p className="text-xs text-muted-foreground mt-0.5">Escolha a cor de cada tipo — vale para o calendário e a agenda.</p>
                </div>
                {EVENT_TYPES.map(et => (
                  <div key={et.key} className="space-y-2">
                    <p className="text-xs font-semibold">{et.label}</p>
                    <div className="flex flex-wrap gap-1.5">
                      {NOTION_COLORS.map(c => (
                        <button key={c.key} title={c.name} onClick={() => setEvColor(et.key, c.key)}
                          className={`h-6 w-6 rounded-full border-2 transition-transform hover:scale-110 ${evColors[et.key] === c.key ? 'border-foreground scale-110' : 'border-transparent'}`}
                          style={{ backgroundColor: ncStyle(c.key).dot }} />
                      ))}
                    </div>
                  </div>
                ))}
              </PopoverContent>
            </Popover>
            <PinViewButton isPinned={pinnedView.isPinned} currentValue={view} onPin={v => pinnedView.pin(v as any)} onUnpin={pinnedView.unpin} />
            {hasSidebar && (
              <PinViewButton isPinned={pinnedSubView.isPinned} currentValue={subView} onPin={v => pinnedSubView.pin(v as any)} onUnpin={pinnedSubView.unpin} />
            )}
          </div>
        </div>

        {/* filtros: tipos (com bolinha) + responsável */}
        <div className="flex flex-wrap items-center gap-2">
          {[
            { label:'Tarefas',       val:showT, set:setShowT, dot:styleOf('tarefa').dot },
            { label:'Prazos',        val:showP, set:setShowP, dot:styleOf('prazo').dot },
            { label:'Compromissos',  val:showC, set:setShowC, dot:styleOf('compromisso').dot },
            { label:'Marketing',     val:showM, set:setShowM, dot:styleOf('marketing').dot },
          ].map(f => (
            <button key={f.label} onClick={() => f.set(!f.val)}
              className={`inline-flex items-center gap-2 h-9 pl-3 pr-4 rounded-full text-[13px] font-semibold border transition-all ${
                f.val ? 'bg-[var(--glass-surface)] border-[var(--glass-border)] text-foreground' : 'border-transparent text-muted-foreground/60 hover:text-foreground'
              }`}>
              <span className="h-2 w-2 rounded-full" style={{ backgroundColor: f.val ? f.dot : 'transparent', boxShadow: `inset 0 0 0 1.5px ${f.dot}` }} />
              {f.label}
            </button>
          ))}
          <span className="mx-1 h-5 w-px bg-[var(--glass-border)]" />
          <select value={resp} onChange={e => setResp(e.target.value)} style={{ fontSize: 13 }}
            className="h-9 rounded-full border border-[var(--glass-border)] bg-[var(--glass-surface)] px-4 font-semibold text-foreground focus:outline-none cursor-pointer">
            <option value="todos">Todas as responsáveis</option>
            {Object.values(profilesMap).map(p => (
              <option key={p.id} value={p.id}>{p.display_name}</option>
            ))}
          </select>
        </div>
      </div>

      {/* ── Body ── */}
      {loading ? (
        <div className="h-64 flex items-center justify-center text-muted-foreground text-sm">Carregando eventos...</div>
      ) : (
        <div className={hasSidebar ? 'grid gap-4 grid-cols-1 md:[grid-template-columns:1fr_196px]' : ''}>
          <div>
            {view === 'mes'    && <MonthView />}
            {view === 'semana' && (subView === 'etapas' ? <StageBoard evs={weekEvents} /> : <WeekView />)}
            {view === 'dia'    && (
              <div className={subView === 'etapas' ? '' : 'rounded-3xl border border-[var(--glass-border)] bg-card p-6'}>
                {subView === 'agenda' && (
                  <div className="flex items-center justify-between mb-5">
                    <p className="text-base font-semibold capitalize text-foreground">
                      {fmtDateLong(parseYMD(selDate))}
                    </p>
                    <Button size="sm" variant="outline" className="h-7 text-xs rounded-lg" onClick={() => openQuickCreate(selDate)}>
                      <Plus className="h-3 w-3 mr-1" />Novo
                    </Button>
                  </div>
                )}
                {subView === 'etapas' ? <StageBoard evs={byDate[selDate] ?? []} /> : <DayView />}
              </div>
            )}
          </div>
          {hasSidebar && (
            <div className="hidden md:block space-y-3">
              <MiniMonth />
              <Legend />
            </div>
          )}
        </div>
      )}

      {/* Legend below on month view */}
      {view === 'mes' && (
        <div className="flex flex-wrap gap-6 px-1">
          {Object.values(profilesMap).map(p => (
            <div key={p.id} className="flex items-center gap-2">
              <div className="h-2 w-2 rounded-full" style={{backgroundColor: p.color ?? '#6E7A94'}} />
              <span className="text-xs text-muted-foreground">{p.display_name}</span>
            </div>
          ))}
          <div className="flex items-center gap-2">
            <div className="h-2 w-2 rounded-full" style={{backgroundColor: '#8577C9'}} />
            <span className="text-xs text-muted-foreground">Escritório (2+)</span>
          </div>
          <span className="text-muted-foreground/30 text-xs">·</span>
          {EVENT_TYPES.map(t => (
            <div key={t.key} className="flex items-center gap-2">
              <div className="h-2 w-2 rounded-sm" style={{ backgroundColor: styleOf(t.key).dot }} />
              <span className="text-xs text-muted-foreground">{t.label}</span>
            </div>
          ))}
        </div>
      )}

      {/* ── Edit event dialog ── */}
      {viewEv && viewEv.type !== 'marketing' && (
        <CalendarEventDialog
          kind={viewEv.type === 'prazo' ? 'deadline' : 'task'}
          id={viewEv.id.replace(/^[tdm]-/, '')}
          label={labelOf(viewEv.subtype ?? viewEv.type)}
          profilesMap={profilesMap}
          open={!!viewEv}
          onClose={() => setViewEv(null)}
          onEdit={() => { const e = viewEv; setViewEv(null); if (e) openEditEvent(e) }}
          onChanged={() => load()}
        />
      )}

      <Dialog open={editOpen} onOpenChange={setEditOpen}>
        <DialogContent className="max-w-[420px] w-[96vw] p-6">
          <DialogHeader>
            <DialogTitle>
              Editar {editTarget?.type === 'prazo' ? 'prazo' : editTarget?.type === 'compromisso' ? 'compromisso' : 'tarefa'}
            </DialogTitle>
          </DialogHeader>
          <div className="space-y-4 pt-2">
            <div className="space-y-1.5">
              <Label>Título</Label>
              <Input value={ef.title} onChange={e => setEf(f => ({ ...f, title: e.target.value }))} className="h-10" autoFocus />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <Label>Data</Label>
                <Input type="date" value={ef.date} onChange={e => setEf(f => ({ ...f, date: e.target.value }))} className="h-10" />
              </div>
              {editTarget?.type !== 'prazo' && (
                <div className="space-y-1.5">
                  <Label>Hora</Label>
                  <Input type="time" value={ef.time} onChange={e => setEf(f => ({ ...f, time: e.target.value }))} className="h-10" />
                </div>
              )}
            </div>
            <div className="space-y-1.5">
              <Label>Responsável (selecionar mais de um envia ao escritório)</Label>
              <ResponsibleSelect value={ef.responsible_ids} onChange={ids => setEf(f => ({ ...f, responsible_ids: ids }))} />
            </div>
            <div className="space-y-1.5">
              <Label>Status</Label>
              <Select value={ef.status} onValueChange={v => setEf(f => ({ ...f, status: v }))}>
                <SelectTrigger className="h-10"><SelectValue>{{ pendente: 'Pendente', cumprido: 'Cumprido', perdido: 'Perdido', concluida: 'Concluída', cancelada: 'Cancelada' }[ef.status] ?? ef.status}</SelectValue></SelectTrigger>
                <SelectContent>
                  {editTarget?.type === 'prazo' ? (
                    <>
                      <SelectItem value="pendente">Pendente</SelectItem>
                      <SelectItem value="cumprido">Cumprido</SelectItem>
                      <SelectItem value="perdido">Perdido</SelectItem>
                    </>
                  ) : (
                    <>
                      <SelectItem value="pendente">Pendente</SelectItem>
                      <SelectItem value="concluida">Concluída</SelectItem>
                      <SelectItem value="cancelada">Cancelada</SelectItem>
                    </>
                  )}
                </SelectContent>
              </Select>
            </div>
          </div>
          <DialogFooter className="pt-4">
            <Button variant="destructive" className="mr-auto" onClick={deleteEditEvent}>Excluir</Button>
            <DialogClose render={<Button variant="outline" />}>Cancelar</DialogClose>
            <Button onClick={saveEditEvent} disabled={!ef.title || saving}>{saving ? 'Salvando...' : 'Salvar'}</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* ── Sync report dialog ── */}
      <Dialog open={syncReportOpen} onOpenChange={setSyncReportOpen}>
        <DialogContent className="max-w-[600px] w-[96vw] max-h-[85vh] overflow-y-auto p-6">
          <DialogHeader><DialogTitle>Relatório de sincronização</DialogTitle></DialogHeader>
          <div className="space-y-4 pt-2">
            {(syncReport ?? []).length === 0 && (
              <p className="text-sm text-amber-600">Nenhuma conexão Google encontrada. Conecte uma agenda em Configurações.</p>
            )}
            {(syncReport ?? []).map((r, i) => (
              <div key={i} className="rounded-xl border border-border/60 p-4 space-y-2">
                <div className="flex items-center justify-between">
                  <p className="text-sm font-semibold">
                    {r.owner_type === 'office' ? 'Escritório' : 'Pessoal'} {r.email ? `— ${r.email}` : '(sem e-mail registrado)'}
                  </p>
                  <span className={`text-[10px] font-medium px-2 py-0.5 rounded-full ${r.error ? 'bg-red-100 dark:bg-red-900/40 text-red-600 dark:text-red-300' : 'bg-emerald-100 dark:bg-emerald-900/40 text-emerald-600 dark:text-emerald-300'}`}>
                    {r.error ? 'Erro' : 'OK'}
                  </span>
                </div>
                {!r.has_refresh_token && (
                  <p className="text-xs text-amber-600">⚠ Sem token salvo — precisa reconectar essa agenda.</p>
                )}
                {r.error ? (
                  <p className="text-xs text-red-600 dark:text-red-400 bg-red-50 dark:bg-red-950/30 rounded-lg p-2">{r.error}</p>
                ) : (
                  <div className="text-xs text-muted-foreground space-y-1">
                    <p>Importados do Google: <strong className="text-foreground">{r.pulled}</strong></p>
                    <p>Enviados ao Google: <strong className="text-foreground">{r.pushed}</strong> de {r.candidatesFound} candidato(s)</p>
                    <p>Removidos (não pertencem mais a esta agenda): <strong className="text-foreground">{r.removed ?? 0}</strong></p>
                    <p className="text-[10px]">({r.totalTasksInRange} tarefas + {r.totalDeadlinesInRange} prazos no período total considerado)</p>
                  </div>
                )}
                {r.pushErrors && r.pushErrors.length > 0 && (
                  <div className="space-y-1 pt-1 border-t border-border/40">
                    <p className="text-[10px] font-semibold text-red-600 uppercase">Falhas ao enviar:</p>
                    {r.pushErrors.map((pe, j) => (
                      <p key={j} className="text-[11px] text-red-600">"{pe.title}": {pe.error}</p>
                    ))}
                  </div>
                )}
              </div>
            ))}
          </div>
          <DialogFooter className="pt-4">
            <DialogClose render={<Button variant="outline" />}>Fechar</DialogClose>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* ── Quick create dialog ── */}
      <Dialog open={quickOpen} onOpenChange={setQuickOpen}>
        <DialogContent className="max-w-[520px] w-[96vw] max-h-[92vh] overflow-y-auto p-6">
          <DialogHeader><DialogTitle>Novo evento — {qf.date && fmtDateLong(parseYMD(qf.date))}</DialogTitle></DialogHeader>
          <div className="space-y-4 pt-2">
            <div className="flex gap-1.5">
              {(['tarefa', 'compromisso', 'prazo'] as const).map(t => (
                <button key={t} onClick={() => setQf(f => ({ ...f, tipo: t, subtype: t === 'tarefa' ? 'tarefa' : t === 'compromisso' ? 'compromisso' : '' }))}
                  className={`flex-1 h-9 rounded-xl text-xs font-medium border transition-all ${
                    qf.tipo === t ? 'bg-primary text-primary-foreground border-primary' : 'border-border/60 text-muted-foreground hover:border-border'
                  }`}>
                  {t === 'tarefa' ? 'Tarefa' : t === 'compromisso' ? 'Compromisso' : 'Prazo'}
                </button>
              ))}
            </div>
            <div className="space-y-1.5">
              <Label>Título</Label>
              <Input value={qf.title} onChange={e => setQf(f => ({ ...f, title: e.target.value }))} className="h-10" autoFocus />
            </div>
            {(() => {
              if (qf.tipo === 'prazo') {
                return (
                  <div className="space-y-1.5">
                    <Label>Tipo do prazo</Label>
                    <TipoPrazoCombobox value={qf.subtype} onChange={v => setQf(f => ({ ...f, subtype: v }))} placeholder="Selecione" />
                  </div>
                )
              }
              const options: [string, string][] = qf.tipo === 'compromisso'
                  ? [['compromisso', 'Compromisso'], ['reuniao', 'Reunião'], ['audiencia', 'Audiência'], ['diligencia', 'Diligência']]
                  : [['tarefa', 'Tarefa'], ['interno', 'Interno'], ['cliente', 'Cliente']]
              return (
                <div className={qf.tipo === 'prazo' ? 'space-y-1.5' : 'grid grid-cols-2 gap-3'}>
                  <div className="space-y-1.5">
                    <Label>{qf.tipo === 'prazo' ? 'Tipo do prazo' : 'Tipo'}</Label>
                    <Select value={qf.subtype} onValueChange={v => setQf(f => ({ ...f, subtype: v ?? '' }))}>
                      <SelectTrigger className="h-10"><SelectValue placeholder="Selecione">{options.find(o => o[0] === qf.subtype)?.[1]}</SelectValue></SelectTrigger>
                      <SelectContent>{options.map(o => <SelectItem key={o[0]} value={o[0]}>{o[1]}</SelectItem>)}</SelectContent>
                    </Select>
                  </div>
                  {qf.tipo !== 'prazo' && (
                    <div className="space-y-1.5">
                      <Label>Prioridade</Label>
                      <Select value={qf.priority} onValueChange={v => setQf(f => ({ ...f, priority: v ?? 'media' }))}>
                        <SelectTrigger className="h-10"><SelectValue>{({ baixa: 'Baixa', media: 'Média', alta: 'Alta', urgente: 'Urgente' } as Record<string, string>)[qf.priority]}</SelectValue></SelectTrigger>
                        <SelectContent>
                          <SelectItem value="baixa">Baixa</SelectItem>
                          <SelectItem value="media">Média</SelectItem>
                          <SelectItem value="alta">Alta</SelectItem>
                          <SelectItem value="urgente">Urgente</SelectItem>
                        </SelectContent>
                      </Select>
                    </div>
                  )}
                </div>
              )
            })()}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="space-y-1.5 min-w-0">
                <Label>Cliente</Label>
                <ClientCombobox clients={qClients} value={qf.client_id} onChange={id => setQf(f => ({ ...f, client_id: id, process_id: '' }))} />
              </div>
              <div className="space-y-1.5 min-w-0">
                <Label>Processo</Label>
                <ProcessCombobox processes={qf.client_id ? qProcesses.filter(p => p.client_id === qf.client_id) : qProcesses} value={qf.process_id}
                  onChange={id => setQf(f => ({ ...f, process_id: id, client_id: f.client_id || (qProcesses.find(p => p.id === id)?.client_id ?? '') }))} />
              </div>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <Label>Data de início</Label>
                <Input type="date" value={qf.date} onChange={e => setQf(f => ({ ...f, date: e.target.value }))} className="h-10" />
              </div>
              {qf.tipo !== 'prazo' && (
                <div className="space-y-1.5">
                  <Label>Horário de início</Label>
                  <Input type="time" value={qf.time} onChange={e => setQf(f => ({ ...f, time: e.target.value }))} className="h-10" />
                </div>
              )}
            </div>
            {qf.tipo !== 'prazo' && (
              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-1.5">
                  <Label>Data de fim (opcional)</Label>
                  <Input type="date" value={qf.endDate} onChange={e => setQf(f => ({ ...f, endDate: e.target.value }))} className="h-10" />
                </div>
                <div className="space-y-1.5">
                  <Label>Horário de fim (opcional)</Label>
                  <Input type="time" value={qf.endTime} onChange={e => setQf(f => ({ ...f, endTime: e.target.value }))} className="h-10" />
                </div>
              </div>
            )}
            <div className="space-y-1.5">
              <Label>Descrição (opcional)</Label>
              <textarea
                className="w-full rounded-xl border border-input bg-background px-3 py-2 text-sm min-h-[80px] resize-none focus:outline-none focus:ring-1 focus:ring-ring"
                value={qf.description}
                onChange={e => setQf(f => ({ ...f, description: e.target.value }))}
              />
            </div>
            <div className="space-y-1.5">
              <Label>Link (opcional)</Label>
              <Input value={qf.link} onChange={e => setQf(f => ({ ...f, link: e.target.value }))} placeholder="https://..." className="h-10" />
            </div>
            <div className="space-y-1.5">
              <Label>Responsável (selecionar mais de um envia ao escritório)</Label>
              <ResponsibleSelect value={qf.responsible_ids} onChange={ids => setQf(f => ({ ...f, responsible_ids: ids }))} />
            </div>
          </div>
          <DialogFooter className="pt-4">
            <DialogClose render={<Button variant="outline" />}>Cancelar</DialogClose>
            <Button onClick={saveQuickCreate} disabled={!qf.title || saving}>{saving ? 'Criando...' : 'Criar'}</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  )
}
