import {useState, useMemo, useEffect} from 'react'
import {Icon, Sprig, control, uid, toDateStr, fromDateStr, fmt, loadJSON, saveJSON} from './shared'

// ---------- Money service (integer minor units) ----------
export const parseCents=(s:string)=>{const n=Number(s);return Number.isFinite(n)?Math.round(n*100):0}
export const centsToInput=(c:number)=>(c/100).toFixed(2)
export function fmtMoney(cents:number,currency:string){try{return new Intl.NumberFormat('en-US',{style:'currency',currency:currency||'CAD'}).format(cents/100)}catch{return `${(cents/100).toFixed(2)} ${currency}`}}

// ---------- Types ----------
export type Direction='owe'|'owed'
export type BillStatus='unpaid'|'paid'
export type Recurrence='once'|'weekly'|'monthly'|'yearly'
export interface Period{id:string;name:string;startDate:string;endDate:string;currency:string}
export interface BudgetGroup{id:string;name:string;displayOrder:number}
export interface ExpenseCategory{id:string;name:string;groupId:string;displayOrder:number}
export interface IncomeSource{id:string;name:string}
export interface IncomeEntry{id:string;sourceId:string;amountCents:number;date:string;notes:string}
export interface ExpenseEntry{id:string;categoryId:string;description:string;amountCents:number;date:string;paymentMethod:string;notes:string;trackerId:string}
export interface BillPayment{status:BillStatus;actualCents:number}
export interface Bill{id:string;name:string;categoryId:string;expectedCents:number;recurrence:Recurrence;notes:string;payments:Record<string,BillPayment>}
export interface SavingsGoal{id:string;name:string;targetCents:number;targetDate:string;notes:string;archived:boolean}
export interface SavingsEntry{id:string;goalId:string;amountCents:number;date:string;kind:'contribution'|'withdrawal'}
export interface Debt{id:string;person:string;direction:Direction;totalCents:number;deadline:string;notes:string}
export interface DebtPayment{id:string;debtId:string;amountCents:number;date:string}
export interface SpendingTracker{id:string;name:string;plannedCents:number;categoryId:string;notes:string;archived:boolean}
export interface PeriodNote{id:string;periodId:string;text:string;date:string}
export interface Finance{
  periods:Period[];activePeriodId:string;
  groups:BudgetGroup[];categories:ExpenseCategory[];incomeSources:IncomeSource[];
  incomeEntries:IncomeEntry[];expenses:ExpenseEntry[];bills:Bill[];
  savingsGoals:SavingsGoal[];savingsEntries:SavingsEntry[];debts:Debt[];debtPayments:DebtPayment[];
  trackers:SpendingTracker[];notes:PeriodNote[];
  plannedIncome:Record<string,Record<string,number>>;
  plannedExpense:Record<string,Record<string,number>>;
  rule:{needs:number;wants:number;savings:number};
}

const KEY='planner.finance.v1'
const now=()=>new Date().toISOString()
const uid2=()=>uid()

function defaultFinance():Finance{
  const t=new Date()
  const start=new Date(t.getFullYear(),t.getMonth(),1)
  const end=new Date(t.getFullYear(),t.getMonth()+1,0)
  const p:Period={id:uid2(),name:fmt(start,{month:'long',year:'numeric'}),startDate:toDateStr(start),endDate:toDateStr(end),currency:'CAD'}
  return {
    periods:[p],activePeriodId:p.id,
    groups:[{id:'needs',name:'Besoins essentiel',displayOrder:0},{id:'wants',name:'Projets & plaisirs personnels',displayOrder:1},{id:'savings',name:'Sadaqa',displayOrder:2}],
    categories:[],incomeSources:[],incomeEntries:[],expenses:[],bills:[],savingsGoals:[],savingsEntries:[],debts:[],debtPayments:[],trackers:[],notes:[],
    plannedIncome:{},plannedExpense:{},rule:{needs:50,wants:30,savings:20},
  }
}

// ---------- Period / calculation helpers ----------
const inPeriod=(date:string,p:Period)=>date>=p.startDate&&date<=p.endDate
function occurrences(bill:Bill,p:Period):string[]{
  return [p.startDate]
}

function computePeriod(f:Finance,p:Period,prevRemainingActual:number,prevRemainingPlanned:number){
  const actualIncome=f.incomeEntries.filter(e=>inPeriod(e.date,p)).reduce((s,e)=>s+e.amountCents,0)
  const actualExpense=f.expenses.filter(e=>inPeriod(e.date,p)).reduce((s,e)=>s+e.amountCents,0)
  const actualSavings=f.savingsEntries.filter(e=>inPeriod(e.date,p)).reduce((s,e)=>s+(e.kind==='contribution'?e.amountCents:-e.amountCents),0)
  const plannedIncome=Object.values(f.plannedIncome[p.id]??{}).reduce((s,n)=>s+n,0)
  const plannedExpense=Object.values(f.plannedExpense[p.id]??{}).reduce((s,n)=>s+n,0)
  const savingsCatIds=new Set(f.categories.filter(c=>f.groups.find(g=>g.id===c.groupId)?.id==='savings').map(c=>c.id))
  const plannedSavings=Object.entries(f.plannedExpense[p.id]??{}).reduce((s,[cid,n])=>s+(savingsCatIds.has(cid)?n:0),0)
  const remainingActual=actualIncome-actualExpense-actualSavings+prevRemainingActual
  const remainingPlanned=plannedIncome-plannedExpense+prevRemainingPlanned
  return {actualIncome,actualExpense,actualSavings,plannedIncome,plannedExpense,plannedSavings,remainingActual,remainingPlanned}
}

const field='flex flex-col gap-1'
const label='text-xs font-semibold uppercase tracking-[.12em] text-[#684f43]'

function Section({id,title,icon,actions,children}:{id:string;title:string;icon?:string;actions?:React.ReactNode;children:React.ReactNode}){
  return <section id={id} className="overflow-hidden rounded-sm border border-[#d7c4aa] bg-[#fbf6eb] shadow-[0_3px_12px_#592e2410]">
    <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#d7c4aa] bg-[#66023c] px-4 py-3 text-[#f9ecd4]">
      <h3 className="flex items-center gap-2 font-display text-2xl">{icon&&<Icon name={icon}/>} {title}</h3>
      {actions&&<div className="flex flex-wrap gap-2">{actions}</div>}
    </div>
    <div className="p-4 sm:p-5">{children}</div>
  </section>
}

function Bar({value,max,color='#7f2433'}:{value:number;max:number;color?:string}){
  const pct=max>0?Math.min(100,Math.round(value/max*100)):0
  return <div className="h-2 w-full overflow-hidden rounded-full bg-[#ecdfc8]"><div className="h-full rounded-full transition-all" style={{width:`${pct}%`,backgroundColor:color}}/></div>
}

