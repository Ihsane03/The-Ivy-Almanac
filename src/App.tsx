import {useState, useEffect, useMemo} from 'react'

const paths: Record<string,string> = {Calendar:'M3 6h18v15H3z M3 10h18 M7 3v5 M17 3v5',People:'M4 21v-3a4 4 0 0 1 4-4h4a4 4 0 0 1 4 4v3 M17 14a4 4 0 0 1 4 4v3 M14 7a4 4 0 1 1-8 0 4 4 0 0 1 8 0 M17 3a4 4 0 0 1 0 8',Wardrobe:'M9 6a3 3 0 1 1 4 3l-1 2 9 6v3H3v-3l9-6',Account:'M20 21a8 8 0 0 0-16 0 M16 7a4 4 0 1 1-8 0 4 4 0 0 1 8 0',Settings:'M10 3h4l1 3 3 1 3 3v4l-3 1-1 3-3 3h-4l-1-3-3-1-3-3v-4l3-1 1-3z M15 12a3 3 0 1 1-6 0 3 3 0 0 1 6 0',Left:'m15 5-7 7 7 7',Right:'m9 5 7 7-7 7',Filter:'M3 6h18 M6 12h12 M9 18h6',Clock:'M21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0 M12 7v5l3 2',Plus:'M12 5v14 M5 12h14',Trash:'M3 6h18 M8 6V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2 M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6',Edit:'M11 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7 M18.5 2.5a2.121 2.121 0 0 1 3 3L12 15l-4 1 1-4 9.5-9.5z'}
function Icon({name}:{name:string}){return <svg aria-hidden="true" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round"><path d={paths[name]}/></svg>}
function Ivy({className=''}:{className?:string}){return <svg aria-hidden="true" className={className} viewBox="0 0 260 170" fill="none"><path d="M8 164C48 124 23 69 98 77S188 59 250 7M63 83C87 60 87 29 119 14M139 78c22 9 49 11 75-8" stroke="currentColor" strokeWidth="1.4"/>{[[30,127,-65],[38,106,145],[54,86,-46],[76,77,130],[94,77,-40],[116,80,135],[141,76,-40],[165,67,105],[188,54,-45],[213,36,110],[231,21,-35],[91,49,-40],[105,27,25],[176,85,140],[201,78,100]].map(([x,y,r],i)=><g key={i} transform={`translate(${x} ${y}) rotate(${r})`}><path d="M0 0C-18 0-23-15-15-17c-2-7 8-8 14-4 4-7 9-9 11-10 1 9 7 13 5 20C13-3 5-1 0 0Z" fill="currentColor" fillOpacity={i%3===0?.86:.48}/><path d="M0 0 9-24M3-8l-13-7" stroke="currentColor" strokeWidth=".7"/></g>)}</svg>}
const addDays=(date:Date,n:number)=>new Date(date.getFullYear(),date.getMonth(),date.getDate()+n)
const toDateStr=(d:Date)=>`${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}-${String(d.getDate()).padStart(2,'0')}`
const fromDateStr=(s:string)=>{const [y,m,dd]=s.split('-').map(Number);return new Date(y,m-1,dd)}
const fmt=(date:Date,options:Intl.DateTimeFormatOptions)=>date.toLocaleDateString('en-US',options)
const dayDiff=(a:Date,b:Date)=>Math.round((b.getTime()-a.getTime())/86400000)
const control='inline-flex min-h-11 items-center justify-center gap-2 rounded-sm border border-[#d9c5aa] bg-[#fbf5e9] px-3 text-sm hover:bg-[#eddfca]'
const uid=()=>Math.random().toString(36).slice(2,10)+Date.now().toString(36)

const STORAGE_PERIOD='planner.period.v1'
const STORAGE_SECTIONS='planner.sections.v1'
const STORAGE_EVENTS='planner.events.v1'

const defaultSections=[{id:'social',name:'Social',color:'#7F2433'},{id:'errand',name:'Errand',color:'#174E64'},{id:'outfit',name:'Outfit',color:'#356B45'},{id:'personal',name:'Personal',color:'#702963'}]
const repeatOptions=['none','daily','weekly','monthly','yearly'] as const
type Repeat=typeof repeatOptions[number]

interface Section{id:string;name:string;color:string}
interface PlanEvent{id:string;title:string;startDate:string;startTime:string;repeat:Repeat;repeatUntil:string|null;sectionId:string;exceptions?:string[]}

function loadJSON<T>(key:string,fallback:T):T{try{const r=localStorage.getItem(key);if(!r)return fallback;return JSON.parse(r) as T}catch{return fallback}}
function saveJSON(key:string,v:any){localStorage.setItem(key,JSON.stringify(v))}

function loadPeriod():{start:string,end:string}|null{const v=loadJSON<{start:string,end:string}|null>(STORAGE_PERIOD,null);if(v&&typeof v.start==='string'&&typeof v.end==='string')return v;return null}

function nextOccurrence(d:Date,repeat:Repeat):Date{
  const nd=new Date(d)
  if(repeat==='daily')nd.setDate(nd.getDate()+1)
  else if(repeat==='weekly')nd.setDate(nd.getDate()+7)
  else if(repeat==='monthly')nd.setMonth(nd.getMonth()+1)
  else if(repeat==='yearly')nd.setFullYear(nd.getFullYear()+1)
  return nd
}

function eventOccurrences(ev:PlanEvent,first:Date,last:Date):Date[]{
  const out:Date[]=[]
  const start=fromDateStr(ev.startDate)
  const until=ev.repeatUntil?fromDateStr(ev.repeatUntil):last
  const ex=ev.exceptions??[]
  let cur=new Date(start)
  let guard=0
  while(cur<=last&&cur<=until&&guard++<1000){
    if(cur>=first&&!ex.includes(toDateStr(cur)))out.push(new Date(cur))
    if(ev.repeat==='none')break
    cur=nextOccurrence(cur,ev.repeat)
  }
  return out
}

function Sprig({className=''}:{className?:string}){
  return <svg aria-hidden="true" className={`pointer-events-none shrink-0 ${className}`} width="76" height="42" viewBox="0 0 76 42" fill="none">
    <path d="M4 34C24 37 36 23 72 18" stroke="currentColor" strokeWidth="1.2"/>
    {[[12,34,-57],[18,33,109],[24,31,-40],[30,29,100],[36,26,-36],[42,24,89],[48,22,-27],[54,21,80],[60,20,-5],[66,19,69]].map(([x,y,r],i)=>
      <g key={i} transform={`translate(${x} ${y}) rotate(${r})`}>
        <g className="motion-safe:animate-[ivy-turn_3s_ease-in-out_1]" style={{animationDelay:`${i*140}ms`}}>
          <path d="M0 0C-4-5-3-12 3-21 4-13 7-6 0 0Z" fill="currentColor"/>
          <path d="M0 0Q3-8 3-17" stroke="#E9DCC6" strokeOpacity=".75" strokeWidth=".55"/>
        </g>
      </g>)}
  </svg>
}

export default function App(){
  const today=new Date()
  const defaultStart=toDateStr(new Date(today.getFullYear(),today.getMonth(),1))
  const defaultEnd=toDateStr(new Date(today.getFullYear(),today.getMonth()+1,0))
  const stored=loadPeriod()
  const [baseStart,setBaseStart]=useState(stored?.start??defaultStart)
  const [baseEnd,setBaseEnd]=useState(stored?.end??defaultEnd)
  const [offset,setOffset]=useState(0)
  const [selected,setSelected]=useState(0)
  const [view,setView]=useState('Calendar')
  const [expanded,setExpanded]=useState(false)
  const [settings,setSettings]=useState(false)
  const [eventModal,setEventModal]=useState(false)
  const [sectionModal,setSectionModal]=useState(false)
  const [editingEvent,setEditingEvent]=useState<PlanEvent|null>(null)
  const [draftStart,setDraftStart]=useState(baseStart)
  const [draftEnd,setDraftEnd]=useState(baseEnd)
  const [error,setError]=useState('')

  const [sections,setSections]=useState<Section[]>(()=>loadJSON(STORAGE_SECTIONS,defaultSections))
  const [events,setEvents]=useState<PlanEvent[]>(()=>loadJSON(STORAGE_EVENTS,[]))

  // event form
  const [evTitle,setEvTitle]=useState('')
  const [evDate,setEvDate]=useState(toDateStr(today))
  const [evTime,setEvTime]=useState('09:00')
  const [evRepeat,setEvRepeat]=useState<Repeat>('none')
  const [evUntil,setEvUntil]=useState('')
  const [evSection,setEvSection]=useState(sections[0]?.id??'')
  // section form
  const [secName,setSecName]=useState('')
  const [secColor,setSecColor]=useState('#7F2433')
  const [editingSec,setEditingSec]=useState<Section|null>(null)
  const [deletePrompt,setDeletePrompt]=useState<{event:PlanEvent;day:string}|null>(null)

  const baseStartDate=useMemo(()=>fromDateStr(baseStart),[baseStart])
  const baseEndDate=useMemo(()=>fromDateStr(baseEnd),[baseEnd])
  const periodLength=useMemo(()=>Math.max(1,dayDiff(baseStartDate,baseEndDate)+1),[baseStartDate,baseEndDate])
  const first=useMemo(()=>addDays(baseStartDate,offset*periodLength),[baseStartDate,offset,periodLength])
  const last=useMemo(()=>addDays(baseEndDate,offset*periodLength),[baseEndDate,offset,periodLength])
  const date=useMemo(()=>addDays(first,selected),[first,selected])
  const lead=(first.getDay()+6)%7

  // map section id -> color
  const sectionColor=(id:string)=>sections.find(s=>s.id===id)?.color??'#7F2433'
  const sectionName=(id:string)=>sections.find(s=>s.id===id)?.name??id

  // expand events into occurrences within current period
  const visibleOccurrences=useMemo(()=>{
    const occs:{day:number;event:PlanEvent}[]=[]
    for(const ev of events){
      for(const d of eventOccurrences(ev,first,last)){
        const dayIndex=dayDiff(first,d)
        if(dayIndex>=0&&dayIndex<periodLength){
          occs.push({day:dayIndex,event:ev})
        }
      }
    }
    return occs
  },[events,first,last,periodLength])

  const detailOccurrences=visibleOccurrences.filter(o=>o.day===selected)

  const range=`${fmt(first,{month:'long',day:'numeric'})} — ${fmt(last,{month:'long',day:'numeric',year:'numeric'})}`

  useEffect(()=>{setSelected(0)},[offset,baseStart,baseEnd])

  const navigate=(n:number)=>setOffset(n)
  const openSettings=()=>{setDraftStart(baseStart);setDraftEnd(baseEnd);setError('');setSettings(true)}
  const saveSettings=()=>{
    if(!draftStart||!draftEnd){setError('Both dates are required.');return}
    const s=fromDateStr(draftStart), e=fromDateStr(draftEnd)
    if(isNaN(s.getTime())||isNaN(e.getTime())){setError('Both dates must be valid.');return}
    if(draftStart>draftEnd){setError('Start date cannot be later than end date.');return}
    setBaseStart(draftStart);setBaseEnd(draftEnd);setOffset(0);saveJSON(STORAGE_PERIOD,{start:draftStart,end:draftEnd});setSettings(false);setError('')
  }

  // event CRUD
  const resetEventForm=()=>{
    setEvTitle('');setEvDate(toDateStr(today));setEvTime('09:00');setEvRepeat('none');setEvUntil('');setEvSection(sections[0]?.id??'');setEditingEvent(null)
  }
  const openNewEvent=()=>{resetEventForm();setEventModal(true)}
  const openEditEvent=(ev:PlanEvent)=>{
    setEditingEvent(ev);setEvTitle(ev.title);setEvDate(ev.startDate);setEvTime(ev.startTime);setEvRepeat(ev.repeat);setEvUntil(ev.repeatUntil??'');setEvSection(ev.sectionId);setEventModal(true)
  }
  const saveEvent=()=>{
    if(!evTitle.trim()){return}
    const rec:PlanEvent={id:editingEvent?.id??uid(),title:evTitle.trim(),startDate:evDate,startTime:evTime,repeat:evRepeat,repeatUntil:evUntil||null,sectionId:evSection,exceptions:editingEvent?.exceptions??[]}
    if(editingEvent){setEvents(prev=>prev.map(e=>e.id===editingEvent.id?rec:e))}
    else{setEvents(prev=>[...prev,rec])}
    saveJSON(STORAGE_EVENTS,editingEvent?events.map(e=>e.id===editingEvent.id?rec:e):[...events,rec])
    setEventModal(false);resetEventForm()
  }
  const deleteSeries=(id:string)=>{
    const next=events.filter(e=>e.id!==id);setEvents(next);saveJSON(STORAGE_EVENTS,next)
  }
  const deleteSingle=(event:PlanEvent,day:string)=>{
    const next=events.map(e=>e.id===event.id?{...e,exceptions:[...(e.exceptions??[]),day]}:e)
    setEvents(next);saveJSON(STORAGE_EVENTS,next)
  }
  const requestDelete=(o:{day:number;event:PlanEvent})=>{
    if(o.event.repeat==='none'){deleteSeries(o.event.id);return}
    setDeletePrompt({event:o.event,day:toDateStr(addDays(first,o.day))})
  }
  const confirmDeleteSingle=()=>{if(deletePrompt){deleteSingle(deletePrompt.event,deletePrompt.day);setDeletePrompt(null)}}
  const confirmDeleteSeries=()=>{if(deletePrompt){deleteSeries(deletePrompt.event.id);setDeletePrompt(null)}}

  // section CRUD
  const resetSecForm=()=>{setSecName('');setSecColor('#7F2433');setEditingSec(null)}
  const openNewSection=()=>{resetSecForm();setSectionModal(true)}
  const openEditSection=(s:Section)=>{setEditingSec(s);setSecName(s.name);setSecColor(s.color);setSectionModal(true)}
  const saveSection=()=>{
    if(!secName.trim())return
    if(editingSec){
      const next=sections.map(s=>s.id===editingSec.id?{...s,name:secName.trim(),color:secColor}:s)
      setSections(next);saveJSON(STORAGE_SECTIONS,next)
    }else{
      const rec:Section={id:uid(),name:secName.trim(),color:secColor}
      const next=[...sections,rec];setSections(next);saveJSON(STORAGE_SECTIONS,next)
    }
    resetSecForm()
  }
  const deleteSection=(id:string)=>{
    const next=sections.filter(s=>s.id!==id);setSections(next);saveJSON(STORAGE_SECTIONS,next)
    // remove events in that section
    const evNext=events.filter(e=>e.sectionId!==id);setEvents(evNext);saveJSON(STORAGE_EVENTS,evNext)
  }

  const sectionNames=sections.map(s=>s.name)

  return <div className="min-h-screen lg:flex">
    <main className="min-w-0 flex-1">
      <header className="relative isolate overflow-hidden border-b-[4px] border-double border-[#d5a16c] bg-[#7f2433] px-5 py-10 text-[#f9ecd4] sm:px-10 lg:px-12">
        <div className="pointer-events-none absolute inset-3 -z-10 border border-[#d5a16c]/40"/>
        <Ivy className="pointer-events-none absolute -right-3 -top-5 -z-10 w-64 rotate-180 text-[#d5a16c] opacity-35 sm:w-96"/>
        <Sprig className="absolute -bottom-7 right-1 -z-10 hidden h-auto w-60 -rotate-12 text-[#d5a16c] opacity-40 sm:block"/>
        <Sprig className="absolute bottom-3 right-36 -z-10 hidden h-auto w-44 rotate-[145deg] text-[#d5a16c] opacity-30 lg:block"/>
        <div className="mb-5 flex items-center gap-3 text-sm font-semibold uppercase tracking-[.24em]"><span className="text-[#f1c38e]">❦</span> The Ivy Almanac</div>
        <h1 className="font-display text-5xl leading-none sm:text-7xl">{view==='Calendar'?'Planning Calendar':view}</h1>
        <p className="mt-4 flex flex-wrap items-center gap-3 font-display text-xl italic"><span className="text-[#f1c38e]">◇</span>{view==='Calendar'?range:'Personal life management dashboard'}<Sprig className="text-[#f1c38e]"/></p>
        {view==='Calendar'&&<button aria-label="Period settings" aria-expanded={settings} onClick={openSettings} className="absolute right-5 top-5 grid size-11 place-items-center rounded-full border border-[#e4bb8b] hover:bg-[#66023c] sm:right-8"><Icon name="Settings"/></button>}
      </header>
      {view==='Calendar'&&<div aria-hidden="true" className="relative h-11 overflow-hidden border-b border-[#d7c4aa] bg-[#f4ebdb] text-[#356b45]">
        <span className="absolute inset-x-0 top-[24px] h-px bg-[#356b45]/60"/>
        <div className="absolute top-0 left-1/2 flex -translate-x-1/2 items-center gap-4 bg-[#f4ebdb] px-4">
          <Sprig/><span className="text-[#66023c]">❦</span><Sprig className="-scale-x-100"/>
        </div>
      </div>}
      <section className="mx-auto max-w-[1600px] px-4 pb-8 pt-6 sm:px-8 lg:px-10">
        {settings&&<div className="fixed inset-0 z-50 flex items-center justify-center bg-[#66023c]/40 p-4" onClick={()=>setSettings(false)}>
          <div className="w-full max-w-md rounded-sm border border-[#d7c4aa] bg-[#fbf5e9] p-6 shadow-[0_8px_32px_#592e2430]" onClick={e=>e.stopPropagation()}>
            <div className="mb-4 flex items-center justify-between">
              <h3 className="font-display text-2xl text-[#412820]">Calendar Settings</h3>
              <button aria-label="Close settings" onClick={()=>setSettings(false)} className="grid size-8 place-items-center rounded-full border border-[#e4bb8b] bg-[#7f2433] text-[#f9ecd4] hover:bg-[#66023c]">✕</button>
            </div>
            <div className="flex flex-col gap-3">
              <div className="flex flex-col gap-1"><label htmlFor="pstart" className="text-xs font-semibold uppercase tracking-[.12em] text-[#684f43]">Period start date</label><input id="pstart" type="date" className={control} value={draftStart} onChange={e=>setDraftStart(e.target.value)}/></div>
              <div className="flex flex-col gap-1"><label htmlFor="pend" className="text-xs font-semibold uppercase tracking-[.12em] text-[#684f43]">Period end date</label><input id="pend" type="date" className={control} value={draftEnd} onChange={e=>setDraftEnd(e.target.value)}/></div>
              {error&&<p className="text-sm text-[#b85c5c]">{error}</p>}
              <p className="text-xs text-[#684f43]">Choose the first and last day of your personal planning period. The calendar displays only the dates within this range.</p>
              <div className="flex justify-end gap-2"><button className={control} onClick={()=>setSettings(false)}>Cancel</button><button className={control} onClick={saveSettings}>Save changes</button></div>
            </div>
          </div>
        </div>}
        {view==='Calendar'?<>
          <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
            <div className="flex gap-2"><button className={control} aria-label="Previous period" onClick={()=>navigate(offset-1)}><Icon name="Left"/></button><button className={control} onClick={()=>navigate(0)}>Current period</button><button className={control} aria-label="Next period" onClick={()=>navigate(offset+1)}><Icon name="Right"/></button></div>
            <div className="flex items-center gap-2"><button className={control} onClick={openNewEvent}><Icon name="Plus"/> Add event</button><button className={control} onClick={openNewSection}><Icon name="Settings"/> Sections</button></div>
          </div>
          <div className="grid items-start gap-5 min-[1050px]:grid-cols-[minmax(0,1fr)_310px]">
            <div className="min-w-0">
              <div className="overflow-hidden rounded-sm border border-[#d7c4aa] bg-[#fbf6eb] shadow-[0_3px_12px_#592e2410]">
                <div className="flex items-center justify-between gap-2 border-b border-[#d7c4aa] bg-[#66023c] px-4 py-3 text-[#f9ecd4] sm:px-5"><h2 className="font-display text-2xl sm:text-3xl">{fmt(first,{month:'long',year:'numeric'})}</h2><div className="flex items-center gap-2"><Sprig key={offset} className="hidden text-[#f1c38e] sm:block"/><span className="text-sm">{periodLength}-day period</span></div></div>
                <div className="grid grid-cols-7 border-b border-[#d7c4aa] bg-[#ede0cb]">{['Mon','Tue','Wed','Thu','Fri','Sat','Sun'].map(d=><div className="py-2.5 text-center text-sm font-semibold text-[#684f43]" key={d}>{d}</div>)}</div>
                <div className="grid grid-cols-7 gap-px bg-[#e0d1bc]">{Array.from({length:Math.ceil((lead+periodLength)/7)*7},(_,i)=>{
                  const n=i-lead, active=n===selected, inside=n>=0&&n<periodLength, day=addDays(first,n), dots=visibleOccurrences.filter(o=>o.day===n)
                  return inside?<button key={i} aria-label={`${fmt(day,{dateStyle:'full'})}, ${dots.length} entries`} aria-pressed={active} onClick={()=>setSelected(n)} className={`relative flex min-h-[74px] flex-col items-start gap-2 p-1.5 text-left hover:bg-[#f0dfcd] focus-visible:z-10 sm:min-h-[82px] sm:p-2.5 ${active?'bg-[#f1dfd9] ring-1 ring-inset ring-[#7f2433]':'bg-[#fbf6eb]'}`}><span className={`grid size-7 place-items-center rounded-full font-display text-xl ${active?'bg-[#7f2433] text-white':''}`}>{day.getDate()}</span><span className="flex flex-wrap gap-1 px-0.5">{dots.map(o=><span key={o.event.id+o.day} className="size-2 rounded-full" style={{backgroundColor:sectionColor(o.event.sectionId)}}/>)}</span></button>:<div key={i} aria-hidden="true" className="bg-[#f1e7d7] p-2.5 font-display text-lg text-[#755e50]">{day.getDate()}</div>
                })}</div>
              </div>
              <div className="mt-4 flex flex-wrap items-center gap-x-5 gap-y-2 text-sm text-[#5d453b]">{sections.map(s=><span className="flex items-center gap-2" key={s.id}><span className="size-2.5 rounded-full" style={{backgroundColor:s.color}}/>{s.name}</span>)}</div>
            </div>
            <aside aria-label="Selected day details" className="overflow-hidden rounded-sm border border-[#d7c4aa] bg-[#fbf6eb] shadow-[0_3px_12px_#592e2410]">
              <div className="relative isolate overflow-hidden border-b border-[#d7c4aa] bg-[#ecdfc8] px-5 py-4"><Ivy className="pointer-events-none absolute -right-4 -top-1 -z-10 w-32 rotate-180 text-[#356b45] opacity-60"/><p className="text-sm font-semibold uppercase tracking-[.14em] text-[#7f2433]">{fmt(date,{weekday:'long'})}</p><h2 className="mt-1 font-display text-4xl">{fmt(date,{month:'long',day:'numeric'})}</h2><p className="mt-1 text-sm text-[#684f43]">{detailOccurrences.length} {detailOccurrences.length===1?'entry':'entries'} planned</p></div>
              <div className="space-y-3 p-4">{detailOccurrences.length===0&&<p className="py-4 text-sm text-[#684f43]">No entries for this day.</p>}{detailOccurrences.map(o=><article key={o.event.id+o.day} className="rounded-sm border border-[#e0d0b9] border-l-[3px] bg-[#fffaf1] px-3 py-3" style={{borderLeftColor:sectionColor(o.event.sectionId)}}><p className="text-xs font-bold uppercase tracking-[.12em]" style={{color:sectionColor(o.event.sectionId)}}>{sectionName(o.event.sectionId)}</p><h3 className="mt-1 font-display text-2xl leading-tight">{o.event.title}</h3><p className="mt-2 flex items-center gap-2 text-sm text-[#684f43]"><Icon name="Clock"/>{o.event.startTime}{o.event.repeat!=='none'&&<span className="text-xs opacity-70">· repeats {o.event.repeat}{o.event.repeatUntil?` until ${o.event.repeatUntil}`:''}</span>}</p><div className="mt-2 flex gap-2"><button className="text-xs text-[#684f43] hover:underline" onClick={()=>openEditEvent(o.event)}><Icon name="Edit"/> Edit</button><button className="text-xs text-[#b85c5c] hover:underline" onClick={()=>requestDelete(o)}><Icon name="Trash"/> Delete</button></div></article>)}</div>
            </aside>
          </div>
        </>:<div className="rounded-sm border border-[#d7c4aa] bg-[#fbf6eb] p-6"><h2 className="font-display text-3xl">{view==='Account'?'Planner preferences':`Linked ${view.toLowerCase()}`}</h2>{view==='Account'?<><p className="my-3">This planner is a preview. Settings reset when you reload.</p><button className={control} onClick={()=>setSettings(!settings)}>Period settings</button></>:<ul className="mt-4 space-y-3">{[...new Set(events.filter(e=>e.sectionId&&(view==='Wardrobe'?false:true)).map(e=>e.title))].map(item=><li key={item} className="border-b border-[#d7c4aa] pb-3">{item}</li>)}</ul>}</div>}
        <footer className="mt-7 flex items-center gap-4 text-[#66023c]"><span className="h-px flex-1 bg-[#d6bfa3]"/><Sprig className="text-[#356b45]"/><span aria-hidden="true">❦</span><Sprig className="-scale-x-100 text-[#356b45]"/><span className="h-px flex-1 bg-[#d6bfa3]"/></footer>
      </section>
    </main>
    <nav aria-label="Planner navigation" className={`flex shrink-0 justify-around gap-1 border-t border-[#aa775b] bg-[#66023c] p-2 text-[#f9ecd4] lg:sticky lg:top-0 lg:h-screen lg:flex-col lg:justify-start lg:border-l lg:border-t-0 lg:pt-5 ${expanded?'lg:w-44':'lg:w-24'}`}>
      <button aria-label={expanded?'Collapse navigation':'Expand navigation'} aria-expanded={expanded} className="mx-auto mb-3 hidden size-11 place-items-center rounded-sm border border-[#a97767] hover:bg-[#7f2433] lg:grid" onClick={()=>setExpanded(!expanded)}><Icon name={expanded?'Right':'Left'}/></button>
      {['Calendar','People','Wardrobe','Account'].map(item=><button key={item} aria-current={view===item?'page':undefined} className={`flex min-h-14 flex-1 items-center justify-center gap-1 rounded-sm border px-1 py-2 text-sm lg:flex-none ${expanded?'lg:flex-row lg:justify-start lg:gap-3 lg:px-3':''} flex-col ${view===item?'border-[#d5a16c] bg-[#7f2433]':'border-transparent hover:bg-[#702963]'}`} onClick={()=>setView(item)}><Icon name={item}/>{item}</button>)}
      <div aria-hidden="true" className="mt-auto hidden pb-4 text-center text-2xl text-[#e9ba86] lg:block"><Sprig className="mx-auto mb-2 w-full max-w-[76px] -rotate-12"/>❦</div>
    </nav>

    {eventModal&&<div className="fixed inset-0 z-50 flex items-center justify-center bg-[#66023c]/40 p-4" onClick={()=>{setEventModal(false);resetEventForm()}}>
      <div className="w-full max-w-lg rounded-sm border border-[#d7c4aa] bg-[#fbf5e9] p-6 shadow-[0_8px_32px_#592e2430]" onClick={e=>e.stopPropagation()}>
        <div className="mb-4 flex items-center justify-between">
          <h3 className="font-display text-2xl text-[#412820]">{editingEvent?'Edit Event':'Add Event'}</h3>
          <button aria-label="Close" onClick={()=>{setEventModal(false);resetEventForm()}} className="grid size-8 place-items-center rounded-full border border-[#e4bb8b] bg-[#7f2433] text-[#f9ecd4] hover:bg-[#66023c]">✕</button>
        </div>
        <div className="flex flex-col gap-3">
          <div className="flex flex-col gap-1"><label className="text-xs font-semibold uppercase tracking-[.12em] text-[#684f43]">Title</label><input className={control} value={evTitle} onChange={e=>setEvTitle(e.target.value)} placeholder="Event title"/></div>
          <div className="flex gap-3">
            <div className="flex flex-1 flex-col gap-1"><label className="text-xs font-semibold uppercase tracking-[.12em] text-[#684f43]">Start date</label><input type="date" className={control} value={evDate} onChange={e=>setEvDate(e.target.value)}/></div>
            <div className="flex flex-1 flex-col gap-1"><label className="text-xs font-semibold uppercase tracking-[.12em] text-[#684f43]">Start time</label><input type="time" className={control} value={evTime} onChange={e=>setEvTime(e.target.value)}/></div>
          </div>
          <div className="flex flex-col gap-1"><label className="text-xs font-semibold uppercase tracking-[.12em] text-[#684f43]">Repeat</label><select className={control} value={evRepeat} onChange={e=>setEvRepeat(e.target.value as Repeat)}>{repeatOptions.map(r=><option key={r} value={r}>{r==='none'?'No repeat':`Every ${{daily:'day',weekly:'week',monthly:'month',yearly:'year'}[r]}`}</option>)}</select></div>
          {evRepeat!=='none'&&<div className="flex flex-col gap-1"><label className="text-xs font-semibold uppercase tracking-[.12em] text-[#684f43]">Repeat until</label><input type="date" className={control} value={evUntil} onChange={e=>setEvUntil(e.target.value)}/></div>}
          <div className="flex flex-col gap-1"><label className="text-xs font-semibold uppercase tracking-[.12em] text-[#684f43]">Section</label><select className={control} value={evSection} onChange={e=>setEvSection(e.target.value)}>{sections.map(s=><option key={s.id} value={s.id}>{s.name}</option>)}</select></div>
          <div className="flex justify-end gap-2"><button className={control} onClick={()=>{setEventModal(false);resetEventForm()}}>Cancel</button><button className={control} onClick={saveEvent}>Save event</button></div>
        </div>
      </div>
    </div>}

    {sectionModal&&<div className="fixed inset-0 z-50 flex items-center justify-center bg-[#66023c]/40 p-4" onClick={()=>{setSectionModal(false);resetSecForm()}}>
      <div className="w-full max-w-lg rounded-sm border border-[#d7c4aa] bg-[#fbf5e9] p-6 shadow-[0_8px_32px_#592e2430]" onClick={e=>e.stopPropagation()}>
        <div className="mb-4 flex items-center justify-between">
          <h3 className="font-display text-2xl text-[#412820]">Manage Sections</h3>
          <button aria-label="Close" onClick={()=>{setSectionModal(false);resetSecForm()}} className="grid size-8 place-items-center rounded-full border border-[#e4bb8b] bg-[#7f2433] text-[#f9ecd4] hover:bg-[#66023c]">✕</button>
        </div>
        <div className="mb-4 flex gap-2">
          <input className={control} placeholder="Section name" value={secName} onChange={e=>setSecName(e.target.value)}/>
          <input type="color" className="h-11 w-11 cursor-pointer rounded-sm border border-[#d9c5aa]" value={secColor} onChange={e=>setSecColor(e.target.value)}/>
          <button className={control} onClick={saveSection}>{editingSec?'Update':'Add'}</button>
          {editingSec&&<button className={control} onClick={resetSecForm}>Cancel</button>}
        </div>
        <ul className="flex flex-col gap-2">
          {sections.map(s=><li key={s.id} className="flex items-center gap-3 rounded-sm border border-[#d7c4aa] bg-[#fffaf1] px-3 py-2">
            <span className="size-4 rounded-full" style={{backgroundColor:s.color}}/>
            <span className="flex-1 font-medium text-[#412820]">{s.name}</span>
            <button className="text-xs text-[#684f43] hover:underline" onClick={()=>openEditSection(s)}><Icon name="Edit"/></button>
            <button className="text-xs text-[#b85c5c] hover:underline" onClick={()=>deleteSection(s.id)}><Icon name="Trash"/></button>
          </li>)}
        </ul>
      </div>
    </div>}

    {deletePrompt&&<div className="fixed inset-0 z-50 flex items-center justify-center bg-[#66023c]/40 p-4" onClick={()=>setDeletePrompt(null)}>
      <div className="w-full max-w-md rounded-sm border border-[#d7c4aa] bg-[#fbf5e9] p-6 shadow-[0_8px_32px_#592e2430]" onClick={e=>e.stopPropagation()}>
        <div className="mb-4 flex items-center justify-between">
          <h3 className="font-display text-2xl text-[#412820]">Delete repeating event</h3>
          <button aria-label="Close" onClick={()=>setDeletePrompt(null)} className="grid size-8 place-items-center rounded-full border border-[#e4bb8b] bg-[#7f2433] text-[#f9ecd4] hover:bg-[#66023c]">✕</button>
        </div>
        <p className="mb-4 text-sm text-[#684f43]"><span className="font-semibold text-[#412820]">{deletePrompt.event.title}</span> repeats {deletePrompt.event.repeat}. Do you want to delete only the occurrence on {deletePrompt.day}, or the entire series?</p>
        <div className="flex flex-col gap-2">
          <button className={control} onClick={confirmDeleteSingle}>Delete this occurrence</button>
          <button className={control} onClick={confirmDeleteSeries}>Delete entire series</button>
          <div className="flex justify-end"><button className={control} onClick={()=>setDeletePrompt(null)}>Cancel</button></div>
        </div>
      </div>
    </div>}
  </div>
}
