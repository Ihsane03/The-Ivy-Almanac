import {useState, useEffect, useMemo} from 'react'
import {Icon, Ivy, Sprig, control, uid, addDays, toDateStr, fromDateStr, fmt, dayDiff, loadJSON, saveJSON} from './shared'
import People, {loadPeople, loadPeopleSettings, birthdayOccurrences, type Person} from './people'
import News from './news'
import Wardrobe from './wardrobe'
import Wallet from './wallet'
import Sport from './sport'
import Meals from './meals'

const STORAGE_PERIOD='planner.period.v1'
const STORAGE_SECTIONS='planner.sections.v1'
const STORAGE_EVENTS='planner.events.v1'

const defaultSections=[{id:'relax',name:'Relax',color:'#7F2433'},{id:'work',name:'Work',color:'#174E64'},{id:'poly',name:'Poly',color:'#356B45'},{id:'islamic',name:'Islamic events',color:'#702963'},{id:'bills',name:'Bills',color:'#b07d3a'},{id:'exam',name:'Exam',color:'#66023c'}]
const repeatOptions=['none','daily','weekly','monthly','yearly'] as const
type Repeat=typeof repeatOptions[number]

interface Section{id:string;name:string;color:string}
interface PlanEvent{id:string;title:string;startDate:string;startTime:string;endTime:string;allDay:boolean;repeat:Repeat;repeatUntil:string|null;sectionId:string;exceptions?:string[];location:string;link:string;invitees:string}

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