function Modal({title,onClose,children}:{title:string;onClose:()=>void;children:React.ReactNode}){
  return <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#66023c]/40 p-4" onClick={onClose}>
    <div className="max-h-[92vh] w-full max-w-lg overflow-y-auto rounded-sm border border-[#d7c4aa] bg-[#fbf5e9] p-6 shadow-[0_8px_32px_#592e2430]" onClick={e=>e.stopPropagation()}>{/* modal */}
      <div className="mb-4 flex items-center justify-between"><h3 className="font-display text-2xl text-[#412820]">{title}</h3><button aria-label="Close" onClick={onClose} className="grid size-8 place-items-center rounded-full border border-[#e4bb8b] bg-[#7f2433] text-[#f9ecd4] hover:bg-[#66023c]">✕</button></div>
      {children}
    </div>
  </div>
}

const moneyInput=(value:number,onChange:(cents:number)=>void,currency:string)=><div className="relative"><span className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-xs text-[#755e50]">{currency}</span><input inputMode="decimal" className={`${control} w-full pl-14`} defaultValue={centsToInput(value)} onChange={e=>onChange(parseCents(e.target.value))}/></div>

type ModalState={type:string;id?:string;data?:any}|null

export default function Wallet(){
  const [f,setF]=useState<Finance>(()=>loadJSON<Finance>(KEY,defaultFinance()))
  useEffect(()=>{saveJSON(KEY,f)},[f])
  const up=(fn:(x:Finance)=>Finance)=>setF(prev=>fn(prev))

  const [modal,setModal]=useState<ModalState>(null)
  const [d,setD]=useState<Record<string,string>>({})
  const [confirm,setConfirm]=useState<{fn:()=>void;label:string}|null>(null)

  const period=f.periods.find(p=>p.id===f.activePeriodId)??f.periods[0]
  const currency=period.currency
  const sortedPeriods=useMemo(()=>[...f.periods].sort((a,b)=>a.startDate.localeCompare(b.startDate)),[f.periods])
  const periodIndex=sortedPeriods.findIndex(p=>p.id===period.id)

  const calc=useMemo(()=>{
    let prevA=0,prevP=0;const map:Record<string,ReturnType<typeof computePeriod>>={}
    for(const p of sortedPeriods){const c=computePeriod(f,p,prevA,prevP);map[p.id]=c;prevA=c.remainingActual;prevP=c.remainingPlanned}
    return map
  },[f,sortedPeriods])
  const cur=calc[period.id]

  const catActual=useMemo(()=>{const m:Record<string,number>={};for(const e of f.expenses)if(inPeriod(e.date,period))m[e.categoryId]=(m[e.categoryId]??0)+e.amountCents;return m},[f.expenses,period])
  const catPlanned=useMemo(()=>f.plannedExpense[period.id]??{},[f.plannedExpense,period.id])
  const srcActual=useMemo(()=>{const m:Record<string,number>={};for(const e of f.incomeEntries)if(inPeriod(e.date,period))m[e.sourceId]=(m[e.sourceId]??0)+e.amountCents;return m},[f.incomeEntries,period])
  const srcPlanned=useMemo(()=>f.plannedIncome[period.id]??{},[f.plannedIncome,period.id])

  const groupActual=useMemo(()=>{const m:Record<string,number>={};for(const c of f.categories){const g=c.groupId;m[g]=(m[g]??0)+(catActual[c.id]??0)}return m},[f.categories,catActual])

  const openModal=(type:string,item?:any)=>{
    const base:Record<string,string>={}
    if(type==='period')Object.assign(base,{name:item?.name??'',startDate:item?.startDate??period.startDate,endDate:item?.endDate??period.endDate,currency:item?.currency??currency})
    if(type==='group')Object.assign(base,{name:item?.name??''})
    if(type==='category')Object.assign(base,{name:item?.name??'',groupId:item?.groupId??f.groups[0]?.id??''})
    if(type==='incomeSource')Object.assign(base,{name:item?.name??''})
    if(type==='incomeEntry')Object.assign(base,{sourceId:item?.sourceId??f.incomeSources[0]?.id??'',amountCents:item?String(item.amountCents/100):'',date:item?.date??toDateStr(new Date()),notes:item?.notes??''})
    if(type==='expense')Object.assign(base,{categoryId:item?.categoryId??f.categories[0]?.id??'',description:item?.description??'',amountCents:item?String(item.amountCents/100):'',date:item?.date??toDateStr(new Date()),paymentMethod:item?.paymentMethod??'',notes:item?.notes??'',trackerId:item?.trackerId??''})
    if(type==='bill')Object.assign(base,{name:item?.name??'',categoryId:item?.categoryId??f.categories[0]?.id??'',expectedCents:item?String(item.expectedCents/100):'',recurrence:item?.recurrence??'monthly',notes:item?.notes??''})
    if(type==='tracker')Object.assign(base,{name:item?.name??'',plannedCents:item?String(item.plannedCents/100):'',categoryId:item?.categoryId??'',notes:item?.notes??''})
    if(type==='savingsGoal')Object.assign(base,{name:item?.name??'',targetCents:item?String(item.targetCents/100):'',targetDate:item?.targetDate??'',notes:item?.notes??''})
    if(type==='savingsEntry')Object.assign(base,{goalId:item?.goalId??f.savingsGoals[0]?.id??'',amountCents:item?String(item.amountCents/100):'',date:item?.date??toDateStr(new Date()),kind:item?.kind??'contribution'})
    if(type==='debt')Object.assign(base,{person:item?.person??'',direction:item?.direction??'owe',totalCents:item?String(item.totalCents/100):'',deadline:item?.deadline??'',notes:item?.notes??''})
    if(type==='debtPayment')Object.assign(base,{debtId:item?.debtId??f.debts[0]?.id??'',amountCents:item?String(item.amountCents/100):'',date:item?.date??toDateStr(new Date())})
    if(type==='note')Object.assign(base,{text:item?.text??'',date:item?.date??toDateStr(new Date())})
    if(type==='rule')Object.assign(base,{needs:String(item?.needs??f.rule.needs),wants:String(item?.wants??f.rule.wants),savings:String(item?.savings??f.rule.savings)})
    setD(base);setModal({type,id:item?.id,data:item})
  }
  const closeModal=()=>{setModal(null);setD({})}
  const setDk=(k:string,v:string)=>setD(p=>({...p,[k]:v}))

  const saveModal=()=>{
    if(!modal)return
    const t=modal.type,id=modal.id
    if(t==='period'){
      if(!d.name?.trim()||!d.startDate||!d.endDate){alert('Name and dates are required.');return}
      if(d.startDate>d.endDate){alert('Start date must be before end date.');return}
      const rec:Period={id:id??uid2(),name:d.name.trim(),startDate:d.startDate,endDate:d.endDate,currency:d.currency||'CAD'}
      up(x=>({...x,periods:id?x.periods.map(p=>p.id===id?rec:p):[...x.periods,rec],activePeriodId:rec.id}))
    }else if(t==='group'){
      if(!d.name?.trim())return
      up(x=>id?{...x,groups:x.groups.map(g=>g.id===id?{...g,name:d.name.trim()}:g)}:{...x,groups:[...x.groups,{id:uid2(),name:d.name.trim(),displayOrder:x.groups.length}]})
    }else if(t==='category'){
      if(!d.name?.trim()||!d.groupId)return
      up(x=>id?{...x,categories:x.categories.map(c=>c.id===id?{...c,name:d.name.trim(),groupId:d.groupId}:c)}:{...x,categories:[...x.categories,{id:uid2(),name:d.name.trim(),groupId:d.groupId,displayOrder:x.categories.length}]})
    }else if(t==='incomeSource'){
      if(!d.name?.trim())return
      up(x=>id?{...x,incomeSources:x.incomeSources.map(s=>s.id===id?{...s,name:d.name.trim()}:s)}:{...x,incomeSources:[...x.incomeSources,{id:uid2(),name:d.name.trim()}]})
    }else if(t==='incomeEntry'){
      const rec:IncomeEntry={id:id??uid2(),sourceId:d.sourceId,amountCents:parseCents(d.amountCents||'0'),date:d.date,notes:(d.notes||'').trim()}
      up(x=>({...x,incomeEntries:id?x.incomeEntries.map(e=>e.id===id?rec:e):[...x.incomeEntries,rec]}))
    }else if(t==='expense'){
      const rec:ExpenseEntry={id:id??uid2(),categoryId:d.categoryId,description:(d.description||'').trim(),amountCents:parseCents(d.amountCents||'0'),date:d.date,paymentMethod:(d.paymentMethod||'').trim(),notes:(d.notes||'').trim(),trackerId:d.trackerId||''}
      up(x=>({...x,expenses:id?x.expenses.map(e=>e.id===id?rec:e):[...x.expenses,rec]}))
    }else if(t==='bill'){
      const rec:Bill={id:id??uid2(),name:d.name.trim(),categoryId:d.categoryId,expectedCents:parseCents(d.expectedCents||'0'),recurrence:d.recurrence as Recurrence,notes:(d.notes||'').trim(),payments:id?(f.bills.find(b=>b.id===id)?.payments??{}):{}}
      up(x=>({...x,bills:id?x.bills.map(b=>b.id===id?rec:b):[...x.bills,rec]}))
    }else if(t==='tracker'){
      const rec:SpendingTracker={id:id??uid2(),name:d.name.trim(),plannedCents:parseCents(d.plannedCents||'0'),categoryId:d.categoryId||'',notes:(d.notes||'').trim(),archived:id?(f.trackers.find(s=>s.id===id)?.archived??false):false}
      up(x=>({...x,trackers:id?x.trackers.map(s=>s.id===id?rec:s):[...x.trackers,rec]}))
    }else if(t==='savingsGoal'){
      const rec:SavingsGoal={id:id??uid2(),name:d.name.trim(),targetCents:parseCents(d.targetCents||'0'),targetDate:d.targetDate||'',notes:(d.notes||'').trim(),archived:id?(f.savingsGoals.find(g=>g.id===id)?.archived??false):false}
      up(x=>({...x,savingsGoals:id?x.savingsGoals.map(g=>g.id===id?rec:g):[...x.savingsGoals,rec]}))
    }else if(t==='savingsEntry'){
      const rec:SavingsEntry={id:id??uid2(),goalId:d.goalId,amountCents:parseCents(d.amountCents||'0'),date:d.date,kind:d.kind as 'contribution'|'withdrawal'}
      up(x=>({...x,savingsEntries:id?x.savingsEntries.map(e=>e.id===id?rec:e):[...x.savingsEntries,rec]}))
    }else if(t==='debt'){
      const rec:Debt={id:id??uid2(),person:d.person.trim(),direction:d.direction as Direction,totalCents:parseCents(d.totalCents||'0'),deadline:d.deadline||'',notes:(d.notes||'').trim()}
      up(x=>({...x,debts:id?x.debts.map(b=>b.id===id?rec:b):[...x.debts,rec]}))
    }else if(t==='debtPayment'){
      const rec:DebtPayment={id:id??uid2(),debtId:d.debtId,amountCents:parseCents(d.amountCents||'0'),date:d.date}
      up(x=>({...x,debtPayments:id?x.debtPayments.map(p=>p.id===id?rec:p):[...x.debtPayments,rec]}))
    }else if(t==='note'){
      const rec:PeriodNote={id:id??uid2(),periodId:period.id,text:(d.text||'').trim(),date:d.date}
      up(x=>({...x,notes:id?x.notes.map(n=>n.id===id?rec:n):[...x.notes,rec]}))
    }else if(t==='rule'){
      const n=Number(d.needs)||0,w=Number(d.wants)||0,s=Number(d.savings)||0
      if(n+w+s!==100){alert('Percentages must add up to 100%.');return}
      up(x=>({...x,rule:{needs:n,wants:w,savings:s}}))
    }
    closeModal()
  }

  const del=(fn:()=>void,labelText:string)=>setConfirm({fn,label:labelText})

  const setPlannedIncome=(sourceId:string,cents:number)=>up(x=>({...x,plannedIncome:{...x.plannedIncome,[period.id]:{...(x.plannedIncome[period.id]??{}),[sourceId]:cents}}}))
  const setPlannedExpense=(catId:string,cents:number)=>up(x=>({...x,plannedExpense:{...x.plannedExpense,[period.id]:{...(x.plannedExpense[period.id]??{}),[catId]:cents}}}))
  const setBillPayment=(billId:string,date:string,patch:Partial<BillPayment>)=>up(x=>{
    const bills=x.bills.map(b=>{
      if(b.id!==billId)return b
      const prev:BillPayment=b.payments[date]??{status:'unpaid',actualCents:0}
      return {...b,payments:{...b.payments,[date]:{...prev,...patch}}}
    })
    return {...x,bills}
  })

  const jump=(id:string)=>document.getElementById(id)?.scrollIntoView({behavior:'smooth',block:'start'})
  const todayStr=toDateStr(new Date())

  const tabs=[['overview','Overview'],['cashflow','Cash flow'],['income','Income'],['bills','Bills'],['expenses','Expenses'],['rule','50-30-20'],['trackers','Trackers'],['debts','Debts'],['savings','Savings'],['notes','Notes']]

  const expenseTotalPlanned=cur.plannedExpense, expenseTotalActual=cur.actualExpense
  const remainingCat=(cid:string)=>(catPlanned[cid]??0)-(catActual[cid]??0)

  const groupOpts=f.groups.map(g=>({value:g.id,label:g.name}))
  const catOpts=f.categories.map(c=>({value:c.id,label:c.name}))

  return <div className="flex flex-col gap-5">
    {/* Period + settings */}
    <div className="flex flex-wrap items-end justify-between gap-3">
      <div><h2 className="font-display text-3xl text-[#412820]">Wallet</h2><p className="text-sm text-[#684f43]">{period.name} · {fmt(fromDateStr(period.startDate),{month:'short',day:'numeric'})} – {fmt(fromDateStr(period.endDate),{month:'short',day:'numeric',year:'numeric'})} · {currency}</p></div>
      <div className="flex flex-wrap gap-2">
        <button className={control} aria-label="Previous period" disabled={periodIndex<=0} onClick={()=>up(x=>({...x,activePeriodId:sortedPeriods[periodIndex-1].id}))}><Icon name="Left"/></button>
        <button className={control} onClick={()=>openModal('period')}>Periods</button>
        <button className={control} aria-label="Next period" disabled={periodIndex>=sortedPeriods.length-1} onClick={()=>up(x=>({...x,activePeriodId:sortedPeriods[periodIndex+1].id}))}><Icon name="Right"/></button>
        <button className={control} onClick={()=>openModal('period',{name:'',startDate:period.startDate,endDate:period.endDate,currency})}><Icon name="Plus"/> New period</button>
      </div>
    </div>

    {/* Section nav */}
    <div className="flex flex-wrap gap-2">{tabs.map(([id,labelText])=><button key={id} className="rounded-full border border-[#d9c5aa] bg-[#fbf5e9] px-3 py-1 text-xs hover:bg-[#eddfca]" onClick={()=>jump(id)}>{labelText}</button>)}</div>

    {/* Overview */}
    <Section id="overview" title="Financial overview" icon="Wallet" actions={<button className="text-xs text-[#f1c38e] hover:underline" onClick={()=>openModal('rule',f.rule)}>Edit 50-30-20</button>}>
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        {[
          {label:'Actual income',value:cur.actualIncome,color:'#9e6b7a'},
          {label:'Actual expenses',value:cur.actualExpense,color:'#7f2433'},
          {label:'Actual savings',value:cur.actualSavings,color:'#174e64'},
          {label:'Remaining',value:cur.remainingActual,color:cur.remainingActual<0?'#b85c5c':'#412820'},
        ].map(s=><div key={s.label} className="rounded-sm border border-[#e0d0b9] bg-[#fffaf1] p-4"><p className={label}>{s.label}</p><p className="mt-1 font-display text-2xl" style={{color:s.color}}>{fmtMoney(s.value,currency)}</p></div>)}
      </div>
    </Section>


    <div className="grid gap-5 md:grid-cols-2">
      <Section id="cashflow" title="Cash flow (in & out)" icon="Trend">
        {(()=>{const max=Math.max(cur.actualIncome,cur.actualExpense,1);return <div className="flex flex-col gap-3">
          {([['In',cur.actualIncome,cur.plannedIncome,'#9e6b7a'],['Out',cur.actualExpense,cur.plannedExpense,'#7f2433']] as const).map(([lab,act,plan,color])=>(
            <div key={lab} className="flex flex-col gap-1">
              <div className="flex items-center justify-between text-sm"><span className="font-medium text-[#412820]">{lab}</span><span className="text-xs text-[#684f43]">actual {fmtMoney(act,currency)} · planned {fmtMoney(plan,currency)}</span></div>
              <div className="relative h-3 w-full overflow-hidden rounded-full bg-[#ecdfc8]"><div className="absolute inset-y-0 left-0 rounded-full opacity-40" style={{width:`${Math.round(plan/max*100)}%`,backgroundColor:color}}/><div className="absolute inset-y-0 left-0 rounded-full" style={{width:`${Math.round(act/max*100)}%`,backgroundColor:color}}/></div>
            </div>
          ))}
        </div>})()}
      </Section>
      <Section id="rule" title="50-30-20 distribution" icon="Filter" actions={<button className="text-xs text-[#f1c38e] hover:underline" onClick={()=>openModal('rule',f.rule)}>Edit</button>}>
        {(()=>{const slices=([['needs','Needs'],['wants','Wants'],['savings','Savings']] as const).map(([key,labelText])=>{const actual=key==='savings'?cur.actualSavings+(groupActual['savings']??0):(groupActual[key]??0);const pct=cur.actualIncome>0?Math.round(actual/cur.actualIncome*100):0;return {key,labelText,actual,pct,target:f.rule[key]}});const stops=slices.reduce((acc,s,i)=>{const prev=acc.offset;acc.offset+=s.pct;acc.parts.push(`${s.key==='needs'?'#7f2433':s.key==='wants'?'#d5a16c':'#9e6b7a'} ${prev}% ${acc.offset}%`);return acc},{offset:0,parts:[] as string[]});const gradient=`conic-gradient(${stops.parts.join(', ')})`;return <div className="flex flex-col items-center gap-3">
          <div className="relative grid size-40 place-items-center rounded-full" style={{background:gradient}}>
            <div className="grid size-24 place-items-center rounded-full bg-[#fbf5e9]"><span className="font-display text-lg text-[#412820]">{fmtMoney(cur.actualIncome,currency)}</span><span className="text-[10px] text-[#684f43]">income</span></div>
          </div>
          <div className="flex flex-wrap justify-center gap-3 text-xs">{slices.map(s=><div key={s.key} className="flex items-center gap-1"><span className="size-2.5 rounded-full" style={{backgroundColor:s.key==='needs'?'#7f2433':s.key==='wants'?'#d5a16c':'#9e6b7a'}}/><span className="text-[#412820]">{s.labelText} {s.pct}% (target {s.target}%)</span></div>)}</div>
        </div>})()}
      </Section>
    </div>

    {/* Income */}
    <Section id="income" title="Income summary" icon="Trend" actions={<><button className="text-xs text-[#f1c38e] hover:underline" onClick={()=>openModal('incomeSource')}>Add source</button><button className="text-xs text-[#f1c38e] hover:underline" onClick={()=>openModal('incomeEntry')}>Record income</button></>}>
      {f.incomeSources.length===0?<p className="text-sm text-[#684f43]">No income sources yet. Add one to start planning.</p>:<div className="flex flex-col gap-2">
        {f.incomeSources.map(s=><div key={s.id} className="flex flex-wrap items-center gap-3 rounded-sm border border-[#e0d0b9] bg-[#fffaf1] px-3 py-2">
          <span className="min-w-32 flex-1 font-medium text-[#412820]">{s.name}</span>
          <div className="w-32" key={'pi'+period.id+s.id}>{moneyInput(srcPlanned[s.id]??0,c=>setPlannedIncome(s.id,c),currency)}</div>
          <span className="w-28 text-right text-sm text-[#9e6b7a]">{fmtMoney(srcActual[s.id]??0,currency)}</span>
          <button className="text-xs text-[#684f43] hover:underline" onClick={()=>openModal('incomeEntry',{sourceId:s.id})}>+ entry</button>
          <button className="text-xs text-[#684f43] hover:underline" onClick={()=>openModal('incomeSource',s)}><Icon name="Edit"/></button>
          <button className="text-xs text-[#b85c5c] hover:underline" onClick={()=>del(()=>up(x=>({...x,incomeSources:x.incomeSources.filter(i=>i.id!==s.id)})),'Delete source?')}><Icon name="Trash"/></button>
        </div>)}
        <div className="mt-1 flex justify-end gap-4 text-sm font-semibold"><span className="text-[#684f43]">Total planned {fmtMoney(cur.plannedIncome,currency)}</span><span className="text-[#9e6b7a]">Actual {fmtMoney(cur.actualIncome,currency)}</span></div>
        {f.incomeEntries.filter(e=>inPeriod(e.date,period)).length>0&&<ul className="mt-2 divide-y divide-[#e6d6bf] text-sm">{f.incomeEntries.filter(e=>inPeriod(e.date,period)).map(e=><li key={e.id} className="flex items-center gap-2 py-1"><span className="flex-1">{f.incomeSources.find(s=>s.id===e.sourceId)?.name} · {fmt(fromDateStr(e.date),{month:'short',day:'numeric'})}</span><span className="text-[#9e6b7a]">{fmtMoney(e.amountCents,currency)}</span><button className="text-[#684f43] hover:underline" onClick={()=>openModal('incomeEntry',e)}><Icon name="Edit"/></button><button className="text-[#b85c5c] hover:underline" onClick={()=>del(()=>up(x=>({...x,incomeEntries:x.incomeEntries.filter(i=>i.id!==e.id)})),'Delete entry?')}><Icon name="Trash"/></button></li>)}</ul>}
      </div>}
    </Section>

    {/* Bills */}
    <Section id="bills" title="Bill tracker" icon="Clock" actions={<button className="text-xs text-[#f1c38e] hover:underline" onClick={()=>openModal('bill')}>Add bill</button>}>
      {f.bills.filter(b=>occurrences(b,period).length>0).length===0?<p className="text-sm text-[#684f43]">No bills in this period.</p>:<div className="flex flex-col gap-3">
        {f.groups.map(g=>{const bills=f.bills.filter(b=>occurrences(b,period).length>0&&f.categories.find(c=>c.id===b.categoryId)?.groupId===g.id);if(bills.length===0)return null;return <div key={g.id}>
          <p className="mb-1 text-xs font-bold uppercase tracking-[.12em] text-[#7f2433]">{g.name}</p>
          <div className="flex flex-col gap-2">{bills.map(b=>occurrences(b,period).map(date=>{
            const pay=b.payments[date]??{status:'unpaid' as BillStatus,actualCents:0}
            return <div key={b.id+date} className="flex flex-wrap items-center gap-3 rounded-sm border bg-[#fffaf1] px-3 py-2" style={{borderColor:pay.status==='paid'?'#9e6b7a':'#e0d0b9'}}>
              <span className="min-w-28 flex-1 font-medium text-[#412820]">{b.name}</span>
              <span className="w-24 text-right text-sm">{fmtMoney(b.expectedCents,currency)}</span>
              <div className="w-28" key={'ba'+b.id+date}>{moneyInput(pay.actualCents,c=>setBillPayment(b.id,date,{actualCents:c}),currency)}</div>
              <label className="flex items-center gap-1 text-xs"><input type="checkbox" checked={pay.status==='paid'} onChange={e=>setBillPayment(b.id,date,{status:e.target.checked?'paid':'unpaid'})}/> Paid</label>
              <span className="w-24 text-right text-sm" style={{color:pay.status==='paid'?'#9e6b7a':'#755e50'}}>{pay.status==='paid'?'Settled':'Unpaid'}</span>
              <button className="text-xs text-[#684f43] hover:underline" onClick={()=>openModal('bill',b)}><Icon name="Edit"/></button>
              <button className="text-xs text-[#b85c5c] hover:underline" onClick={()=>del(()=>up(x=>({...x,bills:x.bills.filter(v=>v.id!==b.id)})),'Delete bill?')}><Icon name="Trash"/></button>
            </div>
          }))}</div>
        </div>})}
        {f.bills.filter(b=>occurrences(b,period).length>0&&!f.categories.find(c=>c.id===b.categoryId)).length>0&&<div><p className="mb-1 text-xs font-bold uppercase tracking-[.12em] text-[#755e50]">Other</p><div className="flex flex-col gap-2">{f.bills.filter(b=>occurrences(b,period).length>0&&!f.categories.find(c=>c.id===b.categoryId)).map(b=>occurrences(b,period).map(date=>{
          const pay=b.payments[date]??{status:'unpaid' as BillStatus,actualCents:0}
          return <div key={b.id+date} className="flex flex-wrap items-center gap-3 rounded-sm border bg-[#fffaf1] px-3 py-2" style={{borderColor:pay.status==='paid'?'#9e6b7a':'#e0d0b9'}}>
            <span className="min-w-28 flex-1 font-medium text-[#412820]">{b.name}</span>
            <span className="w-24 text-right text-sm">{fmtMoney(b.expectedCents,currency)}</span>
            <div className="w-28" key={'ba'+b.id+date}>{moneyInput(pay.actualCents,c=>setBillPayment(b.id,date,{actualCents:c}),currency)}</div>
            <label className="flex items-center gap-1 text-xs"><input type="checkbox" checked={pay.status==='paid'} onChange={e=>setBillPayment(b.id,date,{status:e.target.checked?'paid':'unpaid'})}/> Paid</label>
            <span className="w-24 text-right text-sm" style={{color:pay.status==='paid'?'#9e6b7a':'#755e50'}}>{pay.status==='paid'?'Settled':'Unpaid'}</span>
            <button className="text-xs text-[#684f43] hover:underline" onClick={()=>openModal('bill',b)}><Icon name="Edit"/></button>
            <button className="text-xs text-[#b85c5c] hover:underline" onClick={()=>del(()=>up(x=>({...x,bills:x.bills.filter(v=>v.id!==b.id)})),'Delete bill?')}><Icon name="Trash"/></button>
          </div>
        }))}</div></div>}
        <p className="text-xs text-[#755e50]">Payment status is independent of the amount entered.</p>
      </div>}
    </Section>

    {/* Expenses */}
    <Section id="expenses" title="Expense summary" icon="Wallet" actions={<button className="text-xs text-[#f1c38e] hover:underline" onClick={()=>openModal('expense')}>Add expense</button>}>
      {f.categories.length===0?<p className="text-sm text-[#684f43]">No categories yet. Add categories to organize spending.</p>:<div className="flex flex-col gap-3">
        {f.groups.map(g=>{const cats=f.categories.filter(c=>c.groupId===g.id);if(cats.length===0)return null;return <div key={g.id}>
          <p className="mb-1 text-xs font-bold uppercase tracking-[.12em] text-[#7f2433]">{g.name}</p>
          <div className="flex flex-col gap-2">{cats.map(c=>{const plan=catPlanned[c.id]??0,act=catActual[c.id]??0,rem=plan-act;return <div key={c.id} className="rounded-sm border border-[#e0d0b9] bg-[#fffaf1] px-3 py-2">
            <div className="flex flex-wrap items-center gap-2">
              <span className="min-w-24 flex-1 font-medium text-[#412820]">{c.name}</span>
              <div className="w-28" key={'pe'+period.id+c.id}>{moneyInput(plan,v=>setPlannedExpense(c.id,v),currency)}</div>
              <span className="w-24 text-right text-sm" style={{color:rem<0?'#b85c5c':'#9e6b7a'}}>{fmtMoney(act,currency)} / {rem<0?`−${fmtMoney(-rem,currency)}`:`${fmtMoney(rem,currency)} left`}</span>
              <button className="text-xs text-[#684f43] hover:underline" onClick={()=>openModal('category',c)}><Icon name="Edit"/></button>
              <button className="text-xs text-[#b85c5c] hover:underline" onClick={()=>del(()=>up(x=>({...x,categories:x.categories.filter(v=>v.id!==c.id)})),'Delete category?')}><Icon name="Trash"/></button>
            </div>
            <div className="mt-1"><Bar value={act} max={plan} color={rem<0?'#b85c5c':'#7f2433'}/></div>
            {f.expenses.filter(e=>e.categoryId===c.id&&inPeriod(e.date,period)).length>0&&<ul className="mt-1 divide-y divide-[#efe2cd] text-xs">{f.expenses.filter(e=>e.categoryId===c.id&&inPeriod(e.date,period)).map(e=><li key={e.id} className="flex items-center gap-2 py-1"><span className="flex-1">{e.description||'Expense'} · {fmt(fromDateStr(e.date),{month:'short',day:'numeric'})}</span><span>{fmtMoney(e.amountCents,currency)}</span><button className="text-[#684f43] hover:underline" onClick={()=>openModal('expense',e)}><Icon name="Edit"/></button><button className="text-[#b85c5c] hover:underline" onClick={()=>del(()=>up(x=>({...x,expenses:x.expenses.filter(v=>v.id!==e.id)})),'Delete expense?')}><Icon name="Trash"/></button></li>)}</ul>}
          </div>})}
          </div>
        </div>})}
        <div className="mt-1 flex flex-wrap justify-end gap-4 text-sm font-semibold"><span className="text-[#684f43]">Planned {fmtMoney(expenseTotalPlanned,currency)}</span><span className="text-[#7f2433]">Actual {fmtMoney(expenseTotalActual,currency)}</span><span className="text-[#412820]">Remaining {fmtMoney(expenseTotalPlanned-expenseTotalActual,currency)}</span></div>
      </div>}
    </Section>


    {/* Trackers */}
    <Section id="trackers" title="Personal spending trackers" icon="Gift" actions={<button className="text-xs text-[#f1c38e] hover:underline" onClick={()=>openModal('tracker')}>Add tracker</button>}>
      {f.trackers.filter(t=>!t.archived).length===0?<p className="text-sm text-[#684f43]">No active trackers.</p>:<div className="grid gap-3 sm:grid-cols-2">
        {f.trackers.filter(t=>!t.archived).map(t=>{const spent=f.expenses.filter(e=>e.trackerId===t.id).reduce((s,e)=>s+e.amountCents,0);const rem=t.plannedCents-spent;return <div key={t.id} className="rounded-sm border border-[#e0d0b9] bg-[#fffaf1] p-3">
          <div className="flex items-center gap-2"><span className="flex-1 font-medium text-[#412820]">{t.name}</span><button className="text-xs text-[#684f43] hover:underline" onClick={()=>openModal('tracker',t)}><Icon name="Edit"/></button><button className="text-xs text-[#b85c5c] hover:underline" onClick={()=>del(()=>up(x=>({...x,trackers:x.trackers.filter(v=>v.id!==t.id)})),'Delete tracker?')}><Icon name="Trash"/></button></div>
          <div className="mt-1"><Bar value={spent} max={t.plannedCents} color={rem<0?'#b85c5c':'#174e64'}/></div>
          <p className="mt-1 text-xs" style={{color:rem<0?'#b85c5c':'#684f43'}}>{fmtMoney(spent,currency)} of {fmtMoney(t.plannedCents,currency)} · {rem<0?`${fmtMoney(-rem,currency)} over`:`${fmtMoney(rem,currency)} left`}</p>
          <button className="mt-1 text-xs text-[#755e50] hover:underline" onClick={()=>up(x=>({...x,trackers:x.trackers.map(v=>v.id===t.id?{...v,archived:true}:v)}))}>Archive</button>
        </div>})}
      </div>}
    </Section>

    {/* Debts */}
    <Section id="debts" title="Debt tracker" icon="People" actions={<button className="text-xs text-[#f1c38e] hover:underline" onClick={()=>openModal('debt')}>Add debt</button>}>
      {f.debts.length===0?<p className="text-sm text-[#684f43]">No debts tracked.</p>:<div className="flex flex-col gap-2">
        {f.debts.map(b=>{const repaid=f.debtPayments.filter(p=>p.debtId===b.id).reduce((s,p)=>s+p.amountCents,0);const rem=b.totalCents-repaid;const pct=b.totalCents>0?Math.round(repaid/b.totalCents*100):0;return <div key={b.id} className="rounded-sm border border-[#e0d0b9] bg-[#fffaf1] p-3">
          <div className="flex flex-wrap items-center gap-2"><span className="flex-1 font-medium text-[#412820]">{b.person}</span><span className="rounded-full border border-[#d5a16c] px-2 py-0.5 text-[10px] font-bold uppercase tracking-[.1em] text-[#7f2433]">{b.direction==='owe'?'I owe':'Owed to me'}</span>{b.deadline&&<span className="text-xs text-[#684f43]">due {fmt(fromDateStr(b.deadline),{month:'short',day:'numeric'})}</span>}<span className="text-sm" style={{color:rem<0?'#9e6b7a':'#412820'}}>{fmtMoney(rem,currency)} left</span><button className="text-xs text-[#684f43] hover:underline" onClick={()=>openModal('debt',b)}><Icon name="Edit"/></button><button className="text-xs text-[#b85c5c] hover:underline" onClick={()=>del(()=>up(x=>({...x,debts:x.debts.filter(v=>v.id!==b.id),debtPayments:x.debtPayments.filter(p=>p.debtId!==b.id)})),'Delete debt?')}><Icon name="Trash"/></button></div>
          <div className="mt-1"><Bar value={repaid} max={b.totalCents} color="#174e64"/></div>
          <div className="mt-1 flex items-center justify-between text-xs text-[#684f43]"><span>{pct}% repaid · {fmtMoney(repaid,currency)} of {fmtMoney(b.totalCents,currency)}</span><button className="hover:underline" onClick={()=>openModal('debtPayment',{debtId:b.id})}>+ repayment</button></div>
          {f.debtPayments.filter(p=>p.debtId===b.id).length>0&&<ul className="mt-1 divide-y divide-[#efe2cd] text-xs">{f.debtPayments.filter(p=>p.debtId===b.id).map(p=><li key={p.id} className="flex items-center gap-2 py-1"><span className="flex-1">{fmt(fromDateStr(p.date),{month:'short',day:'numeric'})}</span><span>{fmtMoney(p.amountCents,currency)}</span><button className="text-[#684f43] hover:underline" onClick={()=>openModal('debtPayment',p)}><Icon name="Edit"/></button><button className="text-[#b85c5c] hover:underline" onClick={()=>del(()=>up(x=>({...x,debtPayments:x.debtPayments.filter(v=>v.id!==p.id)})),'Delete repayment?')}><Icon name="Trash"/></button></li>)}</ul>}
        </div>})}
        <p className="text-xs text-[#755e50]">Debt balances are calculated from the original amount minus recorded repayments. They do not affect cash flow unless you record the cash movement as income or an expense.</p>
      </div>}
    </Section>

    {/* Savings */}
    <Section id="savings" title="Savings tracker" icon="Star" actions={<button className="text-xs text-[#f1c38e] hover:underline" onClick={()=>openModal('savingsGoal')}>Add goal</button>}>
      {f.savingsGoals.filter(g=>!g.archived).length===0?<p className="text-sm text-[#684f43]">No active savings goals.</p>:<div className="grid gap-3 sm:grid-cols-2">
        {f.savingsGoals.filter(g=>!g.archived).map(g=>{const saved=f.savingsEntries.filter(e=>e.goalId===g.id).reduce((s,e)=>s+(e.kind==='contribution'?e.amountCents:-e.amountCents),0);const pct=g.targetCents>0?Math.round(saved/g.targetCents*100):0;return <div key={g.id} className="rounded-sm border border-[#e0d0b9] bg-[#fffaf1] p-3">
          <div className="flex items-center gap-2"><span className="flex-1 font-medium text-[#412820]">{g.name}</span>{g.targetDate&&<span className="text-xs text-[#684f43]">by {fmt(fromDateStr(g.targetDate),{month:'short',year:'numeric'})}</span>}<button className="text-xs text-[#684f43] hover:underline" onClick={()=>openModal('savingsGoal',g)}><Icon name="Edit"/></button><button className="text-xs text-[#b85c5c] hover:underline" onClick={()=>del(()=>up(x=>({...x,savingsGoals:x.savingsGoals.filter(v=>v.id!==g.id)})),'Delete goal?')}><Icon name="Trash"/></button></div>
          <div className="mt-1"><Bar value={saved} max={g.targetCents} color="#9e6b7a"/></div>
          <p className="mt-1 text-xs text-[#684f43]">{fmtMoney(saved,currency)} of {fmtMoney(g.targetCents,currency)} · {pct}%</p>
          <div className="mt-1 flex gap-3 text-xs"><button className="text-[#9e6b7a] hover:underline" onClick={()=>openModal('savingsEntry',{goalId:g.id,kind:'contribution'})}>+ contribute</button><button className="text-[#755e50] hover:underline" onClick={()=>openModal('savingsEntry',{goalId:g.id,kind:'withdrawal'})}>withdraw</button><button className="text-[#755e50] hover:underline" onClick={()=>up(x=>({...x,savingsGoals:x.savingsGoals.map(v=>v.id===g.id?{...v,archived:true}:v)}))}>Archive</button></div>
        </div>})}
      </div>}
    </Section>

    {/* Notes */}
    <Section id="notes" title="Financial notes" icon="Edit" actions={<button className="text-xs text-[#f1c38e] hover:underline" onClick={()=>openModal('note')}>Add note</button>}>
      {f.notes.filter(n=>n.periodId===period.id).length===0?<p className="text-sm text-[#684f43]">No notes for this period.</p>:<ul className="flex flex-col gap-2">{f.notes.filter(n=>n.periodId===period.id).map(n=><li key={n.id} className="rounded-sm border border-[#e0d0b9] bg-[#fffaf1] px-3 py-2 text-sm"><div className="flex items-center gap-2"><span className="flex-1 text-xs text-[#755e50]">{fmt(fromDateStr(n.date),{month:'short',day:'numeric'})}</span><button className="text-[#684f43] hover:underline" onClick={()=>openModal('note',n)}><Icon name="Edit"/></button><button className="text-[#b85c5c] hover:underline" onClick={()=>del(()=>up(x=>({...x,notes:x.notes.filter(v=>v.id!==n.id)})),'Delete note?')}><Icon name="Trash"/></button></div><p className="mt-1 whitespace-pre-wrap text-[#5d453b]">{n.text}</p></li>)}</ul>}
    </Section>

    <footer className="mt-2 flex items-center gap-4 text-[#66023c]"><span className="h-px flex-1 bg-[#d6bfa3]"/><Sprig className="text-[#9e6b7a]"/><span aria-hidden="true">❦</span><Sprig className="-scale-x-100 text-[#9e6b7a]"/><span className="h-px flex-1 bg-[#d6bfa3]"/></footer>

    {modal&&renderModal()}
    {confirm&&<Modal title="Please confirm" onClose={()=>setConfirm(null)}><p className="mb-4 text-sm text-[#684f43]">{confirm.label}</p><div className="flex justify-end gap-2"><button className={control} onClick={()=>setConfirm(null)}>Cancel</button><button className={control} onClick={()=>{confirm.fn();setConfirm(null)}}>Confirm</button></div></Modal>}
  </div>

  function textInput(k:string,ph=''){return <input className={control} value={d[k]??''} onChange={e=>setDk(k,e.target.value)} placeholder={ph}/>}
  function dateInput(k:string){return <input type="date" className={control} value={d[k]??''} onChange={e=>setDk(k,e.target.value)}/>}
  function selectInput(k:string,options:{value:string;label:string}[]){return <select className={control} value={d[k]??''} onChange={e=>setDk(k,e.target.value)}>{options.map(o=><option key={o.value} value={o.value}>{o.label}</option>)}</select>}
  function renderModal(){if(!modal)return null;const t=modal.type;let title='';let body:React.ReactNode=null
    if(t==='period'){title=modal.id?'Edit period':'New period';body=<div className="flex flex-col gap-3"><div className={field}><label className={label}>Name</label>{textInput('name','e.g. October 2026')}</div><div className="flex gap-3"><div className={`${field} flex-1`}><label className={label}>Start date</label>{dateInput('startDate')}</div><div className={`${field} flex-1`}><label className={label}>End date</label>{dateInput('endDate')}</div></div><div className={field}><label className={label}>Currency</label>{textInput('currency','CAD')}</div>{f.periods.length>1&&modal.id&&<button className="self-start text-xs text-[#b85c5c] hover:underline" onClick={()=>{const pid=modal.id;del(()=>up(x=>{const periods=x.periods.filter(p=>p.id!==pid);return {...x,periods,activePeriodId:x.activePeriodId===pid?(periods[0]?.id??''):x.activePeriodId}}),'Delete this period and its budgets?'),closeModal()}}>Delete period</button>}</div>}
    if(t==='group'){title=modal.id?'Edit group':'New group';body=<div className={field}><label className={label}>Name</label>{textInput('name')}</div>}
    if(t==='category'){title=modal.id?'Edit category':'New category';body=<div className="flex flex-col gap-3"><div className={field}><label className={label}>Name</label>{textInput('name')}</div><div className={field}><label className={label}>Group</label>{selectInput('groupId',groupOpts)}</div></div>}
    if(t==='incomeSource'){title=modal.id?'Edit source':'New income source';body=<div className={field}><label className={label}>Name</label>{textInput('name')}</div>}
    if(t==='incomeEntry'){title=modal.id?'Edit income':'Record income';body=<div className="flex flex-col gap-3">{f.incomeSources.length===0?<p className="text-sm text-[#b85c5c]">Add an income source first.</p>:<><div className={field}><label className={label}>Source</label>{selectInput('sourceId',f.incomeSources.map(s=>({value:s.id,label:s.name})))}</div><div className="flex gap-3"><div className={`${field} flex-1`}><label className={label}>Amount ({currency})</label>{textInput('amountCents')}</div><div className={`${field} flex-1`}><label className={label}>Date</label>{dateInput('date')}</div></div><div className={field}><label className={label}>Notes</label>{textInput('notes')}</div></>}</div>}
    if(t==='expense'){title=modal.id?'Edit expense':'Add expense';body=<div className="flex flex-col gap-3">{f.categories.length===0?<p className="text-sm text-[#b85c5c]">Add a category first.</p>:<><div className={field}><label className={label}>Category</label>{selectInput('categoryId',catOpts)}</div><div className={field}><label className={label}>Description</label>{textInput('description')}</div><div className="flex gap-3"><div className={`${field} flex-1`}><label className={label}>Amount ({currency})</label>{textInput('amountCents')}</div><div className={`${field} flex-1`}><label className={label}>Date</label>{dateInput('date')}</div></div><div className={field}><label className={label}>Payment method (optional)</label>{textInput('paymentMethod')}</div>{f.trackers.filter(t=>!t.archived).length>0&&<div className={field}><label className={label}>Spending tracker (optional)</label>{selectInput('trackerId',[{value:'',label:'—'},...f.trackers.filter(t=>!t.archived).map(t=>({value:t.id,label:t.name}))])}</div>}<div className={field}><label className={label}>Notes</label>{textInput('notes')}</div></>}</div>}
    if(t==='bill'){title=modal.id?'Edit bill':'Add bill';body=<div className="flex flex-col gap-3"><div className={field}><label className={label}>Name</label>{textInput('name')}</div>{f.categories.length>0&&<div className={field}><label className={label}>Category</label>{selectInput('categoryId',catOpts)}</div>}<div className="flex gap-3"><div className={`${field} flex-1`}><label className={label}>Expected ({currency})</label>{textInput('expectedCents')}</div></div><div className={field}><label className={label}>Recurrence</label>{selectInput('recurrence',[{value:'once',label:'One-time'},{value:'weekly',label:'Weekly'},{value:'monthly',label:'Monthly'},{value:'yearly',label:'Yearly'}])}</div><div className={field}><label className={label}>Notes</label>{textInput('notes')}</div></div>}
    if(t==='tracker'){title=modal.id?'Edit tracker':'New tracker';body=<div className="flex flex-col gap-3"><div className={field}><label className={label}>Name</label>{textInput('name')}</div><div className={field}><label className={label}>Limit ({currency})</label>{textInput('plannedCents')}</div><div className={field}><label className={label}>Associated category (optional)</label>{selectInput('categoryId',[{value:'',label:'—'},...catOpts])}</div><div className={field}><label className={label}>Notes</label>{textInput('notes')}</div></div>}
    if(t==='savingsGoal'){title=modal.id?'Edit goal':'New savings goal';body=<div className="flex flex-col gap-3"><div className={field}><label className={label}>Name</label>{textInput('name')}</div><div className={field}><label className={label}>Target ({currency})</label>{textInput('targetCents')}</div><div className={field}><label className={label}>Target date (optional)</label>{dateInput('targetDate')}</div><div className={field}><label className={label}>Notes</label>{textInput('notes')}</div></div>}
    if(t==='savingsEntry'){title=modal.id?'Edit entry':(d.kind==='withdrawal'?'Withdraw':'Contribute');body=<div className="flex flex-col gap-3">{f.savingsGoals.length===0?<p className="text-sm text-[#b85c5c]">Add a savings goal first.</p>:<><div className={field}><label className={label}>Goal</label>{selectInput('goalId',f.savingsGoals.map(g=>({value:g.id,label:g.name})))}</div><div className="flex gap-3"><div className={`${field} flex-1`}><label className={label}>Amount ({currency})</label>{textInput('amountCents')}</div><div className={`${field} flex-1`}><label className={label}>Date</label>{dateInput('date')}</div></div><div className={field}><label className={label}>Type</label>{selectInput('kind',[{value:'contribution',label:'Contribution'},{value:'withdrawal',label:'Withdrawal'}])}</div></>}</div>}
    if(t==='debt'){title=modal.id?'Edit debt':'New debt';body=<div className="flex flex-col gap-3"><div className={field}><label className={label}>Person / organization</label>{textInput('person')}</div><div className="flex gap-3"><div className={`${field} flex-1`}><label className={label}>Direction</label>{selectInput('direction',[{value:'owe',label:'I owe'},{value:'owed',label:'Owed to me'}])}</div><div className={`${field} flex-1`}><label className={label}>Total ({currency})</label>{textInput('totalCents')}</div></div><div className={field}><label className={label}>Deadline (optional)</label>{dateInput('deadline')}</div><div className={field}><label className={label}>Notes</label>{textInput('notes')}</div></div>}
    if(t==='debtPayment'){title=modal.id?'Edit repayment':'Record repayment';body=<div className="flex flex-col gap-3"><div className={field}><label className={label}>Debt</label>{selectInput('debtId',f.debts.map(b=>({value:b.id,label:b.person})))}</div><div className="flex gap-3"><div className={`${field} flex-1`}><label className={label}>Amount ({currency})</label>{textInput('amountCents')}</div><div className={`${field} flex-1`}><label className={label}>Date</label>{dateInput('date')}</div></div></div>}
    if(t==='note'){title=modal.id?'Edit note':'Add note';body=<div className="flex flex-col gap-3"><div className={field}><label className={label}>Note</label><textarea className={`${control} min-h-24`} value={d.text??''} onChange={e=>setDk('text',e.target.value)}/></div><div className={field}><label className={label}>Date</label>{dateInput('date')}</div></div>}
    if(t==='rule'){title='50-30-20 rule';body=<div className="flex flex-col gap-3"><div className="grid grid-cols-3 gap-3">{([['needs','Needs'],['wants','Wants'],['savings','Savings']] as const).map(([k,lab])=><div key={k} className={field}><label className={label}>{lab} %</label><input inputMode="numeric" className={control} value={d[k]??''} onChange={e=>setDk(k,e.target.value)}/></div>)}</div><p className="text-xs text-[#684f43]">Must total 100%. Current total: {(Number(d.needs)||0)+(Number(d.wants)||0)+(Number(d.savings)||0)}%.</p></div>}
    return <Modal title={title} onClose={closeModal}><div className="flex flex-col gap-4">{body}<div className="flex justify-end gap-2"><button className={control} onClick={closeModal}>Cancel</button><button className={control} onClick={saveModal}>Save</button></div></div></Modal>
  }
}
