import {useState, useMemo, useEffect} from 'react'
import {Icon, Ivy, Sprig, control, uid, toDateStr, fromDateStr, fmt, addDays, dayDiff, loadJSON, saveJSON} from './shared'

export type InteractionType='In-person meeting'|'Phone call'|'Video call'|'Text message'|'Other'
export const interactionTypes:InteractionType[]=['In-person meeting','Phone call','Video call','Text message','Other']

export type GiftStatus='Idea'|'Considering'|'Planned'|'Purchased'
export const giftStatuses:GiftStatus[]=['Idea','Considering','Planned','Purchased']

export interface RelationshipType{id:string;name:string;createdAt:string;updatedAt:string}
export interface Person{id:string;firstName:string;lastName:string;profileImagePath:string;relationshipTypeId:string;birthday:string;email:string;phoneNumber:string;notes:string;createdAt:string;updatedAt:string}
export interface PersonInteraction{id:string;personId:string;interactionDate:string;interactionType:InteractionType;notes:string;createdAt:string;updatedAt:string}
export interface GiftIdea{id:string;personId:string;title:string;description:string;imagePath:string;url:string;estimatedPrice:string;status:GiftStatus;notes:string;createdAt:string;updatedAt:string}
export interface PeopleSettings{recentThresholdDays:number;upcomingBirthdayDays:number;showBirthdaysOnCalendar:boolean}

const STORAGE_PEOPLE='planner.people.v1'
const STORAGE_TYPES='planner.relationshipTypes.v1'
const STORAGE_INTERACTIONS='planner.interactions.v1'
const STORAGE_GIFTS='planner.gifts.v1'
const STORAGE_SETTINGS='planner.peopleSettings.v1'

const now=()=>new Date().toISOString()
const defaultTypes:RelationshipType[]=['Friend','Family','Colleague','Acquaintance','Other'].map(n=>({id:n.toLowerCase(),name:n,createdAt:now(),updatedAt:now()}))
const defaultSettings:PeopleSettings={recentThresholdDays:60,upcomingBirthdayDays:30,showBirthdaysOnCalendar:true}

export function loadPeople():Person[]{return loadJSON<Person[]>(STORAGE_PEOPLE,[])}
export function loadPeopleSettings():PeopleSettings{return loadJSON<PeopleSettings>(STORAGE_SETTINGS,defaultSettings)}

function birthdayInYear(birthday:string,year:number):Date{
  const b=fromDateStr(birthday)
  const lastDay=new Date(year,b.getMonth()+1,0).getDate()
  return new Date(year,b.getMonth(),Math.min(b.getDate(),lastDay))
}

export function birthdayOccurrences(people:Person[],first:Date,last:Date):{person:Person;date:Date}[]{
  const out:{person:Person;date:Date}[]=[]
  for(const p of people){
    if(!p.birthday)continue
    for(let y=first.getFullYear();y<=last.getFullYear();y++){
      const d=birthdayInYear(p.birthday,y)
      if(d>=first&&d<=last)out.push({person:p,date:d})
    }
  }
  return out
}

function nextBirthday(birthday:string,from:Date):{date:Date;days:number}{
  const base=new Date(from.getFullYear(),from.getMonth(),from.getDate())
  let next=birthdayInYear(birthday,base.getFullYear())
  if(next<base)next=birthdayInYear(birthday,base.getFullYear()+1)
  return {date:next,days:dayDiff(base,next)}
}

function ageOn(birthday:string,from:Date):number|null{
  if(!birthday)return null
  const b=fromDateStr(birthday)
  if(isNaN(b.getTime()))return null
  let age=from.getFullYear()-b.getFullYear()
  if(from.getMonth()<b.getMonth()||(from.getMonth()===b.getMonth()&&from.getDate()<b.getDate()))age--
  return age>=0&&age<130?age:null
}

function fullName(p:Person):string{return `${p.firstName} ${p.lastName}`.trim()||'Unnamed'}
function initials(p:Person):string{return `${p.firstName[0]??''}${p.lastName[0]??''}`.toUpperCase()||'?'}

const interactionIcon=(t:InteractionType)=>t==='In-person meeting'?'People':t==='Phone call'?'Phone':t==='Video call'?'Video':t==='Text message'?'Message':'Clock'

function Avatar({person,size=48}:{person:Person;size?:number}){
  return person.profileImagePath
    ? <img src={person.profileImagePath} alt="" width={size} height={size} className="shrink-0 rounded-full border border-[#d7c4aa] object-cover" style={{width:size,height:size}}/>
    : <span className="grid shrink-0 place-items-center rounded-full border border-[#d7c4aa] bg-[#ecdfc8] font-display text-[#7f2433]" style={{width:size,height:size,fontSize:size*0.38}}>{initials(person)}</span>
}

