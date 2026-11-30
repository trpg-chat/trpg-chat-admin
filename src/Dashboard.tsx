import { useEffect, useRef, useState } from 'react'
import type { PointerEvent, Ref } from 'react'
import { api, ApiError, errorMessage } from './api'
import './dashboard.css'

type Period = 7 | 30
type Day = {
  date: string
  speakers: number
  messages: number
  newAccounts?: number
  newServers?: number
  newCampaigns?: number
}
type Dashboard = {
  asOf: string
  timezone: 'Asia/Shanghai'
  today: Pick<Day, 'date' | 'speakers' | 'messages'> & { newAccounts: number; activeServers: number }
  totals: { accounts: number; runningCampaigns: number; openReports: number }
  series: Day[]
}
type TrendMetric = Exclude<keyof Day, 'date'>

const trends = [
  { metric: 'speakers', label: '发言用户', unit: '人' },
  { metric: 'messages', label: '发送消息', unit: '条' },
  { metric: 'newAccounts', label: '新注册用户', unit: '人' },
  { metric: 'newServers', label: '新增服务器', unit: '个' },
  { metric: 'newCampaigns', label: '新增跑团', unit: '场' },
] as const

const numbers = new Intl.NumberFormat('zh-CN')
const compactNumbers = new Intl.NumberFormat('zh-CN', { notation: 'compact', maximumFractionDigits: 1 })

function axisNumber(value: number) {
  return (value >= 10_000 ? compactNumbers : numbers).format(value)
}

function shortDate(date: string) {
  const [, month, day] = date.split('-')
  return `${Number(month)}/${Number(day)}`
}

function LineChart({ label, unit, metric, series, selected, select }: {
  label: string
  unit: string
  metric: TrendMetric
  series: Day[]
  selected: Day
  select: (date: string) => void
}) {
  const graphic = useRef<SVGSVGElement>(null)
  const [width, setWidth] = useState(0)

  useEffect(() => {
    const element = graphic.current
    if (!element) return
    const resize = new ResizeObserver(([entry]) => setWidth(Math.floor(entry.contentRect.width)))
    resize.observe(element)
    return () => resize.disconnect()
  }, [])

  const height = 154
  const divisions = 4
  const values = series.map(day => day[metric] ?? 0)
  const maximum = Math.max(divisions, ...values)
  const magnitude = 10 ** Math.floor(Math.log10(maximum / divisions))
  const step = Math.ceil(maximum / (magnitude * divisions)) * magnitude
  const ceiling = step * divisions
  const left = Math.max(38, axisNumber(ceiling).length * 8 + 9)
  const right = width - 16
  const top = 12
  const bottom = height - 25
  const intervalCount = series.length - 1
  const x = (index: number) => intervalCount === 0 ? (left + right) / 2 : left + (right - left) * index / intervalCount
  const y = (value: number) => bottom - (bottom - top) * value / ceiling
  const visibleDateCount = Math.max(2, Math.floor((right - left) / 41) + 1)
  const tickCount = Math.min(visibleDateCount, series.length)
  const dateTicks = Array.from({ length: tickCount }, (_, index) =>
    Math.round(index * intervalCount / Math.max(1, tickCount - 1)))
  const selectedIndex = series.indexOf(selected)

  function pickPoint(event: PointerEvent<SVGSVGElement>) {
    const rect = event.currentTarget.getBoundingClientRect()
    if (!rect.width || right <= left) return
    const pointX = (event.clientX - rect.left) * width / rect.width
    const index = Math.min(intervalCount, Math.max(0, Math.round((pointX - left) * intervalCount / (right - left))))
    select(series[index].date)
  }

  return <figure className={`dashboard-chart dashboard-chart-${metric}`}>
    <figcaption>{label} <span>{unit}</span></figcaption>
    <svg ref={graphic} role="img" aria-label={`${label}折线图`}
      viewBox={width ? `0 0 ${width} ${height}` : undefined} onPointerDown={pickPoint}>
      {right > left && <>
        {Array.from({ length: divisions + 1 }, (_, index) => index * step).map(value => (
          <g key={value}>
            <line className="dashboard-chart-gridline" x1={left} x2={right} y1={y(value)} y2={y(value)} />
            <text x={left - 7} y={y(value) + 4} textAnchor="end">{axisNumber(value)}</text>
          </g>
        ))}
        {dateTicks.map(index => <text key={series[index].date} x={x(index)} y={bottom + 18} textAnchor="middle">
          {shortDate(series[index].date)}
        </text>)}
        <line className="dashboard-chart-guide" x1={x(selectedIndex)} x2={x(selectedIndex)} y1={top} y2={bottom} />
        <polyline className="dashboard-chart-line"
          points={values.map((value, index) => `${x(index)},${y(value)}`).join(' ')} />
        <circle className="dashboard-chart-marker" cx={x(selectedIndex)} cy={y(values[selectedIndex])} r={4.5} />
      </>}
    </svg>
  </figure>
}

