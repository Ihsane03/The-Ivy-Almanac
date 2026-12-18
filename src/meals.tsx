import {useState, useMemo} from 'react'
import {Icon, Sprig, control, uid, fmt, loadJSON, saveJSON} from './shared'

export interface MealCategory{id:string;name:string;color:string}
export interface MealTag{id:string;name:string;color:string}
export interface MealIngredient{id:string;name:string;quantity:number;unit:string;notes:string}
export interface MealImage{id:string;imageUrl:string;displayOrder:number}
export interface Meal{id:string;name:string;description:string;mainImage:string;images:MealImage[];prepTime:number;cookTime:number;difficulty:string;defaultPortions:number;instructions:string;notes:string;isFavorite:boolean;categoryId:string;tagIds:string[];ingredients:MealIngredient[];createdAt:string;updatedAt:string}
export interface ShoppingSource{mealId:string;quantity:number;unit:string}
export interface ShoppingItem{id:string;name:string;quantity:number;unit:string;store:string;isPurchased:boolean;notes:string;sources:ShoppingSource[];createdAt:string}

const KEY='planner.meals.v1'
const now=()=>new Date().toISOString()
const units=['g','kg','ml','L','cup','tbsp','tsp','piece','slice','clove','can','package']
const defaultStores=['Supermarket','Local market','Pharmacy','Online']

interface MealsData{meals:Meal[];categories:MealCategory[];tags:MealTag[];shopping:ShoppingItem[]}
const defaultCats:MealCategory[]=[{id:'breakfast',name:'Breakfast',color:'#d5a16c'},{id:'lunch',name:'Lunch',color:'#356b45'},{id:'dinner',name:'Dinner',color:'#7f2433'},{id:'snacks',name:'Snacks',color:'#174e64'},{id:'desserts',name:'Desserts',color:'#702963'}]
const defaultTags:MealTag[]=[{id:'highprotein',name:'High protein',color:'#7f2433'},{id:'quick',name:'Quick meals',color:'#356b45'},{id:'vegetarian',name:'Vegetarian',color:'#174e64'}]

function defaultData():MealsData{return {meals:[],categories:defaultCats,tags:defaultTags,shopping:[]}}

const field='flex flex-col gap-1'
const label='text-xs font-semibold uppercase tracking-[.12em] text-[#684f43]'

function Modal({title,onClose,children,wide=false}:{title:string;onClose:()=>void;children:React.ReactNode;wide?:boolean}){
  return <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#66023c]/40 p-4" onClick={onClose}>
    <div className={`max-h-[92vh] w-full ${wide?'max-w-3xl':'max-w-lg'} overflow-y-auto rounded-sm border border-[#d7c4aa] bg-[#fbf5e9] p-6 shadow-[0_8px_32px_#592e2430]`} onClick={e=>e.stopPropagation()}>
      <div className="mb-4 flex items-center justify-between"><h3 className="font-display text-2xl text-[#412820]">{title}</h3><button aria-label="Close" onClick={onClose} className="grid size-8 place-items-center rounded-full border border-[#e4bb8b] bg-[#7f2433] text-[#f9ecd4] hover:bg-[#66023c]">âœ•</button></div>
      {children}
    </div>
  </div>
}

function scale(q:number,desired:number,def:number){return q*(desired/def)}