function Modal({title,onClose,children}:{title:string;onClose:()=>void;children:React.ReactNode}){
  return <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#66023c]/40 p-4" onClick={onClose}>
    <div className="max-h-[90vh] w-full max-w-lg overflow-y-auto rounded-sm border border-[#d7c4aa] bg-[#fbf5e9] p-6 shadow-[0_8px_32px_#592e2430]" onClick={e=>e.stopPropagation()}>
      <div className="mb-4 flex items-center justify-between">
        <h3 className="font-display text-2xl text-[#412820]">{title}</h3>
        <button aria-label="Close" onClick={onClose} className="grid size-8 place-items-center rounded-full border border-[#e4bb8b] bg-[#7f2433] text-[#f9ecd4] hover:bg-[#66023c]">✕</button>
      </div>
      {children}
    </div>
  </div>
}

const field='flex flex-col gap-1'
const label='text-xs font-semibold uppercase tracking-[.12em] text-[#684f43]'

export default function People({focusPersonId,onClearFocus,settingsRequest}:{focusPersonId?:string|null;onClearFocus?:()=>void;settingsRequest?:number}){
  const today=new Date()
  const [people,setPeople]=useState<Person[]>(()=>loadPeople())
  const [types,setTypes]=useState<RelationshipType[]>(()=>loadJSON<RelationshipType[]>(STORAGE_TYPES,defaultTypes))
  const [interactions,setInteractions]=useState<PersonInteraction[]>(()=>loadJSON<PersonInteraction[]>(STORAGE_INTERACTIONS,[]))
  const [gifts,setGifts]=useState<GiftIdea[]>(()=>loadJSON<GiftIdea[]>(STORAGE_GIFTS,[]))
  const [settings,setSettings]=useState<PeopleSettings>(()=>loadPeopleSettings())

  const [query,setQuery]=useState('')
  const [relFilter,setRelFilter]=useState('all')
  const [mode,setMode]=useState<'all'|'birthdays'|'no-interaction'|'not-seen'>('all')
  const [sortBy,setSortBy]=useState<'alpha'|'birthday'|'recent'|'longest'|'added'>('alpha')

  const [selectedId,setSelectedId]=useState<string|null>(focusPersonId??null)
  useEffect(()=>{if(focusPersonId){setSelectedId(focusPersonId)}},[focusPersonId])

  const [personModal,setPersonModal]=useState(false)
  const [editingPerson,setEditingPerson]=useState<Person|null>(null)
  const [interactionModal,setInteractionModal]=useState(false)
  const [editingInteraction,setEditingInteraction]=useState<PersonInteraction|null>(null)
  const [giftModal,setGiftModal]=useState(false)
  const [editingGift,setEditingGift]=useState<GiftIdea|null>(null)
  const [settingsOpen,setSettingsOpen]=useState(false)
  useEffect(()=>{if(settingsRequest) setSettingsOpen(true)},[settingsRequest])
  const [typesOpen,setTypesOpen]=useState(false)
  const [confirmDelete,setConfirmDelete]=useState<Person|null>(null)

  // person draft
  const [pFirst,setPFirst]=useState('');const [pLast,setPLast]=useState('');const [pImage,setPImage]=useState('')
  const [pRel,setPRel]=useState(types[0]?.id??'');const [pBirthday,setPBirthday]=useState('');const [pEmail,setPEmail]=useState('')
  const [pPhone,setPPhone]=useState('');const [pNotes,setPNotes]=useState('')
  // interaction draft
  const [iPerson,setIPerson]=useState('');const [iDate,setIDate]=useState(toDateStr(today));const [iType,setIType]=useState<InteractionType>('In-person meeting');const [iNotes,setINotes]=useState('')
  // gift draft
  const [gPerson,setGPerson]=useState('');const [gTitle,setGTitle]=useState('');const [gDesc,setGDesc]=useState('');const [gImage,setGImage]=useState('')
  const [gUrl,setGUrl]=useState('');const [gPrice,setGPrice]=useState('');const [gStatus,setGStatus]=useState<GiftStatus>('Idea');const [gNotes,setGNotes]=useState('')

  const typeName=(id:string)=>types.find(t=>t.id===id)?.name??'—'
  const personInteractions=(id:string)=>interactions.filter(i=>i.personId===id).sort((a,b)=>b.interactionDate.localeCompare(a.interactionDate))
  const lastTalked=(id:string):string|null=>{const l=personInteractions(id);return l[0]?.interactionDate??null}
  const lastSeen=(id:string):string|null=>{const l=personInteractions(id).find(i=>i.interactionType==='In-person meeting');return l?.interactionDate??null}

  const persistPeople=(n:Person[])=>{setPeople(n);saveJSON(STORAGE_PEOPLE,n)}
  const persistTypes=(n:RelationshipType[])=>{setTypes(n);saveJSON(STORAGE_TYPES,n)}
  const persistInteractions=(n:PersonInteraction[])=>{setInteractions(n);saveJSON(STORAGE_INTERACTIONS,n)}
  const persistGifts=(n:GiftIdea[])=>{setGifts(n);saveJSON(STORAGE_GIFTS,n)}
  const persistSettings=(n:PeopleSettings)=>{setSettings(n);saveJSON(STORAGE_SETTINGS,n)}

  const prettyDate=(s:string|null)=>s?fmt(fromDateStr(s),{month:'short',day:'numeric',year:'numeric'}):'Not recorded'

  // CRUD people
  const resetPersonForm=()=>{setPFirst('');setPLast('');setPImage('');setPRel(types[0]?.id??'');setPBirthday('');setPEmail('');setPPhone('');setPNotes('');setEditingPerson(null)}
  const openNewPerson=()=>{resetPersonForm();setPersonModal(true)}
  const openEditPerson=(p:Person)=>{setEditingPerson(p);setPFirst(p.firstName);setPLast(p.lastName);setPImage(p.profileImagePath);setPRel(p.relationshipTypeId);setPBirthday(p.birthday);setPEmail(p.email);setPPhone(p.phoneNumber);setPNotes(p.notes);setPersonModal(true)}
  const savePerson=()=>{
    if(!pFirst.trim())return
    const rec:Person={id:editingPerson?.id??uid(),firstName:pFirst.trim(),lastName:pLast.trim(),profileImagePath:pImage.trim(),relationshipTypeId:pRel,birthday:pBirthday,email:pEmail.trim(),phoneNumber:pPhone.trim(),notes:pNotes.trim(),createdAt:editingPerson?.createdAt??now(),updatedAt:now()}
    persistPeople(editingPerson?people.map(p=>p.id===editingPerson.id?rec:p):[...people,rec])
    setPersonModal(false);resetPersonForm()
  }
  const removePerson=(p:Person)=>{
    persistPeople(people.filter(x=>x.id!==p.id))
    persistInteractions(interactions.filter(i=>i.personId!==p.id))
    persistGifts(gifts.filter(g=>g.personId!==p.id))
    setConfirmDelete(null)
    if(selectedId===p.id){setSelectedId(null);onClearFocus?.()}
  }

  // interactions
  const openNewInteraction=(personId:string)=>{setEditingInteraction(null);setIPerson(personId);setIDate(toDateStr(today));setIType('In-person meeting');setINotes('');setInteractionModal(true)}
  const openEditInteraction=(i:PersonInteraction)=>{setEditingInteraction(i);setIPerson(i.personId);setIDate(i.interactionDate);setIType(i.interactionType);setINotes(i.notes);setInteractionModal(true)}
  const saveInteraction=()=>{
    if(!iPerson||!iDate)return
    const rec:PersonInteraction={id:editingInteraction?.id??uid(),personId:iPerson,interactionDate:iDate,interactionType:iType,notes:iNotes.trim(),createdAt:editingInteraction?.createdAt??now(),updatedAt:now()}
    persistInteractions(editingInteraction?interactions.map(x=>x.id===editingInteraction.id?rec:x):[...interactions,rec])
    setInteractionModal(false);setEditingInteraction(null)
  }
  const removeInteraction=(i:PersonInteraction)=>persistInteractions(interactions.filter(x=>x.id!==i.id))

  // gifts
  const openNewGift=(personId:string)=>{setEditingGift(null);setGPerson(personId);setGTitle('');setGDesc('');setGImage('');setGUrl('');setGPrice('');setGStatus('Idea');setGNotes('');setGiftModal(true)}
  const openEditGift=(g:GiftIdea)=>{setEditingGift(g);setGPerson(g.personId);setGTitle(g.title);setGDesc(g.description);setGImage(g.imagePath);setGUrl(g.url);setGPrice(g.estimatedPrice);setGStatus(g.status);setGNotes(g.notes);setGiftModal(true)}
  const saveGift=()=>{
    if(!gPerson||!gTitle.trim())return
    const rec:GiftIdea={id:editingGift?.id??uid(),personId:gPerson,title:gTitle.trim(),description:gDesc.trim(),imagePath:gImage.trim(),url:gUrl.trim(),estimatedPrice:gPrice.trim(),status:gStatus,notes:gNotes.trim(),createdAt:editingGift?.createdAt??now(),updatedAt:now()}
    persistGifts(editingGift?gifts.map(x=>x.id===editingGift.id?rec:x):[...gifts,rec])
    setGiftModal(false);setEditingGift(null)
  }
  const removeGift=(g:GiftIdea)=>persistGifts(gifts.filter(x=>x.id!==g.id))
  const cycleGiftStatus=(g:GiftIdea)=>{const next=giftStatuses[(giftStatuses.indexOf(g.status)+1)%giftStatuses.length];persistGifts(gifts.map(x=>x.id===g.id?{...x,status:next,updatedAt:now()}:x))}

  // relationship types
  const [tName,setTName]=useState('')
  const addType=()=>{if(!tName.trim())return;persistTypes([...types,{id:uid(),name:tName.trim(),createdAt:now(),updatedAt:now()}]);setTName('')}
  const renameType=(t:RelationshipType,name:string)=>{if(!name.trim())return;persistTypes(types.map(x=>x.id===t.id?{...x,name:name.trim(),updatedAt:now()}:x))}
  const removeType=(t:RelationshipType)=>{persistTypes(types.filter(x=>x.id!==t.id));persistPeople(people.map(p=>p.relationshipTypeId===t.id?{...p,relationshipTypeId:'',updatedAt:now()}:p));if(relFilter===t.id)setRelFilter('all')}

  // derived
  const upcomingBirthdays=useMemo(()=>people.filter(p=>p.birthday).map(p=>({p,nb:nextBirthday(p.birthday,today)})).filter(x=>x.nb.days<=settings.upcomingBirthdayDays),[people,settings.upcomingBirthdayDays])
  const noInteraction=useMemo(()=>people.filter(p=>lastTalked(p.id)===null),[people,interactions])
  const notSeen=useMemo(()=>people.filter(p=>{const ls=lastSeen(p.id);if(!ls)return true;return dayDiff(fromDateStr(ls),today)>settings.recentThresholdDays}),[people,interactions,settings.recentThresholdDays])

  const filtered=useMemo(()=>{
    const q=query.trim().toLowerCase()
    let list=people.filter(p=>{
      if(q&&!`${p.firstName} ${p.lastName}`.toLowerCase().includes(q))return false
      if(relFilter!=='all'&&p.relationshipTypeId!==relFilter)return false
      if(mode==='birthdays'&&!upcomingBirthdays.some(u=>u.p.id===p.id))return false
      if(mode==='no-interaction'&&!noInteraction.some(u=>u.id===p.id))return false
      if(mode==='not-seen'&&!notSeen.some(u=>u.id===p.id))return false
      return true
    })
    const lt=(id:string)=>lastTalked(id)
    list=[...list].sort((a,b)=>{
      if(sortBy==='alpha')return fullName(a).localeCompare(fullName(b))
      if(sortBy==='birthday')return nextBirthday(a.birthday||'2000-01-01',today).days-nextBirthday(b.birthday||'2000-01-01',today).days
      if(sortBy==='recent'){const x=lt(a.id),y=lt(b.id);if(!x&&!y)return 0;if(!x)return 1;if(!y)return -1;return y.localeCompare(x)}
      if(sortBy==='longest'){const x=lt(a.id),y=lt(b.id);if(!x&&!y)return 0;if(!x)return -1;if(!y)return 1;return x.localeCompare(y)}
      return b.createdAt.localeCompare(a.createdAt)
    })
    return list
  },[people,query,relFilter,mode,sortBy,interactions,upcomingBirthdays,noInteraction,notSeen])

  const selected=people.find(p=>p.id===selectedId)??null

  const summary=[{label:'People',value:people.length,icon:'People'},{label:'Friends',value:people.filter(p=>typeName(p.relationshipTypeId)==='Friend').length,icon:'Heart'},{label:'Family',value:people.filter(p=>typeName(p.relationshipTypeId)==='Family').length,icon:'People'},{label:'Upcoming birthdays',value:upcomingBirthdays.length,icon:'Cake'},{label:'No interactions yet',value:noInteraction.length,icon:'Message'}]

  // ---- Profile view ----
  if(selected){
    const selInteractions=personInteractions(selected.id)
    const selGifts=gifts.filter(g=>g.personId===selected.id)
    const lt=lastTalked(selected.id),ls=lastSeen(selected.id)
    const nb=selected.birthday?nextBirthday(selected.birthday,today):null
    const age=ageOn(selected.birthday,today)
    return <div className="flex flex-col gap-5">
      <button className={`${control} self-start`} onClick={()=>{setSelectedId(null);onClearFocus?.()}}><Icon name="Left"/> All people</button>
      <div className="overflow-hidden rounded-sm border border-[#d7c4aa] bg-[#fbf6eb] shadow-[0_3px_12px_#592e2410]">
        <div className="relative isolate overflow-hidden border-b border-[#d7c4aa] bg-[#ecdfc8] px-5 py-6 sm:px-7">
          <Ivy className="pointer-events-none absolute -right-6 -top-2 -z-10 w-40 rotate-180 text-[#356b45] opacity-40"/>
          <div className="flex flex-wrap items-center gap-4">
            <Avatar person={selected} size={72}/>
            <div className="min-w-0 flex-1">
              <h2 className="font-display text-4xl leading-none text-[#412820]">{fullName(selected)}</h2>
              <p className="mt-2 flex flex-wrap items-center gap-2 text-sm text-[#684f43]"><span className="rounded-full border border-[#d5a16c] px-2 py-0.5 text-xs font-semibold uppercase tracking-[.12em] text-[#7f2433]">{typeName(selected.relationshipTypeId)}</span>{selected.birthday&&<span className="flex items-center gap-1"><Icon name="Cake"/>{fmt(fromDateStr(selected.birthday),{month:'long',day:'numeric'})}{age!==null?` · ${age} yrs`:''}</span>}</p>
            </div>
            <button className={control} onClick={()=>openEditPerson(selected)}><Icon name="Edit"/> Edit profile</button>
          </div>
        </div>
        <div className="grid gap-4 p-5 sm:grid-cols-2 sm:p-6">
          <div className="rounded-sm border border-[#e0d0b9] bg-[#fffaf1] p-4">
            <p className={label}>Last time we talked</p><p className="mt-1 font-display text-2xl text-[#412820]">{prettyDate(lt)}</p>
          </div>
          <div className="rounded-sm border border-[#e0d0b9] bg-[#fffaf1] p-4">
            <p className={label}>Last time we saw each other</p><p className="mt-1 font-display text-2xl text-[#412820]">{prettyDate(ls)}</p>
          </div>
        </div>
        <div className="flex flex-wrap gap-2 border-t border-[#e0d0b9] px-5 py-4 sm:px-6">
          <button className={control} onClick={()=>openNewInteraction(selected.id)}><Icon name="Plus"/> Record interaction</button>
          {selected.phoneNumber&&<a className={control} href={`tel:${selected.phoneNumber}`}><Icon name="Phone"/> {selected.phoneNumber}</a>}
          {selected.email&&<a className={control} href={`mailto:${selected.email}`}><Icon name="Mail"/> Email</a>}
          {nb&&<span className="inline-flex items-center gap-2 rounded-sm border border-[#d5a16c] bg-[#f4ebdb] px-3 text-sm text-[#7f2433]"><Icon name="Cake"/> Birthday in {nb.days} {nb.days===1?'day':'days'}</span>}
        </div>
        {selected.notes&&<div className="border-t border-[#e0d0b9] px-5 py-4 text-sm text-[#5d453b] sm:px-6"><p className={label}>Notes</p><p className="mt-1 whitespace-pre-wrap">{selected.notes}</p></div>}
      </div>

      <div className="grid items-start gap-5 lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
        <div className="overflow-hidden rounded-sm border border-[#d7c4aa] bg-[#fbf6eb] shadow-[0_3px_12px_#592e2410]">
          <div className="flex items-center justify-between border-b border-[#d7c4aa] bg-[#66023c] px-4 py-3 text-[#f9ecd4]"><h3 className="font-display text-2xl">Interaction history</h3><button className="text-sm hover:underline" onClick={()=>openNewInteraction(selected.id)}>+ Add</button></div>
          <ul className="divide-y divide-[#e6d6bf]">
            {selInteractions.length===0&&<li className="px-4 py-6 text-sm text-[#684f43]">No interactions recorded yet.</li>}
            {selInteractions.map(i=><li key={i.id} className="flex items-start gap-3 px-4 py-3">
              <span className="mt-0.5 grid size-8 shrink-0 place-items-center rounded-full bg-[#ecdfc8] text-[#7f2433]"><Icon name={interactionIcon(i.interactionType)}/></span>
              <div className="min-w-0 flex-1">
                <p className="text-sm font-semibold text-[#412820]">{i.interactionType}</p>
                <p className="text-xs text-[#684f43]">{prettyDate(i.interactionDate)}</p>
                {i.notes&&<p className="mt-1 text-sm text-[#5d453b]">{i.notes}</p>}
              </div>
              <div className="flex gap-2 text-xs"><button className="text-[#684f43] hover:underline" onClick={()=>openEditInteraction(i)}><Icon name="Edit"/></button><button className="text-[#b85c5c] hover:underline" onClick={()=>removeInteraction(i)}><Icon name="Trash"/></button></div>
            </li>)}
          </ul>
        </div>

        <div className="overflow-hidden rounded-sm border border-[#d7c4aa] bg-[#fbf6eb] shadow-[0_3px_12px_#592e2410]">
          <div className="flex items-center justify-between border-b border-[#d7c4aa] bg-[#66023c] px-4 py-3 text-[#f9ecd4]"><h3 className="font-display text-2xl">Gift ideas</h3><button className="text-sm hover:underline" onClick={()=>openNewGift(selected.id)}>+ Add</button></div>
          <div className="grid gap-3 p-4 sm:grid-cols-2">
            {selGifts.length===0&&<p className="py-4 text-sm text-[#684f43] sm:col-span-2">No gift ideas yet.</p>}
            {selGifts.map(g=><article key={g.id} className="flex flex-col overflow-hidden rounded-sm border border-[#e0d0b9] bg-[#fffaf1]">
              {g.imagePath&&<img src={g.imagePath} alt="" className="h-28 w-full object-cover"/>}
              <div className="flex flex-1 flex-col gap-1 p-3">
                <div className="flex items-start justify-between gap-2"><h4 className="font-display text-xl leading-tight text-[#412820]">{g.title}</h4><button title="Change status" onClick={()=>cycleGiftStatus(g)} className={`shrink-0 rounded-full px-2 py-0.5 text-[10px] font-bold uppercase tracking-[.1em] ${g.status==='Purchased'?'bg-[#356b45] text-white':g.status==='Planned'?'bg-[#7f2433] text-white':g.status==='Considering'?'bg-[#d5a16c] text-[#412820]':'bg-[#ecdfc8] text-[#684f43]'}`}>{g.status}</button></div>
                {g.description&&<p className="text-sm text-[#5d453b]">{g.description}</p>}
                <div className="mt-auto flex items-center gap-3 pt-2 text-xs text-[#684f43]">
                  {g.estimatedPrice&&<span className="font-semibold text-[#7f2433]">${g.estimatedPrice}</span>}
                  {g.url&&<a href={g.url} target="_blank" rel="noreferrer" className="flex items-center gap-1 hover:underline"><Icon name="Link"/> Link</a>}
                  <span className="flex-1"/>
                  <button className="hover:underline" onClick={()=>openEditGift(g)}><Icon name="Edit"/></button>
                  <button className="text-[#b85c5c] hover:underline" onClick={()=>removeGift(g)}><Icon name="Trash"/></button>
                </div>
                {g.notes&&<p className="text-xs italic text-[#755e50]">{g.notes}</p>}
              </div>
            </article>)}
          </div>
        </div>
      </div>

      <button className="self-end text-xs text-[#b85c5c] hover:underline" onClick={()=>setConfirmDelete(selected)}>Delete this person</button>

      {personModal&&renderPersonModal()}
      {interactionModal&&renderInteractionModal()}
      {giftModal&&renderGiftModal()}
      {confirmDelete&&<Modal title="Delete person" onClose={()=>setConfirmDelete(null)}>
        <p className="mb-4 text-sm text-[#684f43]">Delete <span className="font-semibold text-[#412820]">{fullName(confirmDelete)}</span> along with their interactions and gift ideas? This cannot be undone.</p>
        <div className="flex justify-end gap-2"><button className={control} onClick={()=>setConfirmDelete(null)}>Cancel</button><button className={control} onClick={()=>removePerson(confirmDelete)}>Delete person</button></div>
      </Modal>}
    </div>
  }

  // ---- Dashboard view ----
  return <div className="flex flex-col gap-5">
    <div className="flex flex-wrap items-center justify-between gap-3">
      <div><h2 className="font-display text-3xl text-[#412820]">People in My Life</h2><p className="text-sm text-[#684f43]">A personal journal of the people who matter.</p></div>
      <div className="flex gap-2">
        <button className={control} onClick={()=>setSettingsOpen(true)}><Icon name="Settings"/> Settings</button>
        <button className={control} onClick={openNewPerson}><Icon name="Plus"/> Add person</button>
      </div>
    </div>

    <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">
      {summary.map(s=><div key={s.label} className="rounded-sm border border-[#d7c4aa] bg-[#fbf6eb] p-4 shadow-[0_3px_12px_#592e2410]">
        <div className="flex items-center gap-2 text-[#7f2433]"><Icon name={s.icon}/><span className="font-display text-3xl leading-none">{s.value}</span></div>
        <p className="mt-2 text-xs font-semibold uppercase tracking-[.1em] text-[#684f43]">{s.label}</p>
      </div>)}
    </div>

    <div className="flex flex-col gap-3 rounded-sm border border-[#d7c4aa] bg-[#fbf6eb] p-4 shadow-[0_3px_12px_#592e2410] sm:flex-row sm:items-center">
      <div className="relative flex-1">
        <span className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-[#755e50]"><Icon name="Search"/></span>
        <input className={`${control} w-full pl-10`} placeholder="Search by name…" value={query} onChange={e=>setQuery(e.target.value)}/>
      </div>
      <select className={control} value={relFilter} onChange={e=>setRelFilter(e.target.value)}><option value="all">All relationships</option>{types.map(t=><option key={t.id} value={t.id}>{t.name}</option>)}</select>
      <select className={control} value={mode} onChange={e=>setMode(e.target.value as typeof mode)}>
        <option value="all">Everyone</option>
        <option value="birthdays">Upcoming birthdays</option>
        <option value="no-interaction">No interactions</option>
        <option value="not-seen">Not seen in {settings.recentThresholdDays} days</option>
      </select>
      <select className={control} value={sortBy} onChange={e=>setSortBy(e.target.value as typeof sortBy)}>
        <option value="alpha">Name A–Z</option>
        <option value="birthday">Upcoming birthday</option>
        <option value="recent">Most recent interaction</option>
        <option value="longest">Longest since interaction</option>
        <option value="added">Recently added</option>
      </select>
    </div>

    {filtered.length===0
      ? <div className="rounded-sm border border-dashed border-[#d7c4aa] bg-[#fbf6eb] p-12 text-center text-[#684f43]"><Sprig className="mx-auto mb-2 w-16 text-[#356b45]"/><p>No people match your view.</p><button className={`${control} mt-4`} onClick={openNewPerson}><Icon name="Plus"/> Add your first person</button></div>
      : <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
        {filtered.map(p=>{
          const lt=lastTalked(p.id),ls=lastSeen(p.id)
          const nb=p.birthday?nextBirthday(p.birthday,today):null
          return <article key={p.id} className="flex flex-col overflow-hidden rounded-sm border border-[#d7c4aa] bg-[#fbf6eb] shadow-[0_3px_12px_#592e2410]">
            <button className="flex items-center gap-3 border-b border-[#e6d6bf] bg-[#ecdfc8]/60 p-4 text-left hover:bg-[#ecdfc8]" onClick={()=>setSelectedId(p.id)}>
              <Avatar person={p} size={52}/>
              <div className="min-w-0 flex-1">
                <h3 className="truncate font-display text-2xl leading-tight text-[#412820]">{fullName(p)}</h3>
                <span className="text-xs font-semibold uppercase tracking-[.1em] text-[#7f2433]">{typeName(p.relationshipTypeId)}</span>
              </div>
            </button>
            <div className="flex flex-1 flex-col gap-2 p-4 text-sm text-[#5d453b]">
              <p className="flex items-center gap-2"><Icon name="Message"/><span className="text-[#684f43]">Talked:</span> {prettyDate(lt)}</p>
              <p className="flex items-center gap-2"><Icon name="People"/><span className="text-[#684f43]">Seen:</span> {prettyDate(ls)}</p>
              {nb&&<p className="flex items-center gap-2 text-[#7f2433]"><Icon name="Cake"/> Birthday in {nb.days} {nb.days===1?'day':'days'}</p>}
            </div>
            <div className="flex gap-2 border-t border-[#e6d6bf] p-3 text-xs">
              <button className={`${control} flex-1`} onClick={()=>setSelectedId(p.id)}>Open</button>
              <button className={control} aria-label="Record interaction" onClick={()=>openNewInteraction(p.id)}><Icon name="Plus"/></button>
              <button className={control} aria-label="Edit person" onClick={()=>openEditPerson(p)}><Icon name="Edit"/></button>
            </div>
          </article>
        })}
      </div>}

    {personModal&&renderPersonModal()}
    {interactionModal&&renderInteractionModal()}
    {giftModal&&renderGiftModal()}
    {settingsOpen&&renderSettings()}
    {typesOpen&&renderTypes()}
    {confirmDelete&&<Modal title="Delete person" onClose={()=>setConfirmDelete(null)}>
      <p className="mb-4 text-sm text-[#684f43]">Delete <span className="font-semibold text-[#412820]">{fullName(confirmDelete)}</span> along with their interactions and gift ideas? This cannot be undone.</p>
      <div className="flex justify-end gap-2"><button className={control} onClick={()=>setConfirmDelete(null)}>Cancel</button><button className={control} onClick={()=>removePerson(confirmDelete)}>Delete person</button></div>
    </Modal>}
  </div>

  function renderPersonModal(){return <Modal title={editingPerson?'Edit person':'Add person'} onClose={()=>{setPersonModal(false);resetPersonForm()}}>
    <div className="flex flex-col gap-3">
      <div className="flex gap-3">
        <div className={`${field} flex-1`}><label className={label}>First name</label><input className={control} value={pFirst} onChange={e=>setPFirst(e.target.value)} placeholder="First name"/></div>
        <div className={`${field} flex-1`}><label className={label}>Last name</label><input className={control} value={pLast} onChange={e=>setPLast(e.target.value)} placeholder="Last name"/></div>
      </div>
      <div className="flex gap-3">
        <div className={`${field} flex-1`}><label className={label}>Relationship</label><select className={control} value={pRel} onChange={e=>setPRel(e.target.value)}><option value="">—</option>{types.map(t=><option key={t.id} value={t.id}>{t.name}</option>)}</select></div>
        <div className={`${field} flex-1`}><label className={label}>Birthday</label><input type="date" className={control} value={pBirthday} onChange={e=>setPBirthday(e.target.value)}/></div>
      </div>
      <div className="flex gap-3">
        <div className={`${field} flex-1`}><label className={label}>Phone </label><input className={control} value={pPhone} onChange={e=>setPPhone(e.target.value)} placeholder="Phone"/></div>
        <div className={`${field} flex-1`}><label className={label}>Email </label><input className={control} value={pEmail} onChange={e=>setPEmail(e.target.value)} placeholder="Email"/></div>
      </div>
      <div className={field}><label className={label}>Notes</label><textarea className={`${control} min-h-20`} value={pNotes} onChange={e=>setPNotes(e.target.value)} placeholder="General notes"/></div>
      <div className="flex justify-end gap-2"><button className={control} onClick={()=>{setPersonModal(false);resetPersonForm()}}>Cancel</button><button className={control} onClick={savePerson}>Save person</button></div>
    </div>
  </Modal>}

  function renderInteractionModal(){return <Modal title={editingInteraction?'Edit interaction':'Record interaction'} onClose={()=>{setInteractionModal(false);setEditingInteraction(null)}}>
    <div className="flex flex-col gap-3">
      <div className={field}><label className={label}>Person</label><select className={control} value={iPerson} onChange={e=>setIPerson(e.target.value)}>{people.map(p=><option key={p.id} value={p.id}>{fullName(p)}</option>)}</select></div>
      <div className="flex gap-3">
        <div className={`${field} flex-1`}><label className={label}>Date</label><input type="date" className={control} value={iDate} onChange={e=>setIDate(e.target.value)}/></div>
        <div className={`${field} flex-1`}><label className={label}>Type</label><select className={control} value={iType} onChange={e=>setIType(e.target.value as InteractionType)}>{interactionTypes.map(t=><option key={t} value={t}>{t}</option>)}</select></div>
      </div>
      <div className={field}><label className={label}>Notes</label><textarea className={`${control} min-h-20`} value={iNotes} onChange={e=>setINotes(e.target.value)}/></div>
      <div className="flex justify-end gap-2"><button className={control} onClick={()=>{setInteractionModal(false);setEditingInteraction(null)}}>Cancel</button><button className={control} onClick={saveInteraction}>Save interaction</button></div>
    </div>
  </Modal>}

  function renderGiftModal(){return <Modal title={editingGift?'Edit gift idea':'Add gift idea'} onClose={()=>{setGiftModal(false);setEditingGift(null)}}>
    <div className="flex flex-col gap-3">
      <div className={field}><label className={label}>Title</label><input className={control} value={gTitle} onChange={e=>setGTitle(e.target.value)} placeholder="Gift idea"/></div>
      <div className={field}><label className={label}>Description</label><textarea className={`${control} min-h-16`} value={gDesc} onChange={e=>setGDesc(e.target.value)}/></div>
      <div className={field}><label className={label}>Image (URL or path)</label><input className={control} value={gImage} onChange={e=>setGImage(e.target.value)} placeholder="https://…"/></div>
      <div className="flex gap-3">
        <div className={`${field} flex-1`}><label className={label}>Link</label><input className={control} value={gUrl} onChange={e=>setGUrl(e.target.value)} placeholder="https://…"/></div>
        <div className={`${field} flex-1`}><label className={label}>Est. price </label><input className={control} value={gPrice} onChange={e=>setGPrice(e.target.value)} placeholder="0.00"/></div>
      </div>
      <div className={field}><label className={label}>Status</label><select className={control} value={gStatus} onChange={e=>setGStatus(e.target.value as GiftStatus)}>{giftStatuses.map(s=><option key={s} value={s}>{s}</option>)}</select></div>
      <div className={field}><label className={label}>Notes</label><textarea className={`${control} min-h-16`} value={gNotes} onChange={e=>setGNotes(e.target.value)}/></div>
      <div className="flex justify-end gap-2"><button className={control} onClick={()=>{setGiftModal(false);setEditingGift(null)}}>Cancel</button><button className={control} onClick={saveGift}>Save gift</button></div>
    </div>
  </Modal>}

  function renderSettings(){return <Modal title="People settings" onClose={()=>setSettingsOpen(false)}>
    <div className="flex flex-col gap-4">
      <div className={field}><label className={label}>“Not seen recently” threshold (days)</label><input type="number" min={1} className={control} value={settings.recentThresholdDays} onChange={e=>persistSettings({...settings,recentThresholdDays:Math.max(1,Number(e.target.value)||1)})}/><p className="text-xs text-[#684f43]">People whose last in-person meeting is older than this appear in the “Not seen” filter.</p></div>
      <div className={field}><label className={label}>Upcoming birthday window (days)</label><input type="number" min={1} className={control} value={settings.upcomingBirthdayDays} onChange={e=>persistSettings({...settings,upcomingBirthdayDays:Math.max(1,Number(e.target.value)||1)})}/></div>
      <label className="flex items-center gap-2 text-sm text-[#412820]"><input type="checkbox" checked={settings.showBirthdaysOnCalendar} onChange={e=>persistSettings({...settings,showBirthdaysOnCalendar:e.target.checked})}/> Show birthdays on the calendar</label>
      <div className="flex justify-between gap-2"><button className={control} onClick={()=>{setSettingsOpen(false);setTypesOpen(true)}}><Icon name="Settings"/> Manage relationship types</button><button className={control} onClick={()=>setSettingsOpen(false)}>Done</button></div>
    </div>
  </Modal>}

  function renderTypes(){return <Modal title="Relationship types" onClose={()=>setTypesOpen(false)}>
    <div className="flex flex-col gap-3">
      <div className="flex gap-2"><input className={control} placeholder="New relationship type" value={tName} onChange={e=>setTName(e.target.value)}/><button className={control} onClick={addType}>Add</button></div>
      <ul className="flex flex-col gap-2">
        {types.map(t=><li key={t.id} className="flex items-center gap-2 rounded-sm border border-[#d7c4aa] bg-[#fffaf1] px-3 py-2">
          <input className="flex-1 border-none bg-transparent font-medium text-[#412820] focus:outline-none" defaultValue={t.name} onBlur={e=>renameType(t,e.target.value)}/>
          <span className="text-xs text-[#755e50]">{people.filter(p=>p.relationshipTypeId===t.id).length}</span>
          <button className="text-[#b85c5c] hover:underline" onClick={()=>removeType(t)}><Icon name="Trash"/></button>
        </li>)}
      </ul>
      <div className="flex justify-end"><button className={control} onClick={()=>setTypesOpen(false)}>Done</button></div>
    </div>
  </Modal>}
}