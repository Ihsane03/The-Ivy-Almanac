import { useState, useMemo } from 'react'
import { Icon, control, uid, loadJSON, saveJSON } from './shared'

const STORAGE_SECTIONS = 'planner.news.sections.v1'
const STORAGE_BRIEFINGS = 'planner.news.briefings.v1'

export interface NewsSchedule { frequency: 'daily' | 'weekly' | 'custom'; days: number[]; time: string; enabled: boolean; nextRunAt?: string; lastRunAt?: string }
export interface NewsSection { id: string; title: string; description?: string; prompt: string; icon?: string; enabled: boolean; createdAt: string; updatedAt: string; schedule: NewsSchedule; notify: boolean }
export interface NewsArticle { headline: string; summary: string; sourceName?: string; sourceUrl?: string; publishedAt?: string; imageUrl?: string; relevance?: string }
export interface NewsBriefing { id: string; sectionId: string; sectionTitle: string; summary: string; generatedAt: string; promptSnapshot: string; articles: NewsArticle[]; status: 'pending' | 'processing' | 'success' | 'failed'; error?: string; isRead: boolean }

function loadSections(): NewsSection[] { return loadJSON<NewsSection[]>(STORAGE_SECTIONS, []) }
function loadBriefings(): NewsBriefing[] { return loadJSON<NewsBriefing[]>(STORAGE_BRIEFINGS, []) }

// Mock provider abstraction (replace with real provider later)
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

export default function News() {
  const [sections, setSections] = useState<NewsSection[]>(() => loadSections())
  const [briefings, setBriefings] = useState<NewsBriefing[]>(() => loadBriefings())
  const [selected, setSelected] = useState<string | null>(null)
  const [creating, setCreating] = useState(false)
  const [editing, setEditing] = useState<NewsSection | null>(null)
  const [generating, setGenerating] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)

  const persistSections = (next: NewsSection[]) => { setSections(next); saveJSON(STORAGE_SECTIONS, next) }
  const persistBriefings = (next: NewsBriefing[]) => { setBriefings(next); saveJSON(STORAGE_BRIEFINGS, next) }

  const createSection = (s: NewsSection) => {
    persistSections([...sections, s])
    setCreating(false)
  }

  const updateSection = (s: NewsSection) => {
    const next = sections.map(x => x.id === s.id ? { ...s, updatedAt: new Date().toISOString() } : x)
    persistSections(next)
    setEditing(null)
  }

  const deleteSection = (id: string) => {
    persistSections(sections.filter(s => s.id !== id))
    persistBriefings(briefings.filter(b => b.sectionId !== id))
    if (selected === id) setSelected(null)
  }

  const generateNow = async (section: NewsSection) => {
    if (generating) return
    setGenerating(section.id)
    setError(null)
    const pending: NewsBriefing = { id: uid(), sectionId: section.id, sectionTitle: section.title, summary: '', generatedAt: new Date().toISOString(), promptSnapshot: section.prompt, articles: [], status: 'processing', isRead: false }
    persistBriefings([pending, ...briefings])
    try {
      const res = await mockProvider.generateBriefing(section.prompt)
      const done: NewsBriefing = { ...pending, summary: res.summary, articles: res.articles, status: 'success' }
      persistBriefings([done, ...briefings.filter(b => b.id !== pending.id)])
      const next = sections.map(s => s.id === section.id ? { ...s, updatedAt: new Date().toISOString() } : s)
      persistSections(next)
    } catch (e) {
      const failed: NewsBriefing = { ...pending, status: 'failed', error: String(e) }
      persistBriefings([failed, ...briefings.filter(b => b.id !== pending.id)])
      setError(String(e))
    } finally {
      setGenerating(null)
    }
  }

  const selectedSection = sections.find(s => s.id === selected)
  const sectionBriefings = useMemo(() => briefings.filter(b => b.sectionId === selected), [briefings, selected])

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
          <input type="checkbox" checked={selectedSection.notify} onChange={e => updateSection({ ...selectedSection, notify: e.target.checked })} /> Notify
        </label>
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
          <p className="text-xs text-[#684f43]">Note: scheduling runs on a backend. Frontend only stores config.</p>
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