export function DashboardPanel({ title, headingRef, invalidate }: {
  title: string
  headingRef: Ref<HTMLHeadingElement>
  invalidate: () => void
}) {
  const [days, setDays] = useState<Period>(7)
  const [revision, setRevision] = useState(0)
  const [snapshot, setSnapshot] = useState<{ days: Period; data: Dashboard }>()
  const [selectedDate, setSelectedDate] = useState('')
  const [pending, setPending] = useState(true)
  const [error, setError] = useState('')

  useEffect(() => {
    const controller = new AbortController()
    api<Dashboard>(`/admin/dashboard?days=${days}`, { signal: controller.signal })
      .then(data => {
        if (controller.signal.aborted) return
        if (!Array.isArray(data?.series)) throw new Error('暂时无法读取数据大屏。')
        setSnapshot({ days, data })
        setPending(false)
      })
      .catch(cause => {
        if (controller.signal.aborted) return
        if (cause instanceof ApiError && cause.status === 401) invalidate()
        else setError(errorMessage(cause))
        setPending(false)
      })
    return () => controller.abort()
  }, [days, revision, invalidate])

  function changePeriod(next: Period) {
    if (next === days) return
    setPending(true)
    setError('')
    setSelectedDate('')
    setDays(next)
  }

  function retry() {
    setPending(true)
    setError('')
    setRevision(previous => previous + 1)
  }

  const data = snapshot?.data
  const series = snapshot?.days === days ? snapshot.data.series : []
  const first = series[0]
  const last = series.at(-1)
  const selected = series.find(day => day.date === selectedDate) ?? last
  const availableTrends = trends.filter(({ metric }) => series.every(day => typeof day[metric] === 'number'))
  const metrics = data ? [
    { label: '今日发言用户', count: data.today.speakers, unit: '人', detail: '按发言账号去重' },
    { label: '今日发送消息', count: data.today.messages, unit: '条', detail: '含掷骰和侧聊消息' },
    { label: '今日新增账号', count: data.today.newAccounts, unit: '个', detail: '今日创建的账号' },
    { label: '进行中跑团', count: data.totals.runningCampaigns, unit: '场', detail: '已开始、尚未暂停' },
  ] : []

  return <>
    <header className="intro dashboard-intro">
      <div><h1 id="section-title" ref={headingRef} tabIndex={-1}>{title}</h1><p>运营概览</p></div>
      {data && <p className="dashboard-updated">
        <time dateTime={data.asOf}>{new Intl.DateTimeFormat('zh-CN', {
          timeZone: data.timezone, month: 'long', day: 'numeric', hour: '2-digit', minute: '2-digit', hourCycle: 'h23',
        }).format(new Date(data.asOf))}</time> · 北京时间
      </p>}
    </header>
    {data && <section className="dashboard-metrics" aria-label="今日概览">
      {metrics.map(metric => <div className="panel dashboard-metric" key={metric.label}>
        <h2>{metric.label}</h2>
        <p>{numbers.format(metric.count)} <span>{metric.unit}</span></p>
        <small>{metric.detail}</small>
      </div>)}
    </section>}
    <section className="panel dashboard-trends" aria-labelledby="dashboard-trend-title" aria-busy={pending}>
      <header>
        <div>
          <h2 id="dashboard-trend-title">活跃趋势</h2>
          {first && last && <p>{shortDate(first.date)} – {shortDate(last.date)} · 今日尚未结束</p>}
        </div>
        <div className="dashboard-period" role="group" aria-label="统计范围">
          {([7, 30] as const).map(period => <button className="secondary" type="button" key={period}
            aria-pressed={period === days} onClick={() => changePeriod(period)}>近 {period} 天</button>)}
        </div>
      </header>
      {error ? <div className="empty">
        <p role="alert">{error}</p><button className="secondary" type="button" onClick={retry}>重试</button>
      </div> : pending ? <p className="empty" role="status">正在加载数据…</p> : selected ? <div className="dashboard-trend-data">
        <div className="dashboard-readout">
          <label>查看日期 <select value={selected.date} onChange={event => setSelectedDate(event.target.value)}>
            {series.map(day => <option key={day.date} value={day.date}>{shortDate(day.date)}</option>)}
          </select></label>
          <output aria-live="polite">{availableTrends.map(({ metric, label, unit }) =>
            `${label} ${numbers.format(selected[metric]!)} ${unit}`).join(' · ')}</output>
        </div>
        <div className="dashboard-charts">
          {availableTrends.map(trend => <LineChart key={trend.metric} {...trend} label={`每日${trend.label}`}
            series={series} selected={selected} select={setSelectedDate} />)}
        </div>
        {availableTrends.some(({ metric }) => metric === 'newCampaigns') &&
          <p className="dashboard-trend-note">新增跑团含独立跑团和服务器内跑团，旧版创建时间缺失的跑团不计入趋势。</p>}
      </div> : <p className="empty" role="status">暂无趋势数据。</p>}
    </section>
    {data && <section className="panel dashboard-summary" aria-labelledby="dashboard-summary-title">
      <h2 id="dashboard-summary-title">平台概况</h2>
      <dl>
        <div><dt>注册账号总数</dt><dd>{numbers.format(data.totals.accounts)}</dd></div>
        <div><dt>今日有消息的服务器</dt><dd>{numbers.format(data.today.activeServers)}</dd></div>
        <div><dt>待处理举报</dt><dd>{numbers.format(data.totals.openReports)}</dd></div>
      </dl>
    </section>}
  </>
}