export default function Meals(){
  const [data,setData]=useState<MealsData>(()=>loadJSON<MealsData>(KEY,defaultData()))
  const persist=(n:MealsData)=>{setData(n);saveJSON(KEY,n)}

  const [query,setQuery]=useState('')
  const [catFilter,setCatFilter]=useState('all')
  const [tagFilter,setTagFilter]=useState<string[]>([])
  const [sortBy,setSortBy]=useState<'recent'|'alpha'|'prep'>('recent')
  const [favOnly,setFavOnly]=useState(false)
  const [detailId,setDetailId]=useState<string|null>(null)
  const [modal,setModal]=useState<{type:string;id?:string}|null>(null)
  const [d,setD]=useState<Record<string,string>>({})
  const [confirm,setConfirm]=useState<{fn:()=>void;label:string}|null>(null)
  const [portions,setPortions]=useState<number>(1)
  const [shoppingView,setShoppingView]=useState(false)
  const [shopFilter,setShopFilter]=useState<'all'|'remaining'|'purchased'>('all')
  const [newItem,setNewItem]=useState('')
  const [stores,setStores]=useState<string[]>(defaultStores)
  const [draftIngredients,setDraftIngredients]=useState<MealIngredient[]>([])

  const setDk=(k:string,v:string)=>setD(p=>({...p,[k]:v}))
  const openModal=(type:string,item?:any)=>{
    const base:Record<string,string>={}
    if(type==='meal')Object.assign(base,{name:item?.name??'',description:item?.description??'',mainImage:item?.mainImage??'',defaultPortions:item?String(item.defaultPortions):'4',notes:item?.notes??'',categoryId:item?.categoryId??data.categories[0]?.id??''})
    if(type==='category')Object.assign(base,{name:item?.name??'',color:item?.color??'#7f2433'})
    if(type==='tag')Object.assign(base,{name:item?.name??'',color:item?.color??'#7f2433'})
    if(type==='ingredient')Object.assign(base,{name:item?.name??'',quantity:item?String(item.quantity):'',unit:item?.unit??'g',notes:item?.notes??''})
    setD(base);setModal({type,id:item?.id});if(type==='meal')setDraftIngredients(item?.ingredients??[])
  }
  const closeModal=()=>{setModal(null);setD({});setDraftIngredients([])}

  const saveModal=()=>{
    if(!modal)return;const t=modal.type,id=modal.id
    if(t==='meal'){
      if(!d.name?.trim())return
      const rec:Meal={id:id??uid(),name:d.name.trim(),description:(d.description||'').trim(),mainImage:(d.mainImage||'').trim(),images:[],prepTime:0,cookTime:0,difficulty:'',defaultPortions:Math.max(1,Number(d.defaultPortions)||4),instructions:'',notes:(d.notes||'').trim(),isFavorite:false,categoryId:d.categoryId||'',tagIds:[],ingredients:id?data.meals.find(m=>m.id===id)!.ingredients:draftIngredients,createdAt:id?data.meals.find(m=>m.id===id)!.createdAt:now(),updatedAt:now()}
      persist({...data,meals:id?data.meals.map(m=>m.id===id?{...rec,ingredients:draftIngredients,isFavorite:m.isFavorite}:m):[...data.meals,{...rec,ingredients:draftIngredients}]})
    }else if(t==='category'){
      if(!d.name?.trim())return
      persist({...data,categories:id?data.categories.map(c=>c.id===id?{...c,name:d.name.trim(),color:d.color}:c):[...data.categories,{id:uid(),name:d.name.trim(),color:d.color||'#7f2433'}]})
    }else if(t==='tag'){
      if(!d.name?.trim())return
      persist({...data,tags:id?data.tags.map(t=>t.id===id?{...t,name:d.name.trim(),color:d.color}:t):[...data.tags,{id:uid(),name:d.name.trim(),color:d.color||'#7f2433'}]})
    }else if(t==='store'){
      if(!d.name?.trim())return
      setStores(prev=>id?prev.map(s=>s===id?d.name.trim():s):[...prev,d.name.trim()])
    }
    closeModal()
  }

  const del=(fn:()=>void,label:string)=>setConfirm({fn,label})

  const catName=(id:string)=>data.categories.find(c=>c.id===id)?.name??'â€”'
  const tagName=(id:string)=>data.tags.find(t=>t.id===id)?.name??''

  const filtered=useMemo(()=>{
    const q=query.trim().toLowerCase()
    let list=data.meals.filter(m=>{
      if(q&&!m.name.toLowerCase().includes(q))return false
      if(catFilter!=='all'&&m.categoryId!==catFilter)return false
      if(tagFilter.length&&!tagFilter.every(t=>m.tagIds.includes(t)))return false
      if(favOnly&&!m.isFavorite)return false
      return true
    })
    list=[...list].sort((a,b)=>{
      if(sortBy==='alpha')return a.name.localeCompare(b.name)
      if(sortBy==='prep')return a.prepTime-b.prepTime
      return b.createdAt.localeCompare(a.createdAt)
    })
    return list
  },[data.meals,query,catFilter,tagFilter,favOnly,sortBy])

  const detail=data.meals.find(m=>m.id===detailId)
  if(detail){
    if(portions<1)setPortions(detail.defaultPortions)
    const desired=portions||detail.defaultPortions
    return <div className="flex flex-col gap-5">
      <button className={`${control} self-start`} onClick={()=>{setDetailId(null);setPortions(1)}}><Icon name="Left"/> All meals</button>
      <div className="overflow-hidden rounded-sm border border-[#d7c4aa] bg-[#fbf6eb] shadow-[0_3px_12px_#592e2410]">
        <div className="relative bg-[#ecdfc8]">{detail.mainImage?<img src={detail.mainImage} alt="" className="mx-auto max-h-[50vh] w-full object-contain"/>:<div className="grid h-48 place-items-center text-[#755e50]"><Icon name="Utensils"/></div>}
          <button title="Favorite" onClick={()=>persist({...data,meals:data.meals.map(m=>m.id===detail.id?{...m,isFavorite:!m.isFavorite,updatedAt:now()}:m)})} className="absolute right-3 top-3 grid size-11 place-items-center rounded-full border border-[#e4bb8b] bg-[#fbf5e9]/90 hover:bg-[#fffaf1]" style={{color:detail.isFavorite?'#d5a16c':'#755e50'}}><Icon name="Star"/></button>
        </div>
        <div className="p-5 sm:p-6">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div><h2 className="font-display text-4xl text-[#412820]">{detail.name}</h2><p className="mt-1 text-sm text-[#684f43]">{catName(detail.categoryId)} Â· {detail.prepTime?`${detail.prepTime} min prep`:''} {detail.cookTime?`Â· ${detail.cookTime} min cook`:''} Â· {detail.defaultPortions} portions default</p>
              <div className="mt-2 flex flex-wrap gap-1">{detail.tagIds.map(t=>{const tag=data.tags.find(x=>x.id===t);return tag?<span key={t} className="rounded-full border px-2 py-0.5 text-xs" style={{borderColor:tag.color,color:tag.color}}>{tag.name}</span>:null})}</div>
            </div>
            <div className="flex gap-2"><button className={control} onClick={()=>openModal('meal',detail)}><Icon name="Edit"/> Edit</button><button className="text-xs text-[#b85c5c] hover:underline" onClick={()=>del(()=>{persist({...data,meals:data.meals.filter(m=>m.id!==detail.id)});setDetailId(null)},'Delete meal?')}>Delete</button></div>
          </div>
          {detail.description&&<p className="mt-3 text-[#5d453b]">{detail.description}</p>}
          {detail.notes&&<p className="mt-2 text-sm italic text-[#755e50]">{detail.notes}</p>}
        </div>
      </div>

      {/* Ingredients + scaling */}
      <div className="rounded-sm border border-[#d7c4aa] bg-[#fbf6eb] p-5 shadow-[0_3px_12px_#592e2410]">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h3 className="font-display text-2xl text-[#412820]">Ingredients</h3>
          <div className="flex items-center gap-2">
            <span className="text-sm text-[#684f43]">Portions:</span>
            <button className={control} onClick={()=>setPortions(p=>Math.max(1,(p||detail.defaultPortions)-1))}>âˆ’</button>
            <input type="number" min={1} className={`${control} w-16`} value={desired} onChange={e=>setPortions(Math.max(1,Number(e.target.value)||1))}/>
            <button className={control} onClick={()=>setPortions(p=>(p||detail.defaultPortions)+1)}>+</button>
            <span className="text-xs text-[#755e50]">(default {detail.defaultPortions})</span>
          </div>
        </div>
        {detail.ingredients.length===0?<p className="mt-3 text-sm text-[#684f43]">No ingredients yet.</p>:<ul className="mt-3 divide-y divide-[#e6d6bf]">
          {detail.ingredients.map(ing=><li key={ing.id} className="flex items-center gap-3 py-2 text-sm"><span className="flex-1 text-[#412820]">{ing.name}</span><span className="font-semibold text-[#7f2433]">{scale(ing.quantity,desired,detail.defaultPortions).toFixed(2).replace(/\.00$/,'')} {ing.unit}</span>{ing.quantity!==scale(ing.quantity,desired,detail.defaultPortions)&&<span className="text-xs text-[#755e50]">(was {ing.quantity} {ing.unit})</span>}{ing.notes&&<span className="text-xs italic text-[#755e50]">{ing.notes}</span>}</li>)}
        </ul>}
        <div className="mt-3 flex gap-2">
          <button className={control} onClick={()=>addToShopping(detail,desired)}><Icon name="Plus"/> Add to shopping list</button>
          <button className={control} onClick={()=>setShoppingView(true)}>View shopping list</button>
        </div>
      </div>

      {detail.instructions&&<div className="rounded-sm border border-[#d7c4aa] bg-[#fbf6eb] p-5 shadow-[0_3px_12px_#592e2410]"><h3 className="font-display text-2xl text-[#412820]">Instructions</h3><p className="mt-2 whitespace-pre-wrap text-[#5d453b]">{detail.instructions}</p></div>}
      {modal&&renderModal()}{confirm&&renderConfirm()}
    </div>
  }

  function handleAddKeyDown(e:any){if(e.key==='Enter'){addShoppingItem()}}
  function addShoppingItem(){
    const v=newItem.trim()
    if(v){
      persist({...data,shopping:[...data.shopping,{id:uid(),name:v,quantity:1,unit:'piece',store:'',isPurchased:false,notes:'',sources:[],createdAt:now()}]})
      setNewItem('')
    }
  }
  function addToShopping(meal:Meal,desired:number){
    const next=[...data.shopping]
    for(const ing of meal.ingredients){
      const qty=scale(ing.quantity,desired,meal.defaultPortions)
      const idx=next.findIndex(s=>s.name.toLowerCase()===ing.name.toLowerCase()&&s.unit===ing.unit)
      if(idx>=0){next[idx]={...next[idx],quantity:next[idx].quantity+qty,sources:[...next[idx].sources,{mealId:meal.id,quantity:qty,unit:ing.unit}]}}
      else next.push({id:uid(),name:ing.name,quantity:qty,unit:ing.unit,store:'',isPurchased:false,notes:ing.notes,sources:[{mealId:meal.id,quantity:qty,unit:ing.unit}],createdAt:now()})
    }
    persist({...data,shopping:next})
    setShoppingView(true)
  }

  // Shopping list view
  const tabs_Shopping=[['gallery','Gallery'],['shopping','Shopping list']]
  if(shoppingView){
    const items=data.shopping.filter(s=>shopFilter==='all'||(shopFilter==='purchased'?s.isPurchased:!s.isPurchased))
    return <div className="relative flex flex-col gap-5">
      <div className="flex flex-wrap items-center justify-between gap-3"><div></div><div className="flex gap-2"></div></div>
      <button className="absolute right-5 top-5 grid size-11 place-items-center rounded-full border border-[#e4bb8b] bg-white hover:bg-[#66023c]" onClick={()=>openModal('settings')}><Icon name="Settings"/></button>
      <div className="flex gap-2 overflow-x-auto pb-1 scrollbar-hide">{tabs_Shopping.map(([id,labelText])=><button key={id} className={`rounded-full border px-3 py-1 text-xs ${shoppingView&&id==='shopping'?'border-[#7f2433] bg-[#7f2433] text-[#f9ecd4]':'border-[#d9c5aa] bg-[#fbf5e9] text-[#684f43] hover:bg-[#eddfca]'}`} onClick={()=>setShoppingView(id==='shopping')}>{labelText}</button>)}</div><div className="flex flex-wrap items-center gap-2 mt-1"><button className="text-xs text-[#684f43] hover:underline" onClick={()=>{if(window.confirm('Clear purchased items?'))persist({...data,shopping:data.shopping.filter(s=>!s.isPurchased)})}}>Clear purchased</button><button className="text-xs text-[#b85c5c] hover:underline" onClick={()=>{if(window.confirm('Clear entire list?'))persist({...data,shopping:[]})}}>Clear all</button></div>
      <div className="flex gap-2 overflow-x-auto pb-1 scrollbar-hide">
        <div className="flex gap-2 flex-1 min-w-0">
          <input className={control} placeholder="Add item…" value={newItem} onChange={e=>setNewItem(e.target.value)} onKeyDown={handleAddKeyDown}/>
          <button className={control} onClick={addShoppingItem}>Add</button>
        </div>
      </div>

      <ul className="flex flex-col gap-2">
        {items.map(s=><li key={s.id} className="flex flex-wrap items-center gap-2 rounded-sm border border-[#d7c4aa] bg-[#fbf6eb] px-2 py-1">
          <input type="checkbox" checked={s.isPurchased} onChange={e=>persist({...data,shopping:data.shopping.map(x=>x.id===s.id?{...x,isPurchased:e.target.checked}:x)})} className="size-4 rounded-full border border-[#d7c4aa] accent-[#7f2433]"/>
          <span className={`flex-1 text-sm text-[#412820] ${s.isPurchased?'line-through opacity-60':''}`}>{s.name}</span>
          <input type="number" step="0.01" className={`${control} w-16 text-xs`} defaultValue={s.quantity} onChange={e=>persist({...data,shopping:data.shopping.map(x=>x.id===s.id?{...x,quantity:Number(e.target.value)||0}:x)})}/>
          <select className={control} value={s.store} onChange={e=>persist({...data,shopping:data.shopping.map(x=>x.id===s.id?{...x,store:e.target.value}:x)})}>{stores.map(st=><option key={st} value={st}>{st}</option>)}</select>
          <button className="text-xs text-[#b85c5c] hover:underline" onClick={()=>persist({...data,shopping:data.shopping.filter(x=>x.id!==s.id)})}><Icon name="Trash"/></button>
        </li>)}
        {items.length===0&&<p className="text-sm text-[#684f43]">No items.</p>}
      </ul>
      {modal&&renderModal()}{confirm&&renderConfirm()}
    </div>
  }

  // Main gallery
  const tabs=[['gallery','Gallery'],['shopping','Shopping list']]
  return <div className="flex flex-col gap-5">
    <div className="flex flex-wrap items-center justify-between gap-3">
      <div></div>
      <div className="flex gap-2">
      </div>
    </div>
    <div className="flex gap-2 overflow-x-auto pb-1 scrollbar-hide">{tabs.map(([id,labelText])=><button key={id} className={`rounded-full border px-3 py-1 text-xs ${!shoppingView&&id==='gallery'?'border-[#7f2433] bg-[#7f2433] text-[#f9ecd4]':shoppingView&&id==='shopping'?'border-[#7f2433] bg-[#7f2433] text-[#f9ecd4]':'border-[#d9c5aa] bg-[#fbf5e9] text-[#684f43] hover:bg-[#eddfca]'}`} onClick={()=>setShoppingView(id==='shopping')}>{labelText}</button>)}</div>
    <div className="flex flex-col gap-3 rounded-sm border border-[#d7c4aa] bg-[#fbf6eb] p-4 shadow-[0_3px_12px_#592e2410] sm:flex-row sm:items-center">
      <div className="relative flex-1"><span className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-[#755e50]"><Icon name="Search"/></span><input className={`${control} w-full pl-10`} placeholder="Search mealsâ€¦" value={query} onChange={e=>setQuery(e.target.value)}/></div>
      <select className={control} value={catFilter} onChange={e=>setCatFilter(e.target.value)}><option value="all">All categories</option>{data.categories.map(c=><option key={c.id} value={c.id}>{c.name}</option>)}</select>
      <button aria-label="Favorites" onClick={()=>setFavOnly(!favOnly)} className={`grid size-7 place-items-center rounded-full border border-[#d9c5aa] hover:bg-[#f0dfcd] ${favOnly?'text-[#b85c5c]':'text-[#684f43]'}`}><svg width="16" height="16" viewBox="0 0 24 24" fill={favOnly?'currentColor':'none'} stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round"><path d="M20.8 4.6a5.5 5.5 0 0 0-7.8 0L12 5.6l-1-1a5.5 5.5 0 0 0-7.8 7.8l1 1L12 21l7.8-7.6 1-1a5.5 5.5 0 0 0 0-7.8z"/></svg></button>
    </div>

    {filtered.length===0
      ? <div className="rounded-sm border border-dashed border-[#d7c4aa] bg-[#fbf6eb] p-12 text-center text-[#684f43]"><Sprig className="mx-auto mb-2 w-16 text-[#356b45]"/><p>{data.meals.length===0?'No meals yet.':'No meals match.'}</p><button className={`${control} mt-4`} onClick={data.meals.length===0?()=>openModal('meal'):()=>{setQuery('');setCatFilter('all');setTagFilter([]);setFavOnly(false)}}>{data.meals.length===0?<><Icon name="Plus"/> Add your first meal</>:'Clear filters'}</button></div>
      : <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {filtered.map(m=><article key={m.id} className="group overflow-hidden rounded-sm border border-[#d7c4aa] bg-[#fbf6eb] shadow-[0_3px_12px_#592e2410]">
          <button className="block w-full text-left" onClick={()=>{setDetailId(m.id);setPortions(m.defaultPortions)}}>
            <div className="relative aspect-[4/3] w-full overflow-hidden bg-[#ecdfc8]">{m.mainImage?<img src={m.mainImage} alt="" className="size-full object-cover transition duration-300 group-hover:scale-105"/>:<div className="grid size-full place-items-center text-[#755e50]"><Icon name="Utensils"/></div>}<button title="Favorite" onClick={(e)=>{e.stopPropagation();persist({...data,meals:data.meals.map((x)=>x.id===m.id?{...x,isFavorite:!x.isFavorite,updatedAt:now()}:x)});}} className="absolute right-2 top-2 grid size-9 place-items-center rounded-full border border-[#e4bb8b] bg-[#fbf5e9]/90" style={{color:m.isFavorite?'#d5a16c':'#755e50'}}><Icon name="Star"/></button></div>
            <div className="p-3"><h3 className="truncate font-display text-xl text-[#412820]">{m.name}</h3><p className="text-xs text-[#684f43]">{data.categories.find(c=>c.id===m.categoryId)?.name} Â· {m.prepTime?`${m.prepTime}+${m.cookTime} min`:''}</p></div>
          </button>
        </article>)}
      </div>}
    {modal&&renderModal()}{confirm&&renderConfirm()}
  </div>

  function renderConfirm(){return <Modal title="Confirm" onClose={()=>setConfirm(null)}><p className="mb-4 text-sm text-[#684f43]">{confirm!.label}</p><div className="flex justify-end gap-2"><button className={control} onClick={()=>setConfirm(null)}>Cancel</button><button className={control} onClick={()=>{confirm!.fn();setConfirm(null)}}>Confirm</button></div></Modal>}
  function renderSettingsModal(){
    return <div className="flex flex-col gap-4">
      <div className="flex flex-col gap-2">
        <p className="text-sm font-semibold text-[#412820]">Stores</p>
        <div className="flex flex-wrap gap-2">{stores.map(st=><div key={st} className="flex items-center gap-2 rounded-sm border border-[#d7c4aa] bg-[#fbf5e9] px-3 py-1"><span className="text-sm text-[#412820]">{st}</span><button className="text-xs text-[#b85c5c] hover:underline" onClick={()=>del(()=>setStores(prev=>prev.filter(s=>s!==st)),"Delete "+st+"?")}>Delete</button></div>)}</div>
        <div className="flex gap-2"><input className={`${control} flex-1`} placeholder="New store" value={d.name??''} onChange={e=>setDk('name',e.target.value)}/><button className={control} onClick={()=>{if(!d.name?.trim())return;setStores(prev=>[...prev,d.name.trim()]);setDk('name','')}}>Add</button></div>
      </div>
    </div>}
  function renderModal(){if(!modal)return null;const t=modal.type;let title='';let body:React.ReactNode=null
    if(t==='meal'){title=modal.id?'Edit meal':'Add meal';body=<div className="flex flex-col gap-4">
      <div className="flex gap-3"><div className={`${field} flex-1`}><label className={label}>Name</label><input className={control} value={d.name??''} onChange={e=>setDk('name',e.target.value)}/></div><div className={`${field} flex-1`}><label className={label}>Category</label><select className={control} value={d.categoryId??''} onChange={e=>setDk('categoryId',e.target.value)}>{data.categories.map(c=><option key={c.id} value={c.id}>{c.name}</option>)}</select></div></div>
      <div className={field}><label className={label}>Main picture (camera)</label>
        {d.mainImage&&<img src={d.mainImage} alt="" className="mb-2 h-32 w-full rounded-sm border border-[#d7c4aa] object-cover"/>}
        <input type="file" accept="image/*" capture="environment" onChange={async e=>{const f=e.target.files?.[0];if(!f)return;const r=new FileReader();r.onload=()=>setDk('mainImage',String(r.result));r.readAsDataURL(f)}} className="text-xs"/>
      </div>
      <div className="flex gap-3"><div className={`${field} flex-1`}><label className={label}>Default portions</label><input type="number" min={1} className={control} value={d.defaultPortions??''} onChange={e=>setDk('defaultPortions',e.target.value)}/></div></div>
      <div className={field}><label className={label}>Notes</label><textarea className={`${control} min-h-16`} value={d.notes??''} onChange={e=>setDk('notes',e.target.value)}/></div>
      <div className={field}><label className={label}>Ingredients</label>
        <ul className="flex flex-col gap-1">{draftIngredients.map(ing=><li key={ing.id} className="flex items-center gap-2 text-sm"><span className="flex-1">{ing.name}</span><span>{ing.quantity} {ing.unit}</span><button className="text-[#b85c5c] hover:underline" onClick={()=>setDraftIngredients(prev=>prev.filter(i=>i.id!==ing.id))}>âœ•</button></li>)}</ul>
        <div className="mt-2 flex flex-wrap gap-2"><input className={`${control} flex-1`} placeholder="Ingredient" value={d.ingName??''} onChange={e=>setDk('ingName',e.target.value)}/><input type="number" step="0.01" className={`${control} w-20`} placeholder="qty" value={d.ingQty??''} onChange={e=>setDk('ingQty',e.target.value)}/><select className={control} value={d.ingUnit??'g'} onChange={e=>setDk('ingUnit',e.target.value)}>{units.map(u=><option key={u} value={u}>{u}</option>)}</select><button className={control} onClick={()=>{if(!d.ingName?.trim())return;const ing:MealIngredient={id:uid(),name:d.ingName.trim(),quantity:Number(d.ingQty)||0,unit:d.ingUnit||'g',notes:''};setDraftIngredients(prev=>[...prev,ing]);setDk('ingName','');setDk('ingQty','')}}><Icon name="Plus"/></button></div>
      </div>
    </div>}
    if(t==='category'){title=modal.id?'Edit category':'New category';body=<div className="flex flex-col gap-3"><div className={field}><label className={label}>Name</label><input className={control} value={d.name??''} onChange={e=>setDk('name',e.target.value)}/></div><div className={field}><label className={label}>Color</label><input type="color" className="h-11 w-11 cursor-pointer rounded-sm border border-[#d9c5aa]" value={d.color??'#7f2433'} onChange={e=>setDk('color',e.target.value)}/></div></div>}
    if(t==='tag'){title=modal.id?'Edit tag':'New tag';body=<div className="flex flex-col gap-3"><div className={field}><label className={label}>Name</label><input className={control} value={d.name??''} onChange={e=>setDk('name',e.target.value)}/></div><div className={field}><label className={label}>Color</label><input type="color" className="h-11 w-11 cursor-pointer rounded-sm border border-[#d9c5aa]" value={d.color??'#7f2433'} onChange={e=>setDk('color',e.target.value)}/></div></div>}
    if(t==='store'){title=modal.id?'Edit store':'New store';body=<div className="flex flex-col gap-3"><div className={field}><label className={label}>Name</label><input className={control} value={d.name??''} onChange={e=>setDk('name',e.target.value)}/></div></div>}
    if(t==='settings'){title='Shopping settings';body=renderSettingsModal()}
    return <Modal title={title} onClose={closeModal} wide={t==='meal'}><div className="flex flex-col gap-4">{body}<div className="flex justify-end gap-2"><button className={control} onClick={closeModal}>Cancel</button><button className={control} onClick={saveModal}>Save</button></div></div></Modal>
  }
}

