import { useEffect, useState, useMemo, useCallback } from 'react'
import { useNavigate } from 'react-router-dom'
import { supabase } from '@/integrations/supabase/client'
import { useAuth } from '@/contexts/AuthContext'
import { soft } from '@/lib/colors'
import { Card } from '@/components/ui/card'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Textarea } from '@/components/ui/textarea'
import { Switch } from '@/components/ui/switch'
import { Tabs, TabsList, TabsTrigger } from '@/components/ui/tabs'
import {
  Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter, DialogClose, DialogTrigger,
} from '@/components/ui/dialog'
import {
  Select, SelectTrigger, SelectValue, SelectContent, SelectItem,
} from '@/components/ui/select'
import {
  Table, TableBody, TableCell, TableHead, TableHeader, TableRow,
} from '@/components/ui/table'
import {
  Plus, Search, Users, TrendingUp, UserCheck, UserX, Pencil, Trash2,
  Phone, Mail, GripVertical, LayoutGrid, List, Eye, Settings2,
  ChevronUp, ChevronDown, ChevronLeft, ChevronRight, X, ExternalLink, Scale, ClipboardList, FileText,
  ArrowUp, ArrowDown, ArrowUpDown, Copy,
} from 'lucide-react'
import { fmtBRL, fmtDate, parseBRL } from '@/lib/format'
import { useModuleAccess } from '@/lib/modules'
import { DataGrid, type GridColumn } from '@/components/DataGrid'
import { Table2 } from 'lucide-react'
import { AreaTags } from '@/components/AreaTags'
import { loadClientPartnerLink, syncClientPartnerLink } from '@/lib/partners'
import { ClientPartnerInfo } from '@/components/ClientPartnerInfo'
import { exportExcel, exportPDF, fmtDateBR, fmtBRLStr } from '@/lib/exportData'
import { ExportMenu } from '@/components/ExportMenu'
import { ClientFormDialog, emptyClientForm, type ClientFormData, GENDERS, MARITAL_STATUSES, REP_ROLES, REP_DOCUMENT_TYPES, STATES } from '@/components/ClientForm'
import { findDocsByName, isZapSignConfigured, type ZapSignDoc } from '@/lib/zapsign'
import { DriveFolderPicker } from '@/components/DriveFolderPicker'
import { DriveFileList } from '@/components/DriveFileList'
import { updateDriveFolder, DRIVE_COLOR_RED, DRIVE_COLOR_GREEN } from '@/lib/googleDrive'
import { toast } from 'sonner'
import { Sensitive } from '@/components/Sensitive'
import { KanbanDndContext, DroppableColumn, DraggableCard } from '@/components/DndKanban'
import { KanbanScrollRow } from '@/components/KanbanScrollRow'
import { SortableStageList, StageColorPicker } from '@/components/StageManagerList'
import { usePinnedView } from '@/hooks/usePinnedView'
import { PinViewButton } from '@/components/PinViewButton'
import { useCardFields } from '@/hooks/useCardFields'
import { CardFieldsButton } from '@/components/CardFieldsButton'
import { ActivityTimeline, type ExternalEntry } from '@/components/ActivityTimeline'
import { logActivity, logChanges } from '@/lib/activityLog'
import { ResponsibleSelect, ResponsibleAvatars, useProfilesMap } from '@/components/ResponsibleSelect'

// ── Types ──
interface Client {
  id: string
  name: string
  email: string | null
  phone: string | null
  cpf_cnpj: string | null
  type: string
  area: string | null
  status: string
  responsible: string | null
  responsible_ids: string[] | null
  notes: string | null
  birth_date: string | null
  address: string | null
  portal_visible: boolean
  created_at: string
  created_by: string | null
  // extra
  referred_by: string | null
  referral_fee_pct: number | null
  signed_at: string | null
  first_contact_at: string | null
  origin: string | null
  potential_value: number | null
  drive_url: string | null
  drive_folder_id: string | null
  nationality: string | null
  marital_status: string | null
  profession: string | null
  rg_number: string | null
  rg_issuer: string | null
  gender: string | null
  cep: string | null
  street: string | null
  address_number: string | null
  complement: string | null
  neighborhood: string | null
  city: string | null
  state: string | null
  tags: string | null
  rep_name: string | null
  rep_cpf: string | null
  rep_role: string | null
  rep_document_type: string | null
  rep_address: string | null
}

interface Lead {
  id: string
  name: string
  email: string | null
  phone: string | null
  cpf_cnpj: string | null
  source: string | null
  status: string
  business_unit?: string | null
  lost_reason?: string | null
  potential_value: number | null
  notes: string | null
  responsible: string | null
  responsible_ids: string[] | null
  next_followup: string | null
  drive_folder_id: string | null
  drive_url: string | null
  client_id: string | null
  referred_by: string | null
  referral_fee_pct: number | null
  first_contact_at: string | null
  signed_at: string | null
  created_at: string
  created_by: string | null
  // dados p/ qualificação (opcionais — dá pra gerar já em fase de lead)
  type: string | null
  gender: string | null
  nationality: string | null
  marital_status: string | null
  profession: string | null
  rg_number: string | null
  rg_issuer: string | null
  cep: string | null
  street: string | null
  address_number: string | null
  complement: string | null
  neighborhood: string | null
  city: string | null
  state: string | null
  rep_name: string | null
  rep_cpf: string | null
  rep_role: string | null
  rep_document_type: string | null
  rep_address: string | null
  tags: string | null
  birth_date: string | null
  created_by: string | null
}

// ── Types ──
interface PipelineStage {
  id: string
  label: string
  value: string
  color: string
  position: number
  show_in_kanban: boolean
}

// ── Constants ──
const AREAS = ['Família', 'Cível', 'Trabalhista', 'Empresarial', 'Consumidor', 'Sucessões', 'Criminal', 'Outro']
const MONTH_NAMES = ['Janeiro','Fevereiro','Março','Abril','Maio','Junho','Julho','Agosto','Setembro','Outubro','Novembro','Dezembro']
const LOST_REASONS = ['Preço / honorários', 'Escolheu outro escritório', 'Sem resposta / sumiu', 'Resolveu sozinho', 'Sem causa / sem viabilidade', 'Fora da nossa área', 'Outro']
const LEAD_SOURCES = ['Indicação', 'Google', 'Instagram', 'WhatsApp', 'Site', 'Evento', 'Outro']


function getInitials(name: string) {
  return name.split(' ').map(w => w[0]).slice(0, 2).join('').toUpperCase()
}

function getAvatarColor(name: string) {
  void name
  return '#26406E'
}

// ── Cabeçalho de tabela clicável para ordenar (estilo Google Drive) ──
function SortableHead({ label, active, dir, onClick }: {
  label: string; active: boolean; dir: 'asc' | 'desc'; onClick: () => void
}) {
  return (
    <TableHead className="select-none cursor-pointer hover:text-foreground transition-colors" onClick={onClick}>
      <span className="inline-flex items-center gap-1">
        {label}
        {active ? (dir === 'asc' ? <ArrowUp className="h-3 w-3" /> : <ArrowDown className="h-3 w-3" />) : <ArrowUpDown className="h-3 w-3 opacity-30" />}
      </span>
    </TableHead>
  )
}

// ── Lead Card (Kanban) ──
function LeadCard({ lead, onClick, onStatusChange, stages, displaySignedAt }: {
  lead: Lead; onClick: () => void; onStatusChange: (id: string, status: string) => void
  stages: PipelineStage[]; displaySignedAt?: string | null
}) {
  const kanbanStages = stages.filter(s => s.show_in_kanban)
  const currentIdx = kanbanStages.findIndex(s => s.value === lead.status)
  const nextStage = currentIdx >= 0 && currentIdx < kanbanStages.length - 1
    ? kanbanStages[currentIdx + 1]
    : null

  const [zapStatus, setZapStatus] = useState<'checking' | 'pending' | 'signed' | 'not_found' | null>(null)
  const profilesMap = useProfilesMap()

  useEffect(() => {
    if (lead.status !== 'contrato_enviado' || !isZapSignConfigured()) return
    setZapStatus('checking')
    findDocsByName(lead.name).then(docs => {
      if (docs.length === 0) setZapStatus('not_found')
      else if (docs.some(d => d.status === 'signed')) setZapStatus('signed')
      else setZapStatus('pending')
    })
  }, [lead.status, lead.name])

  return (
    <div className="p-3 rounded-lg border bg-background hover:shadow-md transition-shadow cursor-pointer" onClick={onClick}>
      <div className="flex items-start justify-between gap-2">
        <p className="text-sm font-medium truncate flex-1"><Sensitive>{lead.name}</Sensitive></p>
        {lead.client_id && (
          <Badge className="text-[9px] h-4 bg-emerald-100 dark:bg-emerald-900/40 text-emerald-700 dark:text-emerald-300 hover:bg-emerald-100 dark:hover:bg-emerald-900/40 shrink-0">✓ Cliente</Badge>
        )}
        <ResponsibleAvatars ids={lead.responsible_ids} profilesMap={profilesMap} size="xs" />
      </div>
      <p className="text-xs text-muted-foreground mt-0.5 flex items-center gap-1.5 flex-wrap">
        <span className={`text-[9px] font-semibold px-1.5 py-0.5 rounded ${lead.business_unit === 'saas' ? 'bg-primary/10 text-primary' : 'bg-muted text-muted-foreground'}`}>{lead.business_unit === 'saas' ? 'Sistema' : 'Advocacia'}</span>
        {lead.source}
      </p>
      {lead.potential_value ? (
        <p className="text-xs font-medium text-green-600 mt-1">{fmtBRL(lead.potential_value)}</p>
      ) : null}
      {lead.first_contact_at && (
        <p className="text-[10px] text-muted-foreground mt-1">
          1º contato: {new Date(lead.first_contact_at + 'T00:00').toLocaleDateString('pt-BR')}
        </p>
      )}
      {(displaySignedAt ?? lead.signed_at) && (
        <p className="text-[10px] font-medium text-emerald-600 dark:text-emerald-400 mt-1">
          ✓ Fechado em: {new Date((displaySignedAt ?? lead.signed_at) + 'T00:00').toLocaleDateString('pt-BR')}
        </p>
      )}
      {lead.next_followup && (
        <p className="text-[10px] text-muted-foreground mt-1">
          Follow-up: {new Date(lead.next_followup + 'T00:00').toLocaleDateString('pt-BR')}
        </p>
      )}
      {/* ZapSign status */}
      {zapStatus && lead.status === 'contrato_enviado' && (
        <div className={`mt-2 text-[10px] font-medium flex items-center gap-1 px-2 py-1 rounded-md ${
          zapStatus === 'signed' ? 'bg-green-100 text-green-700 dark:bg-green-900/30 dark:text-green-400' :
          zapStatus === 'pending' ? 'bg-amber-100 text-amber-700 dark:bg-amber-900/30 dark:text-amber-400' :
          zapStatus === 'checking' ? 'bg-muted text-muted-foreground' :
          'bg-muted text-muted-foreground'
        }`}>
          <span className={`h-1.5 w-1.5 rounded-full ${
            zapStatus === 'signed' ? 'bg-green-500' :
            zapStatus === 'pending' ? 'bg-amber-500 animate-pulse' :
            'bg-gray-400'
          }`} />
          {zapStatus === 'checking' && 'Verificando ZapSign...'}
          {zapStatus === 'signed' && '✓ Assinado no ZapSign'}
          {zapStatus === 'pending' && 'Aguardando assinatura'}
          {zapStatus === 'not_found' && 'Documento não encontrado'}
        </div>
      )}
      {nextStage && (
        <Button
          variant="ghost"
          size="sm"
          className="w-full mt-2 h-7 text-[11px] text-muted-foreground hover:text-foreground"
          onClick={e => { e.stopPropagation(); onStatusChange(lead.id, nextStage.value) }}
        >
          Avançar → {nextStage.label}
        </Button>
      )}
    </div>
  )
}

// ── Client View Dialog ────────────────────────────────────────────────────────
interface ClientDetail extends Client {
  processes?: { id: string; title: string; number: string | null; type: string | null; status: string }[]
  tasks?: { id: string; title: string; priority: string | null; status: string; due_date: string | null }[]
  finance?: { paid: number; pending: number; overdue: number }
  zapDocs?: { name: string; status: string; created_at: string }[]
  leadCreatedAt?: string | null
}

const STATUS_COLORS: Record<string, string> = {
  ativo: 'bg-emerald-100 dark:bg-emerald-900/40 text-emerald-700 dark:text-emerald-300',
  inativo: 'bg-gray-100 dark:bg-gray-800 text-gray-600 dark:text-gray-300',
  prospecto: 'bg-blue-100 dark:bg-blue-900/40 text-blue-700 dark:text-blue-300',
}
const PRIORITY_COLORS: Record<string, string> = {
  alta: 'bg-red-100 dark:bg-red-900/40 text-red-700 dark:text-red-300',
  media: 'bg-amber-100 dark:bg-amber-900/40 text-amber-700 dark:text-amber-300',
  baixa: 'bg-gray-100 dark:bg-gray-800 text-gray-600 dark:text-gray-300',
}
const TASK_STATUS_COLORS: Record<string, string> = {
  pendente: 'bg-amber-100 dark:bg-amber-900/40 text-amber-700 dark:text-amber-300',
  em_andamento: 'bg-blue-100 dark:bg-blue-900/40 text-blue-700 dark:text-blue-300',
  concluida: 'bg-emerald-100 dark:bg-emerald-900/40 text-emerald-700 dark:text-emerald-300',
  concluído: 'bg-emerald-100 dark:bg-emerald-900/40 text-emerald-700 dark:text-emerald-300',
}

function fmtAddr(c: Client) {
  const parts = [c.street, c.address_number, c.complement, c.neighborhood, c.city && c.state ? `${c.city}/${c.state}` : c.city ?? c.state, c.cep ? `CEP ${c.cep}` : null]
  return parts.filter(Boolean).join(', ') || null
}

// Monta o trecho "nacionalidade, estado civil, profissão" com concordância de
// gênero (nacionalidade, estado civil terminam em -o/-a conforme o gênero) —
// compartilhado entre a qualificação de pessoa física (o próprio cliente) e a
// de pessoa jurídica (o representante legal).
function personQualificationBits(opts: {
  nationality: string | null; maritalStatus: string | null; profession: string | null
  feminino: boolean
}): string[] {
  const { feminino } = opts
  // Normaliza pra raiz (remove -o/-a final) antes de aplicar o gênero certo,
  // já que o cadastro guarda "brasileira" como padrão mesmo pra clientes
  // homens até alguém editar o campo manualmente.
  const nationalityRoot = (opts.nationality || 'brasileiro').trim().toLowerCase().replace(/[oa]$/, '')
  const nationality = nationalityRoot + (feminino ? 'a' : 'o')

  const maritalBase = (opts.maritalStatus || '').replace(/\s*\(a\)\s*$/i, '').trim()
  const marital = maritalBase
    ? (feminino ? maritalBase.replace(/o$/, 'a') : maritalBase).toLowerCase()
    : null

  const profession = opts.profession?.trim() || null

  const bits = [nationality]
  if (marital) bits.push(marital)
  if (profession) bits.push(profession)
  return bits
}

function formatAddress(parts: {
  street: string | null; number: string | null; complement: string | null
  neighborhood: string | null; city: string | null; state: string | null; cep: string | null
}): string | null {
  const addrParts = [
    parts.street,
    parts.number ? `nº ${parts.number}` : null,
    parts.complement,
    parts.neighborhood ? `Bairro ${parts.neighborhood}` : null,
    parts.city && parts.state ? `${parts.city}/${parts.state}` : parts.city ?? parts.state,
    parts.cep ? `CEP ${parts.cep}` : null,
  ]
  return addrParts.filter(Boolean).join(', ') || null
}

// Gera o texto de qualificação jurídica padrão (pessoa física ou jurídica) a
// partir dos dados já cadastrados do cliente. Concordância de gênero segue o
// campo Gênero (do próprio cliente, ou do representante legal no caso de PJ)
// — quando não informado, assume masculino (convenção mais comum nos modelos
// usados).
interface QualificationSource {
  name: string
  type: string | null
  gender: string | null
  nationality: string | null
  marital_status: string | null
  profession: string | null
  cpf_cnpj: string | null
  email: string | null
  street: string | null
  address_number: string | null
  complement: string | null
  neighborhood: string | null
  city: string | null
  state: string | null
  cep: string | null
  rg_number: string | null
  rg_issuer: string | null
  rep_name: string | null
  rep_cpf: string | null
  rep_role: string | null
  rep_document_type: string | null
  rep_address: string | null
}

