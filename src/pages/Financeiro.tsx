import { hideInternalTags, internalTagsOf } from '@/lib/internalTags'
import { useEffect, useState, useMemo } from 'react'
import { useSearchParams } from 'react-router-dom'
import { supabase } from '@/integrations/supabase/client'
import { useAuth } from '@/contexts/AuthContext'
import { logActivity } from '@/lib/activityLog'
import { ncStyle, ncGlass } from '@/lib/notionColors'
import { Card, CardContent } from '@/components/ui/card'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import {
  Dialog, DialogTrigger, DialogContent, DialogHeader,
  DialogTitle, DialogFooter, DialogClose,
} from '@/components/ui/dialog'
import {
  Select, SelectTrigger, SelectValue, SelectContent, SelectItem,
} from '@/components/ui/select'
import { Switch } from '@/components/ui/switch'
import { Checkbox } from '@/components/ui/checkbox'
import { Textarea } from '@/components/ui/textarea'
import { Tabs, TabsList, TabsTrigger } from '@/components/ui/tabs'
import {
  Table, TableBody, TableCell, TableHead, TableHeader, TableRow,
} from '@/components/ui/table'
import {
  TrendingUp, DollarSign, AlertTriangle,
  Plus, FileDown, Pencil, Trash2, Download, Calendar, Upload,
  CreditCard, Wallet, ChevronLeft, ChevronRight, Eye,
  ArrowUpCircle, ArrowDownCircle, Clock, Ban, Link2,
  Repeat, BarChart3, PieChart as PieIcon, X, RefreshCw,
  ArrowUp, ArrowDown, ArrowUpDown, CheckCircle2, ChevronDown, ChevronUp,
} from 'lucide-react'
import {
  PieChart, Pie, Cell, BarChart, Bar, XAxis, YAxis,
  Tooltip as RTooltip, ResponsiveContainer, LineChart, Line, Area, AreaChart,
} from 'recharts'
import { fmtBRL, fmtDate, getDaysDiff, parseBRL } from '@/lib/format'
import { ClientCombobox } from '@/components/ClientCombobox'
import { useCollapsibleSection } from '@/hooks/useCollapsibleSection'
import { PinViewButton } from '@/components/PinViewButton'
import { getAdminProfiles, ResponsibleSelect, ResponsibleAvatars, useProfilesMap } from '@/components/ResponsibleSelect'
import { exportExcel, exportPDF, fmtDateBR, fmtBRLStr } from '@/lib/exportData'
import { ExportMenu } from '@/components/ExportMenu'
import { ImportExtrato } from '@/components/ImportExtrato'
import { createAsaasCharge, syncAsaasCharges, isAsaasEnabled } from '@/lib/asaas'
import { DataGrid, type GridColumn } from '@/components/DataGrid'
import { Table2, List as ListIcon } from 'lucide-react'
import { toast } from 'sonner'
import { usePrivacy } from '@/contexts/PrivacyContext'

// ── Types ──
interface FinanceRow {
  id: string
  type: 'receita' | 'despesa'
  category: string | null
  description: string
  value: number
  date: string
  due_date: string | null
  paid: boolean
  payment_date: string | null
  client_id: string | null
  process_id: string | null
  origin: string | null
  nature: string | null
  impacts_cash: boolean
  responsible: string | null
  responsible_ids: string[] | null
  tenant_id: string | null
  notes: string | null
  portal_visible: boolean
  payment_method: string | null
  installments: number | null
  current_installment: number | null
  recurrence: string | null
  payment_link: string | null
  card_fee_percent: number | null
  series_id: string | null
}

interface ClientOption { id: string; name: string; state?: string | null }
interface ProcessOption { id: string; title: string; number: string | null; client_id: string | null }
const processLabel = (p: ProcessOption) => `${p.title}${p.number ? ` — ${p.number}` : ''}`

interface FinancePayment {
  id: string
  finance_id: string
  amount: number
  payment_date: string
  notes: string | null
}

// ── Constants ──
const CATEGORIES_RECEITA = ['Honorários Iniciais', 'Mensalidade', 'Acordo', 'Consultoria', 'Êxito', 'Parceria', 'Outros']
const CATEGORIES_DESPESA = ['Operacional', 'Pessoal', 'Pró-labore/Salário', 'Impostos', 'Software', 'Marketing', 'Aluguel', 'Parceria', 'Outros']
const PAYMENT_METHODS = ['PIX/Transferência', 'Boleto', 'Cartão de Crédito', 'Cartão de Débito', 'Dinheiro']

// Soma meses mantendo o mesmo dia do mês (ex: todo dia 5) — sem o bug clássico do
// JS Date onde somar 1 mês a 31/01 "estoura" pra 02 ou 03/03. Se o mês de destino
// não tiver esse dia (ex: dia 31 em fevereiro), usa o último dia daquele mês.
function addMonthsFixedDay(dateStr: string, monthsToAdd: number): string {
  const [y, m, d] = dateStr.split('-').map(Number)
  const totalMonths = (m - 1) + monthsToAdd
  const targetYear = y + Math.floor(totalMonths / 12)
  const targetMonth = ((totalMonths % 12) + 12) % 12
  const lastDayOfTargetMonth = new Date(targetYear, targetMonth + 1, 0).getDate()
  const clampedDay = Math.min(d, lastDayOfTargetMonth)
  return `${targetYear}-${String(targetMonth + 1).padStart(2, '0')}-${String(clampedDay).padStart(2, '0')}`
}

function addDaysToDate(dateStr: string, days: number): string {
  const d = new Date(dateStr + 'T00:00:00')
  d.setDate(d.getDate() + days)
  return d.toISOString().slice(0, 10)
}

const RECURRENCE_OPTIONS = ['Única', 'Semanal', 'Quinzenal', 'Mensal', 'Trimestral', 'Semestral', 'Anual']
const PIE_COLORS = ['#8577C9', '#6A8FC7', '#6E9C7D', '#D9A441', '#D96C87', '#C4567C', '#7A84C9', '#5FA39A']

const MONTHS = ['Jan', 'Fev', 'Mar', 'Abr', 'Mai', 'Jun', 'Jul', 'Ago', 'Set', 'Out', 'Nov', 'Dez']

// ── Helpers ──
function MonthNavigator({ month, year, onChange }: {
  month: number; year: number
  onChange: (m: number, y: number) => void
}) {
  const prev = () => {
    if (month === 0) onChange(11, year - 1)
    else onChange(month - 1, year)
  }
  const next = () => {
    if (month === 11) onChange(0, year + 1)
    else onChange(month + 1, year)
  }
  return (
    <div className="flex items-center gap-2">
      <Button variant="ghost" size="icon" className="h-7 w-7" onClick={prev}>
        <ChevronLeft className="h-4 w-4" />
      </Button>
      <span className="text-sm font-medium min-w-[120px] text-center">
        {MONTHS[month]} {year}
      </span>
      <Button variant="ghost" size="icon" className="h-7 w-7" onClick={next}>
        <ChevronRight className="h-4 w-4" />
      </Button>
    </div>
  )
}

// ── Clickable summary card ──
// Cor do card pela cor semântica já usada nas chamadas (verde = entrada, âmbar = a receber,
// rosa = saída/inadimplência, lilás = saldo, cinza = neutro).
function toneKey(color?: string): 'green' | 'yellow' | 'red' | 'purple' | 'gray' {
  const c = (color ?? '').toLowerCase()
  if (c === '#5d8a6d' || c === '#6e9c7d') return 'green'
  if (c === '#d9a441') return 'yellow'
  if (c === '#d96c87') return 'red'
  if (c === '#8577c9') return 'purple'
  return 'gray'
}

function SummaryCard({ title, value, subtitle, icon: Icon, color, active, onClick, highlight, muted }: {
  title: string; value: string; subtitle?: string
  icon?: React.ElementType; color: string
  active?: boolean; onClick?: () => void
  highlight?: boolean  // tile mais forte (Recebido)
  muted?: boolean
}) {
  const { hidden } = usePrivacy()
  const valueClass = hidden ? 'blur-sm select-none' : ''
  const key = toneKey(muted ? undefined : color)
  const c = ncStyle(key)
  return (
    <Card
      className={`p-4 sm:p-5 cursor-pointer transition-[filter] hover:brightness-[0.98] ${active ? 'ring-2 ring-primary' : ''}`}
      style={ncGlass(key, highlight ? 2 : 1)}
      onClick={onClick}
    >
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="text-xs font-bold truncate" style={{ color: c.text }}>{title}</p>
          {subtitle && <p className="text-[11px] text-muted-foreground truncate">{subtitle}</p>}
          <p className={`font-display text-xl sm:text-2xl text-glow mt-2 whitespace-nowrap overflow-hidden text-foreground ${valueClass}`}
            style={{ color: key === 'gray' ? undefined : c.text }}>{value}</p>
        </div>
        {Icon && (
          <div className="h-9 w-9 rounded-xl hidden sm:flex items-center justify-center shrink-0" style={{ backgroundColor: `color-mix(in srgb, ${c.dot} 24%, transparent)` }}>
            <Icon className="h-4 w-4" style={{ color: c.text }} />
          </div>
        )}
      </div>
    </Card>
  )
}

// ── Split Card (dividido ao meio: duas métricas relacionadas num card só, sem
// truncar valor — cada metade clicável abre seu próprio drill-down) ──
function SplitCard({ leftLabel, leftValue, leftActive, onClickLeft, leftColor, rightLabel, rightValue, rightActive, onClickRight, rightColor, icon: Icon }: {
  leftLabel: string; leftValue: number; leftActive: boolean; onClickLeft: () => void; leftColor?: string
  rightLabel: string; rightValue: number; rightActive: boolean; onClickRight: () => void; rightColor?: string
  icon?: React.ElementType
}) {
  const { hidden } = usePrivacy()
  const valueClass = hidden ? 'blur-sm select-none' : ''
  const half = (label: string, val: number, color: string | undefined, active: boolean, onClick: () => void, _edge: boolean) => {
    const key = color ? toneKey(color) : (val < 0 ? 'red' : 'purple')
    const c = ncStyle(key)
    return (
      <div
        onClick={onClick}
        className={`p-4 sm:p-5 cursor-pointer transition-[filter] hover:brightness-[0.98] ${active ? 'ring-2 ring-inset ring-primary' : ''}`}
        style={{ backgroundColor: `color-mix(in srgb, ${c.dot} 9%, transparent)` }}
      >
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <p className="text-xs font-bold truncate" style={{ color: c.text }}>{label}</p>
            <p className={`font-display text-xl sm:text-2xl text-glow mt-2 whitespace-nowrap overflow-hidden ${key === 'gray' ? 'text-foreground' : ''} ${valueClass}`}
              style={{ color: key === 'gray' ? undefined : c.text }}>{fmtBRL(val)}</p>
          </div>
          {Icon && (
            <div className="h-9 w-9 rounded-xl hidden sm:flex items-center justify-center shrink-0" style={{ backgroundColor: `color-mix(in srgb, ${c.dot} 24%, transparent)` }}>
              <Icon className="h-4 w-4" style={{ color: c.text }} />
            </div>
          )}
        </div>
      </div>
    )
  }
  return (
    <Card className="col-span-2 p-0 overflow-hidden">
      <div className="grid grid-cols-2 divide-x divide-[var(--glass-border)]">
        {half(leftLabel, leftValue, leftColor, leftActive, onClickLeft, true)}
        {half(rightLabel, rightValue, rightColor, rightActive, onClickRight, false)}
      </div>
    </Card>
  )
}

// ── Row status helpers ──
const todayStr = new Date().toISOString().slice(0, 10)

function paidAmount(row: FinanceRow, paymentsMap: Record<string, FinancePayment[]>) {
  const payments = paymentsMap[row.id]
  if (payments && payments.length > 0) {
    return payments.reduce((s, p) => s + Number(p.amount), 0)
  }
  return row.paid ? Number(row.value) : 0
}

// Quanto da linha foi pago DENTRO do período. Pagamento parcial conta no dia em que foi feito (não no mês de vencimento
// da parcela); lançamento pago de uma vez conta no mês do lançamento, como sempre foi. O que passa do valor não conta.
function paidInPeriod(row: FinanceRow, paymentsMap: Record<string, FinancePayment[]>, inPeriod: (d: string) => boolean) {
  const pays = paymentsMap[row.id]
  if (pays && pays.length > 0) {
    let acumulado = 0
    let dentro = 0
    for (const p of [...pays].sort((a, b) => a.payment_date.localeCompare(b.payment_date))) {
      const contado = Math.min(Number(p.amount), Math.max(Number(row.value) - acumulado, 0))
      acumulado += Number(p.amount)
      if (inPeriod(p.payment_date.slice(0, 10))) dentro += contado
    }
    return dentro
  }
  return row.paid && inPeriod(row.date.slice(0, 10)) ? Number(row.value) : 0
}

function rowStatus(row: FinanceRow, paymentsMap: Record<string, FinancePayment[]> = {}) {
  const paid = paidAmount(row, paymentsMap)
  if (paid >= Number(row.value)) return 'pago'
  if (paid > 0) return 'parcial'
  if (row.due_date && row.due_date < todayStr) return 'atrasado'
  return 'pendente'
}

// ── Cabeçalho de tabela clicável para ordenar (estilo Google Drive) ──
function SortableHead({ label, column, active, dir, onClick, className = '' }: {
  label: string; column: string; active: boolean; dir: 'asc' | 'desc'; onClick: () => void; className?: string
}) {
  return (
    <TableHead className={`select-none cursor-pointer hover:text-foreground transition-colors ${className}`} onClick={onClick}>
      <span className="inline-flex items-center gap-1">
        {label}
        {active ? (dir === 'asc' ? <ArrowUp className="h-3 w-3" /> : <ArrowDown className="h-3 w-3" />) : <ArrowUpDown className="h-3 w-3 opacity-30" />}
      </span>
    </TableHead>
  )
}

function RowBadge({ row, paymentsMap }: { row: FinanceRow; paymentsMap: Record<string, FinancePayment[]> }) {
  const status = rowStatus(row, paymentsMap)
  if (row.type === 'despesa') {
    return status === 'pago'
      ? <Badge className="text-[10px] bg-slate-500 text-white">SAÍ</Badge>
      : status === 'parcial'
      ? <Badge className="text-[10px] bg-blue-400 text-white">PARC</Badge>
      : <Badge className="text-[10px] bg-slate-300 text-slate-700">PRV</Badge>
  }
  if (status === 'pago')     return <Badge className="text-[10px] bg-green-600 text-white">ENT</Badge>
  if (status === 'parcial')  return <Badge className="text-[10px] bg-blue-400 text-white">PARC</Badge>
  if (status === 'atrasado') return <Badge className="text-[10px] bg-red-500 dark:bg-red-600 text-white">ATR</Badge>
  return <Badge className="text-[10px] bg-amber-400 text-white">PRV</Badge>
}

