import { useState, useMemo, useEffect, useRef } from 'react'
import { Icon, control, uid, loadJSON, saveJSON } from './shared'

const STORAGE_SECTIONS = 'planner.news.sections.v1'
const STORAGE_BRIEFINGS = 'planner.news.briefings.v1'
const STORAGE_NOTIFICATIONS = 'planner.news.notifications.v1'

export interface NewsSchedule { frequency: 'daily' | 'weekly' | 'custom'; days: number[]; time: string; enabled: boolean; nextRunAt?: string; lastRunAt?: string }
export interface NewsSection { id: string; title: string; description?: string; prompt: string; icon?: string; enabled: boolean; createdAt: string; updatedAt: string; schedule: NewsSchedule; notify: boolean }
export interface NewsArticle { headline: string; summary: string; sourceName?: string; sourceUrl?: string; publishedAt?: string; imageUrl?: string; relevance?: string }
export interface NewsBriefing { id: string; sectionId: string; sectionTitle: string; summary: string; generatedAt: string; promptSnapshot: string; articles: NewsArticle[]; status: 'pending' | 'processing' | 'success' | 'failed'; error?: string; isRead: boolean }
export interface NewsNotification { id: string; sectionId: string; sectionTitle: string; briefingId: string; title: string; body: string; createdAt: string; isRead: boolean }

// News provider abstraction. Falls back to mockProvider when no VITE_NEWS_API_KEY is set.
export interface NewsProvider { generateBriefing: (prompt: string) => Promise<{ summary: string; articles: NewsArticle[] }> }
export const mockProvider: NewsProvider = {
  async generateBriefing(prompt) {
    await new Promise(r => setTimeout(r, 800))
    return {
      summary: `Mock briefing generated for prompt: "${prompt.slice(0, 80)}${prompt.length > 80 ? '…' : ''}". No real provider configured; this is placeholder content clearly marked as mock.`,
      articles: [
        { headline: 'Mock article (placeholder)', summary: 'This is mock data. Configure a real provider to receive live news.', sourceName: 'Mock Source', sourceUrl: 'https://example.com', publishedAt: new Date().toISOString(), relevance: 'Illustrative only.' },
      ],
    }
  },
}

const API_KEY = import.meta.env.VITE_NEWS_API_KEY
const API_BASE = import.meta.env.VITE_NEWS_API_BASE || 'https://api.openai.com/v1'

export const realProvider: NewsProvider = {
  async generateBriefing(prompt) {
    if (!API_KEY) throw new Error('VITE_NEWS_API_KEY is not set. Add it to .env and restart the dev server.')
    const res = await fetch(`${API_BASE}/chat/completions`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${API_KEY}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        model: 'gpt-4o-mini',
        messages: [
          { role: 'system', content: 'You are a news briefing assistant. Return ONLY a JSON object with keys: summary (string) and articles (array of {headline, summary, sourceName, sourceUrl, publishedAt, imageUrl, relevance}). No markdown fences, no extra text.' },
          { role: 'user', content: prompt },
        ],
        temperature: 0.7,
      }),
    })
    if (!res.ok) {
      const err = await res.text()
      throw new Error(`OpenAI error: ${res.status} ${err}`)
    }
    const data = await res.json()
    const content = data.choices?.[0]?.message?.content || ''

    let parsed: { summary: string; articles: NewsArticle[] }
    try {
      parsed = JSON.parse(content)
    } catch {
      parsed = {
        summary: content,
        articles: [{ headline: 'Briefing', summary: content, sourceName: 'AI', sourceUrl: '', publishedAt: new Date().toISOString(), relevance: 'AI-generated' }],
      }
    }

    return {
      summary: parsed.summary || '',
      articles: (parsed.articles || []).map((a: any) => ({
        headline: a.headline || '',
        summary: a.summary || '',
        sourceName: a.sourceName || 'AI',
        sourceUrl: a.sourceUrl || '',
        publishedAt: a.publishedAt || '',
        imageUrl: a.imageUrl || '',
        relevance: a.relevance || '',
      })),
    }
  },
}

export function activeProvider(): NewsProvider {
  return API_KEY ? realProvider : mockProvider
}

