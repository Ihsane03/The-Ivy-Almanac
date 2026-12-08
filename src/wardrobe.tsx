import {useState, useMemo} from 'react'
import {Icon, Ivy, Sprig, control, uid, fmt, fromDateStr, loadJSON, saveJSON} from './shared'

export interface TagCategory{id:string;name:string;displayOrder:number}
export interface OutfitTag{id:string;name:string;color:string;icon:string;categoryId:string}
export interface OutfitImage{id:string;imageUrl:string;displayOrder:number}
export interface Outfit{id:string;name:string;description:string;mainImage:string;images:OutfitImage[];tagIds:string[];season:string;isFavorite:boolean;createdAt:string;updatedAt:string}

const STORAGE_OUTFITS='planner.wardrobe.outfits.v1'
const STORAGE_CATEGORIES='planner.wardrobe.categories.v1'
const STORAGE_TAGS='planner.wardrobe.tags.v1'

const now=()=>new Date().toISOString()

const defaultCategories:TagCategory[]=[
  {id:'weather',name:'Weather',displayOrder:0},
  {id:'comfort',name:'Comfort & Style',displayOrder:1},
  {id:'activity',name:'Activity',displayOrder:2},
  {id:'occasion',name:'Occasion',displayOrder:3},
]
const seed:['weather'|'comfort'|'activity'|'occasion',string,string,string,string][]=[
  ['weather','Sunny','#d5a16c','Sun','sunny'],
  ['weather','Rainy','#174E64','Rain','rainy'],
  ['weather','Windy','#356B45','Wind','windy'],
  ['weather','Snowy','#702963','Snow','snowy'],
  ['weather','Hot','#b85c5c','Sun','hot'],
  ['weather','Cold','#2b4a66','Snow','cold'],
  ['weather','Mild weather','#7a8b4a','Cloud','mild'],
  ['comfort','Comfortable','#7F2433','Heart','comfortable'],
  ['comfort','Cozy','#a4552e','Heart','cozy'],
  ['comfort','Elegant','#412820','Star','elegant'],
  ['comfort','Casual','#356B45','People','casual'],
  ['comfort','Chic','#702963','Star','chic'],
  ['comfort','Minimalist','#684f43','Filter','minimalist'],
  ['activity','Sporty','#174E64','Wind','sporty'],
  ['activity','Walking','#356B45','People','walking'],
  ['activity','Gym','#7F2433','Wind','gym'],
  ['activity','Studying','#702963','Clock','studying'],
  ['activity','Work','#412820','Clock','work'],
  ['activity','Travelling','#b07d3a','Link','travelling'],
  ['occasion','Everyday','#7a8b4a','Clock','everyday'],
  ['occasion','University','#174E64','Clock','university'],
  ['occasion','Dinner','#7F2433','Gift','dinner'],
  ['occasion','Formal event','#412820','Star','formal'],
  ['occasion','Wedding','#702963','Heart','wedding'],
  ['occasion','Outdoor activity','#356B45','Sun','outdoor'],
]
const defaultTags:OutfitTag[]=seed.map(([cat,name,color,icon,id])=>({id,name,color,icon,categoryId:cat}))

const seasons=['','Spring','Summer','Autumn','Winter','All season']

function fileToDataUrl(file:File,maxDim=900):Promise<string>{
  return new Promise((resolve,reject)=>{
    const reader=new FileReader()
    reader.onerror=()=>reject(reader.error)
    reader.onload=()=>{
      const img=new Image()
      img.onerror=()=>reject(new Error('Could not read image'))
      img.onload=()=>{
        let {width,height}=img
        if(width>maxDim||height>maxDim){const r=Math.min(maxDim/width,maxDim/height);width=Math.round(width*r);height=Math.round(height*r)}
        const canvas=document.createElement('canvas');canvas.width=width;canvas.height=height
        const ctx=canvas.getContext('2d')
        if(!ctx){resolve(reader.result as string);return}
        ctx.drawImage(img,0,0,width,height)
        resolve(canvas.toDataURL('image/jpeg',0.82))
      }
      img.src=reader.result as string
    }
    reader.readAsDataURL(file)
  })
}