function generateQualification(c: QualificationSource): string | null {
  if (c.type === 'pessoa_fisica') {
    const feminino = c.gender === 'Feminino'
    const [nationality, marital, profession] = personQualificationBits({
      nationality: c.nationality, maritalStatus: c.marital_status, profession: c.profession, feminino,
    })
    const cpf = c.cpf_cnpj?.trim() || null
    const addr = formatAddress({
      street: c.street, number: c.address_number, complement: c.complement,
      neighborhood: c.neighborhood, city: c.city, state: c.state, cep: c.cep,
    })
    const email = c.email?.trim() || null

    const bits: string[] = [c.name.toUpperCase(), nationality]
    if (marital) bits.push(marital)
    if (profession) bits.push(profession)
    if (cpf) bits.push(`inscrit${feminino ? 'a' : 'o'} no CPF sob o nº ${cpf}`)
    if (addr) bits.push(`residente e domiciliad${feminino ? 'a' : 'o'} na ${addr}`)
    if (email) bits.push(`endereço eletrônico ${email}`)

    if (bits.length <= 1) return null
    return bits.join(', ') + '.'
  }

  if (c.type === 'pessoa_juridica') {
    const cnpj = c.cpf_cnpj?.trim() || null
    const sede = formatAddress({
      street: c.street, number: c.address_number, complement: c.complement,
      neighborhood: c.neighborhood, city: c.city, state: c.state, cep: c.cep,
    })
    const email = c.email?.trim() || null
    const repName = c.rep_name?.trim() || null
    if (!cnpj && !repName) return null

    const feminino = c.gender === 'Feminino'
    const [nationality, marital, profession] = personQualificationBits({
      nationality: c.nationality, maritalStatus: c.marital_status, profession: c.profession, feminino,
    })
    const repQualBits = [nationality, marital, profession].filter(Boolean)
    const repRg = c.rg_number?.trim() ? `${c.rg_number.trim()}${c.rg_issuer ? ` ${c.rg_issuer.trim()}` : ''}` : null
    const repCpf = c.rep_cpf?.trim() || null
    const repAddr = c.rep_address?.trim() || null
    const repRole = c.rep_role?.trim() || 'representante legal'
    const docType = c.rep_document_type?.trim() || 'Contrato Social'

    const bits: string[] = [c.name.toUpperCase(), 'pessoa jurídica de direito privado']
    if (cnpj) bits.push(`inscrita no CNPJ sob o nº ${cnpj}`)
    if (sede) bits.push(`com sede na ${sede}`)
    if (email) bits.push(`com endereço eletrônico ${email}`)
    if (repName) {
      bits.push(`neste ato representada por seu(sua) ${repRole}`)
      let repBit = repName.toUpperCase()
      if (repQualBits.length > 0) repBit += `, ${repQualBits.join(', ')}`
      bits.push(repBit)
      if (repRg) bits.push(`portador${feminino ? 'a' : ''} da Cédula de Identidade RG nº ${repRg}`)
      if (repCpf) bits.push(`inscrit${feminino ? 'a' : 'o'} no CPF sob o nº ${repCpf}`)
      if (repAddr) bits.push(`residente e domiciliad${feminino ? 'a' : 'o'} na ${repAddr}`)
      bits.push(`conforme ${docType} anexo`)
    }

    if (bits.length <= 2) return null
    return bits.join(', ') + '.'
  }

  return null
}

function InfoRow({ label, value, copyable }: { label: string; value?: string | null; copyable?: boolean }) {
  if (!value) return null
  return (
    <div className="flex items-center gap-1 text-sm">
      <span className="text-muted-foreground shrink-0">{label}:</span>
      <span className="font-medium">{value}</span>
      {copyable && (
        <button
          onClick={() => { navigator.clipboard.writeText(value); toast.success(`${label} copiado!`) }}
          className="p-0.5 hover:bg-muted rounded shrink-0" title={`Copiar ${label}`}
        >
          <Copy className="h-3 w-3 text-muted-foreground" />
        </button>
      )}
    </div>
  )
}