export default function App(){
  const today=new Date()
  const defaultStart=toDateStr(new Date(today.getFullYear(),today.getMonth(),1))
  const defaultEnd=toDateStr(new Date(today.getFullYear(),today.getMonth()+1,0))
  const stored=loadPeriod()
  const [baseStart,setBaseStart]=useState(stored?.start??defaultStart)
  const [baseEnd,setBaseEnd]=useState(stored?.end??defaultEnd)
  const [offset,setOffset]=useState(0)
  const [selected,setSelected]=useState(0)
  const [dayModal,setDayModal]=useState(false)
  const [view,setView]=useState('Calendar')
  const [expanded,setExpanded]=useState(false)
  const [settings,setSettings]=useState(false)
  const [peopleSettingsTick,setPeopleSettingsTick]=useState(0)
  const [wardrobeSettingsTick,setWardrobeSettingsTick]=useState(0)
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
  const [evEndTime,setEvEndTime]=useState('10:00')
  const [evAllDay,setEvAllDay]=useState(false)
  const [evRepeat,setEvRepeat]=useState<Repeat>('none')
  const [evUntil,setEvUntil]=useState('')
  const [evSection,setEvSection]=useState(sections[0]?.id??'')
  const [evLocation,setEvLocation]=useState('')
  const [evLink,setEvLink]=useState('')
  const [evInvitees,setEvInvitees]=useState('')
  const [evMore,setEvMore]=useState(false)
  // section form
  const [secName,setSecName]=useState('')
  const [secColor,setSecColor]=useState('#7F2433')
  const [editingSec,setEditingSec]=useState<Section|null>(null)
  const [deletePrompt,setDeletePrompt]=useState<{event:PlanEvent;day:string}|null>(null)
  const [focusPersonId,setFocusPersonId]=useState<string|null>(null)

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

  // birthdays from the People module (generated yearly, never stored as events)
  const people=loadPeople()
  const peopleSettings=loadPeopleSettings()
  const birthdayDots=useMemo(()=>peopleSettings.showBirthdaysOnCalendar
    ? birthdayOccurrences(people,first,last).map(b=>({day:dayDiff(first,b.date),person:b.person as Person})).filter(b=>b.day>=0&&b.day<periodLength)
    : [],[people,peopleSettings.showBirthdaysOnCalendar,first,last,periodLength])
  const detailBirthdays=birthdayDots.filter(b=>b.day===selected)
  const openPerson=(id:string)=>{setFocusPersonId(id);setView('People')}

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
    setEvTitle('');setEvDate(toDateStr(today));setEvTime('09:00');setEvEndTime('10:00');setEvAllDay(false);setEvRepeat('none');setEvUntil('');setEvSection(sections[0]?.id??'');setEvLocation('');setEvLink('');setEvInvitees('');setEvMore(false);setEditingEvent(null)
  }
  const openNewEvent=()=>{resetEventForm();setEventModal(true)}
  const openEditEvent=(ev:PlanEvent)=>{
    setEditingEvent(ev);setEvTitle(ev.title);setEvDate(ev.startDate);setEvTime(ev.startTime);setEvEndTime(ev.endTime||'10:00');setEvAllDay(ev.allDay);setEvRepeat(ev.repeat);setEvUntil(ev.repeatUntil??'');setEvSection(ev.sectionId);setEvLocation(ev.location||'');setEvLink(ev.link||'');setEvInvitees(ev.invitees||'');setEvMore(!!(ev.location||ev.link||ev.invitees));setEventModal(true)
  }
  const saveEvent=()=>{
    if(!evTitle.trim()){return}
    const rec:PlanEvent={id:editingEvent?.id??uid(),title:evTitle.trim(),startDate:evDate,startTime:evAllDay?'':evTime,endTime:evAllDay?'':evEndTime,allDay:evAllDay,repeat:evRepeat,repeatUntil:evUntil||null,sectionId:evSection,exceptions:editingEvent?.exceptions??[],location:evLocation.trim(),link:evLink.trim(),invitees:evInvitees.trim()}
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
    <main className="min-w-0 flex-1 pb-14">
    <header className="relative isolate overflow-hidden border-b-[4px] border-double border-[#d5a16c] bg-[#7f2433] px-5 py-4 text-[#f9ecd4] sm:px-8 lg:px-10">
      <div className="pointer-events-none absolute inset-3 -z-10 border border-[#d5a16c]/40"/>
      <Ivy className="pointer-events-none absolute -right-3 -top-5 -z-10 w-40 rotate-180 text-[#d5a16c] opacity-35 sm:w-56"/>
      <Sprig className="absolute -bottom-4 right-1 -z-10 hidden h-auto w-36 -rotate-12 text-[#d5a16c] opacity-40 sm:block"/>
      <Sprig className="absolute bottom-1 right-28 -z-10 hidden h-auto w-28 rotate-[145deg] text-[#d5a16c] opacity-30 lg:block"/>
      <div className="mb-2 flex items-center gap-3 text-xs font-semibold uppercase tracking-[.24em]"><span className="text-[#f1c38e]">❦</span> The Ivy Almanac</div>
      <h1 className="font-display text-3xl leading-none sm:text-4xl">{view==='Calendar'?'Planning Calendar':view}</h1>
      <p className="mt-1 flex flex-wrap items-center gap-3 font-display text-base italic"><span className="text-[#f1c38e]">◇</span>{view==='Calendar'?range:'Personal life management dashboard'}<Sprig className="text-[#f1c38e]"/></p>
        {view==='Calendar'&&<button aria-label="Period settings" aria-expanded={settings} onClick={openSettings} className="absolute right-5 top-5 grid size-11 place-items-center rounded-full border border-[#e4bb8b] hover:bg-[#66023c] sm:right-8"><Icon name="Settings"/></button>}
        {view==='People'&&<button aria-label="People settings" onClick={()=>setPeopleSettingsTick(t=>t+1)} className="absolute right-5 top-5 grid size-11 place-items-center rounded-full border border-[#e4bb8b] hover:bg-[#66023c] sm:right-8"><Icon name="Settings"/></button>}
        {view==='Wardrobe'&&<button aria-label="Wardrobe settings" onClick={()=>setWardrobeSettingsTick(t=>t+1)} className="absolute right-5 top-5 grid size-11 place-items-center rounded-full border border-[#e4bb8b] hover:bg-[#66023c] sm:right-8"><Icon name="Settings"/></button>}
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
               <div className="border-t border-[#e0d0b9] pt-3">
                 <p className="mb-2 text-xs font-semibold uppercase tracking-[.12em] text-[#684f43]">Sections</p>
                 <ul className="flex flex-col gap-2">
                   {sections.map(s=><li key={s.id} className="flex items-center gap-2 rounded-sm border border-[#d7c4aa] bg-[#fffaf1] px-2 py-1">
                     <input type="color" className="h-7 w-7 cursor-pointer rounded border border-[#d9c5aa]" value={s.color} onChange={e=>{const next=sections.map(x=>x.id===s.id?{...x,color:e.target.value}:x);setSections(next);saveJSON(STORAGE_SECTIONS,next)}}/>
                     <input className="flex-1 border-none bg-transparent text-sm text-[#412820] focus:outline-none" defaultValue={s.name} onBlur={e=>{const v=e.target.value.trim();if(!v)return;const next=sections.map(x=>x.id===s.id?{...x,name:v}:x);setSections(next);saveJSON(STORAGE_SECTIONS,next)}}/>
                     <button className="text-xs text-[#b85c5c] hover:underline" onClick={()=>{const next=sections.filter(x=>x.id!==s.id);setSections(next);saveJSON(STORAGE_SECTIONS,next);const evNext=events.filter(e=>e.sectionId!==s.id);setEvents(evNext);saveJSON(STORAGE_EVENTS,evNext)}}><Icon name="Trash"/></button>
                   </li>)}
                 </ul>
                 <div className="mt-2 flex gap-2">
                   <input className={control} placeholder="New section" value={secName} onChange={e=>setSecName(e.target.value)}/>
                   <input type="color" className="h-11 w-11 cursor-pointer rounded-sm border border-[#d9c5aa]" value={secColor} onChange={e=>setSecColor(e.target.value)}/>
                   <button className={control} onClick={()=>{if(!secName.trim())return;const rec={id:uid(),name:secName.trim(),color:secColor};const next=[...sections,rec];setSections(next);saveJSON(STORAGE_SECTIONS,next);setSecName('')}}>Add</button>
                 </div>
               </div>
               <div className="flex justify-end gap-2"><button className={control} onClick={()=>setSettings(false)}>Cancel</button><button className={control} onClick={saveSettings}>Save changes</button></div>
             </div>
          </div>
        </div>}
        {view==='Calendar'?<>
           <div className="grid items-start gap-5 min-[1050px]:grid-cols-[minmax(0,1fr)_310px]">
             <div className="min-w-0">
             <div className="overflow-hidden rounded-sm border border-[#d7c4aa] bg-[#fbf6eb] shadow-[0_3px_12px_#592e2410]">
                <div className="flex items-center justify-between gap-2 border-b border-[#d7c4aa] bg-[#66023c] px-4 py-3 text-[#f9ecd4] sm:px-5"><div className="flex items-center gap-2"><button className="grid size-8 place-items-center rounded-full border border-[#e4bb8b] bg-[#7f2433] text-[#f9ecd4] hover:bg-[#66023c]" aria-label="Previous period" onClick={()=>navigate(offset-1)}><Icon name="Left"/></button><h2 className="font-display text-2xl sm:text-3xl">{fmt(first,{month:'long',year:'numeric'})}</h2><button className="grid size-8 place-items-center rounded-full border border-[#e4bb8b] bg-[#7f2433] text-[#f9ecd4] hover:bg-[#66023c]" aria-label="Next period" onClick={()=>navigate(offset+1)}><Icon name="Right"/></button></div><div className="flex items-center gap-2"><Sprig key={offset} className="hidden text-[#f1c38e] sm:block"/><span className="text-sm">{periodLength}-day period</span></div></div>
                <div className="grid grid-cols-7 border-b border-[#d7c4aa] bg-[#ede0cb]">{['Mon','Tue','Wed','Thu','Fri','Sat','Sun'].map(d=><div className="py-2.5 text-center text-sm font-semibold text-[#684f43]" key={d}>{d}</div>)}</div>
                <div className="grid grid-cols-7 gap-px bg-[#e0d1bc]">{Array.from({length:Math.ceil((lead+periodLength)/7)*7},(_,i)=>{
                  const n=i-lead, active=n===selected, inside=n>=0&&n<periodLength, day=addDays(first,n), dots=visibleOccurrences.filter(o=>o.day===n), bdDots=birthdayDots.filter(b=>b.day===n)
                  return inside?<button key={i} aria-label={`${fmt(day,{dateStyle:'full'})}, ${dots.length+bdDots.length} entries`} aria-pressed={active} onClick={()=>{setSelected(n);setDayModal(true)}} className={`relative flex min-h-[74px] flex-col items-start gap-2 p-1.5 text-left hover:bg-[#f0dfcd] focus-visible:z-10 sm:min-h-[82px] sm:p-2.5 ${active?'bg-[#f1dfd9] ring-1 ring-inset ring-[#7f2433]':'bg-[#fbf6eb]'}`}><span className={`grid size-7 place-items-center rounded-full font-display text-xl ${active?'bg-[#7f2433] text-white':''}`}>{day.getDate()}</span><span className="flex flex-wrap gap-1 px-0.5">{dots.map(o=><span key={o.event.id+o.day} className="size-2 rounded-full" style={{backgroundColor:sectionColor(o.event.sectionId)}}/>)}{bdDots.map(b=><span key={'bd'+b.person.id} className="size-2 rounded-full bg-[#d5a16c]"/>)}</span></button>:<div key={i} aria-hidden="true" className="bg-[#f1e7d7] p-2.5 font-display text-lg text-[#755e50]">{day.getDate()}</div>
                })}</div>
               </div>
           </div>
            </div>
         </>:view==='People'?<People focusPersonId={focusPersonId} onClearFocus={()=>setFocusPersonId(null)} settingsRequest={peopleSettingsTick}/>:view==='Wardrobe'?<Wardrobe settingsRequest={wardrobeSettingsTick}/>:view==='Wallet'?<Wallet/>:view==='Sport'?<Sport/>:view==='Meals'?<Meals/>:view==='News'?<News/>:<div className="rounded-sm border border-[#d7c4aa] bg-[#fbf6eb] p-6"><h2 className="font-display text-3xl">Linked {view.toLowerCase()}</h2><ul className="mt-4 space-y-3">{[...new Set(events.filter(e=>e.sectionId).map(e=>e.title))].map(item=><li key={item} className="border-b border-[#d7c4aa] pb-3">{item}</li>)}</ul></div>}
        {dayModal&&<div className="fixed inset-0 z-50 flex items-center justify-center bg-[#66023c]/40 p-4" onClick={()=>setDayModal(false)}>
      <div className="max-h-[90vh] w-full max-w-lg overflow-y-auto rounded-sm border border-[#d7c4aa] bg-[#fbf5e9] p-6 shadow-[0_8px_32px_#592e2430]" onClick={e=>e.stopPropagation()}>
        <div className="mb-4 flex items-center justify-between">
          <div><p className="text-sm font-semibold uppercase tracking-[.14em] text-[#7f2433]">{fmt(date,{weekday:'long'})}</p><h3 className="font-display text-3xl text-[#412820]">{fmt(date,{month:'long',day:'numeric'})}</h3></div>
          <button aria-label="Close" onClick={()=>setDayModal(false)} className="grid size-8 place-items-center rounded-full border border-[#e4bb8b] bg-[#7f2433] text-[#f9ecd4] hover:bg-[#66023c]">✕</button>
        </div>
        <div className="space-y-3">
          {detailOccurrences.length===0&&detailBirthdays.length===0&&<p className="py-4 text-sm text-[#684f43]">No entries for this day.</p>}
          {detailOccurrences.map(o=><article key={o.event.id+o.day} className="rounded-sm border border-[#e0d0b9] border-l-[3px] bg-[#fffaf1] px-3 py-3" style={{borderLeftColor:sectionColor(o.event.sectionId)}}><p className="text-xs font-bold uppercase tracking-[.12em]" style={{color:sectionColor(o.event.sectionId)}}>{sectionName(o.event.sectionId)}</p><h4 className="mt-1 font-display text-2xl leading-tight">{o.event.title}</h4><p className="mt-2 flex items-center gap-2 text-sm text-[#684f43]"><Icon name="Clock"/>{o.event.allDay?'All day':`${o.event.startTime}${o.event.endTime?` – ${o.event.endTime}`:''}`}{o.event.repeat!=='none'&&<span className="text-xs opacity-70">· repeats {o.event.repeat}{o.event.repeatUntil?` until ${o.event.repeatUntil}`:''}</span>}</p><div className="mt-2 flex gap-2"><button className="text-xs text-[#684f43] hover:underline" onClick={()=>{openEditEvent(o.event);setDayModal(false)}}><Icon name="Edit"/> Edit</button><button className="text-xs text-[#b85c5c] hover:underline" onClick={()=>requestDelete(o)}><Icon name="Trash"/> Delete</button></div></article>)}
          {detailBirthdays.map(b=><button key={'bd'+b.person.id} onClick={()=>{openPerson(b.person.id);setDayModal(false)}} className="block w-full rounded-sm border border-[#e0d0b9] border-l-[3px] border-l-[#d5a16c] bg-[#fffaf1] px-3 py-3 text-left hover:bg-[#f7eeda]"><p className="text-xs font-bold uppercase tracking-[.12em] text-[#b07d3a]">Birthday</p><h4 className="mt-1 flex items-center gap-2 font-display text-2xl leading-tight"><Icon name="Cake"/>{b.person.firstName} {b.person.lastName}</h4><p className="mt-1 text-xs text-[#684f43]">Open profile →</p></button>)}
        </div>
        <div className="mt-4 flex justify-end"><button className={control} onClick={()=>{resetEventForm();setEvDate(toDateStr(date));setEventModal(true);setDayModal(false)}}><Icon name="Plus"/> Add event</button></div>
      </div>
    </div>}
    <footer className="mt-7 flex items-center gap-4 text-[#66023c]"><span className="h-px flex-1 bg-[#d6bfa3]"/><Sprig className="text-[#356b45]"/><span aria-hidden="true">❦</span><Sprig className="-scale-x-100 text-[#356b45]"/><span className="h-px flex-1 bg-[#d6bfa3]"/></footer>
      </section>
    </main>
    <nav aria-label="Planner navigation" className="fixed inset-x-0 bottom-0 z-40 flex justify-around gap-1 border-t border-[#aa775b] bg-[#66023c] p-1 text-[#f9ecd4]">
      {['Calendar','People','Wardrobe','Wallet','Sport','Meals','News'].map(item=><button key={item} aria-current={view===item?'page':undefined} className={`flex min-h-10 flex-1 items-center justify-center gap-0.5 rounded-sm border px-0.5 py-1 text-[10px] flex-col ${view===item?'border-[#d5a16c] bg-[#7f2433]':'border-transparent hover:bg-[#702963]'}`} onClick={()=>setView(item)}><Icon name={item==='Sport'?'Dumbbell':item==='Meals'?'Utensils':item==='News'?'Mail':item}/>{item}</button>)}
    </nav>

    {eventModal&&<div className="fixed inset-0 z-50 flex items-center justify-center bg-[#66023c]/40 p-4" onClick={()=>{setEventModal(false);resetEventForm()}}>
      <div className="w-full max-w-lg rounded-sm border border-[#d7c4aa] bg-[#fbf5e9] p-6 shadow-[0_8px_32px_#592e2430]" onClick={e=>e.stopPropagation()}>
        <div className="mb-4 flex items-center justify-between">
          <h3 className="font-display text-2xl text-[#412820]">{editingEvent?'Edit Event':'Add Event'}</h3>
          <button aria-label="Close" onClick={()=>{setEventModal(false);resetEventForm()}} className="grid size-8 place-items-center rounded-full border border-[#e4bb8b] bg-[#7f2433] text-[#f9ecd4] hover:bg-[#66023c]">✕</button>
        </div>
        <div className="flex flex-col gap-3">
          <div className="flex flex-col gap-1"><label className="text-xs font-semibold uppercase tracking-[.12em] text-[#684f43]">Title</label><input className={control} value={evTitle} onChange={e=>setEvTitle(e.target.value)} placeholder="Event title"/></div>
           <div className="flex flex-col gap-1"><label className="text-xs font-semibold uppercase tracking-[.12em] text-[#684f43]">Start date</label><input type="date" className={control} value={evDate} onChange={e=>setEvDate(e.target.value)}/></div>
           <div className="flex items-center gap-2 text-sm"><label className="flex items-center gap-2 text-[#412820]"><input type="checkbox" checked={evAllDay} onChange={e=>setEvAllDay(e.target.checked)}/> All day</label></div>
           {!evAllDay&&<div className="flex gap-3">
             <div className="flex flex-1 flex-col gap-1"><label className="text-xs font-semibold uppercase tracking-[.12em] text-[#684f43]">Start time</label><input type="time" className={control} value={evTime} onChange={e=>setEvTime(e.target.value)}/></div>
             <div className="flex flex-1 flex-col gap-1"><label className="text-xs font-semibold uppercase tracking-[.12em] text-[#684f43]">End time</label><input type="time" className={control} value={evEndTime} onChange={e=>setEvEndTime(e.target.value)}/></div>
           </div>}
          <div className="flex flex-col gap-1"><label className="text-xs font-semibold uppercase tracking-[.12em] text-[#684f43]">Repeat</label><select className={control} value={evRepeat} onChange={e=>setEvRepeat(e.target.value as Repeat)}>{repeatOptions.map(r=><option key={r} value={r}>{r==='none'?'No repeat':`Every ${{daily:'day',weekly:'week',monthly:'month',yearly:'year'}[r]}`}</option>)}</select></div>
          {evRepeat!=='none'&&<div className="flex flex-col gap-1"><label className="text-xs font-semibold uppercase tracking-[.12em] text-[#684f43]">Repeat until</label><input type="date" className={control} value={evUntil} onChange={e=>setEvUntil(e.target.value)}/></div>}
          <div className="flex flex-col gap-1"><label className="text-xs font-semibold uppercase tracking-[.12em] text-[#684f43]">Section</label><select className={control} value={evSection} onChange={e=>setEvSection(e.target.value)}>{sections.map(s=><option key={s.id} value={s.id}>{s.name}</option>)}</select></div>
           <div className="flex flex-col gap-1">
             <button type="button" className="flex items-center gap-2 text-sm text-[#7f2433] hover:underline" onClick={()=>setEvMore(m=>!m)}><Icon name={evMore?'Left':'Right'}/> {evMore?'Hide':'More details'} </button>
             {evMore&&<>
               <div className="flex flex-col gap-1"><label className="text-xs font-semibold uppercase tracking-[.12em] text-[#684f43]">Location </label><input className={control} value={evLocation} onChange={e=>setEvLocation(e.target.value)} placeholder="Location"/></div>
               <div className="flex flex-col gap-1"><label className="text-xs font-semibold uppercase tracking-[.12em] text-[#684f43]">Link </label><input className={control} value={evLink} onChange={e=>setEvLink(e.target.value)} placeholder="https://…"/></div>
               <div className="flex flex-col gap-1"><label className="text-xs font-semibold uppercase tracking-[.12em] text-[#684f43]">Invitees </label><input className={control} value={evInvitees} onChange={e=>setEvInvitees(e.target.value)} placeholder="Names or emails (comma separated)"/></div>
               <p className="text-xs text-[#755e50]">Invitees are stored for now; sending calendar invites will be added later.</p>
             </>}
           </div>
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
