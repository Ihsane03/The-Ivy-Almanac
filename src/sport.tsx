import {useState, useMemo, useEffect} from 'react'
import {Icon, Sprig, control, uid, fmt, toDateStr, fromDateStr, loadJSON, saveJSON} from './shared'

export interface MuscleGroup{id:string;name:string}
export interface ExerciseType{id:string;name:string}
export interface Exercise{id:string;name:string;description:string;imageUrl:string;muscleGroupIds:string[];typeId:string;equipment:string;notes:string;createdAt:string;updatedAt:string;archived:boolean}
export interface WorkoutSet{id:string;workoutExerciseId:string;setNumber:number;weightGrams:number;reps:number;notes:string}
export interface WorkoutExercise{id:string;sessionId:string;exerciseId:string;displayOrder:number;notes:string}
export interface WorkoutSession{id:string;name:string;date:string;startTime:string;duration:number;notes:string;difficulty:string;createdAt:string;updatedAt:string}
export interface TemplateExercise{id:string;templateId:string;exerciseId:string;displayOrder:number;suggestedSets:number;minReps:number;maxReps:number;restSeconds:number}
export interface WorkoutTemplate{id:string;name:string;description:string;createdAt:string;updatedAt:string}
export interface SportData{
  muscleGroups:MuscleGroup[];exerciseTypes:ExerciseType[];exercises:Exercise[];sessions:WorkoutSession[];workoutExercises:WorkoutExercise[];sets:WorkoutSet[];templates:WorkoutTemplate[];templateExercises:TemplateExercise[];
}

const KEY='planner.sport.v1'
const now=()=>new Date().toISOString()

const defaultMG:MuscleGroup[]=['Chest','Back','Shoulders','Arms','Legs','Glutes','Core'].map(n=>({id:n.toLowerCase(),name:n}))
const defaultTypes:ExerciseType[]=['Strength','Cardio','Flexibility','Mobility'].map(n=>({id:n.toLowerCase(),name:n}))

function defaultData():SportData{
  return {muscleGroups:defaultMG,exerciseTypes:defaultTypes,exercises:[],sessions:[],workoutExercises:[],sets:[],templates:[],templateExercises:[]}
}

const field='flex flex-col gap-1'
const label='text-xs font-semibold uppercase tracking-[.12em] text-[#684f43]'

function Modal({title,onClose,children,wide=false}:{title:string;onClose:()=>void;children:React.ReactNode;wide?:boolean}){
  return <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#66023c]/40 p-4" onClick={onClose}>
    <div className={`max-h-[92vh] w-full ${wide?'max-w-3xl':'max-w-lg'} overflow-y-auto rounded-sm border border-[#d7c4aa] bg-[#fbf5e9] p-6 shadow-[0_8px_32px_#592e2430]`} onClick={e=>e.stopPropagation()}>
      <div className="mb-4 flex items-center justify-between"><h3 className="font-display text-2xl text-[#412820]">{title}</h3><button aria-label="Close" onClick={onClose} className="grid size-8 place-items-center rounded-full border border-[#e4bb8b] bg-[#7f2433] text-[#f9ecd4] hover:bg-[#66023c]">✕</button></div>
      {children}
    </div>
  </div>
}

// progress helpers
function e1rm(weightKg:number,reps:number){return weightKg*(1+reps/30)}
function bestForExercise(data:SportData,exerciseId:string){
  const ses=data.workoutExercises.filter(we=>we.exerciseId===exerciseId).map(we=>data.sessions.find(s=>s.id===we.sessionId)).filter(Boolean) as WorkoutSession[]
  const sets=data.sets.filter(s=>data.workoutExercises.some(we=>we.id===s.workoutExerciseId&&we.exerciseId===exerciseId))
  if(sets.length===0)return null
  const maxWeight=Math.max(...sets.map(s=>s.weightGrams))
  const repsAtMax=Math.max(...sets.filter(s=>s.weightGrams===maxWeight).map(s=>s.reps))
  let bestE=0,bestSet:WorkoutSet|null=null
  for(const s of sets){const e=e1rm(s.weightGrams/1000,s.reps);if(e>bestE){bestE=e;bestSet=s}}
  const bestSessionId=bestSet?data.workoutExercises.find(we=>we.id===bestSet!.workoutExerciseId)?.sessionId:null
  const bestDate=bestSessionId?data.sessions.find(s=>s.id===bestSessionId)?.date??null:null
  const maxWeightSessionId=data.workoutExercises.find(we=>we.id===sets.find(s=>s.weightGrams===maxWeight)!.workoutExerciseId)?.sessionId
  const maxWeightDate=maxWeightSessionId?data.sessions.find(s=>s.id===maxWeightSessionId)?.date??null:null
  return {maxWeightGrams:maxWeight,repsAtMax,maxWeightDate,bestE1rm:bestE,bestE1rmDate:bestDate,totalSets:sets.length,volume:sets.reduce((s,x)=>s+(x.weightGrams/1000)*x.reps,0)}
}