function ClientViewDialog({ client, open, onClose, onEdit, onDelete, onNewTask, onNewProcess }: {
  client: Client | null
  open: boolean
  onClose: () => void
  onEdit: () => void
  onDelete: () => void
  onNewTask: () => void
  onNewProcess: () => void
}) {
  const { can } = useModuleAccess()
  const canFinanceiro = can('financeiro')
  const [detail, setDetail] = useState<ClientDetail | null>(null)
  const [qualification, setQualification] = useState<string | null>(null)
  const [activityExtras, setActivityExtras] = useState<ExternalEntry[]>([])
  const profilesMap = useProfilesMap()
  const navigate = useNavigate()

  useEffect(() => {
    if (!client || !open) return
    setDetail(null)
    setQualification(null)
    setActivityExtras([])
    Promise.all([
      supabase.from('processes').select('id, title, number, type, status').eq('client_id', client.id).order('created_at', { ascending: false }),
      supabase.from('tasks').select('id, title, priority, status, due_date, created_at').eq('client_id', client.id).order('due_date', { ascending: true }),
      supabase.from('finance').select('id, description, value, paid, due_date, type, created_at').eq('client_id', client.id),
      supabase.from('leads').select('created_at').eq('client_id', client.id).limit(1).maybeSingle(),
      supabase.from('deadlines').select('id, title, due_date, created_at').eq('client_id', client.id),
      // Se o ZapSign falhar (rede, CORS, token expirado etc.) isso não pode
      // derrubar o resto do painel do cliente — antes, um erro aqui fazia o
      // Promise.all inteiro rejeitar e nada carregava (financeiro, tarefas,
      // prazos ficavam todos em branco silenciosamente).
      isZapSignConfigured() ? findDocsByName(client.name).catch(() => []) : Promise.resolve([]),
    ]).then(([procs, tasks, fin, lead, deadlines, zapDocs]) => {
      const now = new Date().toISOString().slice(0, 10)
      const paid = (fin.data ?? []).filter(f => f.paid).reduce((s, f) => s + f.value, 0)
      const pending = (fin.data ?? []).filter(f => !f.paid && f.due_date >= now).reduce((s, f) => s + f.value, 0)
      const overdue = (fin.data ?? []).filter(f => !f.paid && f.due_date < now).reduce((s, f) => s + f.value, 0)
      setDetail({
        ...client,
        processes: procs.data ?? [],
        tasks: tasks.data ?? [],
        finance: { paid, pending, overdue },
        leadCreatedAt: lead.data?.created_at ?? null,
        zapDocs: Array.isArray(zapDocs) ? (zapDocs as any[]).map(d => ({ name: d.name ?? d.original_file ?? '—', status: d.status, created_at: d.created_at ?? '' })) : [],
      })

      // Linha do tempo completa: tudo que já existe ligado a esse cliente
      // (financeiro, tarefas, prazos, andamentos dos processos dele) misturado
      // com os comentários, cada um com sua tag colorida.
      const processIds = (procs.data ?? []).map(p => p.id)
      const extras: ExternalEntry[] = [
        ...(tasks.data ?? []).map(t => ({
          id: `task-${t.id}`, text: `Tarefa: ${t.title}${t.due_date ? ` (${fmtDate(t.due_date)})` : ''}`,
          created_at: t.created_at, tag: { label: 'Tarefa', color: '#6A8FC7' },
        })),
        ...(deadlines.data ?? []).map(d => ({
          id: `deadline-${d.id}`, text: `Prazo: ${d.title} — ${fmtDate(d.due_date)}`,
          created_at: d.created_at, tag: { label: 'Prazo', color: '#D96C87' },
        })),
        ...(fin.data ?? []).map(f => ({
          id: `fin-${f.id}`, text: `${f.type === 'receita' ? 'Receita' : 'Despesa'}: ${f.description ?? ''} — ${fmtBRL(f.value)}`,
          created_at: f.created_at, tag: { label: 'Financeiro', color: '#6E9C7D' },
        })),
      ]
      setActivityExtras(extras)

      if (processIds.length > 0) {
        supabase.from('process_updates').select('id, text, author, created_at').in('process_id', processIds)
          .then(({ data: updates }) => {
            setActivityExtras(prev => [
              ...prev,
              ...((updates ?? []).map(u => ({
                id: `pu-${u.id}`, text: u.text, author: u.author, created_at: u.created_at,
                tag: { label: 'Andamento', color: '#8577C9' },
                onDelete: async () => {
                  if (!confirm('Excluir este andamento do processo?')) return
                  const { error } = await supabase.from('process_updates').delete().eq('id', u.id)
                  if (error) { toast.error('Não foi possível excluir: ' + error.message); return }
                  setActivityExtras(prev => prev.filter(x => x.id !== `pu-${u.id}`))
                  toast.success('Andamento excluído')
                },
              }))),
            ])
          })
      }
    })
  }, [client, open])

  if (!client) return null
  const c = detail ?? client
  const addr = fmtAddr(client)
  const financeiro = detail?.finance

  // Tempo como cliente
  const tempoCliente = (() => {
    const dias = Math.floor((Date.now() - new Date(client.created_at).getTime()) / 86400000)
    if (dias < 30) return `${dias} dias`
    if (dias < 365) return `${Math.floor(dias / 30)} meses`
    const anos = Math.floor(dias / 365)
    const meses = Math.floor((dias % 365) / 30)
    return meses > 0 ? `${anos} ano${anos > 1 ? 's' : ''} e ${meses} meses` : `${anos} ano${anos > 1 ? 's' : ''}`
  })()

  // Próxima tarefa pendente
  const proximaTarefa = detail?.tasks?.find(t => t.status === 'pendente' || t.status === 'em_andamento')

  // Data de primeiro contato (lead ou campo manual ou created_at)
  const primeiroContato = client.first_contact_at ?? detail?.leadCreatedAt ?? null

  return (
    <Dialog open={open} onOpenChange={v => { if (!v) onClose() }}>
      <DialogContent
        className="max-w-[680px] w-[96vw] max-h-[90vh] overflow-y-auto overflow-x-hidden p-0"
        onInteractOutside={e => e.preventDefault()}
        onPointerDownOutside={e => e.preventDefault()}
        onFocusOutside={e => e.preventDefault()}
      >
        {/* Header */}
        <div className="flex items-start justify-between gap-3 px-6 pt-6 pb-4 border-b">
          <div className="flex items-center gap-3">
            <div className="h-11 w-11 rounded-full flex items-center justify-center text-white text-base font-bold shrink-0"
              style={{ backgroundColor: getAvatarColor(client.name) }}>
              {getInitials(client.name)}
            </div>
            <div>
              <h2 className="text-lg font-semibold leading-tight flex items-center gap-1.5">
                <Sensitive>{client.name}</Sensitive>
                <button onClick={() => { navigator.clipboard.writeText(client.name); toast.success('Nome copiado!') }} className="p-0.5 hover:bg-muted rounded shrink-0" title="Copiar nome">
                  <Copy className="h-3.5 w-3.5 text-muted-foreground" />
                </button>
              </h2>
              <div className="flex items-center gap-1.5 mt-1">
                <span className={`text-[11px] font-semibold px-2 py-0.5 rounded-full ${STATUS_COLORS[client.status] ?? 'bg-gray-100 dark:bg-gray-800 text-gray-600 dark:text-gray-300'}`}>
                  {client.status.toUpperCase()}
                </span>
                <span className="text-[11px] font-semibold px-2 py-0.5 rounded-full bg-muted text-muted-foreground">
                  {client.type === 'pessoa_fisica' ? 'PF' : 'PJ'}
                </span>
                <ResponsibleAvatars ids={client.responsible_ids} profilesMap={profilesMap} size="xs" />
              </div>
            </div>
          </div>
        </div>

        <div className="px-6 py-4 space-y-5 min-w-0">
          {/* Cards financeiros */}
          {financeiro && canFinanceiro && (
            <div className="grid grid-cols-3 gap-3">
              <div className="rounded-xl border p-3 text-center">
                <p className="text-[10px] text-muted-foreground mb-1">Pago</p>
                <p className="text-base font-bold text-emerald-600">{fmtBRL(financeiro.paid)}</p>
              </div>
              <div className="rounded-xl border p-3 text-center">
                <p className="text-[10px] text-muted-foreground mb-1">A vencer</p>
                <p className="text-base font-bold text-amber-600">{fmtBRL(financeiro.pending)}</p>
              </div>
              <div className="rounded-xl border p-3 text-center">
                <p className="text-[10px] text-muted-foreground mb-1">Atrasado</p>
                <p className={`text-base font-bold ${financeiro.overdue > 0 ? 'text-red-600' : 'text-muted-foreground'}`}>{fmtBRL(financeiro.overdue)}</p>
              </div>
              <button
                onClick={() => { onClose(); navigate(`/financeiro?cliente=${client.id}`) }}
                className="col-span-3 flex items-center justify-center gap-1.5 text-xs text-primary hover:underline -mt-1"
              >
                <ExternalLink className="h-3 w-3" />Ver todos os lançamentos no Financeiro
              </button>
            </div>
          )}

          {/* Linha de tempo rápida */}
          <div className="flex flex-wrap gap-3">
            {primeiroContato && (
              <div className="flex-1 min-w-[120px] rounded-lg bg-muted/40 border px-3 py-2 text-center">
                <p className="text-[10px] text-muted-foreground">1º contato</p>
                <p className="text-sm font-semibold">{new Date(primeiroContato).toLocaleDateString('pt-BR')}</p>
              </div>
            )}
            {client.signed_at && (
              <div className="flex-1 min-w-[120px] rounded-lg bg-muted/40 border px-3 py-2 text-center">
                <p className="text-[10px] text-muted-foreground">Assinatura</p>
                <p className="text-sm font-semibold">{new Date(client.signed_at + 'T00:00').toLocaleDateString('pt-BR')}</p>
              </div>
            )}
            {client.portal_visible && (
              <div className="flex-1 min-w-[120px] rounded-lg bg-emerald-50 dark:bg-emerald-900/20 border border-emerald-200 px-3 py-2 text-center">
                <p className="text-[10px] text-emerald-600">Portal</p>
                <p className="text-sm font-semibold text-emerald-700">Ativo</p>
              </div>
            )}
          </div>

          {/* Próxima tarefa */}
          {proximaTarefa && (
            <div className="flex items-center gap-2 rounded-lg border border-amber-200 bg-amber-50 dark:bg-amber-900/20 px-3 py-2">
              <ClipboardList className="h-3.5 w-3.5 text-amber-600 shrink-0" />
              <div className="flex-1 min-w-0">
                <p className="text-[10px] text-amber-600 font-semibold">Próxima tarefa</p>
                <p className="text-sm truncate">{proximaTarefa.title}</p>
              </div>
              {proximaTarefa.due_date && (
                <span className="text-[10px] text-amber-600 shrink-0">{new Date(proximaTarefa.due_date + 'T00:00').toLocaleDateString('pt-BR')}</span>
              )}
            </div>
          )}

          <ClientPartnerInfo clientId={client.id} />

          {/* Dados */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-x-8 gap-y-1.5">
            <InfoRow label="CPF/CNPJ" value={client.cpf_cnpj} copyable />
            <InfoRow label="E-mail" value={client.email} copyable />
            <InfoRow label="Telefone" value={client.phone} copyable />
            <InfoRow label="Origem" value={client.origin === 'Indicação' && client.referred_by ? `Indicação (${client.referred_by})` : client.origin} />
            {client.area && (
              <div className="flex items-center gap-1 text-sm">
                <span className="text-muted-foreground shrink-0">Área:</span>
                <AreaTags area={client.area} />
              </div>
            )}
            <InfoRow label="Responsável" value={(client.responsible_ids ?? []).map(id => profilesMap[id]?.display_name).filter(Boolean).join(', ') || null} />
            {client.type === 'pessoa_juridica' && (
              <>
                <InfoRow label="Representante" value={client.rep_name} copyable />
                <InfoRow label="Cargo do representante" value={client.rep_role} />
                <InfoRow label="CPF do representante" value={client.rep_cpf} copyable />
              </>
            )}
            <InfoRow label={client.type === 'pessoa_juridica' ? 'Nacionalidade (repr.)' : 'Nacionalidade'} value={client.nationality} />
            <InfoRow label={client.type === 'pessoa_juridica' ? 'Estado Civil (repr.)' : 'Estado Civil'} value={client.marital_status} />
            <InfoRow label={client.type === 'pessoa_juridica' ? 'Profissão (repr.)' : 'Profissão'} value={client.profession} />
            {client.type === 'pessoa_fisica' && (
              <InfoRow label="Nascimento" value={client.birth_date ? new Date(client.birth_date + 'T00:00').toLocaleDateString('pt-BR') : null} />
            )}
            {client.rg_number && (
              <InfoRow label={client.type === 'pessoa_juridica' ? 'RG (repr.)' : 'RG'} value={`${client.rg_number}${client.rg_issuer ? ` / ${client.rg_issuer}` : ''}`} />
            )}
            {client.type === 'pessoa_juridica' && client.rep_address && (
              <InfoRow label="Endereço do representante" value={client.rep_address} />
            )}
            {client.potential_value && <InfoRow label="Potencial" value={fmtBRL(Number(client.potential_value))} />}
            {client.tags && <InfoRow label="Tags" value={client.tags} />}
          </div>

          {addr && (
            <div className="text-sm">
              <span className="text-muted-foreground">{client.type === 'pessoa_juridica' ? 'Endereço da sede: ' : 'Endereço: '}</span>
              <span className="font-medium">{addr}</span>
            </div>
          )}

          {(client.type === 'pessoa_fisica' || client.type === 'pessoa_juridica') && (
            <div className="rounded-lg border px-4 py-3 space-y-2">
              <div className="flex items-center justify-between gap-2 min-w-0">
                <p className="text-[10px] text-muted-foreground uppercase tracking-wide truncate">Qualificação</p>
                <Button
                  variant="outline" size="sm" className="h-7 text-xs"
                  onClick={() => {
                    const q = generateQualification(client)
                    if (!q) {
                      toast.error(client.type === 'pessoa_juridica'
                        ? 'Preencha o CNPJ e os dados do representante legal para gerar a qualificação.'
                        : 'Preencha CPF, nacionalidade, estado civil ou endereço para gerar a qualificação.')
                      return
                    }
                    setQualification(q)
                  }}
                >
                  Gerar qualificação
                </Button>
              </div>
              {qualification && (
                <div className="flex items-start gap-2">
                  <p className="text-sm flex-1 whitespace-pre-wrap">{qualification}</p>
                  <button
                    onClick={() => { navigator.clipboard.writeText(qualification); toast.success('Qualificação copiada!') }}
                    className="p-1 hover:bg-muted rounded shrink-0" title="Copiar qualificação"
                  >
                    <Copy className="h-3.5 w-3.5 text-muted-foreground" />
                  </button>
                </div>
              )}
            </div>
          )}

          {client.notes && (
            <div className="rounded-lg bg-muted/40 border px-4 py-3">
              <p className="text-[10px] text-muted-foreground uppercase tracking-wide mb-1">Observações</p>
              <p className="text-sm whitespace-pre-wrap">{client.notes}</p>
            </div>
          )}

          {/* Processos vinculados */}
          {(detail?.processes?.length ?? 0) > 0 && (
            <div>
              <p className="text-[11px] font-semibold uppercase tracking-wide text-muted-foreground mb-2">
                Processos Vinculados ({detail!.processes!.length})
              </p>
              <div className="space-y-1.5">
                {detail!.processes!.map(p => (
                  <div
                    key={p.id}
                    className="flex items-center justify-between gap-2 rounded-lg border px-3 py-2 min-w-0 cursor-pointer hover:bg-muted/50 transition-colors"
                    onClick={() => { onClose(); navigate(`/processos?open=${p.id}`) }}
                  >
                    <p className="text-sm truncate flex-1 min-w-0">
                      {p.title}{p.number ? ` (${p.number})` : ''}
                    </p>
                    <div className="flex gap-1 shrink-0">
                      {p.type && <span className="text-[10px] font-semibold px-1.5 py-0.5 rounded bg-purple-100 dark:bg-purple-900/40 text-purple-700 dark:text-purple-300">{p.type.toUpperCase()}</span>}
                      <span className="text-[10px] font-semibold px-1.5 py-0.5 rounded bg-blue-100 dark:bg-blue-900/40 text-blue-700 dark:text-blue-300">{p.status.toUpperCase().replace('_', ' ')}</span>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Tarefas vinculadas */}
          {(detail?.tasks?.length ?? 0) > 0 && (
            <div>
              <p className="text-[11px] font-semibold uppercase tracking-wide text-muted-foreground mb-2">
                Tarefas Vinculadas ({detail!.tasks!.length})
              </p>
              <div className="space-y-1.5">
                {detail!.tasks!.map(t => (
                  <div
                    key={t.id}
                    className="flex items-center justify-between gap-2 rounded-lg border px-3 py-2 cursor-pointer hover:bg-muted/50 transition-colors"
                    onClick={() => { onClose(); navigate(`/tarefas?open=${t.id}`) }}
                  >
                    <p className="text-sm truncate flex-1">{t.title}</p>
                    <div className="flex gap-1 shrink-0">
                      {t.priority && <span className={`text-[10px] font-semibold px-1.5 py-0.5 rounded ${PRIORITY_COLORS[t.priority] ?? 'bg-gray-100 dark:bg-gray-800 text-gray-600 dark:text-gray-300'}`}>{t.priority.toUpperCase()}</span>}
                      <span className={`text-[10px] font-semibold px-1.5 py-0.5 rounded ${TASK_STATUS_COLORS[t.status] ?? 'bg-gray-100 dark:bg-gray-800 text-gray-600 dark:text-gray-300'}`}>{t.status.toUpperCase().replace('_', ' ')}</span>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Documentos ZapSign */}
          {(detail?.zapDocs?.length ?? 0) > 0 && (
            <div>
              <p className="text-[11px] font-semibold uppercase tracking-wide text-muted-foreground mb-2">
                Documentos ZapSign ({detail!.zapDocs!.length})
              </p>
              <div className="space-y-1.5">
                {detail!.zapDocs!.map((doc, i) => (
                  <div key={i} className="flex items-center justify-between gap-2 rounded-lg border px-3 py-2">
                    <p className="text-sm truncate flex-1">{doc.name}</p>
                    <span className={`text-[10px] font-semibold px-1.5 py-0.5 rounded shrink-0 ${
                      doc.status === 'signed' ? 'bg-emerald-100 dark:bg-emerald-900/40 text-emerald-700 dark:text-emerald-300' :
                      doc.status === 'pending' ? 'bg-amber-100 dark:bg-amber-900/40 text-amber-700 dark:text-amber-300' :
                      'bg-gray-100 dark:bg-gray-800 text-gray-600 dark:text-gray-300'
                    }`}>
                      {doc.status === 'signed' ? '✓ ASSINADO' : doc.status === 'pending' ? 'AGUARDANDO' : doc.status.toUpperCase()}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Link de pasta ou documentos (OneDrive, Dropbox etc.) */}
          {!client.drive_folder_id && client.drive_url && (
            <div className="flex items-center justify-between rounded-xl border border-border/60 bg-muted/30 px-3 py-2">
              <p className="text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">Pasta ou documentos</p>
              <button onClick={() => window.open(client.drive_url!, '_blank')} className="flex items-center gap-1 text-[11px] text-primary hover:underline">
                <ExternalLink className="h-3 w-3" />Abrir link
              </button>
            </div>
          )}

          {/* Pasta no Drive */}
          {client.drive_folder_id && (
            <div className="rounded-xl border border-border/60 overflow-hidden">
              <div className="flex items-center justify-between px-3 py-2 border-b bg-muted/30">
                <p className="text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">Arquivos da Pasta</p>
                {client.drive_url && (
                  <button onClick={() => window.open(client.drive_url!, '_blank')} className="flex items-center gap-1 text-[11px] text-primary hover:underline">
                    <ExternalLink className="h-3 w-3" />Abrir no Drive
                  </button>
                )}
              </div>
              <div className="p-3">
                <DriveFileList folderId={client.drive_folder_id} />
              </div>
            </div>
          )}

          {/* Ações rápidas */}
          <div className="flex flex-wrap gap-2 pt-1">
            <Button variant="outline" size="sm" onClick={() => { onClose(); onNewProcess() }}>
              <Scale className="h-3.5 w-3.5 mr-1.5" />Criar Processo
            </Button>
            <Button variant="outline" size="sm" onClick={() => { onClose(); onNewTask() }}>
              <ClipboardList className="h-3.5 w-3.5 mr-1.5" />Nova Tarefa
            </Button>
          </div>

          <div className="flex items-center justify-between gap-2 pt-2 border-t">
            <Button variant="destructive" size="sm" onClick={onDelete}>
              <Trash2 className="h-3.5 w-3.5 mr-1.5" />Excluir
            </Button>
            <Button size="sm" onClick={onEdit}>
              <Pencil className="h-3.5 w-3.5 mr-1.5" />Editar
            </Button>
          </div>

          <div className="pt-2 border-t min-w-0">
            <ActivityTimeline entityType="client" entityId={client.id} createdAt={client.created_at} createdBy={client.created_by} externalEntries={activityExtras} />
          </div>
        </div>
      </DialogContent>
    </Dialog>
  )
}

// Campos que o cartão do cliente mostra (cada usuário escolhe; fica salvo no usuário).
const CLIENT_CARD_FIELDS = [
  { key: 'area', label: 'Área / tipo' },
  { key: 'responsavel', label: 'Responsável' },
  { key: 'status', label: 'Status' },
  { key: 'telefone', label: 'Telefone' },
  { key: 'email', label: 'E-mail' },
  { key: 'documento', label: 'CPF / CNPJ' },
]
const CLIENT_DEFAULT_VISIBLE: Record<string, boolean> = {
  area: true, responsavel: true, status: true, telefone: false, email: false, documento: false,
}

// ── Client Card ──
import { TagChips, splitTags } from '@/components/TagChips'

function ClientCard({ client, onEdit, fields }: { client: Client; onEdit: () => void; fields: Record<string, boolean> }) {
  const profilesMap = useProfilesMap()
  const color = getAvatarColor(client.name)
  return (
    <Card className="p-4 hover:shadow-md transition-shadow cursor-pointer" onClick={onEdit}>
      <div className="flex items-start gap-3">
        <div
          className="h-10 w-10 rounded-full flex items-center justify-center text-white text-sm font-semibold shrink-0"
          style={{ backgroundColor: color }}
        >
          {getInitials(client.name)}
        </div>
        <div className="min-w-0 flex-1">
          <p className="font-medium text-sm truncate"><Sensitive>{client.name}</Sensitive></p>
          {fields.area && (client.area
            ? <AreaTags area={client.area} className="mt-0.5" />
            : <p className="text-xs text-muted-foreground truncate">{client.type}</p>)}
          <TagChips tags={client.tags} max={3} className="mt-1.5" />
          {fields.telefone && client.phone && <p className="text-xs text-muted-foreground truncate mt-0.5"><Sensitive>{client.phone}</Sensitive></p>}
          {fields.email && client.email && <p className="text-xs text-muted-foreground truncate"><Sensitive>{client.email}</Sensitive></p>}
          {fields.documento && client.cpf_cnpj && <p className="text-xs text-muted-foreground truncate"><Sensitive>{client.cpf_cnpj}</Sensitive></p>}
          {(fields.responsavel || fields.status) && (
          <div className="flex flex-wrap items-center gap-1.5 mt-2">
            {fields.responsavel && <ResponsibleAvatars ids={client.responsible_ids} profilesMap={profilesMap} size="xs" />}
            {fields.status && (
              <Badge variant={client.status === 'ativo' ? 'active' : 'secondary'} className="text-[10px]">
                {client.status.toUpperCase()}
              </Badge>
            )}
          </div>
          )}
        </div>
      </div>
    </Card>
  )
}

// ── Main ──
// ── Lead View Dialog ──
function LeadViewDialog({ lead, open, onClose, onEdit, onDelete, onConvert, onMoveStage, stages }: {
  lead: Lead | null
  open: boolean
  onClose: () => void
  onEdit: () => void
  onDelete: () => void
  onConvert: () => void
  onMoveStage: (status: string) => void
  stages: PipelineStage[]
}) {
  const profilesMap = useProfilesMap()
  const [qualification, setQualification] = useState<string | null>(null)
  useEffect(() => { setQualification(null) }, [lead?.id])
  if (!lead) return null
  const stageInfo = stages.find(s => s.value === lead.status)
  const kanbanStages = stages.filter(s => s.show_in_kanban)
  const currentIdx = kanbanStages.findIndex(s => s.value === lead.status)
  const nextStage = currentIdx >= 0 && currentIdx < kanbanStages.length - 1 ? kanbanStages[currentIdx + 1] : null

  return (
    <Dialog open={open} onOpenChange={v => { if (!v) onClose() }}>
      <DialogContent className="max-w-[560px] w-[96vw] max-h-[90vh] overflow-y-auto p-0">
        <div className="flex items-start justify-between gap-3 px-6 pt-6 pb-4 border-b">
          <div className="flex-1 min-w-0">
            <div className="flex items-center gap-2 flex-wrap mb-1.5">
              {stageInfo && (
                <Badge className="text-[10px]" style={{ backgroundColor: stageInfo.color, color: '#fff' }}>{stageInfo.label}</Badge>
              )}
              {lead.client_id && <Badge className="text-[10px] bg-emerald-100 dark:bg-emerald-900/40 text-emerald-700 dark:text-emerald-300">✓ Cliente</Badge>}
              {lead.source && <Badge variant="outline" className="text-[10px]">{lead.source}</Badge>}
            </div>
            <h2 className="text-lg font-semibold leading-tight"><Sensitive>{lead.name}</Sensitive></h2>
          </div>
        </div>

        <div className="px-6 py-4 space-y-4">
          <div className="grid grid-cols-2 gap-3 text-sm">
            {lead.email && (
              <div><p className="text-[11px] text-muted-foreground">E-mail</p><p className="font-medium">{lead.email}</p></div>
            )}
            {lead.phone && (
              <div><p className="text-[11px] text-muted-foreground">Telefone</p><p className="font-medium">{lead.phone}</p></div>
            )}
            {lead.potential_value ? (
              <div><p className="text-[11px] text-muted-foreground">Valor potencial</p><p className="font-medium text-green-600">{fmtBRL(lead.potential_value)}</p></div>
            ) : null}
            {lead.responsible_ids && lead.responsible_ids.length > 0 && (
              <div>
                <p className="text-[11px] text-muted-foreground">Responsável</p>
                <div className="mt-1"><ResponsibleAvatars ids={lead.responsible_ids} profilesMap={profilesMap} size="xs" /></div>
              </div>
            )}
            {lead.next_followup && (
              <div><p className="text-[11px] text-muted-foreground">Próximo follow-up</p><p className="font-medium">{new Date(lead.next_followup + 'T00:00').toLocaleDateString('pt-BR')}</p></div>
            )}
            <div><p className="text-[11px] text-muted-foreground">Empresa</p><p className="font-medium">{lead.business_unit === 'saas' ? 'Sistema (SRJUR)' : 'Advocacia'}</p></div>
            {lead.referred_by && (
              <div><p className="text-[11px] text-muted-foreground">Indicado por</p><p className="font-medium">{lead.referred_by}</p></div>
            )}
            {lead.referral_fee_pct != null && (
              <div><p className="text-[11px] text-muted-foreground">% repasse</p><p className="font-medium">{lead.referral_fee_pct}%</p></div>
            )}
          </div>

          <div className="rounded-lg border px-4 py-3 space-y-2">
            <div className="flex items-center justify-between gap-2 min-w-0">
              <p className="text-[10px] text-muted-foreground uppercase tracking-wide truncate">Qualificação</p>
              <Button
                variant="outline" size="sm" className="h-7 text-xs"
                onClick={() => {
                  const q = generateQualification(lead)
                  if (!q) {
                    toast.error(lead.type === 'pessoa_juridica'
                      ? 'Preencha o CNPJ e os dados do representante legal para gerar a qualificação.'
                      : 'Preencha CPF, nacionalidade, estado civil ou endereço para gerar a qualificação.')
                    return
                  }
                  setQualification(q)
                }}
              >
                Gerar qualificação
              </Button>
            </div>
            {qualification && (
              <div className="flex items-start gap-2">
                <p className="text-sm flex-1 whitespace-pre-wrap">{qualification}</p>
                <button
                  onClick={() => { navigator.clipboard.writeText(qualification); toast.success('Qualificação copiada!') }}
                  className="p-1 hover:bg-muted rounded shrink-0" title="Copiar qualificação"
                >
                  <Copy className="h-3.5 w-3.5 text-muted-foreground" />
                </button>
              </div>
            )}
          </div>

          {lead.notes && (
            <div>
              <p className="text-[11px] text-muted-foreground mb-1">Observações</p>
              <p className="text-sm whitespace-pre-wrap">{lead.notes}</p>
            </div>
          )}

          {lead.drive_url && (
            <a href={lead.drive_url} target="_blank" rel="noopener noreferrer" className="text-sm text-primary inline-flex items-center gap-1">
              Ver pasta de documentos
            </a>
          )}
        </div>

        <DialogFooter className="px-6 pb-6 pt-2 flex-wrap gap-2 mx-0 mb-0 rounded-none border-t-0">
          <Button variant="destructive" className="mr-auto" onClick={onDelete}>Excluir</Button>
          {!lead.client_id && (
            <Button variant="outline" onClick={onConvert}>Converter em cliente</Button>
          )}
          {nextStage && (
            <Button variant="outline" onClick={() => onMoveStage(nextStage.value)}>Avançar → {nextStage.label}</Button>
          )}
          <Button onClick={onEdit}>Editar</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}

export default function Clientes() {
  const navigate = useNavigate()
  const { profile } = useAuth()
  const profilesMap = useProfilesMap()
  const [clients, setClients] = useState<Client[]>([])
  const [leadsAll, setLeads] = useState<Lead[]>([])
  // Empresa do CRM: vazio = as duas. Lead sem empresa é da Advocacia. Tudo que o CRM calcula segue este filtro.
  const [crmUnit, setCrmUnit] = useState<'' | 'advocacia' | 'saas'>('')
  const leads = useMemo(() => leadsAll.filter(l => !crmUnit || (crmUnit === 'saas' ? l.business_unit === 'saas' : l.business_unit !== 'saas')), [leadsAll, crmUnit])
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [tab, setTab] = useState<'crm' | 'ativos' | 'encerrados'>('ativos')
  const [search, setSearch] = useState('')
  const [tagFilter, setTagFilter] = useState('todos')
  const [viewMode, setViewMode] = useState<'cards' | 'table' | 'sheet'>('cards')
  const [crmSheet, setCrmSheet] = useState(false)
  const [ufFilter, setUfFilter] = useState('todos')
  const { fields: cardFields, save: saveCardFields, reset: resetCardFields } = useCardFields('clientes', CLIENT_DEFAULT_VISIBLE)
  const [tableSortColumn, setTableSortColumn] = useState<'name' | 'type' | 'area' | 'phone' | 'email' | 'responsible' | 'status' | 'signed_at' | null>(null)
  const [tableSortDir, setTableSortDir] = useState<'asc' | 'desc'>('asc')
  const toggleTableSort = (col: typeof tableSortColumn) => {
    if (tableSortColumn === col) setTableSortDir(d => (d === 'asc' ? 'desc' : 'asc'))
    else { setTableSortColumn(col); setTableSortDir('asc') }
  }
  const pinnedView = usePinnedView('clientes_view', 'cards')
  useEffect(() => { if (pinnedView.loaded && pinnedView.isPinned) setViewMode(pinnedView.pinnedValue as any) }, [pinnedView.loaded])
  const [collapsedStages, setCollapsedStages] = useState<Set<string>>(new Set())
  const toggleStageCollapsed = (stageValue: string) => {
    setCollapsedStages(prev => {
      const next = new Set(prev)
      if (next.has(stageValue)) next.delete(stageValue)
      else next.add(stageValue)
      return next
    })
  }
  const [viewClient, setViewClient] = useState<Client | null>(null)
  const [dialogOpen, setDialogOpen] = useState(() => sessionStorage.getItem('srjur_client_dialog') === '1')
  const [leadDialogOpen, setLeadDialogOpen] = useState(false)
  const [editingClient, setEditingClient] = useState<Client | null>(null)
  const [editingLead, setEditingLead] = useState<Lead | null>(null)
  const [viewLead, setViewLead] = useState<Lead | null>(null)
  const [stages, setStages] = useState<PipelineStage[]>([])
  const [stagesDialogOpen, setStagesDialogOpen] = useState(false)
  const [quickLeadOpen, setQuickLeadOpen] = useState(false)
  const [quickName, setQuickName] = useState('')
  const [quickUnit, setQuickUnit] = useState<'advocacia' | 'saas'>('advocacia')
  const [quickPhone, setQuickPhone] = useState('')
  const [quickSaving, setQuickSaving] = useState(false)
  const [newStageLabel, setNewStageLabel] = useState('')
  const [newStageColor, setNewStageColor] = useState('#8577C9')

  // Client form — persiste no sessionStorage para sobreviver reload do PWA
  const [cf, setCf] = useState<ClientFormData>(() => {
    try {
      const saved = sessionStorage.getItem('srjur_client_form')
      return saved ? { ...emptyClientForm, ...JSON.parse(saved) } : { ...emptyClientForm }
    } catch { return { ...emptyClientForm } }
  })

  // Lead form
  const emptyLf = {
    name: '', email: '', phone: '', cpf_cnpj: '', source: '',
    status: 'novo', potential_value: '', notes: '', responsible: '', responsible_ids: [] as string[],
    next_followup: '', drive_folder_id: '', drive_url: '',
    referred_by: '', referral_fee_pct: '', first_contact_at: '', signed_at: '',
    business_unit: 'advocacia', lost_reason: '',
    type: 'pessoa_fisica', gender: 'Não informado', nationality: 'brasileira', marital_status: 'Não informado',
    profession: '', rg_number: '', rg_issuer: '', cep: '', street: '', address_number: '',
    complement: '', neighborhood: '', city: '', state: '',
    rep_name: '', rep_cpf: '', rep_role: '', rep_document_type: 'Contrato Social', rep_address: '',
    tags: '', birth_date: '',
  }
  const [lf, setLf] = useState(emptyLf)
  const [lfQualOpen, setLfQualOpen] = useState(true)

  const resetCf = () => {
    setCf({ ...emptyClientForm })
    setEditingClient(null)
  }

  const resetLf = () => {
    setLf({ ...emptyLf, responsible_ids: defaultLeadResponsibleId ? [defaultLeadResponsibleId] : [] })
    setEditingLead(null)
  }

  const loadData = async () => {
    setLoading(true)
    const [{ data: c }, { data: l }, { data: s }] = await Promise.all([
      supabase.from('clients').select('*').order('name'),
      supabase.from('leads').select('*').order('created_at', { ascending: false }),
      supabase.from('pipeline_stages').select('*').order('position'),
    ])
    setClients((c as Client[]) ?? [])
    setLeads((l as Lead[]) ?? [])
    setStages(((s as PipelineStage[]) ?? []).map(st => ({ ...st, color: soft(st.color) ?? st.color })))
    setLoading(false)
  }

  const reorderPipelineStages = async (newOrder: PipelineStage[]) => {
    const withPositions = newOrder.map((s, i) => ({ ...s, position: i }))
    setStages(withPositions)
    await Promise.all(withPositions.map(s => supabase.from('pipeline_stages').update({ position: s.position }).eq('id', s.id)))
  }

  const [driveRootFolderId, setDriveRootFolderId] = useState<string | null>(null)
  const [defaultLeadResponsibleId, setDefaultLeadResponsibleId] = useState<string | null>(null)

  useEffect(() => { loadData() }, [])
  useEffect(() => {
    supabase.from('office_settings').select('drive_root_folder_id, default_lead_responsible_id').order('created_at', { ascending: true }).limit(1).maybeSingle().then(({ data }) => {
      setDriveRootFolderId(data?.drive_root_folder_id ?? null)
      setDefaultLeadResponsibleId(data?.default_lead_responsible_id ?? null)
    })
  }, [])

  // Abre a ficha do cliente quando vem de um link (?open=<id>, ou o antigo ?id=<id>) de outra tela
  useEffect(() => {
    if (loading) return
    const sp = new URLSearchParams(window.location.search)
    const openId = sp.get('open') ?? sp.get('id')
    if (openId) {
      const c = clients.find(x => x.id === openId)
      if (c) setViewClient(c)
      window.history.replaceState({}, '', window.location.pathname)
    }
  }, [loading])

  // Abre o formulário certo quando vem de um atalho "+ Novo" (ex: Dashboard)
  useEffect(() => {
    const params = new URLSearchParams(window.location.search)
    const kind = params.get('new')
    if (kind === 'lead') {
      setTab('crm')
      resetLf()
      setLeadDialogOpen(true)
      window.history.replaceState({}, '', window.location.pathname)
    } else if (kind === 'cliente') {
      resetCf()
      setDialogOpen(true)
      window.history.replaceState({}, '', window.location.pathname)
    }
  }, [])

  // Persiste form e estado do dialog no sessionStorage
  useEffect(() => {
    if (dialogOpen) {
      sessionStorage.setItem('srjur_client_dialog', '1')
      sessionStorage.setItem('srjur_client_form', JSON.stringify(cf))
      if (editingClient) sessionStorage.setItem('srjur_client_editing_id', editingClient.id)
      else sessionStorage.removeItem('srjur_client_editing_id')
    } else {
      sessionStorage.removeItem('srjur_client_dialog')
      sessionStorage.removeItem('srjur_client_form')
      sessionStorage.removeItem('srjur_client_editing_id')
    }
  }, [dialogOpen, cf, editingClient])

  // Restaura editingClient após reload (quando sessionStorage indicar edição em andamento)
  useEffect(() => {
    const savedId = sessionStorage.getItem('srjur_client_editing_id')
    if (savedId && clients.length > 0 && !editingClient) {
      const found = clients.find(c => c.id === savedId)
      if (found) setEditingClient(found)
    }
  }, [clients])

  // ZapSign: check for signed contracts and auto-advance leads
  useEffect(() => {
    if (!isZapSignConfigured() || leadsAll.length === 0) return

    const checkZapSign = async () => {
      // !l.client_id evita recriar o cliente (e as tarefas de onboarding) toda
      // vez que o efeito roda de novo pra um lead cujo status ainda não foi
      // atualizado — sem essa guarda, um lead "preso" gera um cliente duplicado
      // a cada recarregamento da tela.
      const contractLeads = leadsAll.filter(l => l.status === 'contrato_enviado' && !l.client_id)
      if (contractLeads.length === 0) return

      for (const lead of contractLeads) {
        const docs = await findDocsByName(lead.name)
        const signedDoc = docs.find(d => d.status === 'signed')
        if (signedDoc) {
          // Sem isso o lead virava cliente ativo com tarefas de onboarding
          // criadas, mas o card ficava "preso" em Contrato Enviado no kanban
          // pra sempre, em vez de avançar pra Contrato Assinado.
          await supabase.from('leads').update({ status: 'contrato_assinado' }).eq('id', lead.id)
          await autoConvertLead(lead)
          loadData()
        }
      }
    }

    const timer = setTimeout(checkZapSign, 2000)
    return () => clearTimeout(timer)
  }, [leadsAll])

  // ── Filtered data ──
  const filteredClients = useMemo(() => {
    const statusFilter = tab === 'ativos' ? 'ativo' : 'inativo'
    let list = clients
      .filter(c => c.status === statusFilter)
      .filter(c => tagFilter === 'todos' || splitTags(c.tags).includes(tagFilter))
      .filter(c => ufFilter === 'todos' || c.state === ufFilter)
      .filter(c => !search || c.name.toLowerCase().includes(search.toLowerCase()) || (c.tags ?? '').toLowerCase().includes(search.toLowerCase()))
    if (tableSortColumn) {
      const dir = tableSortDir === 'asc' ? 1 : -1
      list = [...list].sort((a, b) => {
        switch (tableSortColumn) {
          case 'name': return a.name.localeCompare(b.name) * dir
          case 'type': return (a.type ?? '').localeCompare(b.type ?? '') * dir
          case 'area': return (a.area ?? '').localeCompare(b.area ?? '') * dir
          case 'phone': return (a.phone ?? '').localeCompare(b.phone ?? '') * dir
          case 'email': return (a.email ?? '').localeCompare(b.email ?? '') * dir
          case 'responsible': return (a.responsible ?? '').localeCompare(b.responsible ?? '') * dir
          case 'status': return (a.status ?? '').localeCompare(b.status ?? '') * dir
          case 'signed_at': return (a.signed_at ?? '').localeCompare(b.signed_at ?? '') * dir
          default: return 0
        }
      })
    }
    return list
  }, [clients, tab, search, tagFilter, ufFilter, tableSortColumn, tableSortDir])
  const allClientTags = useMemo(() => [...new Set(clients.flatMap(c => splitTags(c.tags)))].sort(), [clients])

  // Período do CRM: filtra o funil (kanban + resumo "no período"). Lead com
  // contrato já assinado usa a data de FECHAMENTO (signed_at) — assim o card
  // aparece no mês em que o negócio foi efetivamente fechado, não no mês em
  // que o lead entrou no funil. Os demais (ainda em aberto) usam created_at.
  // "perdido" fica visível de propósito (senão o lead simplesmente sumia da
  // tela sem deixar rastro de que existiu).
  const now = new Date()
  const [crmPeriodMode, setCrmPeriodMode] = useState<'mes' | 'ano' | 'tudo'>('mes')
  const [crmMonth, setCrmMonth] = useState(now.getMonth())
  const [crmYear, setCrmYear] = useState(now.getFullYear())

  const goPrevMonth = () => {
    if (crmMonth === 0) { setCrmMonth(11); setCrmYear(y => y - 1) }
    else setCrmMonth(m => m - 1)
  }
  const goNextMonth = () => {
    if (crmMonth === 11) { setCrmMonth(0); setCrmYear(y => y + 1) }
    else setCrmMonth(m => m + 1)
  }

  const inCrmPeriod = (createdAt: string) => {
    if (crmPeriodMode === 'tudo') return true
    const d = new Date(createdAt)
    if (crmPeriodMode === 'ano') return d.getFullYear() === crmYear
    return d.getFullYear() === crmYear && d.getMonth() === crmMonth
  }
  // Lead já convertido em cliente: a data de assinatura "oficial" é editada
  // na ficha do cliente (tela mais completa), não na do lead — então usamos
  // ela aqui como fonte da verdade, com o campo do próprio lead como reserva
  // (ex.: alguém preencheu só no lead, ou o cliente ainda não tem essa data).
  const clientSignedAtById = useMemo(() => {
    const map = new Map<string, string | null>()
    clients.forEach(c => map.set(c.id, c.signed_at ?? null))
    return map
  }, [clients])
  const effectiveSignedAt = (lead: Lead) =>
    (lead.client_id ? clientSignedAtById.get(lead.client_id) : null) ?? lead.signed_at
  const inCrmPeriodLead = (lead: Lead) => inCrmPeriod(effectiveSignedAt(lead) ?? lead.created_at)

  const filteredLeads = useMemo(() => {
    return leads
      .filter(l => l.status !== 'convertido')
      .filter(inCrmPeriodLead)
      .filter(l => !search || l.name.toLowerCase().includes(search.toLowerCase()))
  }, [leads, search, crmPeriodMode, crmMonth, crmYear])

  const leadsByStage = useMemo(() => {
    const map = new Map<string, Lead[]>()
    stages.forEach(s => map.set(s.value, []))
    filteredLeads.forEach(l => {
      const arr = map.get(l.status) ?? []
      arr.push(l)
      map.set(l.status, arr)
    })
    return map
  }, [filteredLeads, stages])

  // ── Stats ──
  const totalAtivos = clients.filter(c => c.status === 'ativo').length
  // "Geral" = sempre todos os leads, independente do filtro de período do CRM.
  const totalLeadsGeral = leads.filter(l => l.status !== 'perdido' && l.status !== 'convertido' && !l.client_id).length
  const pipelineValueGeral = leads
    .filter(l => l.status !== 'perdido' && !l.client_id)
    .reduce((s, l) => s + (l.potential_value ?? 0), 0)
  // "No período" = respeita o filtro Mês/Ano/Tudo selecionado no CRM.
  const leadsNoPeriodo = leads.filter(l => inCrmPeriod(l.created_at))
  const totalLeadsPeriodo = leadsNoPeriodo.filter(l => l.status !== 'perdido' && l.status !== 'convertido' && !l.client_id).length
  const pipelineValuePeriodo = leadsNoPeriodo
    .filter(l => l.status !== 'perdido' && !l.client_id)
    .reduce((s, l) => s + (l.potential_value ?? 0), 0)
  const totalLeads = totalLeadsGeral

  // ── Client CRUD ──
  const openEditClient = (c: any) => {
    setCf({
      name: c.name ?? '', type: c.type ?? 'pessoa_fisica', cpf_cnpj: c.cpf_cnpj ?? '',
      email: c.email ?? '', phone: c.phone ?? '', gender: c.gender ?? 'Não informado',
      nationality: c.nationality ?? 'brasileira', marital_status: c.marital_status ?? 'Não informado',
      profession: c.profession ?? '', rg_number: c.rg_number ?? '', rg_issuer: c.rg_issuer ?? '',
      cep: c.cep ?? '', street: c.street ?? '', address_number: c.address_number ?? '',
      complement: c.complement ?? '', neighborhood: c.neighborhood ?? '',
      city: c.city ?? '', state: c.state ?? '',
      responsible: c.responsible ?? '', responsible_ids: c.responsible_ids ?? [], origin: c.origin ?? '', referred_by: c.referred_by ?? '',
      referral_fee_pct: c.referral_fee_pct ? String(c.referral_fee_pct) : '',
      area: c.area ?? '', areas_selected: c.area ? c.area.split(', ') : [],
      potential_value: c.potential_value ? String(c.potential_value) : '',
      drive_url: c.drive_url ?? '', drive_folder_id: c.drive_folder_id ?? '', tags: c.tags ?? '', notes: c.notes ?? '',
      status: c.status ?? 'ativo', portal_visible: c.portal_visible ?? false,
      birth_date: c.birth_date ?? '', signed_at: c.signed_at ?? '', first_contact_at: c.first_contact_at ?? '',
      inactivated_at: (c as any).inactivated_at ?? '', inactive_reason: (c as any).inactive_reason ?? '',
      rep_name: c.rep_name ?? '', rep_cpf: c.rep_cpf ?? '', rep_role: c.rep_role ?? '',
      rep_document_type: c.rep_document_type ?? 'Contrato Social', rep_address: c.rep_address ?? '',
      is_juridico: c.is_juridico ?? true, is_saas: c.is_saas ?? false, is_cortesia: c.is_cortesia ?? false,
    })
    setEditingClient(c)
    setDialogOpen(true)
    loadClientPartnerLink(c.id).then(link => { if (Object.keys(link).length) setCf(f => ({ ...f, ...link })) })
  }

  const saveClient = async () => {
    if (saving) return
    setSaving(true)
    try {
    const payload = {
      name: cf.name, email: cf.email ? cf.email.trim().toLowerCase() : null, phone: cf.phone || null,
      cpf_cnpj: cf.cpf_cnpj || null, type: cf.type,
      area: cf.areas_selected.length > 0 ? cf.areas_selected.join(', ') : null,
      status: cf.status,
      responsible_ids: cf.responsible_ids,
      responsible: cf.responsible_ids.length > 1
        ? cf.responsible_ids.map(id => profilesMap[id]?.display_name).filter(Boolean).join(' e ')
        : (profilesMap[cf.responsible_ids[0]]?.display_name ?? null),
      notes: cf.notes || null,
      birth_date: cf.birth_date || null, portal_visible: cf.portal_visible,
      gender: cf.gender || null, nationality: cf.nationality || null,
      marital_status: cf.marital_status || null, profession: cf.profession || null,
      rg_number: cf.rg_number || null, rg_issuer: cf.rg_issuer || null,
      cep: cf.cep || null, street: cf.street || null,
      address_number: cf.address_number || null, complement: cf.complement || null,
      neighborhood: cf.neighborhood || null, city: cf.city || null, state: cf.state || null,
      origin: cf.origin || null, referred_by: cf.referred_by || null,
      referral_fee_pct: cf.referral_fee_pct ? parseFloat(cf.referral_fee_pct) : null,
      signed_at: cf.signed_at || null, first_contact_at: cf.first_contact_at || null,
      potential_value: parseBRL(cf.potential_value),
      drive_url: cf.drive_url || null, drive_folder_id: cf.drive_folder_id || null, tags: cf.tags || null,
      rep_name: cf.rep_name || null, rep_cpf: cf.rep_cpf || null, rep_role: cf.rep_role || null,
      rep_document_type: cf.rep_document_type || null, rep_address: cf.rep_address || null,
      is_juridico: cf.is_juridico, is_saas: cf.is_saas, is_cortesia: cf.is_cortesia,
    }
    // Encerramento (data/motivo): se o banco ainda não tem as colunas (migration pendente), salva o resto.
    const extrasEncerramento = cf.status === 'inativo' ? { inactivated_at: cf.inactivated_at || null, inactive_reason: cf.inactive_reason || null } : {}
    if (editingClient) {
      let { error } = await supabase.from('clients').update({ ...payload, ...extrasEncerramento }).eq('id', editingClient.id)
      if (error && /inactiv/.test(error.message)) ({ error } = await supabase.from('clients').update(payload).eq('id', editingClient.id))
      if (error) { toast.error('Erro ao salvar cliente: ' + error.message); return }
      logChanges('client', editingClient.id, editingClient as unknown as Record<string, unknown>, payload as unknown as Record<string, unknown>, { name: 'nome', email: 'e-mail', phone: 'telefone', cpf_cnpj: 'CPF/CNPJ', type: 'tipo', area: 'área', responsible_ids: 'responsáveis', notes: 'observações', address: 'endereço', tags: 'etiquetas', birth_date: 'data de nascimento' })
      const linkErr = await syncClientPartnerLink(editingClient.id, cf.origin === 'Indicação' ? cf : { ...cf, partner_id: '' })
      if (linkErr) toast.error('Cliente salvo, mas a parceria não: ' + linkErr)
      if (editingClient.status !== cf.status) {
        logActivity('client', editingClient.id, `Status alterado para "${({ ativo: 'Ativo', inativo: 'Encerrado', prospecto: 'Prospecto' } as Record<string, string>)[cf.status] ?? cf.status}"`)
      }
    } else {
      const { data: newClient, error } = await supabase.from('clients').insert({ ...payload, created_by: profile?.id ?? null }).select('id').single()
      if (error) { toast.error('Erro ao criar cliente: ' + error.message); return }
      // If new client, create task to complete registration
      if (newClient) {
        const linkErr = cf.origin === 'Indicação' && cf.partner_id ? await syncClientPartnerLink(newClient.id, cf) : null
        if (linkErr) toast.error('Cliente criado, mas a parceria não: ' + linkErr)
        await supabase.from('tasks').insert({
          title: `Completar cadastro — ${cf.name}`,
          description: 'Verificar e completar todos os dados do cliente: documentos, endereço, pasta no Drive',
          type: 'tarefa', status: 'pendente', priority: 'alta',
          due_date: new Date(Date.now() + 3 * 86400000).toISOString().slice(0, 10),
          responsible_ids: cf.responsible_ids, client_id: newClient.id,
        })
      }
    }
    toast.success(editingClient ? 'Cliente atualizado!' : 'Cliente criado!')
    setDialogOpen(false)
    resetCf()
    loadData()
    } finally {
      setSaving(false)
    }
  }

  const deleteClient = async (id: string) => {
    if (!confirm('Excluir este cliente?')) return
    await supabase.from('clients').delete().eq('id', id)
    loadData()
  }

  // ── Lead CRUD ──
  const openEditLead = (l: Lead) => {
    setLf({
      name: l.name, email: l.email ?? '', phone: l.phone ?? '', cpf_cnpj: l.cpf_cnpj ?? '',
      source: l.source ?? '', status: l.status, potential_value: l.potential_value ? String(l.potential_value) : '',
      notes: l.notes ?? '', responsible: l.responsible ?? '', responsible_ids: l.responsible_ids ?? [], next_followup: l.next_followup ?? '',
      drive_folder_id: l.drive_folder_id ?? '', drive_url: l.drive_url ?? '',
      referred_by: l.referred_by ?? '', referral_fee_pct: l.referral_fee_pct ? String(l.referral_fee_pct) : '', first_contact_at: l.first_contact_at ?? '', signed_at: l.signed_at ?? '',
      business_unit: l.business_unit === 'saas' ? 'saas' : 'advocacia', lost_reason: l.lost_reason ?? '',
      type: l.type ?? 'pessoa_fisica', gender: l.gender ?? 'Não informado', nationality: l.nationality ?? 'brasileira',
      marital_status: l.marital_status ?? 'Não informado', profession: l.profession ?? '',
      rg_number: l.rg_number ?? '', rg_issuer: l.rg_issuer ?? '', cep: l.cep ?? '', street: l.street ?? '',
      address_number: l.address_number ?? '', complement: l.complement ?? '', neighborhood: l.neighborhood ?? '',
      city: l.city ?? '', state: l.state ?? '',
      rep_name: l.rep_name ?? '', rep_cpf: l.rep_cpf ?? '', rep_role: l.rep_role ?? '',
      rep_document_type: l.rep_document_type ?? 'Contrato Social', rep_address: l.rep_address ?? '',
      tags: l.tags ?? '', birth_date: l.birth_date ?? '',
    })
    setEditingLead(l)
    setLeadDialogOpen(true)
  }

  const saveLead = async () => {
    if (saving) return
    setSaving(true)
    try {
      const payload = {
        name: lf.name, email: lf.email || null, phone: lf.phone || null,
        cpf_cnpj: lf.cpf_cnpj || null, source: lf.source || null, status: lf.status,
        potential_value: parseBRL(lf.potential_value),
        notes: lf.notes || null,
        responsible_ids: lf.responsible_ids,
        responsible: lf.responsible_ids.length > 1
          ? lf.responsible_ids.map(id => profilesMap[id]?.display_name).filter(Boolean).join(' e ')
          : (profilesMap[lf.responsible_ids[0]]?.display_name ?? null),
        next_followup: lf.next_followup || null,
        drive_folder_id: lf.drive_folder_id || null, drive_url: lf.drive_url || null,
        referred_by: lf.referred_by || null, referral_fee_pct: lf.referral_fee_pct ? parseFloat(lf.referral_fee_pct) : null, first_contact_at: lf.first_contact_at || null, signed_at: lf.signed_at || null,
        type: lf.type || null, gender: lf.gender || null, nationality: lf.nationality || null,
        marital_status: lf.marital_status || null, profession: lf.profession || null,
        rg_number: lf.rg_number || null, rg_issuer: lf.rg_issuer || null,
        cep: lf.cep || null, street: lf.street || null, address_number: lf.address_number || null,
        complement: lf.complement || null, neighborhood: lf.neighborhood || null, city: lf.city || null, state: lf.state || null,
        rep_name: lf.rep_name || null, rep_cpf: lf.rep_cpf || null, rep_role: lf.rep_role || null,
        rep_document_type: lf.rep_document_type || null, rep_address: lf.rep_address || null,
        tags: lf.tags || null, birth_date: lf.birth_date || null,
      }
      // Unidade do negócio e motivo da perda. Se o banco ainda não tem a coluna do motivo
      // (migration pendente), salva o resto normalmente.
      const extras: Record<string, unknown> = { business_unit: lf.business_unit }
      if (lf.status === 'perdido') extras.lost_reason = lf.lost_reason || null
      const gravar = (body: Record<string, unknown>) => editingLead
        ? supabase.from('leads').update(body).eq('id', editingLead.id)
        : supabase.from('leads').insert({ ...body, created_by: profile?.id ?? null })
      let res = await gravar({ ...payload, ...extras })
      if (res.error && /lost_reason/.test(res.error.message)) res = await gravar({ ...payload, business_unit: lf.business_unit })
      if (res.error) toast.error('Erro ao salvar lead: ' + res.error.message)
      setLeadDialogOpen(false)
      resetLf()
      loadData()
    } finally {
      setSaving(false)
    }
  }

  const convertLead = async (lead: Lead) => {
    if (lead.client_id) { toast.error('Esse lead já foi convertido em cliente'); return }
    if (!confirm(`Converter "${lead.name}" em cliente ativo? Isso criará tarefas de onboarding automaticamente.`)) return
    await autoConvertLead(lead)
    loadData()
  }

  const deleteLead = async (id: string) => {
    if (!confirm('Excluir este lead?')) return
    await supabase.from('leads').delete().eq('id', id)
    loadData()
  }

  const updateLeadStatus = async (leadId: string, newStatus: string) => {
    const lead = leadsAll.find(l => l.id === leadId)
    // Data de fechamento do contrato — registrada automaticamente na primeira
    // vez que o lead entra em "Contrato Assinado", pra sempre sabermos em que
    // mês o negócio foi efetivamente fechado (não muda se já tiver sido setada).
    const signedAt = newStatus === 'contrato_assinado' && !lead?.signed_at
      ? new Date().toISOString().slice(0, 10)
      : undefined
    await supabase.from('leads').update({ status: newStatus, ...(signedAt ? { signed_at: signedAt } : {}) }).eq('id', leadId)

    if (newStatus === 'contrato_assinado') {
      // só converte se ainda não tiver virado cliente (evita duplicar tarefas/pasta)
      if (lead && !lead.client_id) await autoConvertLead({ ...lead, signed_at: signedAt ?? lead.signed_at })
    }

    loadData()
  }

  const autoConvertLead = async (lead: Lead) => {
    // Se o lead já tem pasta no Drive, renomeia (tira "- LEAD") e pinta de verde
    let finalFolderId = lead.drive_folder_id
    let finalDriveUrl = lead.drive_url
    if (lead.drive_folder_id) {
      try {
        const cleanName = lead.name // nome sem o sufixo "- LEAD"
        await updateDriveFolder(lead.drive_folder_id, { name: cleanName, color: DRIVE_COLOR_GREEN })
        toast.success('Pasta do Drive atualizada (verde, sem "LEAD")')
      } catch (e: any) {
        toast.error('Pasta do Drive NÃO foi atualizada: ' + (e.message ?? 'erro desconhecido'))
        // não trava a conversão do lead mesmo se isso falhar
      }
    }

    // Create client
    const { data: newClient } = await supabase.from('clients').insert({
      name: lead.name, email: lead.email ? lead.email.trim().toLowerCase() : lead.email, phone: lead.phone,
      cpf_cnpj: lead.cpf_cnpj, status: 'ativo', responsible: lead.responsible,
      responsible_ids: lead.responsible_ids,
      notes: lead.notes, drive_folder_id: finalFolderId, drive_url: finalDriveUrl,
      // Dados de qualificação já preenchidos em fase de lead não podem se perder na conversão.
      type: lead.type || 'pessoa_fisica', gender: lead.gender, nationality: lead.nationality,
      marital_status: lead.marital_status, profession: lead.profession,
      rg_number: lead.rg_number, rg_issuer: lead.rg_issuer,
      cep: lead.cep, street: lead.street, address_number: lead.address_number,
      complement: lead.complement, neighborhood: lead.neighborhood, city: lead.city, state: lead.state,
      rep_name: lead.rep_name, rep_cpf: lead.rep_cpf, rep_role: lead.rep_role,
      rep_document_type: lead.rep_document_type, rep_address: lead.rep_address,
      tags: lead.tags, birth_date: lead.birth_date, created_by: lead.created_by, signed_at: lead.signed_at,
      // Lead de sistema vira cliente de sistema (e não de advocacia).
      is_saas: lead.business_unit === 'saas', is_juridico: lead.business_unit !== 'saas',
    }).select('id').single()

    // Vincula o lead ao cliente criado, mas mantém o status/etapa do kanban
    // intacto (o card continua aparecendo em "Contrato Assinado" pro histórico)
    if (newClient) {
      await supabase.from('leads').update({ client_id: newClient.id }).eq('id', lead.id)
    }

    // Create onboarding tasks
    if (newClient) {
      const today = new Date().toISOString().slice(0, 10)
      const in3days = new Date(Date.now() + 3 * 86400000).toISOString().slice(0, 10)
      const in7days = new Date(Date.now() + 7 * 86400000).toISOString().slice(0, 10)
      const in15days = new Date(Date.now() + 15 * 86400000).toISOString().slice(0, 10)

      await supabase.from('tasks').insert([
        {
          title: `Boas-vindas — ${lead.name}`,
          description: 'Enviar mensagem de boas-vindas e orientações iniciais ao cliente',
          type: 'tarefa', status: 'pendente', priority: 'alta',
          due_date: today, responsible_ids: lead.responsible_ids, client_id: newClient.id,
        },
        {
          title: `Coletar documentos — ${lead.name}`,
          description: 'Solicitar documentos necessários para abertura do caso',
          type: 'tarefa', status: 'pendente', priority: 'alta',
          due_date: in3days, responsible_ids: lead.responsible_ids, client_id: newClient.id,
        },
        {
          title: `Criar caso/processo — ${lead.name}`,
          description: 'Cadastrar o processo ou caso no sistema',
          type: 'tarefa', status: 'pendente', priority: 'media',
          due_date: in7days, responsible_ids: lead.responsible_ids, client_id: newClient.id,
        },
        {
          title: `Configurar portal do cliente — ${lead.name}`,
          description: 'Ativar acesso ao portal e compartilhar credenciais',
          type: 'tarefa', status: 'pendente', priority: 'media',
          due_date: in7days, responsible_ids: lead.responsible_ids, client_id: newClient.id,
        },
        {
          title: `Lançar honorários — ${lead.name}`,
          description: 'Cadastrar os lançamentos financeiros do contrato',
          type: 'tarefa', status: 'pendente', priority: 'media',
          due_date: in7days, responsible_ids: lead.responsible_ids, client_id: newClient.id,
        },
        {
          title: `Acompanhamento inicial — ${lead.name}`,
          description: 'Fazer contato de acompanhamento 15 dias após contratação',
          type: 'compromisso', status: 'pendente', priority: 'media',
          due_date: in15days, responsible_ids: lead.responsible_ids, client_id: newClient.id,
        },
      ])
    }
  }

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold">Clientes</h1>
          <p className="text-sm text-muted-foreground">
            {totalAtivos} ativos · {totalLeads} leads no pipeline
            {pipelineValueGeral > 0 && ` · ${fmtBRL(pipelineValueGeral)} potencial`}
          </p>
        </div>
        <div className="flex items-center gap-2 flex-wrap">
          <ExportMenu
            onExcelExport={() => {
              if (tab === 'crm') {
                const leadRows = leads.map(l => ({
                  'Nome': l.name,
                  'Status': l.status,
                  'Origem': l.source ?? '',
                  'Valor potencial (R$)': l.potential_value ?? '',
                  'Telefone': l.phone ?? '',
                  'E-mail': l.email ?? '',
                  'CPF/CNPJ': l.cpf_cnpj ?? '',
                  'Responsável': l.responsible ?? '',
                  'Próximo follow-up': fmtDateBR(l.next_followup),
                  'Indicado por': l.referred_by ?? '',
                  'Convertido em cliente': l.client_id ? 'Sim' : 'Não',
                  'Cadastrado em': fmtDateBR(l.created_at),
                }))
                exportExcel(leadRows, `leads_${new Date().toISOString().slice(0,10)}`)
                return
              }
              const rows = clients.map(c => ({
                'Nome': c.name,
                'Tipo': c.type === 'pessoa_fisica' ? 'Pessoa Física' : 'Pessoa Jurídica',
                'Status': c.status,
                'CPF/CNPJ': c.cpf_cnpj ?? '',
                'E-mail': c.email ?? '',
                'Telefone': c.phone ?? '',
                'Área': c.area ?? '',
                'Responsável': c.responsible ?? '',
                'Origem': c.origin ?? '',
                'Indicado por': c.referred_by ?? '',
                'Nascimento': fmtDateBR(c.birth_date),
                'Gênero': c.gender ?? '',
                'Estado Civil': c.marital_status ?? '',
                'Nacionalidade': c.nationality ?? '',
                'Profissão': c.profession ?? '',
                'RG': c.rg_number ?? '',
                'Órgão RG': c.rg_issuer ?? '',
                'CEP': c.cep ?? '',
                'Rua': c.street ?? '',
                'Nº': c.address_number ?? '',
                'Complemento': c.complement ?? '',
                'Bairro': c.neighborhood ?? '',
                'Cidade': c.city ?? '',
                'UF': c.state ?? '',
                'Potencial (R$)': c.potential_value ?? '',
                'Primeiro Contato': fmtDateBR(c.first_contact_at),
                'Assinatura': fmtDateBR(c.signed_at),
                'Portal Ativo': c.portal_visible ? 'Sim' : 'Não',
                'Drive': c.drive_url ?? '',
                'Tags': c.tags ?? '',
                'Observações': c.notes ?? '',
                'Cadastrado em': fmtDateBR(c.created_at),
              }))
              exportExcel(rows, `clientes_${new Date().toISOString().slice(0,10)}`)
            }}
            onPdfExport={() => {
              if (tab === 'crm') {
                exportPDF(
                  'Leads (CRM)',
                  `${leads.length} leads no pipeline`,
                  [
                    { header: 'Nome', key: 'Nome', width: 50 },
                    { header: 'Status', key: 'Status', width: 25 },
                    { header: 'Origem', key: 'Origem', width: 22 },
                    { header: 'Valor potencial', key: 'Valor potencial', width: 25 },
                    { header: 'Telefone', key: 'Telefone', width: 28 },
                    { header: 'Responsável', key: 'Responsável', width: 25 },
                  ],
                  leads.map(l => ({
                    'Nome': l.name,
                    'Status': l.status,
                    'Origem': l.source ?? '—',
                    'Valor potencial': l.potential_value ? fmtBRL(l.potential_value) : '—',
                    'Telefone': l.phone ?? '—',
                    'Responsável': l.responsible ?? '—',
                  })),
                  `leads_${new Date().toISOString().slice(0,10)}`
                )
                return
              }
              exportPDF(
                'Clientes',
                `${clients.filter(c=>c.status==='ativo').length} ativos`,
                [
                  { header: 'Nome', key: 'Nome', width: 50 },
                  { header: 'Tipo', key: 'Tipo', width: 18 },
                  { header: 'Status', key: 'Status', width: 18 },
                  { header: 'Área', key: 'Área', width: 30 },
                  { header: 'Telefone', key: 'Telefone', width: 28 },
                  { header: 'E-mail', key: 'E-mail', width: 50 },
                  { header: 'Responsável', key: 'Responsável', width: 25 },
                  { header: 'Origem', key: 'Origem', width: 22 },
                ],
                clients.map(c => ({
                  'Nome': c.name,
                  'Tipo': c.type === 'pessoa_fisica' ? 'PF' : 'PJ',
                  'Status': c.status,
                  'Área': c.area ?? '—',
                  'Telefone': c.phone ?? '—',
                  'E-mail': c.email ?? '—',
                  'Responsável': c.responsible ?? '—',
                  'Origem': c.origin ?? '—',
                })),
                `clientes_${new Date().toISOString().slice(0,10)}`
              )
            }}
          />
          {tab === 'crm' ? (
            <div className="flex items-center gap-2">
              <Button variant="outline" size="sm" onClick={() => setStagesDialogOpen(true)}>
                <Settings2 className="h-3 w-3 mr-1" />Etapas
              </Button>
              <Button variant="outline" size="sm" className="text-green-600 dark:text-green-400 border-green-300 dark:border-green-800 hover:bg-green-50 dark:hover:bg-green-900/30"
                onClick={() => { setQuickName(''); setQuickPhone(''); setQuickLeadOpen(true) }}>
                <Phone className="h-3 w-3 mr-1" />WhatsApp
              </Button>
              <Button size="sm" onClick={() => { resetLf(); setLeadDialogOpen(true) }}>
                <Plus className="h-3 w-3 mr-1" />Novo Lead
              </Button>
            </div>
          ) : (
            <Button size="sm" onClick={() => { resetCf(); setDialogOpen(true) }}>
              <Plus className="h-3 w-3 mr-1" />Novo Cliente
            </Button>
          )}
        </div>
      </div>

      {/* Tabs */}
      <div className="flex flex-col sm:flex-row sm:items-center gap-4">
        <div className="flex items-center gap-1 bg-muted rounded-lg p-0.5">
          <Button variant={tab === 'crm' ? 'secondary' : 'ghost'} size="sm" className="h-8"
            onClick={() => setTab('crm')}>
            <TrendingUp className="h-3.5 w-3.5 mr-1.5" />CRM
            <Badge variant="secondary" className="ml-1.5 text-[10px]">{totalLeads}</Badge>
          </Button>
          <Button variant={tab === 'ativos' ? 'secondary' : 'ghost'} size="sm" className="h-8"
            onClick={() => setTab('ativos')}>
            <UserCheck className="h-3.5 w-3.5 mr-1.5" />Ativos
            <Badge variant="secondary" className="ml-1.5 text-[10px]">{totalAtivos}</Badge>
          </Button>
          <Button variant={tab === 'encerrados' ? 'secondary' : 'ghost'} size="sm" className="h-8"
            onClick={() => setTab('encerrados')}>
            <UserX className="h-3.5 w-3.5 mr-1.5" />Encerrados
          </Button>
        </div>

        <div className="flex items-center gap-2 flex-1">
          <div className="relative flex-1 max-w-sm">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
            <Input
              placeholder="Buscar por nome ou etiqueta..."
              value={search}
              onChange={e => setSearch(e.target.value)}
              className="pl-9 h-9"
            />
          </div>
          {allClientTags.length > 0 && (
            <Select value={tagFilter} onValueChange={v => setTagFilter(v ?? 'todos')}>
              <SelectTrigger className="w-40 h-9">
                <SelectValue>{tagFilter === 'todos' ? 'Etiqueta' : tagFilter}</SelectValue>
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="todos">Todas</SelectItem>
                {allClientTags.map(tg => <SelectItem key={tg} value={tg}>{tg}</SelectItem>)}
              </SelectContent>
            </Select>
          )}
          {tab !== 'crm' && (
            <>
            <select value={ufFilter} onChange={e => setUfFilter(e.target.value)} title="Filtrar por estado"
              className="h-9 rounded-lg border border-input bg-transparent px-2 text-sm outline-none focus:ring-1 focus:ring-primary/50">
              <option value="todos">Estado</option>
              {[...new Set(clients.map(c => c.state).filter((x): x is string => !!x))].sort().map(u => <option key={u} value={u}>{u}</option>)}
            </select>
            {viewMode === 'cards' && <CardFieldsButton className="h-9" defs={CLIENT_CARD_FIELDS} fields={cardFields} onChange={saveCardFields} onReset={resetCardFields} />}
            <div className="flex items-center gap-0.5 bg-muted rounded-lg p-0.5">
              <Button variant={viewMode === 'cards' ? 'secondary' : 'ghost'} size="icon" className="h-8 w-8"
                onClick={() => setViewMode('cards')}>
                <LayoutGrid className="h-3.5 w-3.5" />
              </Button>
              <Button variant={viewMode === 'table' ? 'secondary' : 'ghost'} size="icon" className="h-8 w-8"
                onClick={() => setViewMode('table')}>
                <List className="h-3.5 w-3.5" />
              </Button>
              <Button variant={viewMode === 'sheet' ? 'secondary' : 'ghost'} size="icon" className="h-8 w-8" title="Planilha"
                onClick={() => setViewMode('sheet')}>
                <Table2 className="h-3.5 w-3.5" />
              </Button>
              <PinViewButton isPinned={pinnedView.isPinned} currentValue={viewMode} onPin={v => pinnedView.pin(v as any)} onUnpin={pinnedView.unpin} />
            </div>
            </>
          )}
        </div>
      </div>

      {/* CRM: filtro de período */}
      {tab === 'crm' && (
        <div className="flex items-center gap-2 flex-wrap">
          <div className="flex items-center gap-0.5 bg-muted rounded-lg p-0.5">
            <Button variant={!crmSheet ? 'secondary' : 'ghost'} size="icon" className="h-8 w-8" title="Quadro" onClick={() => setCrmSheet(false)}>
              <LayoutGrid className="h-3.5 w-3.5" />
            </Button>
            <Button variant={crmSheet ? 'secondary' : 'ghost'} size="icon" className="h-8 w-8" title="Planilha" onClick={() => setCrmSheet(true)}>
              <Table2 className="h-3.5 w-3.5" />
            </Button>
          </div>
          <div className="flex items-center gap-1 bg-muted rounded-lg p-0.5">
            {([['', 'As duas'], ['advocacia', 'Advocacia'], ['saas', 'Sistema']] as const).map(([k, l]) => (
              <Button key={k} variant={crmUnit === k ? 'default' : 'ghost'} size="sm" className="h-8" onClick={() => setCrmUnit(k)}>{l}</Button>
            ))}
          </div>
          <div className="flex items-center gap-1 bg-muted rounded-lg p-0.5">
            <Button variant={crmPeriodMode === 'mes' ? 'default' : 'ghost'} size="sm" className="h-8" onClick={() => setCrmPeriodMode('mes')}>Mês</Button>
            <Button variant={crmPeriodMode === 'ano' ? 'default' : 'ghost'} size="sm" className="h-8" onClick={() => setCrmPeriodMode('ano')}>Ano</Button>
            <Button variant={crmPeriodMode === 'tudo' ? 'default' : 'ghost'} size="sm" className="h-8" onClick={() => setCrmPeriodMode('tudo')}>Tudo</Button>
          </div>
          {crmPeriodMode === 'mes' && (
            <div className="flex items-center gap-1">
              <Button variant="ghost" size="icon" className="h-8 w-8" onClick={goPrevMonth}>
                <ChevronLeft className="h-4 w-4" />
              </Button>
              <Select value={String(crmMonth)} onValueChange={v => setCrmMonth(Number(v))}>
                <SelectTrigger className="h-8 w-[150px]">
                  <SelectValue>{MONTH_NAMES[crmMonth]}</SelectValue>
                </SelectTrigger>
                <SelectContent>
                  {MONTH_NAMES.map((m, i) => (
                    <SelectItem key={i} value={String(i)}>{m}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
              <Button variant="ghost" size="icon" className="h-8 w-8" onClick={goNextMonth}>
                <ChevronRight className="h-4 w-4" />
              </Button>
            </div>
          )}
          {(crmPeriodMode === 'mes' || crmPeriodMode === 'ano') && (
            <div className="flex items-center gap-1">
              {crmPeriodMode === 'ano' && (
                <Button variant="ghost" size="icon" className="h-8 w-8" onClick={() => setCrmYear(y => y - 1)}>
                  <ChevronLeft className="h-4 w-4" />
                </Button>
              )}
              <Select value={String(crmYear)} onValueChange={v => setCrmYear(Number(v))}>
                <SelectTrigger className="h-8 w-[90px]"><SelectValue /></SelectTrigger>
                <SelectContent>
                  {Array.from({ length: 6 }, (_, i) => now.getFullYear() - i).map(y => (
                    <SelectItem key={y} value={String(y)}>{y}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
              {crmPeriodMode === 'ano' && (
                <Button variant="ghost" size="icon" className="h-8 w-8" onClick={() => setCrmYear(y => y + 1)}>
                  <ChevronRight className="h-4 w-4" />
                </Button>
              )}
            </div>
          )}
        </div>
      )}

      {/* CRM Kanban */}
      {tab === 'crm' && (
        <div className="rounded-3xl bg-card border border-[var(--glass-border)] shadow-sm mb-4 divide-y divide-border/60">
          <div className="flex items-center gap-6 p-4 flex-wrap">
            <span className="text-[10px] font-semibold uppercase tracking-wide text-muted-foreground w-full sm:w-auto">Geral (tudo)</span>
            <div>
              <p className="text-xs text-muted-foreground">Leads ativos</p>
              <p className="text-lg font-bold">{totalLeadsGeral}</p>
            </div>
            <div>
              <p className="text-xs text-muted-foreground">Potencial total</p>
              <p className="text-lg font-bold text-green-600">{fmtBRL(pipelineValueGeral)}</p>
            </div>
          </div>
          <div className="flex items-center gap-6 p-4 flex-wrap">
            <span className="text-[10px] font-semibold uppercase tracking-wide text-muted-foreground w-full sm:w-auto">
              {crmPeriodMode === 'tudo' ? 'Por etapa' : crmPeriodMode === 'mes' ? 'Neste mês' : 'Neste ano'}
            </span>
            {crmPeriodMode !== 'tudo' && (
              <>
                <div>
                  <p className="text-xs text-muted-foreground">Leads ativos</p>
                  <p className="text-lg font-bold">{totalLeadsPeriodo}</p>
                </div>
                <div>
                  <p className="text-xs text-muted-foreground">Potencial no período</p>
                  <p className="text-lg font-bold text-green-600">{fmtBRL(pipelineValuePeriodo)}</p>
                </div>
              </>
            )}
            {stages.filter(s => s.show_in_kanban).map(stage => {
              const sLeads = leadsByStage.get(stage.value) ?? []
              if (sLeads.length === 0) return null
              const val = sLeads.reduce((s, l) => s + (l.potential_value ?? 0), 0)
              return (
                <div key={stage.value} className="hidden lg:block">
                  <p className="text-[10px] text-muted-foreground truncate max-w-[100px]">{stage.label}</p>
                  <p className="text-sm font-semibold" style={{ color: stage.color }}>{fmtBRL(val)}</p>
                </div>
              )
            })}
          </div>
        </div>
      )}
      {tab === 'crm' && (
        crmSheet ? (
          <DataGrid<Lead>
            id="crm"
            rows={filteredLeads}
            getId={l => l.id}
            onRowClick={l => setViewLead(l)}
            columns={[
              { key: 'name', label: 'Nome', value: l => l.name, width: 230 },
              { key: 'stage', label: 'Etapa', value: l => stages.find(s => s.value === l.status)?.label ?? l.status, kind: 'select', width: 160 },
              { key: 'phone', label: 'Telefone', value: l => l.phone, width: 140 },
              { key: 'email', label: 'E-mail', value: l => l.email, width: 200, hidden: true },
              { key: 'source', label: 'Origem', value: l => l.source, kind: 'select', width: 120 },
              { key: 'state', label: 'UF', value: l => l.state, kind: 'select', width: 80 },
              { key: 'city', label: 'Cidade', value: l => l.city, kind: 'select', width: 140 },
              { key: 'value', label: 'Potencial (R$)', value: l => l.potential_value, kind: 'money', sum: true, width: 150 },
              { key: 'responsible', label: 'Responsável', value: l => l.responsible, kind: 'select', width: 140 },
              { key: 'followup', label: 'Próximo contato', value: l => l.next_followup, kind: 'date', width: 150 },
              { key: 'first', label: 'Primeiro contato', value: l => l.first_contact_at, kind: 'date', width: 150, hidden: true },
              { key: 'created', label: 'Cadastrado em', value: l => l.created_at, kind: 'date', width: 150, hidden: true },
              { key: 'referred', label: 'Indicado por', value: l => l.referred_by, width: 160, hidden: true },
              { key: 'notes', label: 'Observações', value: l => l.notes, width: 240, hidden: true },
            ] as GridColumn<Lead>[]}
          />
        ) : (
          <KanbanDndContext onDropOnColumn={(leadId, stageValue) => {
            const lead = leadsAll.find(l => l.id === leadId)
            if (lead && lead.status !== stageValue) updateLeadStatus(leadId, stageValue)
          }}>
            <KanbanScrollRow className="gap-3 md:gap-4 pb-4">
              {stages.filter(s => s.show_in_kanban).map(stage => {
                const stageLeads = leadsByStage.get(stage.value) ?? []
                const collapsed = collapsedStages.has(stage.value)
                return (
                  <div key={stage.value} className="md:min-w-[260px] md:w-[260px] md:shrink-0 rounded-lg border md:border-none p-2 md:p-0">
                    <button
                      className="flex items-center gap-2 mb-1 w-full md:cursor-default"
                      onClick={() => toggleStageCollapsed(stage.value)}
                    >
                      <div className="h-2.5 w-2.5 rounded-full shrink-0" style={{ backgroundColor: stage.color }} />
                      <span className="text-sm font-semibold">{stage.label}</span>
                      <Badge variant="secondary" className="text-[10px] ml-auto">{stageLeads.length}</Badge>
                      {collapsed ? <ChevronDown className="h-4 w-4 md:hidden" /> : <ChevronUp className="h-4 w-4 md:hidden" />}
                    </button>
                    <p className="text-xs text-green-600 font-medium mb-3 pl-[18px]">
                      {fmtBRL(stageLeads.reduce((s, l) => s + (l.potential_value ?? 0), 0))}
                    </p>
                    {!collapsed && (
                      <DroppableColumn id={stage.value} className="space-y-2 min-h-[60px] p-1 -m-1">
                        {stageLeads.map(lead => (
                          <DraggableCard key={lead.id} id={lead.id}>
                            <LeadCard lead={lead} onClick={() => setViewLead(lead)} onStatusChange={updateLeadStatus} stages={stages} displaySignedAt={effectiveSignedAt(lead)} />
                          </DraggableCard>
                        ))}
                        {stageLeads.length === 0 && (
                          <div className="p-4 rounded-lg border border-dashed text-center">
                            <p className="text-xs text-muted-foreground">Nenhum lead</p>
                          </div>
                        )}
                      </DroppableColumn>
                    )}
                  </div>
                )
              })}
            </KanbanScrollRow>
          </KanbanDndContext>
        )
      )}

      {/* Clients Grid */}
      {tab !== 'crm' && viewMode === 'cards' && (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4">
          {filteredClients.length === 0 ? (
            <div className="col-span-full py-12 text-center text-muted-foreground">
              <Users className="h-8 w-8 mx-auto mb-2 opacity-40" />
              <p>Nenhum cliente {tab === 'ativos' ? 'ativo' : 'encerrado'}</p>
            </div>
          ) : (
            filteredClients.map(c => (
              <ClientCard key={c.id} client={c} fields={cardFields} onEdit={() => setViewClient(c)} />
            ))
          )}
        </div>
      )}

      {/* Planilha de clientes */}
      {tab !== 'crm' && viewMode === 'sheet' && (
        <DataGrid<Client>
          id="clientes"
          rows={filteredClients}
          getId={c => c.id}
          onRowClick={c => setViewClient(c)}
          columns={[
            { key: 'name', label: 'Nome', value: c => c.name, width: 230 },
            { key: 'type', label: 'Tipo', value: c => (c.type === 'pessoa_juridica' ? 'Pessoa jurídica' : 'Pessoa física'), kind: 'select', width: 120 },
            { key: 'doc', label: 'CPF / CNPJ', value: c => c.cpf_cnpj, width: 150 },
            { key: 'status', label: 'Status', value: c => ({ ativo: 'Ativo', inativo: 'Encerrado', prospecto: 'Prospecto' } as Record<string, string>)[c.status] ?? c.status, kind: 'select', width: 100 },
            { key: 'state', label: 'UF', value: c => c.state, kind: 'select', width: 80 },
            { key: 'city', label: 'Cidade', value: c => c.city, kind: 'select', width: 140 },
            { key: 'area', label: 'Área', value: c => c.area, width: 150 },
            { key: 'phone', label: 'Telefone', value: c => c.phone, width: 140 },
            { key: 'email', label: 'E-mail', value: c => c.email, width: 200, hidden: true },
            { key: 'responsible', label: 'Responsável', value: c => c.responsible, kind: 'select', width: 140 },
            { key: 'origin', label: 'Origem', value: c => c.origin, kind: 'select', width: 120, hidden: true },
            { key: 'signed', label: 'Assinatura', value: c => c.signed_at, kind: 'date', width: 150, hidden: true },
            { key: 'potential', label: 'Potencial (R$)', value: c => c.potential_value, kind: 'money', sum: true, width: 150, hidden: true },
            { key: 'cep', label: 'CEP', value: c => c.cep, width: 100, hidden: true },
            { key: 'address', label: 'Endereço', value: c => [c.street, c.address_number, c.complement, c.neighborhood].filter(Boolean).join(', '), width: 240, hidden: true },
            { key: 'first', label: 'Primeiro contato', value: c => c.first_contact_at, kind: 'date', width: 150, hidden: true },
            { key: 'birth', label: 'Nascimento', value: c => c.birth_date, kind: 'date', width: 150, hidden: true },
            { key: 'profession', label: 'Profissão', value: c => c.profession, width: 140, hidden: true },
            { key: 'marital', label: 'Estado civil', value: c => c.marital_status, kind: 'select', width: 130, hidden: true },
            { key: 'referred', label: 'Indicado por', value: c => c.referred_by, width: 160, hidden: true },
            { key: 'tags', label: 'Etiquetas', value: c => c.tags, width: 160, hidden: true },
            { key: 'created', label: 'Cadastrado em', value: c => c.created_at, kind: 'date', width: 150, hidden: true },
            { key: 'notes', label: 'Observações', value: c => c.notes, width: 240, hidden: true },
          ] as GridColumn<Client>[]}
        />
      )}

      {/* Clients Table */}
      {tab !== 'crm' && viewMode === 'table' && (
        <div className="rounded-lg border overflow-x-auto">
          <Table>
            <TableHeader>
              <TableRow>
                <SortableHead label="Nome" active={tableSortColumn === 'name'} dir={tableSortDir} onClick={() => toggleTableSort('name')} />
                <SortableHead label="Tipo" active={tableSortColumn === 'type'} dir={tableSortDir} onClick={() => toggleTableSort('type')} />
                <SortableHead label="Área" active={tableSortColumn === 'area'} dir={tableSortDir} onClick={() => toggleTableSort('area')} />
                <SortableHead label="Telefone" active={tableSortColumn === 'phone'} dir={tableSortDir} onClick={() => toggleTableSort('phone')} />
                <SortableHead label="E-mail" active={tableSortColumn === 'email'} dir={tableSortDir} onClick={() => toggleTableSort('email')} />
                <SortableHead label="Responsável" active={tableSortColumn === 'responsible'} dir={tableSortDir} onClick={() => toggleTableSort('responsible')} />
                <SortableHead label="Status" active={tableSortColumn === 'status'} dir={tableSortDir} onClick={() => toggleTableSort('status')} />
                <SortableHead label="Fechamento" active={tableSortColumn === 'signed_at'} dir={tableSortDir} onClick={() => toggleTableSort('signed_at')} />
                <TableHead>Ações</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {filteredClients.length === 0 ? (
                <TableRow>
                  <TableCell colSpan={9} className="text-center py-8 text-muted-foreground">
                    Nenhum cliente encontrado
                  </TableCell>
                </TableRow>
              ) : (
                filteredClients.map(c => (
                  <TableRow key={c.id} className="cursor-pointer" onClick={() => setViewClient(c)}>
                    <TableCell>
                      <div className="flex items-center gap-2">
                        <div className="h-7 w-7 rounded-full flex items-center justify-center text-white text-[10px] font-semibold shrink-0"
                          style={{ backgroundColor: getAvatarColor(c.name) }}>
                          {getInitials(c.name)}
                        </div>
                        <span className="text-sm font-medium"><Sensitive>{c.name}</Sensitive></span>
                      </div>
                    </TableCell>
                    <TableCell className="text-sm">{c.type === 'pessoa_fisica' ? 'PF' : 'PJ'}</TableCell>
                    <TableCell className="text-sm"><AreaTags area={c.area} /></TableCell>
                    <TableCell className="text-sm">{c.phone ?? '—'}</TableCell>
                    <TableCell className="text-sm">{c.email ?? '—'}</TableCell>
                    <TableCell className="text-sm">{c.responsible ?? '—'}</TableCell>
                    <TableCell>
                      <Badge variant={c.status === 'ativo' ? 'active' : 'secondary'} className="text-[10px]">
                        {c.status.toUpperCase()}
                      </Badge>
                    </TableCell>
                    <TableCell className="text-sm">{c.signed_at ? fmtDateBR(c.signed_at) : '—'}</TableCell>
                    <TableCell>
                      <div className="flex items-center gap-1">
                        <Button variant="ghost" size="icon" className="h-7 w-7" onClick={() => openEditClient(c)}>
                          <Pencil className="h-3 w-3" />
                        </Button>
                        <Button variant="ghost" size="icon" className="h-7 w-7 text-destructive" onClick={() => deleteClient(c.id)}>
                          <Trash2 className="h-3 w-3" />
                        </Button>
                      </div>
                    </TableCell>
                  </TableRow>
                ))
              )}
            </TableBody>
          </Table>
        </div>
      )}

      {/* ── Client View Dialog ── */}
      <ClientViewDialog
        client={viewClient}
        open={!!viewClient}
        onClose={() => setViewClient(null)}
        onEdit={() => { const c = viewClient; setViewClient(null); if (c) openEditClient(c) }}
        onDelete={() => { if (viewClient) { deleteClient(viewClient.id); setViewClient(null) } }}
        onNewTask={() => {
          if (!viewClient) return
          sessionStorage.setItem('srjur_tarefa_prefill', JSON.stringify({ client_id: viewClient.id }))
          navigate('/tarefas?new=1')
        }}
        onNewProcess={() => {
          if (!viewClient) return
          sessionStorage.setItem('srjur_processo_prefill', JSON.stringify({ client_id: viewClient.id }))
          navigate('/processos?new=1')
        }}
      />

      {/* ── Lead View Dialog ── */}
      <LeadViewDialog
        lead={viewLead}
        open={!!viewLead}
        onClose={() => setViewLead(null)}
        onEdit={() => { const l = viewLead; setViewLead(null); if (l) openEditLead(l) }}
        onDelete={() => { if (viewLead) { deleteLead(viewLead.id); setViewLead(null) } }}
        onConvert={() => { if (viewLead) { convertLead(viewLead); setViewLead(null) } }}
        onMoveStage={status => { if (viewLead) { updateLeadStatus(viewLead.id, status); setViewLead(null) } }}
        stages={stages}
      />

      {/* ── Client Dialog ── */}
      <ClientFormDialog
        open={dialogOpen}
        onOpenChange={o => { setDialogOpen(o); if (!o) resetCf() }}
        form={cf}
        setForm={setCf}
        onSave={saveClient}
        onDelete={editingClient ? () => { deleteClient(editingClient.id); setDialogOpen(false); resetCf() } : undefined}
        isEditing={!!editingClient}
        clientId={editingClient?.id}
        saving={saving}
      />

      {/* ── Lead Dialog ── */}
      <Dialog open={leadDialogOpen} onOpenChange={o => { setLeadDialogOpen(o); if (!o) resetLf() }}>
        <DialogContent className="max-w-[700px] w-[96vw] max-h-[90vh] overflow-y-auto p-8">
          <DialogHeader>
            <DialogTitle className="text-lg">{editingLead ? 'Editar' : 'Novo'} Lead</DialogTitle>
          </DialogHeader>
          <div className="space-y-5 pt-2">
            <div className="grid grid-cols-2 gap-4">
              <div className="space-y-2">
                <Label>Nome</Label>
                <Input value={lf.name} onChange={e => setLf(f => ({ ...f, name: e.target.value }))} className="h-10" />
              </div>
              <div className="space-y-2">
                <Label>CPF / CNPJ</Label>
                <Input value={lf.cpf_cnpj} onChange={e => setLf(f => ({ ...f, cpf_cnpj: e.target.value }))} className="h-10" />
              </div>
            </div>

            <div className="grid grid-cols-2 gap-4">
              <div className="space-y-2">
                <Label>E-mail</Label>
                <Input type="email" value={lf.email} onChange={e => setLf(f => ({ ...f, email: e.target.value }))} className="h-10" />
              </div>
              <div className="space-y-2">
                <Label>Telefone</Label>
                <Input value={lf.phone} onChange={e => setLf(f => ({ ...f, phone: e.target.value }))} className="h-10" />
              </div>
            </div>

            <div className="grid grid-cols-2 gap-4">
              <div className="space-y-2">
                <Label>Origem</Label>
                <Select value={lf.source} onValueChange={v => setLf(f => ({ ...f, source: v }))}>
                  <SelectTrigger className="h-10"><SelectValue placeholder="Selecione" /></SelectTrigger>
                  <SelectContent>
                    {LEAD_SOURCES.map(s => <SelectItem key={s} value={s}>{s}</SelectItem>)}
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-2">
                <Label>Valor potencial (R$)</Label>
                <Input value={lf.potential_value} onChange={e => setLf(f => ({ ...f, potential_value: e.target.value }))} placeholder="0,00" className="h-10" />
              </div>
            </div>

            <div className="grid grid-cols-2 gap-4">
              <div className="space-y-2">
                <Label>Unidade do negócio</Label>
                <Select value={lf.business_unit} onValueChange={v => v && setLf(f => ({ ...f, business_unit: v }))}>
                  <SelectTrigger className="h-10"><SelectValue>{lf.business_unit === 'saas' ? 'Sistema (SaaS)' : 'Advocacia'}</SelectValue></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="advocacia">Advocacia</SelectItem>
                    <SelectItem value="saas">Sistema (SaaS)</SelectItem>
                  </SelectContent>
                </Select>
                <p className="text-[11px] text-muted-foreground">Define em qual funil esse lead conta nas métricas.</p>
              </div>
              {lf.status === 'perdido' && (
                <div className="space-y-2">
                  <Label>Motivo da perda</Label>
                  <Select value={lf.lost_reason || '__nenhum__'} onValueChange={v => setLf(f => ({ ...f, lost_reason: v === '__nenhum__' ? '' : (v ?? '') }))}>
                    <SelectTrigger className="h-10"><SelectValue>{lf.lost_reason || 'Selecione'}</SelectValue></SelectTrigger>
                    <SelectContent>
                      <SelectItem value="__nenhum__">Não informado</SelectItem>
                      {LOST_REASONS.map(r => <SelectItem key={r} value={r}>{r}</SelectItem>)}
                    </SelectContent>
                  </Select>
                </div>
              )}
            </div>

            {lf.source === 'Indicação' && (
              <div className="grid grid-cols-2 gap-4">
                <div className="space-y-2">
                  <Label>Indicado por</Label>
                  <Input value={lf.referred_by} onChange={e => setLf(f => ({ ...f, referred_by: e.target.value }))} placeholder="Nome de quem indicou" className="h-10" />
                </div>
                <div className="space-y-2">
                  <Label>% de repasse acordado</Label>
                  <div className="relative">
                    <Input value={lf.referral_fee_pct} onChange={e => setLf(f => ({ ...f, referral_fee_pct: e.target.value }))} placeholder="Ex: 10" className="h-10 pr-8" />
                    <span className="absolute right-3 top-1/2 -translate-y-1/2 text-sm text-muted-foreground">%</span>
                  </div>
                </div>
              </div>
            )}

            <div className="space-y-2">
              <Label>Data do primeiro contato</Label>
              <Input type="date" value={lf.first_contact_at} onChange={e => setLf(f => ({ ...f, first_contact_at: e.target.value }))} className="h-10" />
            </div>

            <div className="space-y-2">
              <Label>Data de assinatura do contrato</Label>
              <Input type="date" value={lf.signed_at} onChange={e => setLf(f => ({ ...f, signed_at: e.target.value }))} className="h-10" />
              <p className="text-[11px] text-muted-foreground">
                Preenchida automaticamente quando o lead entra em "Contrato Assinado" — ajuste aqui se a data real for outra. É essa data que decide em qual mês o card aparece no CRM.
              </p>
            </div>

            <div className="grid grid-cols-2 gap-4">
              <div className="space-y-2">
                <Label>Etapa</Label>
                <Select value={lf.status} onValueChange={v => setLf(f => ({ ...f, status: v }))}>
                  <SelectTrigger className="h-10"><SelectValue>{stages.find(s => s.value === lf.status)?.label ?? lf.status}</SelectValue></SelectTrigger>
                  <SelectContent>
                    {stages.map(s => <SelectItem key={s.value} value={s.value}>{s.label}</SelectItem>)}
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-2">
                <Label>Responsável</Label>
                <ResponsibleSelect value={lf.responsible_ids} onChange={ids => setLf(f => ({ ...f, responsible_ids: ids }))} />
              </div>
            </div>

            <div className="space-y-2">
              <Label>Próximo follow-up</Label>
              <Input type="date" value={lf.next_followup} onChange={e => setLf(f => ({ ...f, next_followup: e.target.value }))} className="h-10" />
            </div>

            <div className="space-y-2">
              <Label>Pasta ou link de documentos</Label>
              <DriveFolderPicker
                allowLink
                value={{ folder_id: lf.drive_folder_id, drive_url: lf.drive_url }}
                onChange={f => setLf(prev => ({ ...prev, drive_folder_id: f.folder_id, drive_url: f.drive_url }))}
                folderNameSuggestion={lf.name ? `${lf.name} - LEAD` : ''}
                parentFolderId={driveRootFolderId}
                createColor={DRIVE_COLOR_RED}
              />
              {lf.drive_folder_id && (
                <div className="rounded-xl border border-border/60 p-3 mt-2">
                  <DriveFileList folderId={lf.drive_folder_id} />
                </div>
              )}
            </div>

            <div className="rounded-xl border border-border/60">
              <button
                type="button"
                onClick={() => setLfQualOpen(o => !o)}
                className="w-full flex items-center justify-between px-4 py-3 text-sm font-medium"
              >
                <span>Dados para qualificação (opcional)</span>
                {lfQualOpen ? <ChevronUp className="h-4 w-4" /> : <ChevronDown className="h-4 w-4" />}
              </button>
              {lfQualOpen && (
                <div className="px-4 pb-4 space-y-4 border-t pt-4">
                  <p className="text-xs text-muted-foreground -mt-2">
                    Preenchendo esses dados já dá pra gerar a qualificação jurídica mesmo antes de converter o lead em cliente. Se converter depois, esses dados vão junto.
                  </p>
                  <div className="space-y-2">
                    <Label>Tipo</Label>
                    <Select value={lf.type} onValueChange={v => setLf(f => ({ ...f, type: v }))}>
                      <SelectTrigger className="h-10"><SelectValue /></SelectTrigger>
                      <SelectContent>
                        <SelectItem value="pessoa_fisica">Pessoa Física</SelectItem>
                        <SelectItem value="pessoa_juridica">Pessoa Jurídica</SelectItem>
                      </SelectContent>
                    </Select>
                  </div>

                  {lf.type === 'pessoa_fisica' ? (
                    <div className="grid grid-cols-2 gap-4">
                      <div className="space-y-2">
                        <Label>Gênero</Label>
                        <Select value={lf.gender} onValueChange={v => setLf(f => ({ ...f, gender: v }))}>
                          <SelectTrigger className="h-10"><SelectValue /></SelectTrigger>
                          <SelectContent>{GENDERS.map(g => <SelectItem key={g} value={g}>{g}</SelectItem>)}</SelectContent>
                        </Select>
                      </div>
                      <div className="space-y-2">
                        <Label>Estado Civil</Label>
                        <Select value={lf.marital_status} onValueChange={v => setLf(f => ({ ...f, marital_status: v }))}>
                          <SelectTrigger className="h-10"><SelectValue /></SelectTrigger>
                          <SelectContent>{MARITAL_STATUSES.map(m => <SelectItem key={m} value={m}>{m}</SelectItem>)}</SelectContent>
                        </Select>
                      </div>
                      <div className="space-y-2">
                        <Label>Nacionalidade</Label>
                        <Input value={lf.nationality} onChange={e => setLf(f => ({ ...f, nationality: e.target.value }))} className="h-10" />
                      </div>
                      <div className="space-y-2">
                        <Label>Profissão</Label>
                        <Input value={lf.profession} onChange={e => setLf(f => ({ ...f, profession: e.target.value }))} className="h-10" />
                      </div>
                      <div className="space-y-2 col-span-2">
                        <Label>RG</Label>
                        <div className="flex gap-2">
                          <Input value={lf.rg_number} onChange={e => setLf(f => ({ ...f, rg_number: e.target.value }))} placeholder="Número" className="h-10 flex-1" />
                          <Input value={lf.rg_issuer} onChange={e => setLf(f => ({ ...f, rg_issuer: e.target.value }))} placeholder="Órgão emissor" className="h-10 flex-1" />
                        </div>
                      </div>
                    </div>
                  ) : (
                    <div className="grid grid-cols-2 gap-4">
                      <div className="space-y-2 col-span-2">
                        <Label>Nome do representante legal</Label>
                        <Input value={lf.rep_name} onChange={e => setLf(f => ({ ...f, rep_name: e.target.value }))} className="h-10" />
                      </div>
                      <div className="space-y-2">
                        <Label>Cargo do representante</Label>
                        <Select value={lf.rep_role} onValueChange={v => setLf(f => ({ ...f, rep_role: v }))}>
                          <SelectTrigger className="h-10"><SelectValue placeholder="Selecione" /></SelectTrigger>
                          <SelectContent>{REP_ROLES.map(r => <SelectItem key={r} value={r}>{r}</SelectItem>)}</SelectContent>
                        </Select>
                      </div>
                      <div className="space-y-2">
                        <Label>Documento societário</Label>
                        <Select value={lf.rep_document_type} onValueChange={v => setLf(f => ({ ...f, rep_document_type: v }))}>
                          <SelectTrigger className="h-10"><SelectValue /></SelectTrigger>
                          <SelectContent>{REP_DOCUMENT_TYPES.map(d => <SelectItem key={d} value={d}>{d}</SelectItem>)}</SelectContent>
                        </Select>
                      </div>
                      <div className="space-y-2">
                        <Label>CPF do representante</Label>
                        <Input value={lf.rep_cpf} onChange={e => setLf(f => ({ ...f, rep_cpf: e.target.value }))} className="h-10" />
                      </div>
                      <div className="space-y-2">
                        <Label>Nacionalidade (repr.)</Label>
                        <Input value={lf.nationality} onChange={e => setLf(f => ({ ...f, nationality: e.target.value }))} className="h-10" />
                      </div>
                      <div className="space-y-2">
                        <Label>Estado Civil (repr.)</Label>
                        <Select value={lf.marital_status} onValueChange={v => setLf(f => ({ ...f, marital_status: v }))}>
                          <SelectTrigger className="h-10"><SelectValue /></SelectTrigger>
                          <SelectContent>{MARITAL_STATUSES.map(m => <SelectItem key={m} value={m}>{m}</SelectItem>)}</SelectContent>
                        </Select>
                      </div>
                      <div className="space-y-2">
                        <Label>Profissão (repr.)</Label>
                        <Input value={lf.profession} onChange={e => setLf(f => ({ ...f, profession: e.target.value }))} className="h-10" />
                      </div>
                      <div className="space-y-2 col-span-2">
                        <Label>Endereço do representante</Label>
                        <Input value={lf.rep_address} onChange={e => setLf(f => ({ ...f, rep_address: e.target.value }))} className="h-10" placeholder="Endereço completo em texto livre" />
                      </div>
                    </div>
                  )}

                  {lf.type === 'pessoa_fisica' && (
                    <div className="space-y-2">
                      <Label>Data de nascimento</Label>
                      <Input type="date" value={lf.birth_date} onChange={e => setLf(f => ({ ...f, birth_date: e.target.value }))} className="h-10" />
                    </div>
                  )}

                  <div className="space-y-2">
                    <Label>Tags</Label>
                    <Input value={lf.tags} onChange={e => setLf(f => ({ ...f, tags: e.target.value }))} className="h-10" placeholder="Separadas por vírgula" />
                  </div>

                  <div className="space-y-2">
                    <Label>{lf.type === 'pessoa_juridica' ? 'Endereço da sede' : 'Endereço'}</Label>
                    <div className="grid grid-cols-3 gap-2">
                      <Input value={lf.cep} onChange={e => setLf(f => ({ ...f, cep: e.target.value }))} placeholder="CEP" className="h-10" />
                      <Input value={lf.street} onChange={e => setLf(f => ({ ...f, street: e.target.value }))} placeholder="Rua" className="h-10 col-span-2" />
                      <Input value={lf.address_number} onChange={e => setLf(f => ({ ...f, address_number: e.target.value }))} placeholder="Número" className="h-10" />
                      <Input value={lf.complement} onChange={e => setLf(f => ({ ...f, complement: e.target.value }))} placeholder="Complemento" className="h-10" />
                      <Input value={lf.neighborhood} onChange={e => setLf(f => ({ ...f, neighborhood: e.target.value }))} placeholder="Bairro" className="h-10" />
                      <Input value={lf.city} onChange={e => setLf(f => ({ ...f, city: e.target.value }))} placeholder="Cidade" className="h-10 col-span-2" />
                      <Select value={lf.state} onValueChange={v => setLf(f => ({ ...f, state: v }))}>
                        <SelectTrigger className="h-10"><SelectValue placeholder="UF" /></SelectTrigger>
                        <SelectContent>{STATES.map(s => <SelectItem key={s} value={s}>{s}</SelectItem>)}</SelectContent>
                      </Select>
                    </div>
                  </div>
                </div>
              )}
            </div>

            <div className="space-y-2">
              <Label>Observações</Label>
              <Textarea value={lf.notes} onChange={e => setLf(f => ({ ...f, notes: e.target.value }))} rows={3} />
            </div>
          </div>
          <DialogFooter className="pt-4">
            {editingLead && (
              <div className="flex gap-2 mr-auto">
                <Button variant="destructive" onClick={() => { deleteLead(editingLead.id); setLeadDialogOpen(false); resetLf() }}>
                  Excluir
                </Button>
                {!editingLead.client_id ? (
                  <Button variant="outline" className="text-green-600 border-green-300" onClick={() => { convertLead(editingLead); setLeadDialogOpen(false); resetLf() }}>
                    <UserCheck className="h-3.5 w-3.5 mr-1" />Converter em cliente
                  </Button>
                ) : (
                  <Badge className="bg-emerald-100 dark:bg-emerald-900/40 text-emerald-700 dark:text-emerald-300 hover:bg-emerald-100 dark:hover:bg-emerald-900/40">
                    <UserCheck className="h-3 w-3 mr-1" />Já é cliente ativo
                  </Badge>
                )}
              </div>
            )}
            <DialogClose render={<Button variant="outline" size="lg" />}>Cancelar</DialogClose>
            <Button size="lg" onClick={saveLead} disabled={!lf.name || saving}>{saving ? 'Salvando...' : 'Salvar'}</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* ── Quick Lead (WhatsApp) ── */}
      <Dialog open={quickLeadOpen} onOpenChange={setQuickLeadOpen}>
        <DialogContent className="max-w-[380px] w-[92vw] p-6">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2 text-base">
              <div className="h-8 w-8 rounded-lg bg-green-100 dark:bg-green-900/30 flex items-center justify-center">
                <Phone className="h-4 w-4 text-green-600" />
              </div>
              Lead rápido
            </DialogTitle>
          </DialogHeader>
          <div className="space-y-3 pt-2">
            <div className="space-y-1.5">
              <Label>Empresa</Label>
              <div className="inline-flex rounded-lg border p-0.5 bg-muted/40">
                {([['advocacia', 'Advocacia'], ['saas', 'Sistema (SRJUR)']] as const).map(([k, l]) => (
                  <button key={k} type="button" onClick={() => setQuickUnit(k)}
                    className={`px-3 py-1.5 rounded-md text-xs font-medium transition-colors ${quickUnit === k ? 'bg-card shadow-sm text-foreground' : 'text-muted-foreground hover:text-foreground'}`}>{l}</button>
                ))}
              </div>
            </div>
            <Input
              placeholder="Nome"
              value={quickName}
              onChange={e => setQuickName(e.target.value)}
              className="h-11 text-base"
              autoFocus
            />
            <Input
              placeholder="(00) 00000-0000"
              value={quickPhone}
              onChange={e => {
                const d = e.target.value.replace(/\D/g, '')
                if (d.length <= 10) setQuickPhone(d.replace(/(\d{2})(\d)/, '($1) $2').replace(/(\d{4})(\d)/, '$1-$2'))
                else setQuickPhone(d.replace(/(\d{2})(\d)/, '($1) $2').replace(/(\d{5})(\d)/, '$1-$2').slice(0, 15))
              }}
              className="h-11 text-base"
            />
            <Button
              className="w-full h-11 bg-green-600 hover:bg-green-700 text-base"
              disabled={!quickName || quickSaving}
              onClick={async () => {
                setQuickSaving(true)
                await supabase.from('leads').insert({
                  name: quickName,
                  phone: quickPhone || null,
                  source: 'WhatsApp',
                  status: 'novo',
                  business_unit: quickUnit,
                })
                setQuickSaving(false)
                setQuickLeadOpen(false)
                setQuickName('')
                setQuickPhone('')
                loadData()
              }}
            >
              {quickSaving ? 'Salvando...' : 'Salvar lead'}
            </Button>
          </div>
        </DialogContent>
      </Dialog>

      {/* ── Stages Editor Dialog ── */}
      <Dialog open={stagesDialogOpen} onOpenChange={setStagesDialogOpen}>
        <DialogContent className="max-w-[600px] w-[96vw] max-h-[85vh] overflow-y-auto p-6">
          <DialogHeader>
            <DialogTitle className="text-lg">Gerenciar Etapas do Pipeline</DialogTitle>
          </DialogHeader>
          <div className="space-y-4 pt-2">
            <p className="text-sm text-muted-foreground">
              Arraste para reordenar. Etapas com "Kanban" ativo aparecem no quadro.
            </p>

            <SortableStageList
              items={stages.sort((a, b) => a.position - b.position).map(s => ({ id: s.id, label: s.label, color: s.color }))}
              onReorder={newOrder => reorderPipelineStages(newOrder.map(i => stages.find(s => s.id === i.id)!))}
              renderActions={item => {
                const stage = stages.find(s => s.id === item.id)!
                return (
                  <>
                    <div className="flex items-center gap-2">
                      <Switch
                        checked={stage.show_in_kanban}
                        onCheckedChange={async (v) => {
                          await supabase.from('pipeline_stages').update({ show_in_kanban: v }).eq('id', stage.id)
                          loadData()
                        }}
                      />
                      <span className="text-xs text-muted-foreground w-12">Kanban</span>
                    </div>
                    {!['novo', 'convertido', 'perdido'].includes(stage.value) && (
                      <Button variant="ghost" size="icon" className="h-7 w-7 text-destructive"
                        onClick={async () => {
                          if (!confirm(`Excluir etapa "${stage.label}"?`)) return
                          await supabase.from('pipeline_stages').delete().eq('id', stage.id)
                          loadData()
                        }}>
                        <Trash2 className="h-3 w-3" />
                      </Button>
                    )}
                  </>
                )
              }}
            />

            {/* Add new stage */}
            <div className="space-y-2 pt-2 border-t">
              <div className="flex items-center gap-3 pt-2">
                <Input
                  placeholder="Nome da nova etapa"
                  value={newStageLabel}
                  onChange={e => setNewStageLabel(e.target.value)}
                  className="h-9 flex-1"
                />
              </div>
              <StageColorPicker value={newStageColor} onChange={setNewStageColor} />
              <Button size="sm" disabled={!newStageLabel} onClick={async () => {
                const maxPos = Math.max(...stages.map(s => s.position), 0)
                const value = newStageLabel.toLowerCase()
                  .normalize('NFD').replace(/[̀-ͯ]/g, '')
                  .replace(/\s+/g, '_').replace(/[^a-z0-9_]/g, '')
                await supabase.from('pipeline_stages').insert({
                  label: newStageLabel,
                  value,
                  color: newStageColor,
                  position: maxPos + 1,
                  show_in_kanban: true,
                })
                setNewStageLabel('')
                setNewStageColor('#8577C9')
                loadData()
              }}>
                <Plus className="h-3 w-3 mr-1" />Adicionar
              </Button>
            </div>
          </div>
          <DialogFooter className="pt-4">
            <Button onClick={() => setStagesDialogOpen(false)}>Fechar</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  )
}