function loadSections(): NewsSection[] { return loadJSON<NewsSection[]>(STORAGE_SECTIONS, []) }
function loadBriefings(): NewsBriefing[] { return loadJSON<NewsBriefing[]>(STORAGE_BRIEFINGS, []) }
function loadNotifications(): NewsNotification[] { return loadJSON<NewsNotification[]>(STORAGE_NOTIFICATIONS, []) }

function calculateNextRun(schedule: NewsSchedule, now: Date): string | undefined {
  if (!schedule.enabled) return undefined
  const [hh, mm] = schedule.time.split(':').map(Number)
  const base = new Date(now)
  base.setHours(hh, mm, 0, 0)
  let next = new Date(base)
  if (next <= now) next = new Date(base.getTime() + 24 * 60 * 60 * 1000)
  if (schedule.frequency === 'weekly') {
    const targetDay = schedule.days[0] ?? now.getDay()
    let dayOffset = targetDay - now.getDay()
    if (dayOffset <= 0) dayOffset += 7
    next = new Date(now.getTime() + dayOffset * 24 * 60 * 60 * 1000)
    next.setHours(hh, mm, 0, 0)
  }
  return next.toISOString()
}

export default function News() {
  const [sections, setSections] = useState<NewsSection[]>(() => loadSections())
  const [briefings, setBriefings] = useState<NewsBriefing[]>(() => loadBriefings())
  const [notifications, setNotifications] = useState<NewsNotification[]>(() => loadNotifications())
  const [selected, setSelected] = useState<string | null>(null)
  const [creating, setCreating] = useState(false)
  const [editing, setEditing] = useState<NewsSection | null>(null)
  const [generating, setGenerating] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [perm, setPerm] = useState<'granted' | 'denied' | 'default' | 'unsupported'>('default')
  const sectionsRef = useRef(sections)
  sectionsRef.current = sections

  const persistSections = (next: NewsSection[]) => { setSections(next); saveJSON(STORAGE_SECTIONS, next) }
  const persistBriefings = (next: NewsBriefing[]) => { setBriefings(next); saveJSON(STORAGE_BRIEFINGS, next) }
  const persistNotifications = (next: NewsNotification[]) => { setNotifications(next); saveJSON(STORAGE_NOTIFICATIONS, next) }

  useEffect(() => {
    if (typeof Notification === 'undefined') { setPerm('unsupported'); return }
    setPerm(Notification.permission as 'granted' | 'denied' | 'default')
  }, [])

  const requestNotificationPerm = async () => {
    if (typeof Notification === 'undefined') return
    const p = await Notification.requestPermission()
    setPerm(p as 'granted' | 'denied' | 'default')
  }

  const showNotification = (title: string, body: string, briefingId: string, sectionId: string) => {
    const n: NewsNotification = { id: uid(), sectionId, sectionTitle: title, briefingId, title, body, createdAt: new Date().toISOString(), isRead: false }
    persistNotifications([n, ...notifications])
    if (perm === 'granted' && typeof Notification !== 'undefined') {
      new Notification(title, { body, tag: briefingId })
    }
  }

  const createSection = (s: NewsSection) => {
    const withSchedule = { ...s, schedule: { ...s.schedule, nextRunAt: calculateNextRun(s.schedule, new Date()) } }
    persistSections([...sections, withSchedule])
    setCreating(false)
  }

  const updateSection = (s: NewsSection) => {
    const next = sections.map(x => x.id === s.id ? { ...s, updatedAt: new Date().toISOString(), schedule: { ...s.schedule, nextRunAt: calculateNextRun(s.schedule, new Date()) } } : x)
    persistSections(next)
    setEditing(null)
  }

  const deleteSection = (id: string) => {
    persistSections(sections.filter(s => s.id !== id))
    persistBriefings(briefings.filter(b => b.sectionId !== id))
    persistNotifications(notifications.filter(n => n.sectionId !== id))
    if (selected === id) setSelected(null)
  }

  const generateNow = async (section: NewsSection) => {
    if (generating) return
    setGenerating(section.id)
    setError(null)
    const pending: NewsBriefing = { id: uid(), sectionId: section.id, sectionTitle: section.title, summary: '', generatedAt: new Date().toISOString(), promptSnapshot: section.prompt, articles: [], status: 'processing', isRead: false }
    persistBriefings([pending, ...briefings])
    try {
      const res = await activeProvider().generateBriefing(section.prompt)
      const done: NewsBriefing = { ...pending, summary: res.summary, articles: res.articles, status: 'success' }
      persistBriefings([done, ...briefings.filter(b => b.id !== pending.id)])
      const now = new Date()
      const nextSections = sections.map(s => s.id === section.id ? { ...s, updatedAt: now.toISOString(), schedule: { ...s.schedule, lastRunAt: now.toISOString(), nextRunAt: calculateNextRun(s.schedule, now) } } : s)
      persistSections(nextSections)
      if (section.notify) showNotification(section.title, `New briefing ready for "${section.title}"`, done.id, section.id)
    } catch (e) {
      const failed: NewsBriefing = { ...pending, status: 'failed', error: String(e) }
      persistBriefings([failed, ...briefings.filter(b => b.id !== pending.id)])
      setError(String(e))
    } finally {
      setGenerating(null)
    }
  }

  const runScheduledJobs = () => {
    const now = new Date()
    let changed = false
    const nextSections = sectionsRef.current.map(s => {
      if (!s.schedule.enabled || !s.notify) return s
      const next = s.schedule.nextRunAt ? new Date(s.schedule.nextRunAt) : null
      if (next && next <= now) {
        changed = true
        generateNow({ ...s, schedule: { ...s.schedule, nextRunAt: undefined } })
      }
      return s
    })
    if (changed) persistSections(nextSections)
  }

  useEffect(() => {
    const t = setInterval(runScheduledJobs, 60000)
    return () => clearInterval(t)
  }, [])

  const selectedSection = sections.find(s => s.id === selected)
  const sectionBriefings = useMemo(() => briefings.filter(b => b.sectionId === selected), [briefings, selected])
  const sectionNotifications = useMemo(() => notifications.filter(n => n.sectionId === selected), [notifications, selected])

  // dashboard
  if (!selected) {
    return (
      <div className="flex flex-col gap-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div></div>
          <button className={control} onClick={() => setCreating(true)}><Icon name="Plus"/> New section</button>
        </div>
        {creating && <SectionForm onSave={createSection} onCancel={() => setCreating(false)} />}
        {sections.length === 0 && <p className="text-sm text-[#684f43]">No news sections yet. Create one to get started.</p>}
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {sections.map(s => (
            <div key={s.id} className="rounded-sm border border-[#d7c4aa] bg-[#fbf6eb] p-4 shadow-[0_3px_12px_#592e2410] cursor-pointer" onClick={() => setSelected(s.id)}>
              <div className="flex items-center justify-between">
                <h3 className="font-display text-xl text-[#412820]">{s.title}</h3>
                <span className={`text-xs ${s.enabled ? 'text-[#356b45]' : 'text-[#b85c5c]'}`}>{s.enabled ? 'Enabled' : 'Disabled'}</span>
              </div>
              {s.description && <p className="mt-1 text-sm text-[#684f43]">{s.description}</p>}
              <p className="mt-2 text-xs text-[#684f43]">Last: {s.schedule.lastRunAt ? new Date(s.schedule.lastRunAt).toLocaleString() : 'never'}</p>
              <p className="text-xs text-[#684f43]">Next: {s.schedule.nextRunAt ? new Date(s.schedule.nextRunAt).toLocaleString() : '—'}</p>
              <p className="text-xs text-[#684f43]">Notify: {s.notify ? 'on' : 'off'}</p>
            </div>
          ))}
        </div>
        <div className="mt-4">
          <h3 className="font-display text-xl text-[#412820] mb-2">Latest briefings</h3>
          {briefings.length === 0 && <p className="text-sm text-[#684f43]">No briefings yet.</p>}
          {briefings.slice(0, 10).map(b => (
            <div key={b.id} className="mb-2 rounded-sm border border-[#d7c4aa] bg-[#fbf6eb] p-3">
              <div className="flex items-center justify-between">
                <span className="font-semibold text-[#412820]">{b.sectionTitle}</span>
                <span className="text-xs text-[#684f43]">{new Date(b.generatedAt).toLocaleString()}</span>
              </div>
              <p className="text-sm text-[#684f43] truncate">{b.summary}</p>
              <span className={`text-xs ${b.isRead ? 'text-[#684f43]' : 'text-[#7f2433] font-bold'}`}>{b.isRead ? 'read' : 'unread'}</span>
            </div>
          ))}
        </div>
      </div>
    )
  }

  if (!selectedSection) return null

  const unreadCount = sectionNotifications.filter(n => !n.isRead).length

  return (
    <div className="flex flex-col gap-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <button className={control} onClick={() => setSelected(null)}><Icon name="Left"/> Back</button>
        <div className="flex gap-2">
          <button className={control} onClick={() => setEditing(selectedSection)}><Icon name="Edit"/> Edit</button>
          <button className={control} onClick={() => deleteSection(selectedSection.id)}><Icon name="Trash"/> Delete</button>
        </div>
      </div>
      <h2 className="font-display text-2xl text-[#412820]">{selectedSection.title}</h2>
      <p className="text-sm text-[#684f43]">{selectedSection.prompt}</p>
      <div className="flex gap-2">
        <button className={control} disabled={!!generating} onClick={() => generateNow(selectedSection)}>
          <Icon name="Plus"/> {generating ? 'Generating…' : 'Generate now'}
        </button>
        <label className="flex items-center gap-2 text-sm text-[#412820]">
          <input type="checkbox" checked={selectedSection.enabled} onChange={e => updateSection({ ...selectedSection, enabled: e.target.checked })} /> Enabled
        </label>
        <label className="flex items-center gap-2 text-sm text-[#412820]">
          <input type="checkbox" checked={selectedSection.notify} onChange={e => {
            if (e.target.checked && perm === 'default') requestNotificationPerm()
            updateSection({ ...selectedSection, notify: e.target.checked })
          }} /> Notify
        </label>
        {perm === 'denied' && <span className="text-xs text-[#b85c5c]">Notifications blocked</span>}
        {perm === 'default' && selectedSection.notify && <button className="text-xs text-[#7f2433] hover:underline" onClick={requestNotificationPerm}>Enable notifications</button>}
      </div>
      {error && <p className="text-sm text-[#b85c5c]">{error}</p>}
      <div className="rounded-sm border border-[#d7c4aa] bg-[#fbf6eb] p-4">
        <h3 className="font-display text-xl text-[#412820] mb-2">Schedule</h3>
        <div className="flex flex-col gap-2">
          <label className="text-sm text-[#412820]">Frequency
            <select className={control} value={selectedSection.schedule.frequency} onChange={e => updateSection({ ...selectedSection, schedule: { ...selectedSection.schedule, frequency: e.target.value as NewsSchedule['frequency'] } })}>
              <option value="daily">Daily</option>
              <option value="weekly">Weekly</option>
              <option value="custom">Custom</option>
            </select>
          </label>
          <label className="text-sm text-[#412820]">Time
            <input type="time" className={control} value={selectedSection.schedule.time} onChange={e => updateSection({ ...selectedSection, schedule: { ...selectedSection.schedule, time: e.target.value } })} />
          </label>
          <label className="flex items-center gap-2 text-sm text-[#412820]">
            <input type="checkbox" checked={selectedSection.schedule.enabled} onChange={e => updateSection({ ...selectedSection, schedule: { ...selectedSection.schedule, enabled: e.target.checked } })} /> Auto-generate
          </label>
          <p className="text-xs text-[#684f43]">Note: scheduling runs on a backend. Frontend only stores config and polls when open.</p>
        </div>
      </div>
      <h3 className="font-display text-xl text-[#412820]">Briefing history</h3>
      {sectionBriefings.length === 0 && <p className="text-sm text-[#684f43]">No briefings yet.</p>}
      {sectionBriefings.map(b => (
        <div key={b.id} className="rounded-sm border border-[#d7c4aa] bg-[#fbf6eb] p-4">
          <div className="flex items-center justify-between">
            <span className="font-semibold text-[#412820]">{new Date(b.generatedAt).toLocaleString()}</span>
            <span className={`text-xs ${b.status === 'success' ? 'text-[#356b45]' : b.status === 'failed' ? 'text-[#b85c5c]' : 'text-[#684f43]'}`}>{b.status}</span>
          </div>
          {b.status === 'failed' && <p className="text-sm text-[#b85c5c]">{b.error}</p>}
          {b.status === 'success' && <>
            <p className="mt-2 text-sm text-[#412820]">{b.summary}</p>
            <div className="mt-2 flex gap-2">
              <button className={control} onClick={() => persistBriefings(briefings.map(x => x.id === b.id ? { ...x, isRead: !x.isRead } : x))}>{b.isRead ? 'Mark unread' : 'Mark read'}</button>
              <button className={control} onClick={() => persistBriefings(briefings.filter(x => x.id !== b.id))}><Icon name="Trash"/> Delete</button>
            </div>
            {b.articles.map((a, i) => (
              <div key={i} className="mt-3 border-t border-[#e0d0b9] pt-2">
                <p className="font-semibold text-[#412820]">{a.headline}</p>
                <p className="text-sm text-[#684f43]">{a.summary}</p>
                {a.sourceUrl && <a href={a.sourceUrl} target="_blank" rel="noreferrer" className="text-xs text-[#7f2433] hover:underline">{a.sourceName || a.sourceUrl}</a>}
              </div>
            ))}
          </>}
        </div>
      ))}
      <h3 className="font-display text-xl text-[#412820] mb-2">Notifications ({unreadCount} unread)</h3>
      {sectionNotifications.length === 0 && <p className="text-sm text-[#684f43]">No notifications yet.</p>}
      {sectionNotifications.slice(0, 10).map(n => (
        <div key={n.id} className={`rounded-sm border border-[#d7c4aa] bg-[#fbf6eb] p-3 ${n.isRead ? '' : 'border-[#7f2433]'}`} onClick={() => {
          persistNotifications(notifications.map(x => x.id === n.id ? { ...x, isRead: true } : x))
        }}>
          <div className="flex items-center justify-between">
            <span className="font-semibold text-[#412820]">{n.title}</span>
            <span className="text-xs text-[#684f43]">{new Date(n.createdAt).toLocaleString()}</span>
          </div>
          <p className="text-sm text-[#684f43] truncate">{n.body}</p>
        </div>
      ))}
      {editing && <SectionForm initial={editing} onSave={updateSection} onCancel={() => setEditing(null)} />}
    </div>
  )
}