function Modal({title,onClose,children,wide=false}:{title:string;onClose:()=>void;children:React.ReactNode;wide?:boolean}){
  return <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#66023c]/40 p-4" onClick={onClose}>
    <div className={`max-h-[92vh] w-full ${wide?'max-w-3xl':'max-w-lg'} overflow-y-auto rounded-sm border border-[#d7c4aa] bg-[#fbf5e9] p-6 shadow-[0_8px_32px_#592e2430]`} onClick={e=>e.stopPropagation()}>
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

function TagChip({tag,active,onClick}:{tag:OutfitTag;active?:boolean;onClick?:()=>void}){
  const Comp=onClick?'button':'span'
  return <Comp onClick={onClick} className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-xs font-medium transition ${active?'text-white':'bg-[#fffaf1]'}`} style={active?{backgroundColor:tag.color,borderColor:tag.color,color:'#fff'}:{borderColor:tag.color,color:tag.color}}>
    {tag.icon&&<Icon name={tag.icon}/>}<span>{tag.name}</span>
  </Comp>
}

export default function Wardrobe(){
  const today=new Date()
  const [outfits,setOutfits]=useState<Outfit[]>(()=>loadJSON<Outfit[]>(STORAGE_OUTFITS,[]))
  const [categories,setCategories]=useState<TagCategory[]>(()=>loadJSON<TagCategory[]>(STORAGE_CATEGORIES,defaultCategories))
  const [tags,setTags]=useState<OutfitTag[]>(()=>loadJSON<OutfitTag[]>(STORAGE_TAGS,defaultTags))

  const [query,setQuery]=useState('')
  const [selectedTagIds,setSelectedTagIds]=useState<string[]>([])
  const [categoryFilter,setCategoryFilter]=useState('all')
  const [favOnly,setFavOnly]=useState(false)
  const [sortBy,setSortBy]=useState<'recent'|'oldest'|'alpha'|'favorites'>('recent')

  const [detailId,setDetailId]=useState<string|null>(null)
  const [outfitModal,setOutfitModal]=useState(false)
  const [editingId,setEditingId]=useState<string|null>(null)
  const [tagManager,setTagManager]=useState(false)
  const [confirmDelete,setConfirmDelete]=useState<Outfit|null>(null)
  const [error,setError]=useState('')
  const [busy,setBusy]=useState(false)

  // outfit draft
  const [oName,setOName]=useState('')
  const [oMain,setOMain]=useState('')
  const [oExtra,setOExtra]=useState<OutfitImage[]>([])
  const [oDesc,setODesc]=useState('')
  const [oTags,setOTags]=useState<string[]>([])
  const [oSeason,setOSeason]=useState('')
  const [oFav,setOFav]=useState(false)
  // quick tag
  const [qtName,setQTName]=useState('');const [qtCat,setQTCat]=useState(categories[0]?.id??'');const [qtColor,setQTColor]=useState('#7F2433')

  const persistOutfits=(n:Outfit[])=>{setOutfits(n);saveJSON(STORAGE_OUTFITS,n)}
  const persistCategories=(n:TagCategory[])=>{setCategories(n);saveJSON(STORAGE_CATEGORIES,n)}
  const persistTags=(n:OutfitTag[])=>{setTags(n);saveJSON(STORAGE_TAGS,n)}

  const sortedCategories=useMemo(()=>[...categories].sort((a,b)=>a.displayOrder-b.displayOrder),[categories])
  const tagName=(id:string)=>tags.find(t=>t.id===id)?.name??''
  const tagsForCategory=(cid:string)=>tags.filter(t=>t.categoryId===cid)

  // tag/category management
  const addCategory=()=>{const name=prompt('New category name');if(name&&name.trim()){persistCategories([...categories,{id:uid(),name:name.trim(),displayOrder:categories.length}])}}
  const renameCategory=(c:TagCategory,name:string)=>{if(name.trim())persistCategories(categories.map(x=>x.id===c.id?{...x,name:name.trim()}:x))}
  const removeCategory=(c:TagCategory)=>{
    if(tags.some(t=>t.categoryId===c.id)){alert('Reassign or delete the tags in this category first.');return}
    persistCategories(categories.filter(x=>x.id!==c.id))
  }
  const addTag=(catId:string,name:string,color:string,icon:string)=>{if(!name.trim()||!catId)return;const t:OutfitTag={id:uid(),name:name.trim(),color,icon,categoryId:catId};persistTags([...tags,t]);return t.id}
  const renameTag=(t:OutfitTag,name:string)=>{if(name.trim())persistTags(tags.map(x=>x.id===t.id?{...x,name:name.trim()}:x))}
  const recolorTag=(t:OutfitTag,color:string)=>persistTags(tags.map(x=>x.id===t.id?{...x,color}:x))
  const moveTag=(t:OutfitTag,catId:string)=>persistTags(tags.map(x=>x.id===t.id?{...x,categoryId:catId}:x))
  const removeTag=(t:OutfitTag)=>{persistTags(tags.filter(x=>x.id!==t.id));persistOutfits(outfits.map(o=>o.tagIds.includes(t.id)?{...o,tagIds:o.tagIds.filter(id=>id!==t.id),updatedAt:now()}:o));setSelectedTagIds(ids=>ids.filter(id=>id!==t.id));setOTags(ids=>ids.filter(id=>id!==t.id))}

  // outfit CRUD
  const resetOutfitForm=()=>{setOName('');setOMain('');setOExtra([]);setODesc('');setOTags([]);setOSeason('');setOFav(false);setEditingId(null);setError('');setQTName('')}
  const openNewOutfit=()=>{resetOutfitForm();setQTCat(categories[0]?.id??'');setOutfitModal(true)}
  const openEditOutfit=(o:Outfit)=>{setEditingId(o.id);setOName(o.name);setOMain(o.mainImage);setOExtra(o.images);setODesc(o.description);setOTags(o.tagIds);setOSeason(o.season);setOFav(o.isFavorite);setError('');setOutfitModal(true)}
  const saveOutfit=()=>{
    if(!oMain){setError('A main picture is required.');return}
    const rec:Outfit={id:editingId??uid(),name:oName.trim(),description:oDesc.trim(),mainImage:oMain,images:oExtra,tagIds:oTags,season:oSeason,isFavorite:oFav,createdAt:outfits.find(o=>o.id===editingId)?.createdAt??now(),updatedAt:now()}
    persistOutfits(editingId?outfits.map(o=>o.id===editingId?rec:o):[...outfits,rec])
    setOutfitModal(false);resetOutfitForm()
  }
  const removeOutfit=(o:Outfit)=>{persistOutfits(outfits.filter(x=>x.id!==o.id));setConfirmDelete(null);if(detailId===o.id)setDetailId(null)}
  const toggleFavorite=(o:Outfit)=>persistOutfits(outfits.map(x=>x.id===o.id?{...x,isFavorite:!x.isFavorite,updatedAt:now()}:x))

  const onMainFile=async(files:FileList|null)=>{if(!files?.[0])return;setBusy(true);try{setOMain(await fileToDataUrl(files[0]))}catch{setError('Could not read that image.')}finally{setBusy(false)}}
  const onExtraFiles=async(files:FileList|null)=>{if(!files?.length)return;setBusy(true);try{const arr=await Promise.all(Array.from(files).map(f=>fileToDataUrl(f)));setOExtra(prev=>[...prev,...arr.map((imageUrl,i)=>({id:uid(),imageUrl,displayOrder:prev.length+i}))])}catch{setError('Could not read one of those images.')}finally{setBusy(false)}}

  const quickAddTag=()=>{if(!qtName.trim()||!qtCat)return;const id=addTag(qtCat,qtName,qtColor,'');if(id){setOTags(ids=>[...ids,id]);setQTName('')}}

  const filtered=useMemo(()=>{
    const q=query.trim().toLowerCase()
    let list=outfits.filter(o=>{
      if(q&&!`${o.name} ${o.description}`.toLowerCase().includes(q))return false
      if(favOnly&&!o.isFavorite)return false
      if(categoryFilter!=='all'&&!o.tagIds.some(id=>tags.find(t=>t.id===id)?.categoryId===categoryFilter))return false
      if(selectedTagIds.length&&!selectedTagIds.every(id=>o.tagIds.includes(id)))return false
      return true
    })
    list=[...list].sort((a,b)=>{
      if(sortBy==='recent')return b.createdAt.localeCompare(a.createdAt)
      if(sortBy==='oldest')return a.createdAt.localeCompare(b.createdAt)
      if(sortBy==='alpha')return (a.name||'Untitled').localeCompare(b.name||'Untitled')
      if(a.isFavorite!==b.isFavorite)return a.isFavorite?-1:1
      return b.createdAt.localeCompare(a.createdAt)
    })
    return list
  },[outfits,query,favOnly,categoryFilter,selectedTagIds,sortBy,tags])

  const activeFilterCount=selectedTagIds.length+(categoryFilter!=='all'?1:0)+(favOnly?1:0)+(query?1:0)
  const clearFilters=()=>{setQuery('');setSelectedTagIds([]);setCategoryFilter('all');setFavOnly(false)}
  const toggleTag=(id:string)=>setSelectedTagIds(ids=>ids.includes(id)?ids.filter(x=>x!==id):[...ids,id])

  // ---- Detail view ----
  const detail=outfits.find(o=>o.id===detailId)
  if(detail){
    const grouped=sortedCategories.map(c=>({c,tags:tags.filter(t=>t.categoryId===c.id&&detail.tagIds.includes(t.id))})).filter(g=>g.tags.length)
    return <div className="flex flex-col gap-5">
      <button className={`${control} self-start`} onClick={()=>setDetailId(null)}><Icon name="Left"/> Back to wardrobe</button>
      <div className="overflow-hidden rounded-sm border border-[#d7c4aa] bg-[#fbf6eb] shadow-[0_3px_12px_#592e2410]">
        <div className="relative bg-[#ecdfc8]">
          <img src={detail.mainImage} alt={detail.name||'Outfit'} className="mx-auto max-h-[60vh] w-full object-contain"/>
          <button title="Toggle favorite" onClick={()=>toggleFavorite(detail)} className="absolute right-3 top-3 grid size-11 place-items-center rounded-full border border-[#e4bb8b] bg-[#fbf5e9]/90 hover:bg-[#fffaf1]" style={{color:detail.isFavorite?'#d5a16c':'#755e50'}}><Icon name="Star"/></button>
        </div>
        <div className="flex flex-col gap-4 p-5 sm:p-6">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div className="min-w-0">
              <h2 className="font-display text-4xl leading-none text-[#412820]">{detail.name||'Untitled outfit'}</h2>
              <p className="mt-2 text-sm text-[#684f43]">Added {fmt(fromDateStr(detail.createdAt.slice(0,10)),{month:'long',day:'numeric',year:'numeric'})}{detail.season?` · ${detail.season}`:''}{detail.isFavorite?' · ★ Favorite':''}</p>
            </div>
            <div className="flex gap-2"><button className={control} onClick={()=>openEditOutfit(detail)}><Icon name="Edit"/> Edit</button><button className="text-xs text-[#b85c5c] hover:underline" onClick={()=>setConfirmDelete(detail)}><Icon name="Trash"/></button></div>
          </div>
          {detail.description&&<p className="whitespace-pre-wrap text-[#5d453b]">{detail.description}</p>}
          {detail.images.length>0&&<div className="flex flex-wrap gap-3">{detail.images.map(img=><img key={img.id} src={img.imageUrl} alt="" className="h-28 w-28 rounded-sm border border-[#d7c4aa] object-cover"/>)}</div>}
          {grouped.length>0&&<div className="flex flex-col gap-3 border-t border-[#e0d0b9] pt-4">{grouped.map(g=><div key={g.c.id}><p className={label}>{g.c.name}</p><div className="mt-1 flex flex-wrap gap-2">{g.tags.map(t=><TagChip key={t.id} tag={t}/>)}</div></div>)}</div>}
        </div>
      </div>
      {outfitModal&&renderOutfitModal()}
      {confirmDelete&&renderConfirm()}
    </div>
  }

  // ---- Gallery view ----
  return <div className="flex flex-col gap-5">
    <div className="flex flex-wrap items-center justify-between gap-3">
      <div><h2 className="font-display text-3xl text-[#412820]">My Wardrobe</h2><p className="text-sm text-[#684f43]">A visual journal of the looks you love.</p></div>
      <div className="flex gap-2">
        <button className={control} onClick={()=>setTagManager(true)}><Icon name="Settings"/> Tags</button>
        <button className={control} onClick={openNewOutfit}><Icon name="Plus"/> Add outfit</button>
      </div>
    </div>

    <div className="flex flex-col gap-3 rounded-sm border border-[#d7c4aa] bg-[#fbf6eb] p-4 shadow-[0_3px_12px_#592e2410]">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
        <div className="relative flex-1">
          <span className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-[#755e50]"><Icon name="Search"/></span>
          <input className={`${control} w-full pl-10`} placeholder="Search outfits…" value={query} onChange={e=>setQuery(e.target.value)}/>
        </div>
        <select className={control} value={categoryFilter} onChange={e=>setCategoryFilter(e.target.value)}><option value="all">All categories</option>{sortedCategories.map(c=><option key={c.id} value={c.id}>{c.name}</option>)}</select>
        <label className="inline-flex items-center gap-2 text-sm text-[#412820]"><input type="checkbox" checked={favOnly} onChange={e=>setFavOnly(e.target.checked)}/><Icon name="Star"/> Favorites</label>
        <select className={control} value={sortBy} onChange={e=>setSortBy(e.target.value as typeof sortBy)}>
          <option value="recent">Recently added</option>
          <option value="oldest">Oldest added</option>
          <option value="alpha">Alphabetical</option>
          <option value="favorites">Favorites first</option>
        </select>
      </div>
      {sortedCategories.some(c=>tagsForCategory(c.id).length>0)&&<div className="flex flex-col gap-2 border-t border-[#e6d6bf] pt-3">
        {sortedCategories.map(c=>tagsForCategory(c.id).length>0&&<div key={c.id} className="flex flex-wrap items-center gap-2"><span className="w-24 shrink-0 text-xs font-semibold uppercase tracking-[.1em] text-[#755e50]">{c.name}</span>{tagsForCategory(c.id).map(t=><TagChip key={t.id} tag={t} active={selectedTagIds.includes(t.id)} onClick={()=>toggleTag(t.id)}/>)}</div>)}
      </div>}
      {activeFilterCount>0&&<div className="flex items-center justify-between border-t border-[#e6d6bf] pt-3"><span className="text-xs text-[#684f43]">{filtered.length} {filtered.length===1?'outfit':'outfits'} · {activeFilterCount} active {activeFilterCount===1?'filter':'filters'}</span><button className="text-xs text-[#7f2433] hover:underline" onClick={clearFilters}>Clear filters</button></div>}
    </div>

    {filtered.length===0
      ? <div className="rounded-sm border border-dashed border-[#d7c4aa] bg-[#fbf6eb] p-12 text-center text-[#684f43]"><Sprig className="mx-auto mb-2 w-16 text-[#356b45]"/><p>{outfits.length===0?'Your wardrobe is empty.':'No outfits match your filters.'}</p><button className={`${control} mt-4`} onClick={outfits.length===0?openNewOutfit:clearFilters}>{outfits.length===0?<><Icon name="Plus"/> Add your first outfit</>:'Clear filters'}</button></div>
      : <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-4">
        {filtered.map(o=><article key={o.id} className="group relative overflow-hidden rounded-sm border border-[#d7c4aa] bg-[#fbf6eb] shadow-[0_3px_12px_#592e2410] transition hover:shadow-[0_6px_20px_#592e2420]">
          <button className="block w-full text-left" onClick={()=>setDetailId(o.id)}>
            <div className="relative aspect-[3/4] w-full overflow-hidden bg-[#ecdfc8]">
              <img src={o.mainImage} alt={o.name||'Outfit'} className="size-full object-cover transition duration-300 group-hover:scale-105"/>
            </div>
            <div className="p-3">
              <h3 className="truncate font-display text-xl leading-tight text-[#412820]">{o.name||'Untitled outfit'}</h3>
              <div className="mt-2 flex flex-wrap gap-1">{o.tagIds.slice(0,3).map(id=>{const t=tags.find(x=>x.id===id);return t?<span key={id} className="size-2.5 rounded-full" style={{backgroundColor:t.color}} title={t.name}/>:null})}{o.tagIds.length>3&&<span className="text-[10px] text-[#755e50]">+{o.tagIds.length-3}</span>}</div>
            </div>
          </button>
          <button title="Toggle favorite" onClick={()=>toggleFavorite(o)} className="absolute right-2 top-2 grid size-9 place-items-center rounded-full border border-[#e4bb8b] bg-[#fbf5e9]/90 hover:bg-[#fffaf1]" style={{color:o.isFavorite?'#d5a16c':'#755e50'}}><Icon name="Star"/></button>
        </article>)}
      </div>}

    {outfitModal&&renderOutfitModal()}
    {tagManager&&renderTagManager()}
    {confirmDelete&&renderConfirm()}
  </div>

  function renderConfirm(){return <Modal title="Delete outfit" onClose={()=>setConfirmDelete(null)}>
    <p className="mb-4 text-sm text-[#684f43]">Delete <span className="font-semibold text-[#412820]">{confirmDelete!.name||'this outfit'}</span>? This cannot be undone.</p>
    <div className="flex justify-end gap-2"><button className={control} onClick={()=>setConfirmDelete(null)}>Cancel</button><button className={control} onClick={()=>removeOutfit(confirmDelete!)}>Delete outfit</button></div>
  </Modal>}

  function renderOutfitModal(){return <Modal title={editingId?'Edit outfit':'Add outfit'} onClose={()=>{setOutfitModal(false);resetOutfitForm()}} wide>
    <div className="flex flex-col gap-4">
      <div className="grid gap-4 sm:grid-cols-[180px_minmax(0,1fr)]">
        <div className={field}>
          <label className={label}>Main picture (required)</label>
          <div className="relative grid aspect-[3/4] w-full place-items-center overflow-hidden rounded-sm border border-dashed border-[#c9b393] bg-[#f4ebdb] text-[#755e50]">
            {oMain?<img src={oMain} alt="" className="size-full object-cover"/>:<span className="p-2 text-center text-xs">No picture</span>}
          </div>
          <input type="file" accept="image/*" onChange={e=>onMainFile(e.target.files)} className="text-xs"/>
        </div>
        <div className="flex flex-col gap-3">
          <div className={field}><label className={label}>Outfit name (optional)</label><input className={control} value={oName} onChange={e=>setOName(e.target.value)} placeholder="e.g. Rainy day look"/></div>
          <div className={field}><label className={label}>Description / notes</label><textarea className={`${control} min-h-20`} value={oDesc} onChange={e=>setODesc(e.target.value)} placeholder="Personal notes about this look"/></div>
          <div className="flex gap-3">
            <div className={`${field} flex-1`}><label className={label}>Season (optional)</label><select className={control} value={oSeason} onChange={e=>setOSeason(e.target.value)}>{seasons.map(s=><option key={s} value={s}>{s||'—'}</option>)}</select></div>
            <label className="flex items-end gap-2 pb-2 text-sm text-[#412820]"><input type="checkbox" checked={oFav} onChange={e=>setOFav(e.target.checked)}/><Icon name="Star"/> Favorite</label>
          </div>
        </div>
      </div>

      <div className={field}>
        <label className={label}>Additional pictures (optional)</label>
        <input type="file" accept="image/*" multiple onChange={e=>onExtraFiles(e.target.files)} className="text-xs"/>
        {oExtra.length>0&&<div className="mt-1 flex flex-wrap gap-2">{oExtra.map(img=><div key={img.id} className="relative"><img src={img.imageUrl} alt="" className="h-20 w-20 rounded-sm border border-[#d7c4aa] object-cover"/><button onClick={()=>setOExtra(prev=>prev.filter(x=>x.id!==img.id))} className="absolute -right-1 -top-1 grid size-5 place-items-center rounded-full bg-[#7f2433] text-xs text-white">✕</button></div>)}</div>}
      </div>

      <div className={field}>
        <label className={label}>Tags</label>
        {sortedCategories.map(c=>tagsForCategory(c.id).length>0&&<div key={c.id} className="mb-1"><p className="text-[11px] font-semibold uppercase tracking-[.1em] text-[#755e50]">{c.name}</p><div className="mt-1 flex flex-wrap gap-2">{tagsForCategory(c.id).map(t=><TagChip key={t.id} tag={t} active={oTags.includes(t.id)} onClick={()=>setOTags(ids=>ids.includes(t.id)?ids.filter(x=>x!==t.id):[...ids,t.id])}/>)}</div></div>)}
        <div className="mt-2 flex flex-wrap items-end gap-2 rounded-sm border border-dashed border-[#c9b393] bg-[#f7eeda] p-2">
          <div className={`${field} flex-1`}><label className="text-[11px] text-[#755e50]">New tag</label><input className={control} value={qtName} onChange={e=>setQTName(e.target.value)} placeholder="Tag name"/></div>
          <select className={control} value={qtCat} onChange={e=>setQTCat(e.target.value)}>{sortedCategories.map(c=><option key={c.id} value={c.id}>{c.name}</option>)}</select>
          <input type="color" className="h-11 w-11 cursor-pointer rounded-sm border border-[#d9c5aa]" value={qtColor} onChange={e=>setQTColor(e.target.value)}/>
          <button className={control} onClick={quickAddTag}>Add tag</button>
        </div>
      </div>

      {error&&<p className="text-sm text-[#b85c5c]">{error}</p>}
      {busy&&<p className="text-sm text-[#684f43]">Processing image…</p>}
      <div className="flex justify-end gap-2"><button className={control} onClick={()=>{setOutfitModal(false);resetOutfitForm()}}>Cancel</button><button className={control} onClick={saveOutfit}>Save outfit</button></div>
    </div>
  </Modal>}

  function renderTagManager(){return <Modal title="Tags & categories" onClose={()=>setTagManager(false)} wide>
    <div className="flex flex-col gap-4">
      <div className="flex items-center justify-between"><p className="text-sm text-[#684f43]">Customize how you organize your wardrobe.</p><button className={control} onClick={addCategory}><Icon name="Plus"/> New category</button></div>
      {sortedCategories.map(c=><div key={c.id} className="rounded-sm border border-[#d7c4aa] bg-[#fffaf1] p-3">
        <div className="mb-2 flex items-center gap-2">
          <input className="flex-1 border-none bg-transparent font-display text-xl text-[#412820] focus:outline-none" defaultValue={c.name} onBlur={e=>renameCategory(c,e.target.value)}/>
          <span className="text-xs text-[#755e50]">{tagsForCategory(c.id).length}</span>
          <button className="text-[#b85c5c] hover:underline" onClick={()=>removeCategory(c)}><Icon name="Trash"/></button>
        </div>
        <ul className="flex flex-col gap-1">
          {tagsForCategory(c.id).map(t=><li key={t.id} className="flex flex-wrap items-center gap-2 rounded-sm bg-[#fbf6eb] px-2 py-1">
            <input type="color" className="h-7 w-7 cursor-pointer rounded border border-[#d9c5aa]" value={t.color} onChange={e=>recolorTag(t,e.target.value)}/>
            <input className="min-w-24 flex-1 border-none bg-transparent text-sm text-[#412820] focus:outline-none" defaultValue={t.name} onBlur={e=>renameTag(t,e.target.value)}/>
            <select className="rounded-sm border border-[#d9c5aa] bg-[#fbf5e9] px-1 py-0.5 text-xs" value={t.categoryId} onChange={e=>moveTag(t,e.target.value)}>{sortedCategories.map(cc=><option key={cc.id} value={cc.id}>{cc.name}</option>)}</select>
            <button className="text-[#b85c5c] hover:underline" onClick={()=>removeTag(t)}><Icon name="Trash"/></button>
          </li>)}
        </ul>
        <div className="mt-2 flex flex-wrap items-center gap-2">
          <input className={`${control} flex-1`} placeholder={`New ${c.name.toLowerCase()} tag`} value={qtCat===c.id?qtName:''} onChange={e=>{setQTCat(c.id);setQTName(e.target.value)}}/>
          <input type="color" className="h-11 w-11 cursor-pointer rounded-sm border border-[#d9c5aa]" value={qtColor} onChange={e=>setQTColor(e.target.value)}/>
          <button className={control} onClick={()=>{if(qtCat===c.id){addTag(c.id,qtName,qtColor,'');setQTName('')}}}><Icon name="Plus"/> Add</button>
        </div>
      </div>)}
      <div className="flex justify-end"><button className={control} onClick={()=>setTagManager(false)}>Done</button></div>
    </div>
  </Modal>}
}