function StatusLabel({ row, paymentsMap }: { row: FinanceRow; paymentsMap: Record<string, FinancePayment[]> }) {
  const status = rowStatus(row, paymentsMap)
  if (status === 'pago')     return <span className="text-xs font-medium text-green-600">Pago</span>
  if (status === 'parcial') {
    const paid = paidAmount(row, paymentsMap)
    return <span className="text-xs font-medium text-blue-500">Parcial ({fmtBRL(paid)}/{fmtBRL(Number(row.value))})</span>
  }
  if (status === 'atrasado') return <span className="text-xs font-medium text-red-500">Atrasado</span>
  return <span className="text-xs font-medium text-amber-500">Pendente</span>
}

// ── Detail Drawer ──
function DetailDrawer({ title, rows, onClose, clients, onEdit, paymentsMap, amountOf }: {
  title: string; rows: FinanceRow[]; onClose: () => void; clients: ClientOption[]
  amountOf?: (row: FinanceRow) => number
  onEdit: (row: FinanceRow) => void
  paymentsMap: Record<string, FinancePayment[]>
}) {
  const getClientName = (id: string | null) => clients.find(c => c.id === id)?.name ?? '—'
  const total = rows.reduce((s, r) => s + (amountOf ? amountOf(r) : Number(r.value)), 0)
  const sorted = [...rows].sort((a, b) => b.date.localeCompare(a.date))

  return (
    <div className="fixed inset-0 z-50 flex justify-end">
      <div className="absolute inset-0 bg-black/40" onClick={onClose} />
      <div className="relative w-full max-w-md bg-background shadow-xl overflow-y-auto">
        <div className="sticky top-0 bg-background border-b p-3 z-10 flex items-center justify-between">
          <div className="min-w-0">
            <h3 className="font-semibold text-sm truncate">{title}</h3>
            <p className="text-xs text-muted-foreground">{rows.length} lançamentos · {fmtBRL(total)}</p>
          </div>
          <Button variant="ghost" size="icon" className="h-7 w-7 shrink-0" onClick={onClose}><X className="h-4 w-4" /></Button>
        </div>
        <div className="px-3 py-3 space-y-0.5">
          {sorted.length === 0 ? (
            <p className="text-xs text-muted-foreground px-2 py-2">Nenhum lançamento.</p>
          ) : sorted.map(row => (
            <div key={row.id}
              className="flex items-center justify-between gap-2 py-1.5 px-2 rounded-md cursor-pointer hover:bg-muted/60 transition-colors"
              onClick={() => { onEdit(row); onClose() }}
            >
              <div className="min-w-0 flex-1">
                <p className="text-[13px] font-medium truncate leading-tight">{row.description}</p>
                <p className="text-[10px] text-muted-foreground truncate leading-tight">
                  {fmtDate(row.date)}{row.category ? ` · ${row.category}` : ''}{row.client_id ? ` · ${getClientName(row.client_id)}` : ''}
                </p>
              </div>
              <div className="text-right shrink-0">
                <p className={`text-[13px] font-semibold ${
                  row.type === 'despesa' ? 'text-slate-500' :
                  rowStatus(row, paymentsMap) === 'pago' ? 'text-green-600' :
                  rowStatus(row, paymentsMap) === 'parcial' ? 'text-blue-500' :
                  rowStatus(row, paymentsMap) === 'atrasado' ? 'text-red-500' : 'text-amber-500'
                }`}>
                  {row.type === 'receita' ? '+' : '-'}{fmtBRL(amountOf ? amountOf(row) : Number(row.value))}
                </p>
                <StatusLabel row={row} paymentsMap={paymentsMap} />
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  )
}

// ── Saldo Drawer (compacto, só valores realizados, Entradas/Saídas, abas Total/Período) ──
function SaldoDrawer({ totalRows, periodRows, onClose, clients, onEdit, paymentsMap, defaultTab, periodPaidOf }: {
  totalRows: FinanceRow[]; periodRows: FinanceRow[]
  /** quanto cada linha foi paga dentro do período (aba "Período") */
  periodPaidOf?: (row: FinanceRow) => number
  onClose: () => void; clients: ClientOption[]
  onEdit: (row: FinanceRow) => void
  paymentsMap: Record<string, FinancePayment[]>
  defaultTab: 'periodo' | 'total'
}) {
  const [tab, setTab] = useState<'periodo' | 'total'>(defaultTab)
  const getClientName = (id: string | null) => clients.find(c => c.id === id)?.name ?? '—'

  // Só o que já foi de fato pago/recebido, e que impacta caixa — "previsto"/
  // pendente e "não impacta caixa" não fazem parte do saldo.
  const paidOfTab = (r: FinanceRow) => tab === 'total' || !periodPaidOf ? paidAmount(r, paymentsMap) : periodPaidOf(r)
  const realized = (tab === 'total' ? totalRows : periodRows).filter(r => {
    if (r.impacts_cash === false) return false
    if (tab !== 'total' && periodPaidOf) return periodPaidOf(r) > 0
    const status = rowStatus(r, paymentsMap)
    return status === 'pago' || status === 'parcial'
  })
  const entradas = realized.filter(r => r.type === 'receita').sort((a, b) => b.date.localeCompare(a.date))
  const saidas = realized.filter(r => r.type === 'despesa').sort((a, b) => b.date.localeCompare(a.date))
  const totalEntradas = entradas.reduce((s, r) => s + paidOfTab(r), 0)
  const totalSaidas = saidas.reduce((s, r) => s + paidOfTab(r), 0)

  function Row({ row }: { row: FinanceRow }) {
    return (
      <div
        className="flex items-center justify-between gap-2 py-1.5 px-2 rounded-md cursor-pointer hover:bg-muted/60 transition-colors"
        onClick={() => { onEdit(row); onClose() }}
      >
        <div className="min-w-0 flex-1">
          <p className="text-[13px] font-medium truncate leading-tight">{row.description}</p>
          <p className="text-[10px] text-muted-foreground truncate leading-tight">
            {fmtDate(row.date)}{row.category ? ` · ${row.category}` : ''}{row.client_id ? ` · ${getClientName(row.client_id)}` : ''}
          </p>
        </div>
        <p className={`text-[13px] font-semibold shrink-0 ${row.type === 'receita' ? 'text-green-600' : 'text-slate-500'}`}>
          {row.type === 'receita' ? '+' : '-'}{fmtBRL(paidOfTab(row))}
        </p>
      </div>
    )
  }

  return (
    <div className="fixed inset-0 z-50 flex justify-end">
      <div className="absolute inset-0 bg-black/40" onClick={onClose} />
      <div className="relative w-full max-w-md bg-background shadow-xl overflow-y-auto">
        <div className="sticky top-0 bg-background border-b p-3 z-10">
          <div className="flex items-center justify-between">
            <h3 className="font-semibold text-sm">Saldo</h3>
            <Button variant="ghost" size="icon" className="h-7 w-7" onClick={onClose}><X className="h-4 w-4" /></Button>
          </div>
          <div className="flex gap-1 mt-2">
            <button
              className={`flex-1 h-7 rounded-md text-xs font-medium transition-colors ${tab === 'periodo' ? 'bg-primary text-primary-foreground' : 'bg-muted text-muted-foreground hover:bg-muted/70'}`}
              onClick={() => setTab('periodo')}
            >
              Período
            </button>
            <button
              className={`flex-1 h-7 rounded-md text-xs font-medium transition-colors ${tab === 'total' ? 'bg-primary text-primary-foreground' : 'bg-muted text-muted-foreground hover:bg-muted/70'}`}
              onClick={() => setTab('total')}
            >
              Total
            </button>
          </div>
        </div>

        <div className="px-3 py-3 space-y-4">
          <div>
            <div className="flex items-center justify-between px-2 mb-1">
              <p className="text-[10px] font-semibold uppercase tracking-wide text-green-600">Entradas</p>
              <p className="text-[11px] font-semibold text-green-600">{fmtBRL(totalEntradas)}</p>
            </div>
            {entradas.length === 0 ? (
              <p className="text-xs text-muted-foreground px-2 py-2">Nenhuma entrada realizada.</p>
            ) : (
              <div className="space-y-0.5">{entradas.map(r => <Row key={r.id} row={r} />)}</div>
            )}
          </div>

          <div>
            <div className="flex items-center justify-between px-2 mb-1">
              <p className="text-[10px] font-semibold uppercase tracking-wide text-slate-500">Saídas</p>
              <p className="text-[11px] font-semibold text-slate-500">{fmtBRL(totalSaidas)}</p>
            </div>
            {saidas.length === 0 ? (
              <p className="text-xs text-muted-foreground px-2 py-2">Nenhuma saída realizada.</p>
            ) : (
              <div className="space-y-0.5">{saidas.map(r => <Row key={r.id} row={r} />)}</div>
            )}
          </div>
        </div>
      </div>
    </div>
  )
}

// ── View Dialog ──
function FinanceViewDialog({ row, open, onClose, onEdit, onDelete, clients, processes, paymentsMap }: {
  row: FinanceRow | null
  open: boolean
  onClose: () => void
  onEdit: () => void
  onDelete: () => void
  clients: ClientOption[]
  processes: ProcessOption[]
  paymentsMap: Record<string, FinancePayment[]>
}) {
  if (!row) return null
  const clientName = clients.find(c => c.id === row.client_id)?.name
  const linkedProcess = processes.find(p => p.id === row.process_id)
  const payments = paymentsMap[row.id] ?? []
  const status = rowStatus(row, paymentsMap)

  return (
    <Dialog open={open} onOpenChange={v => { if (!v) onClose() }}>
      <DialogContent className="max-w-[560px] w-[96vw] max-h-[90vh] overflow-y-auto p-0">
        <div className="flex items-start justify-between gap-3 px-6 pt-6 pb-4 border-b">
          <div className="flex-1 min-w-0">
            <div className="flex items-center gap-2 flex-wrap mb-1.5">
              <RowBadge row={row} paymentsMap={paymentsMap} />
              <Badge variant="outline" className="text-[10px]">{row.type === 'receita' ? 'Receita' : 'Despesa'}</Badge>
            </div>
            <h2 className="text-lg font-semibold leading-tight">{row.description}</h2>
          </div>
          <p className={`text-xl font-bold shrink-0 ${
            row.type === 'despesa' ? 'text-slate-500' :
            status === 'pago' ? 'text-green-600' :
            status === 'parcial' ? 'text-blue-500' :
            status === 'atrasado' ? 'text-red-500' : 'text-amber-500'
          }`}>
            {fmtBRL(Number(row.value))}
          </p>
        </div>

        <div className="px-6 py-4 space-y-4">
          <div className="grid grid-cols-2 gap-3 text-sm">
            <div>
              <p className="text-[11px] text-muted-foreground">Data</p>
              <p className="font-medium">{fmtDate(row.date)}</p>
            </div>
            {row.due_date && (
              <div>
                <p className="text-[11px] text-muted-foreground">Vencimento</p>
                <p className="font-medium">{fmtDate(row.due_date)}</p>
              </div>
            )}
            {row.category && (
              <div>
                <p className="text-[11px] text-muted-foreground">Categoria</p>
                <p className="font-medium">{row.category}</p>
              </div>
            )}
            {clientName && (
              <div>
                <p className="text-[11px] text-muted-foreground">Cliente</p>
                <p className="font-medium">{clientName}</p>
              </div>
            )}
            {linkedProcess && (
              <div className="col-span-2">
                <p className="text-[11px] text-muted-foreground">Processo</p>
                <p className="font-medium">{processLabel(linkedProcess)}</p>
              </div>
            )}
            {row.payment_method && (
              <div>
                <p className="text-[11px] text-muted-foreground">Forma de pagamento</p>
                <p className="font-medium">{row.payment_method}</p>
              </div>
            )}
            {row.responsible && (
              <div>
                <p className="text-[11px] text-muted-foreground">Responsável</p>
                <p className="font-medium">@{row.responsible}</p>
              </div>
            )}
            {row.installments && row.installments > 1 && (
              <div>
                <p className="text-[11px] text-muted-foreground">Parcela</p>
                <p className="font-medium">{row.current_installment}/{row.installments}</p>
              </div>
            )}
            {row.recurrence && (
              <div>
                <p className="text-[11px] text-muted-foreground">Recorrência</p>
                <p className="font-medium">{row.recurrence}</p>
              </div>
            )}
          </div>

          {hideInternalTags(row.notes) && (
            <div>
              <p className="text-[11px] text-muted-foreground mb-1">Observações</p>
              <p className="text-sm whitespace-pre-wrap">{hideInternalTags(row.notes)}</p>
            </div>
          )}

          {payments.length > 0 && (
            <div>
              <p className="text-[11px] text-muted-foreground mb-1.5">Pagamentos registrados</p>
              <div className="space-y-1.5">
                {payments.map(p => (
                  <div key={p.id} className="flex items-center justify-between text-sm bg-muted/40 rounded-lg px-3 py-2">
                    <span>{fmtDate(p.payment_date)}</span>
                    <span className="font-medium text-green-600">{fmtBRL(Number(p.amount))}</span>
                  </div>
                ))}
              </div>
            </div>
          )}

          {row.payment_link && (
            <a href={row.payment_link} target="_blank" rel="noopener noreferrer" className="text-sm text-primary inline-flex items-center gap-1">
              <Link2 className="h-3.5 w-3.5" />Link de pagamento
            </a>
          )}
        </div>

        <DialogFooter className="px-6 pb-6 pt-2 flex-wrap gap-2 mx-0 mb-0 rounded-none border-t-0">
          <Button variant="destructive" className="mr-auto" onClick={onDelete}>Excluir</Button>
          <Button onClick={onEdit}>Editar</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}

// ── Main ──
export default function Financeiro() {
  const { profile } = useAuth()
  const profilesMap = useProfilesMap()
  const [rows, setRows] = useState<FinanceRow[]>([])
  const [clients, setClients] = useState<ClientOption[]>([])
  const [processes, setProcesses] = useState<ProcessOption[]>([])
  const [paymentsMap, setPaymentsMap] = useState<Record<string, FinancePayment[]>>({})
  const [newPayAmount, setNewPayAmount] = useState('')
  const [newPayDate, setNewPayDate] = useState(new Date().toISOString().slice(0, 10))
  const [loading, setLoading] = useState(true)
  const [dialogOpen, setDialogOpen] = useState(false)
  const [editingId, setEditingId] = useState<string | null>(null)
  const [editingCurrentInstallment, setEditingCurrentInstallment] = useState<number | null>(null)
  const [saving, setSaving] = useState(false)
  const [viewRow, setViewRow] = useState<FinanceRow | null>(null)
  const [importOpen, setImportOpen] = useState(false)
  const [asaasOpen, setAsaasOpen] = useState(false)
  const [asaasCreating, setAsaasCreating] = useState(false)
  const [asaasSyncing, setAsaasSyncing] = useState(false)
  const [af, setAf] = useState({
    client_id: '', description: '', value: '', due_date: '',
    category: 'Honorários iniciais',
    charge_mode: 'unico' as 'unico' | 'parcelado' | 'recorrente',
    billing_type: 'UNDEFINED' as 'UNDEFINED' | 'BOLETO' | 'PIX' | 'CREDIT_CARD',
    installment_count: '2',
    cycle: 'MONTHLY' as 'MONTHLY' | 'WEEKLY' | 'YEARLY',
    interest_percent: '', fine_percent: '', discount_percent: '', discount_days_before: '0',
  })
  const [showJurosMulta, setShowJurosMulta] = useState(false)

  function maskBRL(raw: string) {
    const digits = raw.replace(/\D/g, '')
    if (!digits) return ''
    const n = parseInt(digits) / 100
    return new Intl.NumberFormat('pt-BR', { minimumFractionDigits: 2 }).format(n)
  }
  function parseBRLValue(v: string) {
    return parseBRL(v) ?? 0
  }

  // View state
  const now = new Date()
  const [viewMonth, setViewMonth] = useState(now.getMonth())
  const [viewYear, setViewYear] = useState(now.getFullYear())
  // Atalho da ficha do cliente (/financeiro?cliente=ID): já abre filtrado por ele e sem limite de período
  const [searchParams] = useSearchParams()
  const clienteDoLink = searchParams.get('cliente')
  const [viewMode, setViewMode] = useState<'mes' | 'ano' | 'custom'>(clienteDoLink ? 'custom' : 'mes')
  const [gridMode, setGridMode] = useState(false)
  const [customStart, setCustomStart] = useState('')
  const [customEnd, setCustomEnd] = useState('')
  const [activeCard, setActiveCard] = useState<string | null>(null)
  const [typeFilter, setTypeFilter] = useState<'todos' | 'receita' | 'despesa'>('todos')
  const [clientFilter, setClientFilter] = useState<string>(clienteDoLink || 'todos')
  const [responsibleFilter, setResponsibleFilter] = useState<string>('todos')
  const [categoryFilter, setCategoryFilter] = useState<string>('todos')
  const [paymentMethodFilter, setPaymentMethodFilter] = useState<string>('todos')
  const [sortColumn, setSortColumn] = useState<'date' | 'description' | 'client' | 'category' | 'payment' | 'value' | 'status' | null>(null)
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set())
  const [sortDir, setSortDir] = useState<'asc' | 'desc'>('asc')

  function toggleSort(col: typeof sortColumn) {
    if (sortColumn === col) {
      setSortDir(d => (d === 'asc' ? 'desc' : 'asc'))
    } else {
      setSortColumn(col)
      setSortDir('asc')
    }
  }
  const [projectionMonths, setProjectionMonths] = useState(3)
  const projecaoSection = useCollapsibleSection('financeiro_projecao')
  const chartsSection = useCollapsibleSection('financeiro_graficos')
  const vencimentosSection = useCollapsibleSection('financeiro_vencimentos')

  // Form
  const [form, setForm] = useState({
    type: 'receita' as 'receita' | 'despesa',
    description: '',
    value: '',
    date: new Date().toISOString().slice(0, 10),
    due_date: '',
    category: '',
    origin: '',
    paid: false,
    payment_date: '',
    client_id: '',
    process_id: '',
    impacts_cash: true,
    nature: 'real' as 'real' | 'previsto',
    responsible: '',
    responsible_ids: [] as string[],
    notes: '',
    portal_visible: false,
    payment_method: '',
    installments: '1',
    recurrence: 'Única',
    payment_link: '',
    card_fee_percent: '',
  })

  // Marcas internas das observações (ex.: [espelho:...]): ficam escondidas no formulário e voltam ao salvar.
  const [notesTags, setNotesTags] = useState('')

  const resetForm = () => {
    setNotesTags('')
    setForm({
      type: 'receita', description: '', value: '',
      date: new Date().toISOString().slice(0, 10), due_date: '', category: '',
      origin: '', paid: false, payment_date: '', client_id: '', process_id: '',
      impacts_cash: true, nature: 'real', responsible: '', responsible_ids: [], notes: '',
      portal_visible: false, payment_method: '', installments: '1',
      recurrence: 'Única', payment_link: '', card_fee_percent: '',
    })
    setEditingId(null)
    setEditingCurrentInstallment(null)
  }

  function resetAf() {
    setAf({
      client_id: '', description: '', value: '', due_date: '',
      category: 'Honorários iniciais', charge_mode: 'unico',
      billing_type: 'UNDEFINED', installment_count: '2', cycle: 'MONTHLY',
      interest_percent: '', fine_percent: '', discount_percent: '', discount_days_before: '0',
    })
    setShowJurosMulta(false)
  }

  async function handleCreateAsaasCharge() {
    if (!af.client_id || !af.description || !af.value || !af.due_date) return
    setAsaasCreating(true)
    try {
      const result = await createAsaasCharge({
        client_id: af.client_id,
        description: af.description,
        value: parseBRLValue(af.value),
        due_date: af.due_date,
        category: af.category,
        billing_type: af.billing_type,
        installment_count: af.charge_mode === 'parcelado' ? (parseInt(af.installment_count) || 2) : 1,
        recurring: af.charge_mode === 'recorrente',
        cycle: af.charge_mode === 'recorrente' ? af.cycle : undefined,
        interest_percent: af.interest_percent ? parseFloat(af.interest_percent.replace(',', '.')) : undefined,
        fine_percent: af.fine_percent ? parseFloat(af.fine_percent.replace(',', '.')) : undefined,
        discount_percent: af.discount_percent ? parseFloat(af.discount_percent.replace(',', '.')) : undefined,
        discount_days_before: af.discount_percent ? (parseInt(af.discount_days_before) || 0) : undefined,
      })
      if (result.warning) {
        toast(result.warning, { duration: 8000 })
      } else {
        toast.success(af.charge_mode === 'recorrente' ? 'Assinatura recorrente criada no Asaas!' : 'Cobrança criada no Asaas!')
      }
      setAsaasOpen(false)
      resetAf()
      loadData()
    } catch (e: any) {
      toast.error('Erro ao criar cobrança: ' + e.message)
    } finally {
      setAsaasCreating(false)
    }
  }

  async function handleSyncAsaas() {
    setAsaasSyncing(true)
    try {
      const result = await syncAsaasCharges()
      const subsMsg = result.newFromSubscriptions > 0 ? ` · ${result.newFromSubscriptions} nova(s) de assinatura(s)` : ''
      toast.success(`Sincronizado! ${result.updated} de ${result.checked} cobrança(s) atualizada(s)${subsMsg}`)
      if (result.errors?.length > 0) toast.error(`${result.errors.length} erro(s) na sincronização`)
      loadData()
    } catch (e: any) {
      toast.error('Erro ao sincronizar: ' + e.message)
    } finally {
      setAsaasSyncing(false)
    }
  }

  const loadData = async () => {
    setLoading(true)
    const { data } = await supabase.from('finance').select('*').order('date', { ascending: false })
    setRows((data as FinanceRow[]) ?? [])
    const { data: cl } = await supabase.from('clients').select('id, name, state').eq('status', 'ativo').order('name')
    setClients((cl as ClientOption[]) ?? [])
    const { data: pr } = await supabase.from('processes').select('id, title, number, client_id').order('title')
    setProcesses((pr as ProcessOption[]) ?? [])
    const { data: pays } = await supabase.from('finance_payments').select('*').order('payment_date', { ascending: true })
    const map: Record<string, FinancePayment[]> = {}
    for (const p of (pays as FinancePayment[]) ?? []) {
      if (!map[p.finance_id]) map[p.finance_id] = []
      map[p.finance_id].push(p)
    }
    setPaymentsMap(map)
    setLoading(false)
  }

  useEffect(() => { loadData() }, [])

  // ── Filtered data ──
  const responsibleOptions = useMemo(() => {
    const set = new Set<string>()
    rows.forEach(r => { if (r.responsible) set.add(r.responsible) })
    return Array.from(set).sort()
  }, [rows])

  const categoryOptions = useMemo(() => {
    const set = new Set<string>()
    rows.forEach(r => { if (r.category) set.add(r.category) })
    return Array.from(set).sort()
  }, [rows])

  const paymentMethodOptions = useMemo(() => {
    const set = new Set<string>()
    rows.forEach(r => { if (r.payment_method) set.add(r.payment_method) })
    return Array.from(set).sort()
  }, [rows])

  const filtered = useMemo(() => {
    return rows.filter(r => {
      if (typeFilter !== 'todos' && r.type !== typeFilter) return false
      if (clientFilter !== 'todos' && r.client_id !== clientFilter) return false
      if (responsibleFilter !== 'todos' && r.responsible !== responsibleFilter) return false
      if (categoryFilter !== 'todos' && r.category !== categoryFilter) return false
      if (paymentMethodFilter !== 'todos' && r.payment_method !== paymentMethodFilter) return false
      // Compara as datas como texto (YYYY-MM-DD), nunca via objeto Date — parsear
      // "YYYY-MM-DD" com `new Date()` interpreta como UTC e pode "vazar" pro dia/mês
      // anterior dependendo do fuso horário do navegador, bagunçando os totais do mês.
      if (viewMode === 'mes') {
        const monthStr = `${viewYear}-${String(viewMonth + 1).padStart(2, '0')}`
        return r.date.slice(0, 7) === monthStr
      } else if (viewMode === 'ano') {
        return r.date.slice(0, 4) === String(viewYear)
      } else if (viewMode === 'custom') {
        if (customStart && r.date < customStart) return false
        if (customEnd && r.date > customEnd) return false
      }
      return true
    })
  }, [rows, typeFilter, clientFilter, responsibleFilter, categoryFilter, paymentMethodFilter, viewMode, viewMonth, viewYear, customStart, customEnd])

  // Mesmos filtros, mas SEM o recorte de período: o "recebido/pago" do período precisa enxergar pagamentos
  // feitos dentro dele para parcelas que vencem em outro mês.
  const inPeriodStr = (d: string) => {
    if (viewMode === 'mes') return d.slice(0, 7) === `${viewYear}-${String(viewMonth + 1).padStart(2, '0')}`
    if (viewMode === 'ano') return d.slice(0, 4) === String(viewYear)
    if (customStart && d < customStart) return false
    if (customEnd && d > customEnd) return false
    return true
  }
  const filteredNoPeriod = useMemo(() => rows.filter(r => {
    if (typeFilter !== 'todos' && r.type !== typeFilter) return false
    if (clientFilter !== 'todos' && r.client_id !== clientFilter) return false
    if (responsibleFilter !== 'todos' && r.responsible !== responsibleFilter) return false
    if (categoryFilter !== 'todos' && r.category !== categoryFilter) return false
    if (paymentMethodFilter !== 'todos' && r.payment_method !== paymentMethodFilter) return false
    return true
  }), [rows, typeFilter, clientFilter, responsibleFilter, categoryFilter, paymentMethodFilter])

  const sortedFiltered = useMemo(() => {
    if (!sortColumn) return filtered
    const dir = sortDir === 'asc' ? 1 : -1
    const getClientName = (id: string | null) => clients.find(c => c.id === id)?.name ?? ''
    return [...filtered].sort((a, b) => {
      switch (sortColumn) {
        case 'date': return a.date.localeCompare(b.date) * dir
        case 'description': return a.description.localeCompare(b.description) * dir
        case 'client': return getClientName(a.client_id).localeCompare(getClientName(b.client_id)) * dir
        case 'category': return (a.category ?? '').localeCompare(b.category ?? '') * dir
        case 'payment': return (a.payment_method ?? '').localeCompare(b.payment_method ?? '') * dir
        case 'value': return (Number(a.value) - Number(b.value)) * dir
        case 'status': return rowStatus(a, paymentsMap).localeCompare(rowStatus(b, paymentsMap)) * dir
        default: return 0
      }
    })
  }, [filtered, sortColumn, sortDir, clients, paymentsMap])

  // ── Calculations ──
  const today = new Date().toISOString().slice(0, 10)
  const receitas = filtered.filter(r => r.type === 'receita')
  const despesas = filtered.filter(r => r.type === 'despesa')
  const totalReceitas = receitas.reduce((s, r) => s + Number(r.value), 0)
  // "Despesas"/"Recebido"/"Pago"/"Saldo" representam o caixa de fato — lançamentos
  // marcados como "não impacta caixa" (ex: pagos do bolso pessoal das sócias, repasses,
  // valores só de registro) precisam ficar de fora dessas contas, senão parece que o
  // escritório tem muito mais a pagar do que realmente vai sair do caixa dele.
  const receitasCaixa = receitas.filter(r => r.impacts_cash !== false)
  const despesasCaixa = despesas.filter(r => r.impacts_cash !== false)
  const despesasNaoCaixa = despesas.filter(r => r.impacts_cash === false)
  const totalDespesas = despesasCaixa.reduce((s, r) => s + Number(r.value), 0)
  const totalDespesasNaoCaixa = despesasNaoCaixa.reduce((s, r) => s + Number(r.value), 0)
  const receitasPagas = filteredNoPeriod.filter(r => r.type === 'receita' && r.impacts_cash !== false).reduce((s, r) => s + paidInPeriod(r, paymentsMap, inPeriodStr), 0)
  const receitasPendentes = receitasCaixa.reduce((s, r) => s + Math.max(Number(r.value) - paidAmount(r, paymentsMap), 0), 0)
  const despesasPagas = filteredNoPeriod.filter(r => r.type === 'despesa' && r.impacts_cash !== false).reduce((s, r) => s + paidInPeriod(r, paymentsMap, inPeriodStr), 0)
  const despesasPendentes = despesasCaixa.reduce((s, r) => s + Math.max(Number(r.value) - paidAmount(r, paymentsMap), 0), 0)
  // "Saldo" (do período filtrado, ex: só o mês selecionado) é diferente de
  // "Saldo total" (todo o histórico) — o escritório não zera/consome todo o
  // caixa a cada mês, então a projeção futura precisa partir do total
  // acumulado de sempre, não só do que entrou/saiu dentro do filtro atual.
  const saldo = receitasPagas - despesasPagas
  const saldoTotal = useMemo(() => {
    const recCaixa = rows.filter(r => r.type === 'receita' && r.impacts_cash !== false)
    const despCaixa = rows.filter(r => r.type === 'despesa' && r.impacts_cash !== false)
    const recPagas = recCaixa.reduce((s, r) => s + Math.min(paidAmount(r, paymentsMap), Number(r.value)), 0)
    const despPagas = despCaixa.reduce((s, r) => s + Math.min(paidAmount(r, paymentsMap), Number(r.value)), 0)
    return recPagas - despPagas
  }, [rows, paymentsMap])
  const inadimplencia = receitasCaixa
    .filter(r => rowStatus(r, paymentsMap) !== 'pago' && r.due_date && r.due_date < today)
    .reduce((s, r) => s + Math.max(Number(r.value) - paidAmount(r, paymentsMap), 0), 0)
  const proximosVencimentos = rows
    .filter(r => !r.paid && r.due_date && r.due_date >= today)
    .sort((a, b) => (a.due_date! > b.due_date! ? 1 : -1))
    .slice(0, 5)

  // ── Projection ──
  // "saldo" de cada mês é ACUMULADO (posição de caixa atual + o que já entrou/saiu
  // nos meses anteriores da projeção + o que ainda falta entrar/sair naquele mês),
  // porque o objetivo é dar uma ideia de como vai estar a saúde do caixa lá na
  // frente — não só o delta isolado daquele mês, que sozinho não diz muita coisa.
  const projection = useMemo(() => {
    const result: { month: string; aReceber: number; aPagar: number; saldo: number }[] = []
    let saldoAcumulado = saldoTotal
    if (projectionMonths === 0) {
      // "até final deste mês" — lançamentos pendentes do mês atual ainda não vencidos/pagos
      const today = new Date()
      const start = today.toISOString().slice(0, 10)
      const end = new Date(viewYear, viewMonth + 1, 0).toISOString().slice(0, 10)
      const monthRows = rows.filter(r => r.due_date && r.due_date >= start && r.due_date <= end && !r.paid && r.impacts_cash !== false)
      const rec = monthRows.filter(r => r.type === 'receita').reduce((s, r) => s + Number(r.value), 0)
      const desp = monthRows.filter(r => r.type === 'despesa').reduce((s, r) => s + Number(r.value), 0)
      saldoAcumulado += rec - desp
      result.push({ month: `${MONTHS[viewMonth]}/${viewYear % 100} (restante)`, aReceber: rec, aPagar: desp, saldo: saldoAcumulado })
    } else {
      for (let i = 1; i <= projectionMonths; i++) {
        const d = new Date(viewYear, viewMonth + i, 1)
        const start = d.toISOString().slice(0, 10)
        const end = new Date(d.getFullYear(), d.getMonth() + 1, 0).toISOString().slice(0, 10)
        const monthRows = rows.filter(r => r.due_date && r.due_date >= start && r.due_date <= end && !r.paid && r.impacts_cash !== false)
        const rec = monthRows.filter(r => r.type === 'receita').reduce((s, r) => s + Number(r.value), 0)
        const desp = monthRows.filter(r => r.type === 'despesa').reduce((s, r) => s + Number(r.value), 0)
        saldoAcumulado += rec - desp
        result.push({ month: `${MONTHS[d.getMonth()]}/${d.getFullYear() % 100}`, aReceber: rec, aPagar: desp, saldo: saldoAcumulado })
      }
    }
    return result
  }, [rows, projectionMonths, viewMonth, viewYear, saldoTotal])

  // ── Charts ──
  const monthlyEvolution = useMemo(() => {
    const months: { month: string; receitas: number; despesas: number }[] = []
    for (let i = 11; i >= 0; i--) {
      const d = new Date(viewYear, viewMonth - i, 1)
      const start = new Date(d.getFullYear(), d.getMonth(), 1).toISOString().slice(0, 10)
      const end = new Date(d.getFullYear(), d.getMonth() + 1, 0).toISOString().slice(0, 10)
      const mRows = rows.filter(r => r.date >= start && r.date <= end)
      months.push({
        month: MONTHS[d.getMonth()],
        receitas: mRows.filter(r => r.type === 'receita').reduce((s, r) => s + Number(r.value), 0),
        despesas: mRows.filter(r => r.type === 'despesa' && r.impacts_cash !== false).reduce((s, r) => s + Number(r.value), 0),
      })
    }
    return months
  }, [rows, viewMonth, viewYear])

  const categoryData = useMemo(() => {
    const map = new Map<string, number>()
    receitas.forEach(r => {
      const cat = r.category ?? 'Outros'
      map.set(cat, (map.get(cat) ?? 0) + Number(r.value))
    })
    return Array.from(map.entries()).map(([name, value]) => ({ name, value }))
  }, [receitas])

  const despesaCategoryData = useMemo(() => {
    const map = new Map<string, number>()
    despesasCaixa.forEach(r => {
      const cat = r.category ?? 'Outros'
      map.set(cat, (map.get(cat) ?? 0) + Number(r.value))
    })
    return Array.from(map.entries()).map(([name, value]) => ({ name, value }))
  }, [despesasCaixa])

  // ── Handlers ──
  const handleSave = async () => {
    if (saving) return
    const val = parseBRLValue(form.value)
    if (isNaN(val) || val <= 0) { toast.error('Valor inválido'); return }
    const numInstallments = parseInt(form.installments) || 1
    // Cartão parcelado (parcelamento no cartão): 1 lançamento único, valor líquido — a operadora
    // paga tudo de uma vez, minus a taxa. Diferente de "mensalidade no cartão" (recorrência mensal),
    // que gera uma cobrança por mês igual boleto, pois depende do cartão debitar com sucesso naquele mês.
    const isCardLumpSum = form.payment_method === 'Cartão de Crédito' && numInstallments > 1 && form.recurrence === 'Única'
    const feePercent = parseFloat((form.card_fee_percent || '').replace(',', '.')) || 0
    const autoPayDate = form.paid
      ? (form.payment_date || new Date().toISOString().slice(0, 10))
      : null
    // Recorrência (Mensal/Semanal/etc) ≠ Parcelamento: numa mensalidade o valor se REPETE
    // integral todo mês (ex: R$149 em jan, R$149 em fev...); numa parcela, o valor total é
    // DIVIDIDO entre as vezes (ex: R$5.196 em 12x = R$433/mês). Só divide quando é parcelamento
    // de verdade (Recorrência = Única). Também nunca divide ao editar uma linha já existente,
    // já que o valor no formulário já é o valor daquela linha específica.
    const isRecurringRepeat = form.recurrence !== 'Única' && numInstallments > 1
    const shouldSplitValue = !editingId && !isCardLumpSum && !isRecurringRepeat && numInstallments > 1
    // Natureza é automática: "real" se já foi pago ou se a data já passou/é hoje,
    // "previsto" se ainda não entrou/saiu do caixa (data futura e não pago).
    const todayStr = new Date().toISOString().slice(0, 10)
    const autoNature: 'real' | 'previsto' = (form.paid || form.date <= todayStr) ? 'real' : 'previsto'

    const basePayload = {
      type: form.type,
      description: form.description,
      value: shouldSplitValue ? val / numInstallments : val,
      date: form.date,
      due_date: form.due_date || null,
      category: form.category || null,
      origin: form.origin || null,
      paid: form.paid,
      payment_date: autoPayDate,
      client_id: form.client_id || null,
      process_id: form.process_id || null,
      impacts_cash: form.impacts_cash,
      nature: autoNature,
      responsible: form.responsible || null,
      responsible_ids: form.responsible_ids,
      notes: (notesTags + form.notes).trim() || null,
      portal_visible: form.portal_visible,
      payment_method: form.payment_method || null,
      recurrence: form.recurrence === 'Única' ? null : form.recurrence,
      payment_link: form.payment_link || null,
      installments: numInstallments > 1 ? numInstallments : null,
      current_installment: editingId ? editingCurrentInstallment : ((!isCardLumpSum && numInstallments > 1) ? 1 : null),
      card_fee_percent: isCardLumpSum && feePercent > 0 ? feePercent : null,
    }

    setSaving(true)
    try {
      if (editingId) {
        const { data: upd, error } = await supabase.from('finance').update(basePayload).eq('id', editingId).select('id')
        if (error) throw error
        if (!upd || upd.length === 0) throw new Error('sem permissão para editar este lançamento')
      } else if (isCardLumpSum) {
        // Cartão de crédito parcelado: a operadora repassa o valor integral menos a taxa,
        // de uma vez só — não faz sentido dividir em N lançamentos mensais como no boleto.
        const netValue = feePercent > 0 ? val * (1 - feePercent / 100) : val
        const { error } = await supabase.from('finance').insert({
          ...basePayload,
          value: netValue,
          description: `${form.description} (${numInstallments}x no cartão)`,
          tenant_id: profile?.tenant_id ?? null,
        })
        if (error) throw error
      } else if (numInstallments > 1) {
        // Boleto/outras formas parceladas: gera uma cobrança por mês, refletindo
        // que o cliente precisa pagar (e a gente precisa cobrar) todo mês.
        const inserts = []
        // Mesmo id em todas as linhas da série — permite excluir "só este /
        // este e os próximos / todos" com segurança depois.
        const seriesId = crypto.randomUUID()
        for (let i = 0; i < numInstallments; i++) {
          // Data e Vencimento de cada parcela SEMPRE vêm da mesma base (o campo único
          // "Primeiro vencimento" da série) — não existe mais um par de datas
          // independentes que pudesse divergir entre si feito antes.
          const seriesBase = form.due_date || form.date
          const installDate = addMonthsFixedDay(seriesBase, i)
          inserts.push({
            ...basePayload,
            description: `${form.description} (${i + 1}/${numInstallments})`,
            date: installDate,
            due_date: installDate,
            current_installment: i + 1,
            series_id: seriesId,
            // primeira parcela pode já ser real (se for hoje/passado); as futuras são sempre previstas
            nature: (i === 0 ? autoNature : (installDate <= todayStr ? 'real' : 'previsto')),
            tenant_id: profile?.tenant_id ?? null,
          })
        }
        const { error } = await supabase.from('finance').insert(inserts)
        if (error) throw error

        // Mensalidade com prazo definido: cria uma tarefa pra verificar a renovação
        // perto do último mês previsto, pra não deixar cair no esquecimento.
        if (form.category === 'Mensalidade' && numInstallments > 0) {
          const lastDueDate = addMonthsFixedDay(form.due_date || form.date, numInstallments - 1)
          const checkDate = addDaysToDate(lastDueDate, -7)
          const admins = await getAdminProfiles()
          await supabase.from('tasks').insert({
            title: `Verificar renovação de mensalidade — ${form.description}`,
            description: `A mensalidade "${form.description}" prevista até ${fmtDate(lastDueDate)} está terminando. Confirmar com o cliente se vai renovar.`,
            type: 'cliente',
            status: 'pendente',
            priority: 'media',
            due_date: checkDate,
            client_id: form.client_id || null,
            responsible_ids: admins.map(a => a.id),
            created_by: profile?.id ?? null, tenant_id: profile?.tenant_id ?? null,
          })
        }
      } else {
        const { error } = await supabase.from('finance').insert({ ...basePayload, tenant_id: profile?.tenant_id ?? null })
        if (error) throw error
      }
      toast.success(editingId ? 'Lançamento atualizado!' : 'Lançamento criado!')
      setDialogOpen(false)
      resetForm()
      loadData()
    } catch (err: any) {
      toast.error('Erro ao salvar: ' + (err?.message ?? String(err)))
    } finally {
      setSaving(false)
    }
  }

  const handleQuickPay = async (row: FinanceRow, e: React.MouseEvent) => {
    e.stopPropagation()
    const status = rowStatus(row, paymentsMap)
    if (status === 'parcial') {
      toast.error('Este lançamento tem pagamento parcial. Edite para gerenciar os pagamentos.')
      return
    }
    const today = new Date().toISOString().slice(0, 10)
    const nowPaid = status !== 'pago'
    const { data: upd, error } = await supabase.from('finance')
      .update({ paid: nowPaid, payment_date: nowPaid ? today : null })
      .eq('id', row.id)
      .select('id')
    if (!error && (!upd || upd.length === 0)) {
      toast.error('Não foi possível alterar — sem permissão para este lançamento.')
      return
    }
    if (nowPaid === false) {
      await supabase.from('finance_payments').delete().eq('finance_id', row.id)
    }
    if (error) {
      toast.error('Erro: ' + error.message)
    } else {
      toast.success(nowPaid ? 'Marcado como pago!' : 'Revertido para pendente')
      loadData()
    }
  }

  const handleAddPartialPayment = async () => {
    if (!editingId) return
    const val = parseFloat(newPayAmount.replace(',', '.'))
    if (isNaN(val) || val <= 0) { toast.error('Valor inválido'); return }
    const { error } = await supabase.from('finance_payments').insert({
      finance_id: editingId, amount: val, payment_date: newPayDate,
    })
    if (error) { toast.error('Erro: ' + error.message); return }

    const currentRow = rows.find(r => r.id === editingId)
    if (currentRow) {
      const existing = paymentsMap[editingId] ?? []
      const total = existing.reduce((s, p) => s + Number(p.amount), 0) + val
      const fullyPaid = total >= Number(currentRow.value)
      await supabase.from('finance')
        .update({ paid: fullyPaid, payment_date: fullyPaid ? newPayDate : null })
        .eq('id', editingId)
    }
    toast.success('Pagamento registrado!')
    setNewPayAmount('')
    setNewPayDate(new Date().toISOString().slice(0, 10))
    loadData()
  }

  const handleDeletePartialPayment = async (paymentId: string) => {
    if (!editingId) return
    const { error } = await supabase.from('finance_payments').delete().eq('id', paymentId)
    if (error) { toast.error('Erro: ' + error.message); return }

    const currentRow = rows.find(r => r.id === editingId)
    if (currentRow) {
      const remaining = (paymentsMap[editingId] ?? []).filter(p => p.id !== paymentId)
      const total = remaining.reduce((s, p) => s + Number(p.amount), 0)
      const fullyPaid = total >= Number(currentRow.value)
      await supabase.from('finance')
        .update({ paid: fullyPaid, payment_date: fullyPaid ? (remaining[remaining.length - 1]?.payment_date ?? null) : null })
        .eq('id', editingId)
    }
    loadData()
  }

  const handleEdit = (row: FinanceRow) => {
    setNotesTags(internalTagsOf(row.notes))
    setForm({
      type: row.type,
      description: row.description,
      value: new Intl.NumberFormat('pt-BR', { minimumFractionDigits: 2 }).format(Number(row.value)),
      date: row.date,
      due_date: row.due_date ?? '',
      category: row.category ?? '',
      origin: row.origin ?? '',
      paid: row.paid,
      payment_date: row.payment_date ?? '',
      client_id: row.client_id ?? '',
      process_id: row.process_id ?? '',
      impacts_cash: row.impacts_cash,
      nature: (row.nature ?? 'real') as 'real' | 'previsto',
      responsible: row.responsible ?? '',
      responsible_ids: row.responsible_ids ?? [],
      notes: hideInternalTags(row.notes),
      portal_visible: row.portal_visible,
      payment_method: row.payment_method ?? '',
      installments: String(row.installments ?? 1),
      recurrence: row.recurrence ?? 'Única',
      payment_link: row.payment_link ?? '',
      card_fee_percent: row.card_fee_percent != null ? String(row.card_fee_percent) : '',
    })
    setEditingId(row.id)
    setEditingCurrentInstallment(row.current_installment)
    setDialogOpen(true)
  }

  const [deleteTarget, setDeleteTarget] = useState<FinanceRow | null>(null)

  // Exclui e CONFIRMA que apagou (RLS pode negar sem dar erro) — e registra no
  // histórico do cliente quem excluiu o quê, pra nada sumir sem rastro.
  async function deleteRows(query: (q: ReturnType<typeof supabase.from>) => any, expected: FinanceRow[]) {
    const { data, error } = await query(supabase.from('finance')).select('id')
    if (error) { toast.error('Erro ao excluir: ' + error.message); return 0 }
    const deletedIds = new Set(((data ?? []) as { id: string }[]).map(d => d.id))
    if (deletedIds.size === 0) { toast.error('Não foi possível excluir — sem permissão para este lançamento.'); return 0 }
    const who = profile?.nickname || profile?.display_name || 'Alguém'
    for (const r of expected.filter(r => deletedIds.has(r.id) && r.client_id)) {
      const parcela = r.installments && r.installments > 1 && r.current_installment ? ` (parcela ${r.current_installment}/${r.installments})` : ''
      logActivity('client', r.client_id as string, `${who} excluiu o lançamento financeiro "${r.description}"${parcela} — ${fmtBRL(Number(r.value))}${r.due_date ? `, venc. ${fmtDate(r.due_date)}` : ''}.`)
    }
    return deletedIds.size
  }

  const handleDelete = async (id: string) => {
    const row = rows.find(r => r.id === id)
    if (row?.series_id) { setDeleteTarget(row); return }
    if (!confirm('Excluir este lançamento?')) return
    if (row) await deleteRows(q => q.delete().eq('id', id), [row])
    loadData()
  }

  async function deleteSeriesChoice(scope: 'one' | 'future' | 'all') {
    if (!deleteTarget) return
    const sameSeries = rows.filter(r => r.series_id && r.series_id === deleteTarget.series_id)
    let n = 0
    if (scope === 'one') {
      n = await deleteRows(q => q.delete().eq('id', deleteTarget.id), [deleteTarget])
    } else if (scope === 'future') {
      n = await deleteRows(q => q.delete().eq('series_id', deleteTarget.series_id).gte('current_installment', deleteTarget.current_installment ?? 0),
        sameSeries.filter(r => (r.current_installment ?? 0) >= (deleteTarget.current_installment ?? 0)))
    } else {
      n = await deleteRows(q => q.delete().eq('series_id', deleteTarget.series_id), sameSeries)
    }
    setDeleteTarget(null)
    if (n > 0) toast.success('Excluído!')
    loadData()
  }

  const toggleSelected = (id: string) => {
    setSelectedIds(prev => {
      const next = new Set(prev)
      if (next.has(id)) next.delete(id)
      else next.add(id)
      return next
    })
  }

  const toggleSelectAll = (ids: string[]) => {
    setSelectedIds(prev => {
      const allSelected = ids.length > 0 && ids.every(id => prev.has(id))
      return allSelected ? new Set() : new Set(ids)
    })
  }

  const handleBulkMarkPaid = async () => {
    const ids = Array.from(selectedIds)
    if (ids.length === 0) return
    const today = new Date().toISOString().slice(0, 10)
    const { data: upd, error } = await supabase.from('finance').update({ paid: true, payment_date: today }).in('id', ids).select('id')
    if (error) { toast.error('Erro: ' + error.message); return }
    if (!upd || upd.length === 0) { toast.error('Não foi possível marcar como pago — sem permissão para estes lançamentos.'); return }
    toast.success(`${upd.length} lançamento(s) marcado(s) como pago!`)
    setSelectedIds(new Set())
    loadData()
  }

  const handleBulkDelete = async () => {
    const ids = Array.from(selectedIds)
    if (ids.length === 0) return
    if (!confirm(`Excluir ${ids.length} lançamento(s) selecionado(s)? Essa ação não pode ser desfeita.`)) return
    const n = await deleteRows(q => q.delete().in('id', ids), rows.filter(r => ids.includes(r.id)))
    if (n === 0) return
    toast.success(`${n} lançamento(s) excluído(s)!`)
    setSelectedIds(new Set())
    loadData()
  }

  const getClientName = (id: string | null) => clients.find(c => c.id === id)?.name ?? '—'

  // ── Card click → detail drawer ──
  const getCardRows = () => {
    switch (activeCard) {
      case 'receitas': return receitas
      case 'receitas-pagas': return filteredNoPeriod.filter(r => r.type === 'receita' && r.impacts_cash !== false && paidInPeriod(r, paymentsMap, inPeriodStr) > 0)
      case 'receitas-pendentes': return receitasCaixa.filter(r => !r.paid)
      case 'despesas': return despesasCaixa
      case 'despesas-nao-caixa': return despesasNaoCaixa
      case 'despesas-pendentes': return despesasCaixa.filter(r => !r.paid)
      case 'inadimplencia': return receitas.filter(r => !r.paid && r.due_date && r.due_date < today)
      default: return []
    }
  }

  const cardLabels: Record<string, string> = {
    receitas: 'Receitas',
    'receitas-pagas': 'Receitas Pagas',
    'receitas-pendentes': 'Receitas Pendentes',
    despesas: 'Despesas (impacta caixa)',
    'despesas-nao-caixa': 'Não impacta caixa',
    'despesas-pendentes': 'Despesas Pendentes',
    inadimplencia: 'Inadimplência',
  }

  return (
    <div className="space-y-6">
      {/* Detail drawer */}
      {(activeCard === 'saldo-periodo' || activeCard === 'saldo-total') && (
        <SaldoDrawer
          totalRows={rows}
          periodRows={filteredNoPeriod}
          periodPaidOf={r => paidInPeriod(r, paymentsMap, inPeriodStr)}
          defaultTab={activeCard === 'saldo-total' ? 'total' : 'periodo'}
          onClose={() => setActiveCard(null)}
          clients={clients}
          onEdit={setViewRow}
          paymentsMap={paymentsMap}
        />
      )}
      {activeCard && activeCard !== 'saldo-periodo' && activeCard !== 'saldo-total' && (
        <DetailDrawer
          title={cardLabels[activeCard] ?? activeCard}
          rows={getCardRows()}
          onClose={() => setActiveCard(null)}
          clients={clients}
          onEdit={setViewRow}
          paymentsMap={paymentsMap}
          amountOf={activeCard === 'receitas-pagas' ? (r => paidInPeriod(r, paymentsMap, inPeriodStr)) : undefined}
        />
      )}

      {/* Import extrato */}
      <ImportExtrato open={importOpen} onOpenChange={setImportOpen} onComplete={loadData} />

      {/* ── View Dialog ── */}
      <FinanceViewDialog
        row={viewRow}
        open={!!viewRow}
        onClose={() => setViewRow(null)}
        onEdit={() => { const r = viewRow; setViewRow(null); if (r) handleEdit(r) }}
        onDelete={() => { if (viewRow) { handleDelete(viewRow.id); setViewRow(null) } }}
        clients={clients}
        processes={processes}
        paymentsMap={paymentsMap}
      />

      {/* ── Excluir parcela/mensalidade recorrente ── */}
      <Dialog open={!!deleteTarget} onOpenChange={o => !o && setDeleteTarget(null)}>
        <DialogContent className="max-w-[440px] w-[96vw] p-6">
          <DialogHeader>
            <DialogTitle>Excluir "{deleteTarget?.description}"</DialogTitle>
          </DialogHeader>
          <p className="text-sm text-muted-foreground pt-1">
            Esse lançamento faz parte de uma série de {deleteTarget?.installments ?? '?'} parcelas/meses. O que você quer excluir?
          </p>
          <div className="space-y-2 pt-2">
            <Button variant="outline" className="w-full justify-start" onClick={() => deleteSeriesChoice('one')}>
              Só esta parcela ({deleteTarget?.current_installment}/{deleteTarget?.installments})
            </Button>
            <Button variant="outline" className="w-full justify-start" onClick={() => deleteSeriesChoice('future')}>
              Esta e as próximas
            </Button>
            <Button variant="destructive" className="w-full justify-start" onClick={() => deleteSeriesChoice('all')}>
              Todas as parcelas da série
            </Button>
          </div>
          <DialogFooter className="pt-2">
            <DialogClose render={<Button variant="ghost" />}>Cancelar</DialogClose>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* ── Cobrança Asaas ── */}
      <Dialog open={asaasOpen} onOpenChange={o => { setAsaasOpen(o); if (!o) resetAf() }}>
        <DialogContent className="max-w-[560px] w-[96vw] max-h-[90vh] overflow-y-auto p-6">
          <DialogHeader><DialogTitle>Gerar cobrança no Asaas</DialogTitle></DialogHeader>
          <div className="space-y-4 pt-2">
            <div className="space-y-1.5">
              <Label>Cliente</Label>
              <Select value={af.client_id} onValueChange={v => setAf(f => ({ ...f, client_id: v }))}>
                <SelectTrigger className="h-10">
                  <SelectValue placeholder="Selecione">
                    {clients.find(c => c.id === af.client_id)?.name}
                  </SelectValue>
                </SelectTrigger>
                <SelectContent>
                  {clients.map(c => <SelectItem key={c.id} value={c.id}>{c.name}</SelectItem>)}
                </SelectContent>
              </Select>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <Label>Categoria</Label>
                <Select value={af.category} onValueChange={v => setAf(f => ({ ...f, category: v }))}>
                  <SelectTrigger className="h-10"><SelectValue>{af.category}</SelectValue></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="Honorários iniciais">Honorários iniciais</SelectItem>
                    <SelectItem value="Mensalidade">Mensalidade</SelectItem>
                    <SelectItem value="Honorários de êxito">Honorários de êxito</SelectItem>
                    <SelectItem value="Outro">Outro</SelectItem>
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-1.5">
                <Label>Tipo de cobrança</Label>
                <Select value={af.charge_mode} onValueChange={v => setAf(f => ({ ...f, charge_mode: v as any }))}>
                  <SelectTrigger className="h-10">
                    <SelectValue>
                      {af.charge_mode === 'unico' ? 'Valor único' : af.charge_mode === 'parcelado' ? 'Parcelado' : 'Recorrente (assinatura)'}
                    </SelectValue>
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="unico">Valor único</SelectItem>
                    <SelectItem value="parcelado">Parcelado</SelectItem>
                    <SelectItem value="recorrente">Recorrente (assinatura)</SelectItem>
                  </SelectContent>
                </Select>
              </div>
            </div>

            <div className="space-y-1.5">
              <Label>Descrição</Label>
              <Input value={af.description} onChange={e => setAf(f => ({ ...f, description: e.target.value }))}
                placeholder="Ex: Honorários — Ação de Indenização" className="h-10" />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <Label>{af.charge_mode === 'recorrente' ? 'Valor de cada cobrança (R$)' : 'Valor total (R$)'}</Label>
                <Input value={af.value} onChange={e => setAf(f => ({ ...f, value: maskBRL(e.target.value) }))}
                  placeholder="0,00" className="h-10" inputMode="numeric" />
              </div>
              <div className="space-y-1.5">
                <Label>{af.charge_mode === 'recorrente' ? 'Primeira cobrança' : 'Vencimento (1ª parcela)'}</Label>
                <Input type="date" value={af.due_date} onChange={e => setAf(f => ({ ...f, due_date: e.target.value }))} className="h-10" />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <Label>Forma de pagamento</Label>
                <Select value={af.billing_type} onValueChange={v => setAf(f => ({ ...f, billing_type: v as any }))}>
                  <SelectTrigger className="h-10">
                    <SelectValue>
                      {af.billing_type === 'UNDEFINED' ? 'Cliente escolhe' : af.billing_type === 'BOLETO' ? 'Boleto' : af.billing_type === 'PIX' ? 'Pix' : 'Cartão'}
                    </SelectValue>
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="UNDEFINED">Cliente escolhe</SelectItem>
                    <SelectItem value="BOLETO">Boleto</SelectItem>
                    <SelectItem value="PIX">Pix</SelectItem>
                    <SelectItem value="CREDIT_CARD">Cartão de crédito</SelectItem>
                  </SelectContent>
                </Select>
                {af.charge_mode === 'recorrente' && af.billing_type !== 'CREDIT_CARD' && (
                  <p className="text-[10px] text-amber-600">Assinatura recorrente cobrada automaticamente funciona melhor com cartão de crédito.</p>
                )}
                {(af.billing_type === 'PIX' || af.billing_type === 'UNDEFINED') && (
                  <p className="text-[10px] text-muted-foreground">Se o Pix não estiver liberado na sua conta Asaas ainda, essa opção pode não funcionar até a aprovação.</p>
                )}
              </div>

              {af.charge_mode === 'parcelado' && (
                <div className="space-y-1.5">
                  <Label>Número de parcelas</Label>
                  <Input type="number" min="2" max="36" value={af.installment_count}
                    onChange={e => setAf(f => ({ ...f, installment_count: e.target.value }))} className="h-10" />
                </div>
              )}

              {af.charge_mode === 'recorrente' && (
                <div className="space-y-1.5">
                  <Label>Repete a cada</Label>
                  <Select value={af.cycle} onValueChange={v => setAf(f => ({ ...f, cycle: v as any }))}>
                    <SelectTrigger className="h-10">
                      <SelectValue>{af.cycle === 'MONTHLY' ? 'Mês' : af.cycle === 'WEEKLY' ? 'Semana' : 'Ano'}</SelectValue>
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="WEEKLY">Semana</SelectItem>
                      <SelectItem value="MONTHLY">Mês</SelectItem>
                      <SelectItem value="YEARLY">Ano</SelectItem>
                    </SelectContent>
                  </Select>
                </div>
              )}
            </div>

            <div>
              <button type="button" onClick={() => setShowJurosMulta(s => !s)}
                className="text-xs text-primary hover:underline">
                {showJurosMulta ? '− Ocultar' : '+ Configurar'} juros, multa e desconto (opcional)
              </button>
              {showJurosMulta && (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 mt-3 p-3 rounded-xl bg-muted/30">
                  <div className="space-y-1.5">
                    <Label className="text-xs">Juros ao mês (%)</Label>
                    <Input value={af.interest_percent} onChange={e => setAf(f => ({ ...f, interest_percent: e.target.value }))}
                      placeholder="0,00" className="h-9 text-xs" />
                  </div>
                  <div className="space-y-1.5">
                    <Label className="text-xs">Multa por atraso (%)</Label>
                    <Input value={af.fine_percent} onChange={e => setAf(f => ({ ...f, fine_percent: e.target.value }))}
                      placeholder="0,00" className="h-9 text-xs" />
                  </div>
                  <div className="space-y-1.5">
                    <Label className="text-xs">Desconto antecipado (%)</Label>
                    <Input value={af.discount_percent} onChange={e => setAf(f => ({ ...f, discount_percent: e.target.value }))}
                      placeholder="0,00" className="h-9 text-xs" />
                  </div>
                  <div className="space-y-1.5">
                    <Label className="text-xs">Até quantos dias antes do vencimento</Label>
                    <Input type="number" min="0" value={af.discount_days_before}
                      onChange={e => setAf(f => ({ ...f, discount_days_before: e.target.value }))} className="h-9 text-xs" />
                  </div>
                </div>
              )}
            </div>

            <p className="text-[11px] text-muted-foreground">
              {af.charge_mode === 'recorrente'
                ? 'Cria uma assinatura no Asaas que gera cobranças automaticamente a cada ciclo. As próximas cobranças entram no Financeiro sozinhas quando você clicar em "Sincronizar Asaas".'
                : 'Gera a(s) cobrança(s) direto no Asaas e já lança no Financeiro, vinculada ao cliente. O link de pagamento fica disponível na lista.'}
            </p>
          </div>
          <DialogFooter className="pt-4">
            <DialogClose render={<Button variant="outline" />}>Cancelar</DialogClose>
            <Button onClick={handleCreateAsaasCharge} disabled={asaasCreating || !af.client_id || !af.description || !af.value || !af.due_date}>
              {asaasCreating ? 'Gerando...' : af.charge_mode === 'recorrente' ? 'Criar assinatura' : 'Gerar cobrança'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* ── Header ── */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold">Financeiro</h1>
          <p className="text-sm text-muted-foreground">{filtered.length} lançamentos no período</p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Button variant="outline" size="sm" onClick={() => setImportOpen(true)}>
            <Upload className="h-3 w-3 mr-1" />Importar Extrato
          </Button>
          {isAsaasEnabled() && (
            <>
              <Button variant="outline" size="sm" onClick={handleSyncAsaas} disabled={asaasSyncing}>
                <RefreshCw className={`h-3 w-3 mr-1 ${asaasSyncing ? 'animate-spin' : ''}`} />
                {asaasSyncing ? 'Sincronizando...' : 'Sincronizar Asaas'}
              </Button>
              <Button variant="outline" size="sm" onClick={() => { resetAf(); setAsaasOpen(true) }}>
                <Plus className="h-3 w-3 mr-1" />Cobrança Asaas
              </Button>
            </>
          )}
          <ExportMenu
            onExcelExport={() => {
              const clientMap = Object.fromEntries(clients.map(c => [c.id, c.name]))
              const exRows = sortedFiltered.map(r => ({
                'Tipo': r.type === 'receita' ? 'Receita' : 'Despesa',
                'Descrição': r.description,
                'Categoria': r.category ?? '',
                'Valor (R$)': r.value,
                'Data': fmtDateBR(r.date),
                'Vencimento': fmtDateBR(r.due_date),
                'Pago': r.paid ? 'Sim' : 'Não',
                'Data Pagamento': fmtDateBR(r.payment_date),
                'Cliente': r.client_id ? (clientMap[r.client_id] ?? '') : '',
                'Forma de Pagamento': r.payment_method ?? '',
                'Natureza': r.nature ?? '',
                'Responsável': r.responsible ?? '',
                'Recorrência': r.recurrence ?? '',
                'Parcela': r.current_installment && r.installments ? `${r.current_installment}/${r.installments}` : '',
                'Impacta Caixa': r.impacts_cash ? 'Sim' : 'Não',
                'Portal Visível': r.portal_visible ? 'Sim' : 'Não',
                'Observações': hideInternalTags(r.notes),
              }))
              exportExcel(exRows, `financeiro_${new Date().toISOString().slice(0,10)}`)
            }}
            onPdfExport={() => {
              const clientMap = Object.fromEntries(clients.map(c => [c.id, c.name]))
              exportPDF(
                'Financeiro',
                `${sortedFiltered.length} lançamentos`,
                [
                  { header: 'Tipo', key: 'Tipo', width: 18 },
                  { header: 'Descrição', key: 'Descrição', width: 48 },
                  { header: 'Categoria', key: 'Categoria', width: 26 },
                  { header: 'Valor', key: 'Valor', width: 25 },
                  { header: 'Vencimento', key: 'Vencimento', width: 22 },
                  { header: 'Pago', key: 'Pago', width: 12 },
                  { header: 'Impacta Caixa', key: 'Impacta Caixa', width: 16 },
                  { header: 'Cliente', key: 'Cliente', width: 30 },
                ],
                sortedFiltered.map(r => ({
                  'Tipo': r.type === 'receita' ? 'Receita' : 'Despesa',
                  'Descrição': r.description,
                  'Categoria': r.category ?? '—',
                  'Valor': fmtBRLStr(r.value),
                  'Vencimento': fmtDateBR(r.due_date),
                  'Pago': r.paid ? '✓' : '—',
                  'Impacta Caixa': r.impacts_cash ? 'Sim' : 'Não',
                  'Cliente': r.client_id ? (clientMap[r.client_id] ?? '—') : '—',
                })),
                `financeiro_${new Date().toISOString().slice(0,10)}`
              )
            }}
          />
          <Button size="sm" onClick={() => { resetForm(); setDialogOpen(true) }}>
            <Plus className="h-3 w-3 mr-1" />Novo Lançamento
          </Button>
          <Dialog open={dialogOpen} onOpenChange={open => { setDialogOpen(open); if (!open) resetForm() }}>
            <DialogContent className="max-w-[900px] w-[96vw] max-h-[92vh] overflow-y-auto p-8">
              <DialogHeader>
                <DialogTitle className="text-lg">{editingId ? 'Editar' : 'Novo'} Lançamento</DialogTitle>
              </DialogHeader>
              <div className="space-y-6 pt-4">
                {/* Type */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <Button
                    variant={form.type === 'receita' ? 'default' : 'outline'}
                    size="lg"
                    onClick={() => setForm(f => ({ ...f, type: 'receita', category: '' }))}
                    className={form.type === 'receita' ? 'bg-green-600 hover:bg-green-700' : ''}
                  ><ArrowUpCircle className="h-5 w-5 mr-2" />Receita</Button>
                  <Button
                    variant={form.type === 'despesa' ? 'default' : 'outline'}
                    size="lg"
                    onClick={() => setForm(f => ({ ...f, type: 'despesa', category: '' }))}
                    className={form.type === 'despesa' ? 'bg-red-600 hover:bg-red-700' : ''}
                  ><ArrowDownCircle className="h-5 w-5 mr-2" />Despesa</Button>
                </div>

                <div className="space-y-2">
                  <Label>Descrição</Label>
                  <Input value={form.description} onChange={e => setForm(f => ({ ...f, description: e.target.value }))} className="h-10" />
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div className="space-y-2">
                    <Label>Valor (R$)</Label>
                    <Input value={form.value} onChange={e => setForm(f => ({ ...f, value: maskBRL(e.target.value) }))} placeholder="0,00" className="h-10" inputMode="numeric" />
                  </div>
                  <div className="space-y-2">
                    <Label>Categoria</Label>
                    <Select value={form.category} onValueChange={v => setForm(f => ({
                      ...f,
                      category: v,
                      // Mensalidade (receita) é sempre recorrente — assume mensal e projeta os
                      // próximos 12 meses como previsto, pra não depender de lembrar de configurar.
                      recurrence: v === 'Mensalidade' ? 'Mensal' : f.recurrence,
                      installments: v === 'Mensalidade' && f.installments === '1' ? '12' : f.installments,
                    }))}>
                      <SelectTrigger className="h-10"><SelectValue placeholder="Selecione" /></SelectTrigger>
                      <SelectContent>
                        {(form.type === 'receita' ? CATEGORIES_RECEITA : CATEGORIES_DESPESA).map(c => (
                          <SelectItem key={c} value={c}>{c}</SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>
                </div>

                {form.recurrence === 'Mensal' && (
                  <div className="p-3 rounded-xl bg-muted/30 space-y-2">
                    <Label className="text-xs">Como {form.type === 'receita' ? 'a mensalidade é cobrada' : 'essa despesa é paga'}?</Label>
                    <Select value={form.payment_method} onValueChange={v => setForm(f => ({ ...f, payment_method: v }))}>
                      <SelectTrigger className="h-10"><SelectValue placeholder="Selecione" /></SelectTrigger>
                      <SelectContent>
                        <SelectItem value="Boleto">Boleto — {form.type === 'receita' ? 'a pessoa precisa pagar' : 'você precisa pagar'} todo mês</SelectItem>
                        <SelectItem value="PIX/Transferência">PIX/Transferência — {form.type === 'receita' ? 'a pessoa precisa mandar' : 'você precisa mandar'} todo mês</SelectItem>
                        <SelectItem value="Cartão de Crédito">Cartão de Crédito recorrente (assinatura) — debita automático todo mês</SelectItem>
                      </SelectContent>
                    </Select>
                    <p className="text-[11px] text-muted-foreground">
                      Isso vai lançar {form.installments || 12} meses como previsto, um por mês, no mesmo dia do vencimento (o valor se repete inteiro em cada mês, não é dividido) — cada mês precisa ser confirmado como pago conforme for entrando.
                    </p>
                  </div>
                )}

                {!editingId && (parseInt(form.installments) || 1) > 1 ? (
                  // Parcelamento/mensalidade: um único campo de data governa toda a série —
                  // impossível a Data e o Vencimento de cada parcela divergirem entre si,
                  // já que não existem mais dois campos independentes pra esse caso.
                  <div className="space-y-2">
                    <Label>Primeiro vencimento</Label>
                    <Input
                      type="date" value={form.due_date || form.date}
                      onChange={e => setForm(f => ({ ...f, due_date: e.target.value, date: e.target.value }))}
                      className="h-10"
                    />
                    <p className="text-[11px] text-muted-foreground">
                      As demais parcelas caem automaticamente nesse mesmo dia, um mês depois da outra.
                    </p>
                  </div>
                ) : (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <div className="space-y-2">
                      <Label>Data</Label>
                      <Input type="date" value={form.date} onChange={e => setForm(f => ({ ...f, date: e.target.value }))} className="h-10" />
                    </div>
                    <div className="space-y-2">
                      <Label>Vencimento</Label>
                      <Input type="date" value={form.due_date} onChange={e => setForm(f => ({ ...f, due_date: e.target.value }))} className="h-10" />
                    </div>
                  </div>
                )}

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div className="space-y-2">
                    <Label>Forma de pagamento</Label>
                    <Select value={form.payment_method} onValueChange={v => setForm(f => ({ ...f, payment_method: v }))}>
                      <SelectTrigger className="h-10"><SelectValue placeholder="Selecione" /></SelectTrigger>
                      <SelectContent>
                        {PAYMENT_METHODS.map(m => (
                          <SelectItem key={m} value={m}>{m}</SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>
                  <div className="space-y-2">
                    <Label>Cliente</Label>
                    <ClientCombobox clients={clients} value={form.client_id} onChange={id => setForm(f => ({ ...f, client_id: id, process_id: '' }))} />
                  </div>
                </div>

                <div className="space-y-2">
                  <Label>Processo (opcional)</Label>
                  <Select value={form.process_id} onValueChange={v => setForm(f => ({ ...f, process_id: v ?? '' }))}>
                    <SelectTrigger className="h-10">
                      <SelectValue placeholder="Nenhum">
                        {form.process_id
                          ? (() => { const p = processes.find(pr => pr.id === form.process_id); return p ? processLabel(p) : 'Nenhum' })()
                          : 'Nenhum'}
                      </SelectValue>
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="">Nenhum</SelectItem>
                      {processes
                        .filter(p => !form.client_id || p.client_id === form.client_id)
                        .map(p => <SelectItem key={p.id} value={p.id}>{processLabel(p)}</SelectItem>)}
                    </SelectContent>
                  </Select>
                  <p className="text-[11px] text-muted-foreground">Escolha o cliente primeiro para ver só os processos dele. O lançamento passa a aparecer também na ficha do processo.</p>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div className="space-y-2">
                    <Label>Recorrência</Label>
                    <Select value={form.recurrence} onValueChange={v => setForm(f => ({
                      ...f,
                      recurrence: v,
                      // Vale pra receita e despesa: virou recorrente mensal, projeta 12
                      // meses como previsto (usuária pode ajustar o número depois).
                      installments: v === 'Mensal' && f.installments === '1' ? '12' : f.installments,
                    }))}>
                      <SelectTrigger className="h-10"><SelectValue /></SelectTrigger>
                      <SelectContent>
                        {RECURRENCE_OPTIONS.map(r => (
                          <SelectItem key={r} value={r}>{r}</SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>
                  <div className="space-y-2">
                    <Label>{form.category === 'Mensalidade' ? 'Meses a prever' : form.payment_method === 'Cartão de Crédito' ? 'Parcelas no cartão' : 'Parcelas'}</Label>
                    <Input type="number" min="1" max="48" value={form.installments} onChange={e => setForm(f => ({ ...f, installments: e.target.value }))} className="h-10" />
                  </div>
                </div>

                {(() => {
                  const numInst = parseInt(form.installments) || 1
                  const isCard = form.payment_method === 'Cartão de Crédito'
                  const isCardLumpSumPreview = isCard && numInst > 1 && form.recurrence === 'Única'
                  const isMonthlySplitPreview = numInst > 1 && !isCardLumpSumPreview
                  const gross = parseBRLValue(form.value)

                  // Editando uma parcela que já existe: nada é dividido (o valor é só o desta parcela),
                  // então em vez da prévia de "parcelamento novo" mostra o número da parcela, que dá pra corrigir.
                  if (editingId && editingCurrentInstallment != null && numInst > 1) {
                    return (
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 items-end">
                        <div className="space-y-2">
                          <Label>Esta é a parcela nº</Label>
                          <Input type="number" min="1" max={numInst} value={editingCurrentInstallment}
                            onChange={e => {
                              const n = Math.min(numInst, Math.max(1, parseInt(e.target.value) || 1))
                              setEditingCurrentInstallment(n)
                              // o texto "(parcela 3/8)" da descrição acompanha o número
                              setForm(f => ({ ...f, description: f.description.replace(/\((parcela )?\d+\/\d+\)\s*$/, (_m, p) => `(${p ?? ''}${n}/${numInst})`) }))
                            }}
                            className="h-10" />
                        </div>
                        <p className="text-xs text-muted-foreground sm:pb-2">O valor acima é só o desta parcela (não é dividido). A lista vai mostrar {editingCurrentInstallment}/{numInst}.</p>
                      </div>
                    )
                  }
                  if (isCardLumpSumPreview) {
                    return (
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 p-3 rounded-xl bg-muted/30">
                        <div className="space-y-2">
                          <Label>Taxa da maquininha (%)</Label>
                          <Input value={form.card_fee_percent} onChange={e => setForm(f => ({ ...f, card_fee_percent: e.target.value }))} placeholder="Ex: 4,5" className="h-10" />
                        </div>
                        <div className="flex flex-col justify-center text-xs text-muted-foreground">
                          {form.value && (() => {
                            const fee = parseFloat((form.card_fee_percent || '0').replace(',', '.')) || 0
                            const net = gross * (1 - fee / 100)
                            return (
                              <>
                                <p>Valor bruto: {fmtBRL(gross)}</p>
                                <p>Taxa ({fee || 0}%): -{fmtBRL(gross - net)}</p>
                                <p className="font-semibold text-foreground">Você recebe: {fmtBRL(net)} de uma vez (1 lançamento)</p>
                              </>
                            )
                          })()}
                        </div>
                      </div>
                    )
                  }
                  if (isMonthlySplitPreview) {
                    const isRecurring = form.recurrence !== 'Única'
                    const perMonthValue = isRecurring ? gross : gross / numInst
                    return (
                      <p className="text-xs text-muted-foreground -mt-2">
                        {isRecurring
                          ? `Mensalidade: lança ${fmtBRL(perMonthValue)} todo mês, por ${numInst} meses (não divide o valor)${isCard ? ' — cada mês depende do cartão debitar com sucesso' : ' — depende da pessoa pagar cada mês'}.`
                          : `Parcelamento: divide o total em ${numInst} cobranças de ${fmtBRL(perMonthValue)} cada, uma por mês.`}
                      </p>
                    )
                  }
                  return null
                })()}

                <div className="space-y-2">
                  <Label>Responsável</Label>
                  <Input value={form.responsible} onChange={e => setForm(f => ({ ...f, responsible: e.target.value }))} placeholder="@nome" className="h-10" />
                </div>

                <div className="space-y-2">
                  <Label>Compartilhar com (pode selecionar mais de uma)</Label>
                  <ResponsibleSelect value={form.responsible_ids} onChange={ids => setForm(f => ({ ...f, responsible_ids: ids }))} />
                  <p className="text-[11px] text-muted-foreground">
                    Marcar alguém aqui faz esse lançamento aparecer também no financeiro dela, com o valor total (não divide) — útil pra despesas compartilhadas com a parceria.
                  </p>
                </div>

                <div className="space-y-2">
                  <Label>Observações</Label>
                  <Textarea value={form.notes} onChange={e => setForm(f => ({ ...f, notes: e.target.value }))} rows={3} />
                </div>

                <div className="flex flex-wrap items-center gap-x-6 gap-y-3 pt-3 border-t">
                  <div className="flex items-center gap-2">
                    <Switch checked={form.paid} onCheckedChange={v => setForm(f => ({
                      ...f,
                      paid: v,
                      payment_date: v ? (f.payment_date || new Date().toISOString().slice(0, 10)) : f.payment_date,
                    }))} />
                    <Label>Pago</Label>
                  </div>
                  <div className="flex items-center gap-2">
                    <Switch checked={form.impacts_cash} onCheckedChange={v => setForm(f => ({ ...f, impacts_cash: v }))} />
                    <Label>Impacta caixa</Label>
                  </div>
                  <div className="flex items-center gap-2">
                    <Switch checked={form.portal_visible} onCheckedChange={v => setForm(f => ({ ...f, portal_visible: v }))} />
                    <Label>Visível no portal</Label>
                  </div>
                </div>

                {editingId && (
                  <div className="pt-4 border-t space-y-3">
                    <Label className="text-sm font-semibold">Pagamentos parciais</Label>
                    {(paymentsMap[editingId] ?? []).length > 0 && (
                      <div className="space-y-1.5">
                        {(paymentsMap[editingId] ?? []).map(p => (
                          <div key={p.id} className="flex items-center justify-between text-sm bg-muted/40 rounded-lg px-3 py-2">
                            <span>{fmtDate(p.payment_date)}</span>
                            <span className="font-medium text-green-600">{fmtBRL(Number(p.amount))}</span>
                            <Button variant="ghost" size="icon" className="h-6 w-6" onClick={() => handleDeletePartialPayment(p.id)}>
                              <Trash2 className="h-3 w-3 text-destructive" />
                            </Button>
                          </div>
                        ))}
                        <p className="text-xs text-muted-foreground pt-1">
                          Recebido: {fmtBRL(paidAmount(rows.find(r => r.id === editingId)!, paymentsMap))} de {fmtBRL(parseBRLValue(form.value))}
                          {' · '}Falta: {fmtBRL(Math.max((parseBRLValue(form.value)) - paidAmount(rows.find(r => r.id === editingId)!, paymentsMap), 0))}
                        </p>
                      </div>
                    )}
                    <div className="flex flex-col sm:flex-row sm:items-end gap-2">
                      <div className="space-y-1.5 flex-1">
                        <Label className="text-xs">Valor recebido (R$)</Label>
                        <Input value={newPayAmount} onChange={e => setNewPayAmount(e.target.value)} placeholder="0,00" className="h-9" />
                      </div>
                      <div className="space-y-1.5 flex-1">
                        <Label className="text-xs">Data</Label>
                        <Input type="date" value={newPayDate} onChange={e => setNewPayDate(e.target.value)} className="h-9" />
                      </div>
                      <Button size="sm" className="h-9 w-full sm:w-auto" onClick={handleAddPartialPayment}>Registrar</Button>
                    </div>
                  </div>
                )}
              </div>
              <DialogFooter className="pt-4">
                <DialogClose render={<Button variant="outline" size="lg" />}>Cancelar</DialogClose>
                <Button size="lg" onClick={handleSave} disabled={!form.description || !form.value || saving}>{saving ? 'Salvando...' : 'Salvar'}</Button>
              </DialogFooter>
            </DialogContent>
          </Dialog>
        </div>
      </div>


      {/* ── Summary Cards (clickable) ── */}
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-2 sm:gap-3">
        <SummaryCard title="Receitas" subtitle="total" value={fmtBRL(totalReceitas)} icon={ArrowUpCircle} color="#5D8A6D" muted active={activeCard === 'receitas'} onClick={() => setActiveCard(activeCard === 'receitas' ? null : 'receitas')} />
        <SummaryCard title="Recebido" subtitle="pago" value={fmtBRL(receitasPagas)} icon={TrendingUp} color="#6E9C7D" highlight active={activeCard === 'receitas-pagas'} onClick={() => setActiveCard(activeCard === 'receitas-pagas' ? null : 'receitas-pagas')} />
        <SummaryCard title="A receber" subtitle="pendente" value={fmtBRL(receitasPendentes)} icon={Clock} color="#D9A441" active={activeCard === 'receitas-pendentes'} onClick={() => setActiveCard(activeCard === 'receitas-pendentes' ? null : 'receitas-pendentes')} />
        <SummaryCard title="Inadimplência" subtitle="receitas vencidas" value={fmtBRL(inadimplencia)} icon={AlertTriangle} color={inadimplencia > 0 ? '#D96C87' : '#6E7A94'} active={activeCard === 'inadimplencia'} onClick={() => setActiveCard(activeCard === 'inadimplencia' ? null : 'inadimplencia')} />
        <SplitCard
          icon={ArrowDownCircle}
          leftLabel="Despesas" leftValue={totalDespesas} leftColor="#D96C87"
          leftActive={activeCard === 'despesas'} onClickLeft={() => setActiveCard(activeCard === 'despesas' ? null : 'despesas')}
          rightLabel="Não impacta caixa" rightValue={totalDespesasNaoCaixa} rightColor="#6E7A94"
          rightActive={activeCard === 'despesas-nao-caixa'} onClickRight={() => setActiveCard(activeCard === 'despesas-nao-caixa' ? null : 'despesas-nao-caixa')}
        />
        <SplitCard
          icon={Wallet}
          leftLabel="Saldo do mês" leftValue={saldo}
          leftActive={activeCard === 'saldo-periodo'} onClickLeft={() => setActiveCard(activeCard === 'saldo-periodo' ? null : 'saldo-periodo')}
          rightLabel="Saldo total" rightValue={saldoTotal}
          rightActive={activeCard === 'saldo-total'} onClickRight={() => setActiveCard(activeCard === 'saldo-total' ? null : 'saldo-total')}
        />
      </div>

      {/* ── Projection (minimizável, com fixar visualização) ── */}
      <Card className="p-5">
        <div className="flex flex-wrap items-center justify-between mb-4 gap-2">
          <button className="flex items-center gap-2 min-w-0" onClick={projecaoSection.toggle}>
            <h3 className="font-semibold text-sm flex items-center gap-2 shrink-0">
              <Calendar className="h-4 w-4 text-primary" />Projeção Futura
            </h3>
            {projecaoSection.collapsed ? <ChevronDown className="h-4 w-4 text-muted-foreground" /> : <ChevronUp className="h-4 w-4 text-muted-foreground" />}
          </button>
          <div className="flex items-center gap-1 flex-wrap">
            {!projecaoSection.collapsed && (
              <>
                <Button variant={projectionMonths === 0 ? 'default' : 'outline'} size="sm" className="h-7 text-xs" onClick={() => setProjectionMonths(0)}>
                  Este mês
                </Button>
                {[3, 6, 12].map(n => (
                  <Button key={n} variant={projectionMonths === n ? 'default' : 'outline'} size="sm" className="h-7 text-xs" onClick={() => setProjectionMonths(n)}>
                    {n} meses
                  </Button>
                ))}
              </>
            )}
            <PinViewButton isPinned={projecaoSection.isPinned} currentValue="" onPin={() => projecaoSection.pinCurrent()} onUnpin={projecaoSection.unpin} />
          </div>
        </div>
        {!projecaoSection.collapsed && (projection.length > 0 ? (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div className="h-48">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={projection}>
                  <XAxis dataKey="month" tick={{ fontSize: 10 }} />
                  <YAxis tick={{ fontSize: 10 }} />
                  <RTooltip formatter={(v) => fmtBRL(Number(v))} contentStyle={{ fontSize: 12, borderRadius: 8 }} />
                  <Bar dataKey="aReceber" name="A Receber" fill="#8FC7A2" radius={[4, 4, 0, 0]} />
                  <Bar dataKey="aPagar" name="A Pagar" fill="#EDB3C0" radius={[4, 4, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
            <div className="space-y-2">
              {projection.map(p => (
                <div key={p.month} className="flex items-center justify-between p-3 rounded-lg bg-muted/50">
                  <span className="text-sm font-medium">{p.month}</span>
                  <div className="flex items-center gap-4 text-sm">
                    <span className="text-green-600">+{fmtBRL(p.aReceber)}</span>
                    <span className="text-red-500">-{fmtBRL(p.aPagar)}</span>
                    <span className={`font-semibold ${p.saldo >= 0 ? 'text-primary' : 'text-red-500'}`} title="Saldo acumulado até este mês">{fmtBRL(p.saldo)}</span>
                  </div>
                </div>
              ))}
            </div>
          </div>
        ) : (
          <p className="text-sm text-muted-foreground text-center py-8">Sem dados de projeção</p>
        ))}
      </Card>

      {/* ── Charts Row (minimizável) ── */}
      <Card className="p-5">
        <div className="flex items-center justify-between">
          <button className="flex items-center gap-2" onClick={chartsSection.toggle}>
            <h3 className="font-semibold text-sm flex items-center gap-2">
              <BarChart3 className="h-4 w-4 text-primary" />Gráficos
            </h3>
            {chartsSection.collapsed ? <ChevronDown className="h-4 w-4 text-muted-foreground" /> : <ChevronUp className="h-4 w-4 text-muted-foreground" />}
          </button>
          <PinViewButton isPinned={chartsSection.isPinned} currentValue="" onPin={() => chartsSection.pinCurrent()} onUnpin={chartsSection.unpin} />
        </div>
        {!chartsSection.collapsed && (
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-4 mt-4">
            {/* Evolution */}
            <div className="lg:col-span-2">
              <h4 className="font-medium text-xs mb-3 text-muted-foreground">Evolução (12 meses)</h4>
              <div className="h-52">
                <ResponsiveContainer width="100%" height="100%">
                  <AreaChart data={monthlyEvolution}>
                    <XAxis dataKey="month" tick={{ fontSize: 10 }} />
                    <YAxis tick={{ fontSize: 10 }} />
                    <RTooltip formatter={(v) => fmtBRL(Number(v))} contentStyle={{ fontSize: 12, borderRadius: 8 }} />
                    <Area type="monotone" dataKey="receitas" stroke="#6E9C7D" fill="#6E9C7D20" strokeWidth={2} />
                    <Area type="monotone" dataKey="despesas" stroke="#D96C87" fill="#D96C8720" strokeWidth={2} />
                  </AreaChart>
                </ResponsiveContainer>
              </div>
            </div>

            {/* Category pie */}
            <div>
              <h4 className="font-medium text-xs mb-3 text-muted-foreground">
                {typeFilter === 'despesa' ? 'Despesas' : 'Receitas'} por Categoria
              </h4>
              <div className="h-52">
                <ResponsiveContainer width="100%" height="100%">
                  <PieChart>
                    <Pie
                      data={typeFilter === 'despesa' ? despesaCategoryData : categoryData}
                      cx="50%"
                      cy="50%"
                      innerRadius={50}
                      outerRadius={75}
                      dataKey="value"
                      label={({ name, percent }) => `${name} ${(percent * 100).toFixed(0)}%`}
                      labelLine={false}
                    >
                      {(typeFilter === 'despesa' ? despesaCategoryData : categoryData).map((_, i) => (
                        <Cell key={i} fill={PIE_COLORS[i % PIE_COLORS.length]} />
                      ))}
                    </Pie>
                    <RTooltip formatter={(v) => fmtBRL(Number(v))} />
                  </PieChart>
                </ResponsiveContainer>
              </div>
            </div>
          </div>
        )}
      </Card>

      {/* ── Próximos vencimentos (minimizável) ── */}
      {proximosVencimentos.length > 0 && (
        <Card className="p-5">
          <div className="flex items-center justify-between">
            <button className="flex items-center gap-2" onClick={vencimentosSection.toggle}>
              <h3 className="font-semibold text-sm flex items-center gap-2">
                <Clock className="h-4 w-4 text-amber-500" />Próximos Vencimentos
              </h3>
              {vencimentosSection.collapsed ? <ChevronDown className="h-4 w-4 text-muted-foreground" /> : <ChevronUp className="h-4 w-4 text-muted-foreground" />}
            </button>
            <PinViewButton isPinned={vencimentosSection.isPinned} currentValue="" onPin={() => vencimentosSection.pinCurrent()} onUnpin={vencimentosSection.unpin} />
          </div>
          {!vencimentosSection.collapsed && (
            <div className="space-y-2 mt-3">
              {proximosVencimentos.map(r => {
                const days = getDaysDiff(r.due_date!)
                return (
                  <div key={r.id} className="flex items-center justify-between p-3 rounded-lg border">
                    <div>
                      <p className="text-sm font-medium">{r.description}</p>
                      <p className="text-xs text-muted-foreground">{fmtDate(r.due_date!)} · {getClientName(r.client_id)}</p>
                    </div>
                    <div className="text-right">
                      <p className={`text-sm font-semibold ${r.type === 'receita' ? 'text-green-600' : 'text-red-500'}`}>{fmtBRL(Number(r.value))}</p>
                      <Badge variant={days <= 3 ? 'destructive' : 'outline'} className="text-[10px]">
                        {days === 0 ? 'Hoje' : days === 1 ? 'Amanhã' : `${days}d`}
                      </Badge>
                    </div>
                  </div>
                )
              })}
            </div>
          )}
        </Card>
      )}

      {/* ── Filtros da tabela (estilo planilha, logo acima da lista) ── */}
      <div className="flex flex-wrap items-center gap-3 p-3 rounded-lg border bg-muted/20">
        <div className="flex items-center gap-0.5 bg-muted rounded-lg p-0.5">
          <Button variant={!gridMode ? 'secondary' : 'ghost'} size="icon" className="h-7 w-7" title="Lista" onClick={() => setGridMode(false)}>
            <ListIcon className="h-3.5 w-3.5" />
          </Button>
          <Button variant={gridMode ? 'secondary' : 'ghost'} size="icon" className="h-7 w-7" title="Planilha" onClick={() => setGridMode(true)}>
            <Table2 className="h-3.5 w-3.5" />
          </Button>
        </div>
        <div className="flex items-center gap-1 bg-muted rounded-lg p-0.5">
          {(['mes', 'ano', 'custom'] as const).map(m => (
            <Button
              key={m}
              variant={viewMode === m ? 'secondary' : 'ghost'}
              size="sm"
              className="h-7 text-xs"
              onClick={() => setViewMode(m)}
            >
              {m === 'mes' ? 'Mês' : m === 'ano' ? 'Ano' : 'Período'}
            </Button>
          ))}
        </div>
        {viewMode !== 'custom' && (
          <MonthNavigator month={viewMonth} year={viewYear} onChange={(m, y) => { setViewMonth(m); setViewYear(y) }} />
        )}
        {viewMode === 'custom' && (
          <div className="flex items-center gap-2">
            <input type="date" value={customStart} onChange={e => setCustomStart(e.target.value)}
              className="h-7 text-xs rounded-md border border-input bg-background px-2" />
            <span className="text-xs text-muted-foreground">até</span>
            <input type="date" value={customEnd} onChange={e => setCustomEnd(e.target.value)}
              className="h-7 text-xs rounded-md border border-input bg-background px-2" />
            {(customStart || customEnd) && (
              <Button variant="ghost" size="sm" className="h-7 text-xs" onClick={() => { setCustomStart(''); setCustomEnd('') }}>
                Limpar
              </Button>
            )}
          </div>
        )}
        <Select value={clientFilter} onValueChange={setClientFilter}>
          <SelectTrigger className="h-7 text-xs w-[140px]">
            <SelectValue>{clientFilter === 'todos' ? 'Cliente' : (clients.find(c => c.id === clientFilter)?.name ?? 'Cliente')}</SelectValue>
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="todos">Todos os clientes</SelectItem>
            {clients.map(c => <SelectItem key={c.id} value={c.id}>{c.name}</SelectItem>)}
          </SelectContent>
        </Select>
        <Select value={responsibleFilter} onValueChange={setResponsibleFilter}>
          <SelectTrigger className="h-7 text-xs w-[140px]">
            <SelectValue>{responsibleFilter === 'todos' ? 'Responsável' : responsibleFilter}</SelectValue>
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="todos">Todos os responsáveis</SelectItem>
            {responsibleOptions.map(r => <SelectItem key={r} value={r}>{r}</SelectItem>)}
          </SelectContent>
        </Select>
        <Select value={categoryFilter} onValueChange={setCategoryFilter}>
          <SelectTrigger className="h-7 text-xs w-[140px]">
            <SelectValue>{categoryFilter === 'todos' ? 'Categoria' : categoryFilter}</SelectValue>
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="todos">Todas as categorias</SelectItem>
            {categoryOptions.map(c => <SelectItem key={c} value={c}>{c}</SelectItem>)}
          </SelectContent>
        </Select>
        <Select value={paymentMethodFilter} onValueChange={setPaymentMethodFilter}>
          <SelectTrigger className="h-7 text-xs w-[150px]">
            <SelectValue>{paymentMethodFilter === 'todos' ? 'Forma de pagamento' : paymentMethodFilter}</SelectValue>
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="todos">Todas as formas</SelectItem>
            {paymentMethodOptions.map(p => <SelectItem key={p} value={p}>{p}</SelectItem>)}
          </SelectContent>
        </Select>
        <div className="flex items-center gap-1 ml-auto bg-muted rounded-lg p-0.5">
          {(['todos', 'receita', 'despesa'] as const).map(t => (
            <Button
              key={t}
              variant={typeFilter === t ? 'secondary' : 'ghost'}
              size="sm"
              className="h-7 text-xs"
              onClick={() => setTypeFilter(t)}
            >
              {t === 'todos' ? 'Tudo' : t === 'receita' ? 'Entradas' : 'Saídas'}
            </Button>
          ))}
        </div>
      </div>

      {/* ── Barra de ações em lote ── */}
      {selectedIds.size > 0 && (
        <div className="flex items-center gap-3 p-3 rounded-lg bg-primary/10 border border-primary/30">
          <span className="text-sm font-medium">{selectedIds.size} selecionado(s)</span>
          <Button size="sm" variant="outline" onClick={handleBulkMarkPaid}>
            <CheckCircle2 className="h-3.5 w-3.5 mr-1.5" />Marcar como pago
          </Button>
          <Button size="sm" variant="destructive" onClick={handleBulkDelete}>
            <Trash2 className="h-3.5 w-3.5 mr-1.5" />Excluir selecionados
          </Button>
          <Button size="sm" variant="ghost" className="ml-auto" onClick={() => setSelectedIds(new Set())}>
            Cancelar
          </Button>
        </div>
      )}

      {/* ── Planilha ── */}
      {gridMode && (
        <DataGrid<FinanceRow>
          id="financeiro"
          rows={sortedFiltered}
          getId={r => r.id}
          onRowClick={r => setViewRow(r)}
          columns={[
            { key: 'date', label: 'Data', value: r => r.date, kind: 'date', width: 140 },
            { key: 'desc', label: 'Descrição', value: r => r.description, width: 260 },
            { key: 'type', label: 'Tipo', value: r => (r.type === 'receita' ? 'Receita' : 'Despesa'), kind: 'select', width: 100 },
            { key: 'category', label: 'Categoria', value: r => r.category, kind: 'select', width: 150 },
            { key: 'client', label: 'Cliente', value: r => clients.find(c => c.id === r.client_id)?.name ?? '', width: 200 },
            { key: 'uf', label: 'UF do cliente', value: r => clients.find(c => c.id === r.client_id)?.state ?? '', kind: 'select', width: 110 },
            { key: 'receita', label: 'Receita', value: r => (r.type === 'receita' ? Number(r.value) : null), kind: 'money', sum: true, width: 140 },
            { key: 'despesa', label: 'Despesa', value: r => (r.type === 'despesa' ? Number(r.value) : null), kind: 'money', sum: true, width: 140 },
            { key: 'status', label: 'Situação', value: r => ({ pago: 'Pago', parcial: 'Parcial', atrasado: 'Atrasado', pendente: 'Pendente' } as Record<string, string>)[rowStatus(r, paymentsMap)] ?? '', kind: 'select', width: 110 },
            { key: 'due', label: 'Vencimento', value: r => r.due_date, kind: 'date', width: 140 },
            { key: 'paid_on', label: 'Pago em', value: r => r.payment_date, kind: 'date', width: 140, hidden: true },
            { key: 'method', label: 'Forma de pagamento', value: r => r.payment_method, kind: 'select', width: 160, hidden: true },
            { key: 'installment', label: 'Parcela', value: r => (r.installments && r.installments > 1 ? `${r.current_installment ?? ''}/${r.installments}` : ''), width: 90, hidden: true },
            { key: 'recurrence', label: 'Recorrência', value: r => r.recurrence, kind: 'select', width: 120, hidden: true },
            { key: 'responsible', label: 'Responsável', value: r => r.responsible, kind: 'select', width: 140, hidden: true },
            { key: 'origin', label: 'Origem', value: r => r.origin, kind: 'select', width: 120, hidden: true },
            { key: 'notes', label: 'Observações', value: r => r.notes, width: 240, hidden: true },
          ] as GridColumn<FinanceRow>[]}
        />
      )}

      {/* ── Lista mobile (cards) ── */}
      <div className={`${gridMode ? 'hidden' : 'md:hidden'} space-y-2`}>
        {loading ? (
          <p className="text-center py-8 text-sm text-muted-foreground">Carregando...</p>
        ) : sortedFiltered.length === 0 ? (
          <p className="text-center py-8 text-sm text-muted-foreground">Nenhum lançamento no período</p>
        ) : (
          sortedFiltered.map(row => {
            const status = rowStatus(row, paymentsMap)
            const valueColor =
              row.type === 'despesa' ? 'text-slate-500' :
              status === 'pago' ? 'text-green-600' :
              status === 'parcial' ? 'text-blue-500' :
              status === 'atrasado' ? 'text-red-500' : 'text-amber-500'
            return (
              <Card key={row.id} className={`p-3 active:bg-muted/40 ${selectedIds.has(row.id) ? 'bg-primary/5 border-primary/40' : ''}`} onClick={() => setViewRow(row)}>
                <div className="flex items-start justify-between gap-2">
                  <div onClick={e => e.stopPropagation()} className="pt-0.5">
                    <Checkbox checked={selectedIds.has(row.id)} onCheckedChange={() => toggleSelected(row.id)} />
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-2 mb-1">
                      <RowBadge row={row} paymentsMap={paymentsMap} />
                      <span className="text-xs text-muted-foreground">{fmtDate(row.date)}</span>
                    </div>
                    <p className="text-sm font-medium truncate">{row.description}</p>
                    <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 mt-1 text-xs text-muted-foreground">
                      {row.client_id && <span className="truncate">{getClientName(row.client_id)}</span>}
                      {row.category && <span>· {row.category}</span>}
                      {row.responsible && <span>· @{row.responsible}</span>}
                      {row.tenant_id && row.tenant_id !== profile?.tenant_id && (
                        <Badge variant="outline" className="h-4 px-1.5 text-[10px] border-purple-300 text-purple-600 dark:text-purple-400">
                          De {profilesMap[row.tenant_id]?.display_name ?? 'parceria'}
                        </Badge>
                      )}
                      {row.responsible_ids && row.responsible_ids.length > 0 && (
                        <ResponsibleAvatars ids={row.responsible_ids} profilesMap={profilesMap} size="xs" />
                      )}
                    </div>
                  </div>
                  <div className="text-right shrink-0" onClick={e => e.stopPropagation()}>
                    <p className={`text-sm font-semibold whitespace-nowrap ${valueColor}`}>{fmtBRL(Number(row.value))}</p>
                    <div onClick={e => handleQuickPay(row, e)} className="mt-0.5 cursor-pointer">
                      <StatusLabel row={row} paymentsMap={paymentsMap} />
                    </div>
                  </div>
                </div>
                <div className="flex items-center justify-end gap-1 mt-2 pt-2 border-t" onClick={e => e.stopPropagation()}>
                  {row.payment_link && (
                    <a href={row.payment_link} target="_blank" rel="noopener noreferrer" className="mr-auto">
                      <Link2 className="h-3.5 w-3.5 text-primary" />
                    </a>
                  )}
                  <Button variant="ghost" size="icon" className="h-8 w-8" onClick={() => handleEdit(row)}>
                    <Pencil className="h-3.5 w-3.5" />
                  </Button>
                  <Button variant="ghost" size="icon" className="h-8 w-8 text-destructive" onClick={() => handleDelete(row.id)}>
                    <Trash2 className="h-3.5 w-3.5" />
                  </Button>
                </div>
              </Card>
            )
          })
        )}
      </div>

      {/* ── Table (desktop/tablet) ── */}
      <div className={`${gridMode ? 'hidden' : 'hidden md:block'} rounded-lg border overflow-x-auto`}>
        <Table className="w-full table-auto">
          <TableHeader>
            <TableRow>
              <TableHead className="w-[36px]">
                <Checkbox
                  checked={sortedFiltered.length > 0 && sortedFiltered.every(r => selectedIds.has(r.id))}
                  onCheckedChange={() => toggleSelectAll(sortedFiltered.map(r => r.id))}
                />
              </TableHead>
              <SortableHead label="Data" column="date" active={sortColumn === 'date'} dir={sortDir} onClick={() => toggleSort('date')} className="w-[80px]" />
              <TableHead className="w-[70px]">Tipo</TableHead>
              <SortableHead label="Descrição" column="description" active={sortColumn === 'description'} dir={sortDir} onClick={() => toggleSort('description')} />
              <SortableHead label="Cliente" column="client" active={sortColumn === 'client'} dir={sortDir} onClick={() => toggleSort('client')} className="w-[130px]" />
              <SortableHead label="Categoria" column="category" active={sortColumn === 'category'} dir={sortDir} onClick={() => toggleSort('category')} className="w-[110px]" />
              <SortableHead label="Pagamento" column="payment" active={sortColumn === 'payment'} dir={sortDir} onClick={() => toggleSort('payment')} className="hidden lg:table-cell w-[110px]" />
              <SortableHead label="Valor" column="value" active={sortColumn === 'value'} dir={sortDir} onClick={() => toggleSort('value')} className="w-[90px] text-right" />
              <SortableHead label="Status" column="status" active={sortColumn === 'status'} dir={sortDir} onClick={() => toggleSort('status')} className="w-[80px]" />
              <TableHead className="w-[70px]">Ações</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {loading ? (
              <TableRow><TableCell colSpan={10} className="text-center py-8 text-muted-foreground">Carregando...</TableCell></TableRow>
            ) : sortedFiltered.length === 0 ? (
              <TableRow><TableCell colSpan={10} className="text-center py-8 text-muted-foreground">Nenhum lançamento no período</TableCell></TableRow>
            ) : (
              sortedFiltered.map(row => (
                <TableRow key={row.id} className={`cursor-pointer hover:bg-muted/30 ${selectedIds.has(row.id) ? 'bg-primary/5' : ''}`} onClick={() => setViewRow(row)}>
                  <TableCell onClick={e => e.stopPropagation()}>
                    <Checkbox checked={selectedIds.has(row.id)} onCheckedChange={() => toggleSelected(row.id)} />
                  </TableCell>
                  <TableCell className="text-sm whitespace-nowrap">{fmtDate(row.date)}</TableCell>
                  <TableCell><RowBadge row={row} paymentsMap={paymentsMap} /></TableCell>
                  <TableCell className="text-sm max-w-[140px] truncate">
                    {row.description}
                    {row.responsible && <span className="text-xs text-muted-foreground ml-1">@{row.responsible}</span>}
                    {row.tenant_id && row.tenant_id !== profile?.tenant_id && (
                      <Badge variant="outline" className="h-4 px-1.5 text-[10px] ml-1 border-purple-300 text-purple-600 dark:text-purple-400">
                        De {profilesMap[row.tenant_id]?.display_name ?? 'parceria'}
                      </Badge>
                    )}
                    {row.responsible_ids && row.responsible_ids.length > 0 && (
                      <span className="ml-1 inline-flex align-middle"><ResponsibleAvatars ids={row.responsible_ids} profilesMap={profilesMap} size="xs" /></span>
                    )}
                  </TableCell>
                  <TableCell className="text-sm">{getClientName(row.client_id)}</TableCell>
                  <TableCell className="text-sm">{row.category ?? '—'}</TableCell>
                  <TableCell className="hidden lg:table-cell text-xs text-muted-foreground">
                    {row.payment_method ?? '—'}
                    {row.installments && row.installments > 1 && (
                      <span className="ml-1">({row.current_installment}/{row.installments})</span>
                    )}
                  </TableCell>
                  <TableCell className={`text-sm text-right font-medium whitespace-nowrap ${
                    row.type === 'despesa' ? 'text-slate-500' :
                    rowStatus(row, paymentsMap) === 'pago' ? 'text-green-600' :
                    rowStatus(row, paymentsMap) === 'parcial' ? 'text-blue-500' :
                    rowStatus(row, paymentsMap) === 'atrasado' ? 'text-red-500' : 'text-amber-500'
                  }`}>
                    {fmtBRL(Number(row.value))}
                  </TableCell>
                  <TableCell onClick={e => handleQuickPay(row, e)}>
                    <span className="cursor-pointer hover:opacity-70 transition-opacity" title={rowStatus(row, paymentsMap) === 'parcial' ? 'Pagamento parcial — edite para gerenciar' : row.paid ? 'Clique para reverter' : 'Clique para marcar como pago'}>
                      <StatusLabel row={row} paymentsMap={paymentsMap} />
                    </span>
                    {row.payment_link && (
                      <a href={row.payment_link} target="_blank" rel="noopener noreferrer" className="ml-1" onClick={e => e.stopPropagation()}>
                        <Link2 className="h-3 w-3 inline text-primary" />
                      </a>
                    )}
                  </TableCell>
                  <TableCell onClick={e => e.stopPropagation()}>
                    <div className="flex items-center gap-1">
                      <Button variant="ghost" size="icon" className="h-7 w-7" onClick={() => handleEdit(row)}>
                        <Pencil className="h-3 w-3" />
                      </Button>
                      <Button variant="ghost" size="icon" className="h-7 w-7 text-destructive" onClick={() => handleDelete(row.id)}>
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
    </div>
  )
}