export default function Sport(){
  const [data,setData]=useState<SportData>(()=>loadJSON<SportData>(KEY,defaultData()))
  useEffect(()=>saveJSON(KEY,data),[data])
  const up=(fn:(d:SportData)=>SportData)=>setData(prev=>fn(prev))

  const [view,setView]=useState<'overview'|'library'|'workout'|'history'|'templates'|'progress'>('overview')
  const [modal,setModal]=useState<{type:string;id?:string}|null>(null)
  const [d,setD]=useState<Record<string,string>>({})
  const [confirm,setConfirm]=useState<{fn:()=>void;label:string}|null>(null)
  const [selectedExercise,setSelectedExercise]=useState<string|null>(null)
  const [activeSession,setActiveSession]=useState<string|null>(null)
  const [timer,setTimer]=useState(0);const [timerRunning,setTimerRunning]=useState(false)
  useEffect(()=>{if(!timerRunning)return;const id=setInterval(()=>setTimer(t=>t>0?t-1:0),1000);return ()=>clearInterval(id)},[timerRunning])

  const setDk=(k:string,v:string)=>setD(p=>({...p,[k]:v}))
  const openModal=(type:string,item?:any)=>{
    const base:Record<string,string>={}
    if(type==='exercise')Object.assign(base,{name:item?.name??'',description:item?.description??'',imageUrl:item?.imageUrl??'',typeId:item?.typeId??data.exerciseTypes[0]?.id??'',muscleGroupIds:item?.muscleGroupIds?.join(',')??'',equipment:item?.equipment??'',notes:item?.notes??''})
    if(type==='session')Object.assign(base,{name:item?.name??'',date:item?.date??toDateStr(new Date()),startTime:item?.startTime??'',duration:item?.duration?String(item.duration):'',notes:item?.notes??'',difficulty:item?.difficulty??''})
    if(type==='template')Object.assign(base,{name:item?.name??'',description:item?.description??''})
    if(type==='set')Object.assign(base,{weight:item?String(item.weightGrams/1000):'',reps:item?String(item.reps):'',notes:item?.notes??''})
    if(type==='mg')Object.assign(base,{name:item?.name??''})
    if(type==='etype')Object.assign(base,{name:item?.name??''})
    setD(base);setModal({type,id:item?.id})
  }
  const closeModal=()=>{setModal(null);setD({})}

  const saveModal=()=>{
    if(!modal)return;const t=modal.type,id=modal.id
    if(t==='exercise'){
      if(!d.name?.trim())return
      const rec:Exercise={id:id??uid(),name:d.name.trim(),description:(d.description||'').trim(),imageUrl:(d.imageUrl||'').trim(),muscleGroupIds:(d.muscleGroupIds||'').split(',').filter(Boolean),typeId:d.typeId, equipment:(d.equipment||'').trim(),notes:(d.notes||'').trim(),createdAt:id?data.exercises.find(e=>e.id===id)!.createdAt:now(),updatedAt:now(),archived:false}
      up(x=>({...x,exercises:id?x.exercises.map(e=>e.id===id?rec:e):[...x.exercises,rec]}))
    }else if(t==='session'){
      const rec:WorkoutSession={id:id??uid(),name:(d.name||'').trim(),date:d.date,startTime:(d.startTime||'').trim(),duration:d.duration?Number(d.duration):0,notes:(d.notes||'').trim(),difficulty:(d.difficulty||'').trim(),createdAt:id?data.sessions.find(s=>s.id===id)!.createdAt:now(),updatedAt:now()}
      up(x=>({...x,sessions:id?x.sessions.map(s=>s.id===id?rec:s):[...x.sessions,rec]}))
      if(!id)setActiveSession(rec.id)
    }else if(t==='template'){
      if(!d.name?.trim())return
      const rec:WorkoutTemplate={id:id??uid(),name:d.name.trim(),description:(d.description||'').trim(),createdAt:id?data.templates.find(t=>t.id===id)!.createdAt:now(),updatedAt:now()}
      up(x=>({...x,templates:id?x.templates.map(t=>t.id===id?rec:t):[...x.templates,rec]}))
    }else if(t==='mg'){
      if(!d.name?.trim())return
      up(x=>id?{...x,muscleGroups:x.muscleGroups.map(m=>m.id===id?{...m,name:d.name.trim()}:m)}:{...x,muscleGroups:[...x.muscleGroups,{id:uid(),name:d.name.trim()}]})
    }else if(t==='etype'){
      if(!d.name?.trim())return
      up(x=>id?{...x,exerciseTypes:x.exerciseTypes.map(t=>t.id===id?{...t,name:d.name.trim()}:t)}:{...x,exerciseTypes:[...x.exerciseTypes,{id:uid(),name:d.name.trim()}]})
    }else if(t==='set'){
      // handled by direct addSet
    }
    closeModal()
  }

  const del=(fn:()=>void,label:string)=>setConfirm({fn,label})

  // workout session helpers
  const newSession=()=>{openModal('session');setActiveSession(null)}
  const addExerciseToSession=(sessionId:string,exerciseId:string)=>{
    const we:WorkoutExercise={id:uid(),sessionId,exerciseId,displayOrder:data.workoutExercises.filter(w=>w.sessionId===sessionId).length,notes:''}
    up(x=>({...x,workoutExercises:[...x.workoutExercises,we]}))
  }
  const addSet=(weId:string,weightKg:number,reps:number)=>{
    const we=data.workoutExercises.find(w=>w.id===weId);if(!we)return
    const sets=data.sets.filter(s=>s.workoutExerciseId===weId)
    const s:WorkoutSet={id:uid(),workoutExerciseId:weId,setNumber:sets.length+1,weightGrams:Math.round(weightKg*1000),reps,notes:''}
    up(x=>({...x,sets:[...x.sets,s]}))
  }
  const removeSet=(id:string)=>up(x=>({...x,sets:x.sets.filter(s=>s.id!==id)}))
  const removeWorkoutExercise=(id:string)=>up(x=>({...x,workoutExercises:x.workoutExercises.filter(w=>w.id!==id),sets:x.sets.filter(s=>s.workoutExerciseId!==id)}))
  const removeSession=(id:string)=>up(x=>({...x,sessions:x.sessions.filter(s=>s.id!==id),workoutExercises:x.workoutExercises.filter(w=>w.sessionId!==id),sets:x.sets.filter(s=>!x.workoutExercises.some(w=>w.id===s.workoutExerciseId&&w.sessionId===id))}))

  const startFromTemplate=(t:WorkoutTemplate)=>{
    const s:WorkoutSession={id:uid(),name:t.name,date:toDateStr(new Date()),startTime:'',duration:0,notes:'',difficulty:'',createdAt:now(),updatedAt:now()}
    const tes=data.templateExercises.filter(te=>te.templateId===t.id).sort((a,b)=>a.displayOrder-b.displayOrder)
    const wes:WorkoutExercise[]=tes.map((te,i)=>({id:uid(),sessionId:s.id,exerciseId:te.exerciseId,displayOrder:i,notes:''}))
    const sets:WorkoutSet[]=tes.flatMap((te,i)=>Array.from({length:te.suggestedSets},(_,k)=>({id:uid(),workoutExerciseId:wes[i].id,setNumber:k+1,weightGrams:0,reps:te.minReps||0,notes:''})))
    up(x=>({...x,sessions:[...x.sessions,s],workoutExercises:[...x.workoutExercises,...wes],sets:[...x.sets,...sets]}))
    setActiveSession(s.id);setView('workout')
  }

  const mgName=(id:string)=>data.muscleGroups.find(m=>m.id===id)?.name??id
  const typeName=(id:string)=>data.exerciseTypes.find(t=>t.id===id)?.name??'—'
  const exerciseName=(id:string)=>data.exercises.find(e=>e.id===id)?.name??'Unknown'

  const tabs=[['overview','Overview'],['library','Exercise library'],['workout','Workout'],['history','History'],['templates','Templates'],['progress','Progress']]

  // ---------- Overview ----------
  if(view==='overview')return <div className="flex flex-col gap-5">
    <div className="flex flex-wrap items-center justify-between gap-3"><div><h2 className="font-display text-3xl text-[#412820]">Sport</h2><p className="text-sm text-[#684f43]">Your personal training journal.</p></div><div className="flex gap-2"><button className={control} onClick={()=>{openModal('mg');}}>Muscle groups</button><button className={control} onClick={()=>{openModal('etype');}}>Types</button></div></div>
    <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
      {[{label:'Exercises',value:data.exercises.filter(e=>!e.archived).length,icon:'Dumbbell'},{label:'Workouts',value:data.sessions.length,icon:'Clock'},{label:'Sets',value:data.sets.length,icon:'Filter'},{label:'This week',value:data.sessions.filter(s=>{const d=new Date(s.date);const now=new Date();const wk=new Date(now);wk.setDate(now.getDate()-7);return d>=wk}).length,icon:'Trend'}].map(s=><div key={s.label} className="rounded-sm border border-[#d7c4aa] bg-[#fbf6eb] p-4"><div className="flex items-center gap-2 text-[#7f2433]"><Icon name={s.icon}/><span className="font-display text-3xl">{s.value}</span></div><p className="mt-2 text-xs font-semibold uppercase tracking-[.1em] text-[#684f43]">{s.label}</p></div>)}
    </div>
    <div className="flex flex-wrap gap-2">{tabs.map(([id,labelText])=><button key={id} className="rounded-full border border-[#d9c5aa] bg-[#fbf5e9] px-3 py-1 text-xs hover:bg-[#eddfca]" onClick={()=>setView(id as any)}>{labelText}</button>)}</div>
    <div className="grid gap-5 md:grid-cols-2">
      <div className="rounded-sm border border-[#d7c4aa] bg-[#fbf6eb] p-4"><h3 className="font-display text-xl text-[#412820]">Recent workouts</h3>{data.sessions.slice().sort((a,b)=>b.date.localeCompare(a.date)).slice(0,5).map(s=><div key={s.id} className="mt-2 flex items-center justify-between border-b border-[#e6d6bf] py-1 text-sm"><span>{s.name||'Workout'} · {fmt(fromDateStr(s.date),{month:'short',day:'numeric'})}</span><button className="text-xs text-[#7f2433] hover:underline" onClick={()=>{setActiveSession(s.id);setView('workout')}}>Open</button></div>)}{data.sessions.length===0&&<p className="mt-2 text-sm text-[#684f43]">No workouts yet.</p>}</div>
      <div className="rounded-sm border border-[#d7c4aa] bg-[#fbf6eb] p-4"><h3 className="font-display text-xl text-[#412820]">Latest personal records</h3>{data.exercises.filter(e=>!e.archived).map(e=>({e,p:bestForExercise(data,e.id)})).filter(x=>x.p).sort((a,b)=>(b.p!.bestE1rm)-(a.p!.bestE1rm)).slice(0,5).map(({e,p})=><div key={e.id} className="mt-2 border-b border-[#e6d6bf] py-1 text-sm"><span className="font-medium text-[#412820]">{e.name}</span><span className="ml-2 text-[#684f43]">{p!.maxWeightGrams/1000} kg × {p!.repsAtMax} · est. 1RM {p!.bestE1rm.toFixed(1)} kg</span></div>)}{data.exercises.length===0&&<p className="mt-2 text-sm text-[#684f43]">No exercises yet.</p>}</div>
    </div>
    {modal&&renderModal()}{confirm&&renderConfirm()}
  </div>

  // ---------- Library ----------
  if(view==='library')return <div className="flex flex-col gap-5">
    <div className="flex flex-wrap items-center justify-between gap-3"><h2 className="font-display text-3xl text-[#412820]">Exercise library</h2><button className={control} onClick={()=>openModal('exercise')}><Icon name="Plus"/> Add exercise</button></div>
    <div className="flex flex-wrap gap-2">{tabs.map(([id,labelText])=><button key={id} className="rounded-full border border-[#d9c5aa] bg-[#fbf5e9] px-3 py-1 text-xs hover:bg-[#eddfca]" onClick={()=>setView(id as any)}>{labelText}</button>)}</div>
    <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
      {data.exercises.filter(e=>!e.archived).map(e=><div key={e.id} className="overflow-hidden rounded-sm border border-[#d7c4aa] bg-[#fbf6eb] shadow-[0_3px_12px_#592e2410]">
        {e.imageUrl?<img src={e.imageUrl} alt="" className="h-40 w-full object-cover"/>:<div className="grid h-40 place-items-center bg-[#ecdfc8] text-[#755e50]"><Icon name="Dumbbell"/></div>}
        <div className="p-3"><h3 className="font-display text-xl text-[#412820]">{e.name}</h3><p className="text-xs text-[#684f43]">{e.muscleGroupIds.map(mgName).join(', ')} · {typeName(e.typeId)}</p>{e.equipment&&<p className="text-xs text-[#755e50]">Equipment: {e.equipment}</p>}<div className="mt-2 flex gap-2 text-xs"><button className="text-[#684f43] hover:underline" onClick={()=>openModal('exercise',e)}><Icon name="Edit"/></button><button className="text-[#b85c5c] hover:underline" onClick={()=>del(()=>up(x=>({...x,exercises:x.exercises.map(v=>v.id===e.id?{...v,archived:true}:v)})),'Archive exercise?')}><Icon name="Trash"/></button><button className="text-[#7f2433] hover:underline" onClick={()=>{setSelectedExercise(e.id);setView('progress')}}>Progress</button></div></div>
      </div>)}
    </div>
    {data.exercises.filter(e=>!e.archived).length===0&&<p className="text-sm text-[#684f43]">No exercises yet. Add your first exercise.</p>}
    {modal&&renderModal()}{confirm&&renderConfirm()}
  </div>

  // ---------- Workout (active session) ----------
  if(view==='workout'){
    const session=data.sessions.find(s=>s.id===activeSession)
    const wes=session?data.workoutExercises.filter(w=>w.sessionId===session.id).sort((a,b)=>a.displayOrder-b.displayOrder):[]
    return <div className="flex flex-col gap-5">
      <div className="flex flex-wrap items-center justify-between gap-3"><h2 className="font-display text-3xl text-[#412820]">{session?session.name||'Workout':'New workout'}</h2><div className="flex gap-2"><button className={control} onClick={()=>{openModal('session');}}><Icon name="Plus"/> New session</button><button className={control} onClick={()=>setView('overview')}>Back</button></div></div>
      <div className="flex flex-wrap gap-2">{tabs.map(([id,labelText])=><button key={id} className="rounded-full border border-[#d9c5aa] bg-[#fbf5e9] px-3 py-1 text-xs hover:bg-[#eddfca]" onClick={()=>setView(id as any)}>{labelText}</button>)}</div>
      {session&&<>
        <div className="rounded-sm border border-[#d7c4aa] bg-[#fbf6eb] p-4">
          <p className="text-sm text-[#684f43]">{fmt(fromDateStr(session.date),{weekday:'long',month:'long',day:'numeric'})}{session.startTime?` · ${session.startTime}`:''}</p>
          <div className="mt-2 flex flex-wrap gap-2">{data.exercises.filter(e=>!e.archived).map(e=><button key={e.id} className="rounded-full border border-[#d9c5aa] bg-[#fffaf1] px-3 py-1 text-xs hover:bg-[#eddfca]" onClick={()=>addExerciseToSession(session.id,e.id)}>+ {e.name}</button>)}</div>
        </div>
        {wes.map(we=>{const ex=data.exercises.find(e=>e.id===we.exerciseId);const sets=data.sets.filter(s=>s.workoutExerciseId===we.id).sort((a,b)=>a.setNumber-b.setNumber);return <div key={we.id} className="rounded-sm border border-[#d7c4aa] bg-[#fbf6eb] p-4">
          <div className="flex items-center justify-between"><h3 className="font-display text-xl text-[#412820]">{ex?.name}</h3><button className="text-xs text-[#b85c5c] hover:underline" onClick={()=>removeWorkoutExercise(we.id)}>Remove</button></div>
          <table className="mt-2 w-full text-sm"><thead className="text-[#684f43]"><tr><th className="text-left">Set</th><th>Weight (kg)</th><th>Reps</th><th></th></tr></thead><tbody>
            {sets.map(s=><tr key={s.id} className="border-t border-[#e6d6bf]"><td className="py-1">{s.setNumber}</td><td className="text-center">{s.weightGrams/1000}</td><td className="text-center">{s.reps}</td><td className="text-right"><button className="text-xs text-[#b85c5c] hover:underline" onClick={()=>removeSet(s.id)}>✕</button></td></tr>)}
          </tbody></table>
          <div className="mt-2 flex flex-wrap items-end gap-2">
            <input id={`w-${we.id}`} placeholder="kg" className={`${control} w-20`} type="number" step="0.5"/>
            <input id={`r-${we.id}`} placeholder="reps" className={`${control} w-20`} type="number"/>
            <button className={control} onClick={()=>{const w=Number((document.getElementById(`w-${we.id}`) as HTMLInputElement).value);const r=Number((document.getElementById(`r-${we.id}`) as HTMLInputElement).value);if(w>=0&&r>0){addSet(we.id,w,r);(document.getElementById(`w-${we.id}`) as HTMLInputElement).value='';(document.getElementById(`r-${we.id}`) as HTMLInputElement).value=''}}}>Add set</button>
          </div>
        </div>})}
        {wes.length===0&&<p className="text-sm text-[#684f43]">Add exercises above, then record sets.</p>}
        <div className="flex gap-2"><button className={control} onClick={()=>{setActiveSession(null);setView('history')}}>Finish & save</button></div>
      </>}
      {!session&&<p className="text-sm text-[#684f43]">Create a new session or open one from history.</p>}
      {modal&&renderModal()}{confirm&&renderConfirm()}
    </div>
  }

  // ---------- History ----------
  if(view==='history')return <div className="flex flex-col gap-5">
    <div className="flex flex-wrap items-center justify-between gap-3"><h2 className="font-display text-3xl text-[#412820]">Workout history</h2><button className={control} onClick={()=>{openModal('session')}}>New session</button></div>
    <div className="flex flex-wrap gap-2">{tabs.map(([id,labelText])=><button key={id} className="rounded-full border border-[#d9c5aa] bg-[#fbf5e9] px-3 py-1 text-xs hover:bg-[#eddfca]" onClick={()=>setView(id as any)}>{labelText}</button>)}</div>
    <div className="flex flex-col gap-2">
      {data.sessions.slice().sort((a,b)=>b.date.localeCompare(a.date)).map(s=>{const wes=data.workoutExercises.filter(w=>w.sessionId===s.id);const sets=data.sets.filter(x=>wes.some(w=>w.id===x.workoutExerciseId));return <div key={s.id} className="flex flex-wrap items-center justify-between gap-3 rounded-sm border border-[#d7c4aa] bg-[#fbf6eb] p-3">
        <div><p className="font-display text-xl text-[#412820]">{s.name||'Workout'}</p><p className="text-xs text-[#684f43]">{fmt(fromDateStr(s.date),{month:'short',day:'numeric',year:'numeric'})} · {wes.length} exercises · {sets.length} sets{s.duration?` · ${s.duration} min`:''}</p></div>
        <div className="flex gap-2"><button className={control} onClick={()=>{setActiveSession(s.id);setView('workout')}}>Open</button><button className="text-xs text-[#b85c5c] hover:underline" onClick={()=>del(()=>removeSession(s.id),'Delete workout?')}>Delete</button></div>
      </div>})}
      {data.sessions.length===0&&<p className="text-sm text-[#684f43]">No workouts yet.</p>}
    </div>
    {confirm&&renderConfirm()}
  </div>

  // ---------- Templates ----------
  if(view==='templates')return <div className="flex flex-col gap-5">
    <div className="flex flex-wrap items-center justify-between gap-3"><h2 className="font-display text-3xl text-[#412820]">Workout templates</h2><button className={control} onClick={()=>openModal('template')}>New template</button></div>
    <div className="flex flex-wrap gap-2">{tabs.map(([id,labelText])=><button key={id} className="rounded-full border border-[#d9c5aa] bg-[#fbf5e9] px-3 py-1 text-xs hover:bg-[#eddfca]" onClick={()=>setView(id as any)}>{labelText}</button>)}</div>
    <div className="grid gap-3 sm:grid-cols-2">
      {data.templates.map(t=><div key={t.id} className="rounded-sm border border-[#d7c4aa] bg-[#fbf6eb] p-3">
        <p className="font-display text-xl text-[#412820]">{t.name}</p><p className="text-xs text-[#684f43]">{data.templateExercises.filter(te=>te.templateId===t.id).length} exercises</p>
        <div className="mt-2 flex gap-2"><button className={control} onClick={()=>startFromTemplate(t)}>Start workout</button><button className="text-xs text-[#b85c5c] hover:underline" onClick={()=>del(()=>up(x=>({...x,templates:x.templates.filter(v=>v.id!==t.id),templateExercises:x.templateExercises.filter(te=>te.templateId!==t.id)})),'Delete template?')}>Delete</button></div>
      </div>)}
    </div>
    {data.templates.length===0&&<p className="text-sm text-[#684f43]">No templates yet.</p>}
    {modal&&renderModal()}{confirm&&renderConfirm()}
  </div>

  // ---------- Progress ----------
  if(view==='progress')return <div className="flex flex-col gap-5">
    <div className="flex flex-wrap items-center justify-between gap-3"><h2 className="font-display text-3xl text-[#412820]">Progress</h2>
      <select className={control} value={selectedExercise??''} onChange={e=>setSelectedExercise(e.target.value)}><option value="">Select exercise…</option>{data.exercises.filter(e=>!e.archived).map(e=><option key={e.id} value={e.id}>{e.name}</option>)}</select></div>
    <div className="flex flex-wrap gap-2">{tabs.map(([id,labelText])=><button key={id} className="rounded-full border border-[#d9c5aa] bg-[#fbf5e9] px-3 py-1 text-xs hover:bg-[#eddfca]" onClick={()=>setView(id as any)}>{labelText}</button>)}</div>
    {selectedExercise&&(()=>{const p=bestForExercise(data,selectedExercise);const ex=data.exercises.find(e=>e.id===selectedExercise);const sets=data.sets.filter(s=>data.workoutExercises.some(we=>we.id===s.workoutExerciseId&&we.exerciseId===selectedExercise)).sort((a,b)=>{const sa=data.workoutExercises.find(w=>w.id===a.workoutExerciseId);const sb=data.workoutExercises.find(w=>w.id===b.workoutExerciseId);const da=sa?data.sessions.find(s=>s.id===sa.sessionId)?.date??'':'';const db=sb?data.sessions.find(s=>s.id===sb.sessionId)?.date??'':'';return db.localeCompare(da)}).slice(0,10);return <div className="flex flex-col gap-4">
      <div className="rounded-sm border border-[#d7c4aa] bg-[#fbf6eb] p-4"><h3 className="font-display text-2xl text-[#412820]">{ex?.name}</h3>{p?<div className="mt-2 grid grid-cols-2 gap-3 sm:grid-cols-4"><div><p className={label}>Max weight</p><p className="font-display text-xl text-[#412820]">{p.maxWeightGrams/1000} kg</p><p className="text-xs text-[#684f43]">× {p.repsAtMax} reps · {p.maxWeightDate?fmt(fromDateStr(p.maxWeightDate),{month:'short',day:'numeric'}):''}</p></div><div><p className={label}>Est. 1RM</p><p className="font-display text-xl text-[#412820]">{p.bestE1rm.toFixed(1)} kg</p><p className="text-xs text-[#684f43]">{p.bestE1rmDate?fmt(fromDateStr(p.bestE1rmDate),{month:'short',day:'numeric'}):''}</p></div><div><p className={label}>Total sets</p><p className="font-display text-xl text-[#412820]">{p.totalSets}</p></div><div><p className={label}>Volume</p><p className="font-display text-xl text-[#412820]">{p.volume.toFixed(0)} kg·reps</p></div></div>:<p className="mt-2 text-sm text-[#684f43]">No sets recorded yet.</p>}</div>
      <div className="rounded-sm border border-[#d7c4aa] bg-[#fbf6eb] p-4"><h3 className="font-display text-xl text-[#412820]">Recent sets</h3><ul className="mt-2 divide-y divide-[#e6d6bf] text-sm">{sets.map(s=>{const we=data.workoutExercises.find(w=>w.id===s.workoutExerciseId);const sess=we?data.sessions.find(x=>x.id===we.sessionId):null;return <li key={s.id} className="flex items-center gap-3 py-1"><span className="flex-1">{sess?fmt(fromDateStr(sess.date),{month:'short',day:'numeric'}):''}</span><span>{s.weightGrams/1000} kg × {s.reps}</span><span className="text-xs text-[#684f43]">est. {e1rm(s.weightGrams/1000,s.reps).toFixed(1)}</span></li>})}</ul></div>
    </div>})()}
    {!selectedExercise&&<p className="text-sm text-[#684f43]">Select an exercise to view progress.</p>}
    {modal&&renderModal()}{confirm&&renderConfirm()}
  </div>

  function renderConfirm(){return <Modal title="Confirm" onClose={()=>setConfirm(null)}><p className="mb-4 text-sm text-[#684f43]">{confirm!.label}</p><div className="flex justify-end gap-2"><button className={control} onClick={()=>setConfirm(null)}>Cancel</button><button className={control} onClick={()=>{confirm!.fn();setConfirm(null)}}>Confirm</button></div></Modal>}

  function renderModal(){if(!modal)return null;const t=modal.type;let title='';let body:React.ReactNode=null
    if(t==='exercise'){title=modal.id?'Edit exercise':'Add exercise';body=<div className="flex flex-col gap-3"><div className={field}><label className={label}>Name</label><input className={control} value={d.name??''} onChange={e=>setDk('name',e.target.value)}/></div><div className={field}><label className={label}>Description</label><textarea className={`${control} min-h-16`} value={d.description??''} onChange={e=>setDk('description',e.target.value)}/></div><div className={field}><label className={label}>Image URL</label><input className={control} value={d.imageUrl??''} onChange={e=>setDk('imageUrl',e.target.value)}/></div><div className={field}><label className={label}>Muscle groups</label><div className="flex flex-wrap gap-2">{data.muscleGroups.map(mg=><label key={mg.id} className="flex items-center gap-1 text-xs"><input type="checkbox" checked={(d.muscleGroupIds||'').split(',').includes(mg.id)} onChange={e=>{const ids=new Set((d.muscleGroupIds||'').split(',').filter(Boolean));if(e.target.checked)ids.add(mg.id);else ids.delete(mg.id);setDk('muscleGroupIds',Array.from(ids).join(','))}}/>{mg.name}</label>)}</div></div><div className={field}><label className={label}>Type</label><select className={control} value={d.typeId??''} onChange={e=>setDk('typeId',e.target.value)}>{data.exerciseTypes.map(ty=><option key={ty.id} value={ty.id}>{ty.name}</option>)}</select></div><div className={field}><label className={label}>Equipment</label><input className={control} value={d.equipment??''} onChange={e=>setDk('equipment',e.target.value)}/></div><div className={field}><label className={label}>Notes</label><textarea className={`${control} min-h-16`} value={d.notes??''} onChange={e=>setDk('notes',e.target.value)}/></div></div>}
    if(t==='session'){title=modal.id?'Edit session':'New session';body=<div className="flex flex-col gap-3"><div className={field}><label className={label}>Name</label><input className={control} value={d.name??''} onChange={e=>setDk('name',e.target.value)}/></div><div className="flex gap-3"><div className={`${field} flex-1`}><label className={label}>Date</label><input type="date" className={control} value={d.date??''} onChange={e=>setDk('date',e.target.value)}/></div><div className={`${field} flex-1`}><label className={label}>Start time</label><input type="time" className={control} value={d.startTime??''} onChange={e=>setDk('startTime',e.target.value)}/></div></div><div className="flex gap-3"><div className={`${field} flex-1`}><label className={label}>Duration (min)</label><input type="number" className={control} value={d.duration??''} onChange={e=>setDk('duration',e.target.value)}/></div><div className={`${field} flex-1`}><label className={label}>Difficulty</label><select className={control} value={d.difficulty??''} onChange={e=>setDk('difficulty',e.target.value)}><option value="">—</option><option>Easy</option><option>Moderate</option><option>Hard</option></select></div></div><div className={field}><label className={label}>Notes</label><textarea className={`${control} min-h-16`} value={d.notes??''} onChange={e=>setDk('notes',e.target.value)}/></div></div>}
    if(t==='template'){title=modal.id?'Edit template':'New template';body=<div className="flex flex-col gap-3"><div className={field}><label className={label}>Name</label><input className={control} value={d.name??''} onChange={e=>setDk('name',e.target.value)}/></div><div className={field}><label className={label}>Description</label><textarea className={`${control} min-h-16`} value={d.description??''} onChange={e=>setDk('description',e.target.value)}/></div></div>}
    if(t==='mg'){title='Muscle group';body=<div className={field}><label className={label}>Name</label><input className={control} value={d.name??''} onChange={e=>setDk('name',e.target.value)}/></div>}
    if(t==='etype'){title='Exercise type';body=<div className={field}><label className={label}>Name</label><input className={control} value={d.name??''} onChange={e=>setDk('name',e.target.value)}/></div>}
    return <Modal title={title} onClose={closeModal}><div className="flex flex-col gap-4">{body}<div className="flex justify-end gap-2"><button className={control} onClick={closeModal}>Cancel</button><button className={control} onClick={saveModal}>Save</button></div></div></Modal>
  }
}