function SectionForm({ initial, onSave, onCancel }: { initial?: NewsSection; onSave: (s: NewsSection) => void; onCancel: () => void }) {
  const [title, setTitle] = useState(initial?.title || '')
  const [prompt, setPrompt] = useState(initial?.prompt || '')
  const [description, setDescription] = useState(initial?.description || '')
  return (
    <div className="rounded-sm border border-[#d7c4aa] bg-[#fbf6eb] p-4">
      <div className="flex flex-col gap-2">
        <input className={control} placeholder="Title" value={title} onChange={e => setTitle(e.target.value)} />
        <textarea className={control} placeholder="Prompt" rows={4} value={prompt} onChange={e => setPrompt(e.target.value)} />
        <input className={control} placeholder="Description (optional)" value={description} onChange={e => setDescription(e.target.value)} />
        <div className="flex justify-end gap-2">
          <button className={control} onClick={onCancel}>Cancel</button>
          <button className={control} disabled={!title.trim() || !prompt.trim()} onClick={() => {
            const now = new Date().toISOString()
            if (initial) onSave({ ...initial, title: title.trim(), prompt: prompt.trim(), description, updatedAt: now })
            else onSave({ id: uid(), title: title.trim(), description, prompt: prompt.trim(), enabled: true, createdAt: now, updatedAt: now, schedule: { frequency: 'daily', days: [], time: '08:00', enabled: false }, notify: false } as NewsSection)
          }}>Save</button>
        </div>
      </div>
    </div>
  )
}
