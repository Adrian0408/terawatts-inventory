
import { useState, useRef, useEffect } from "react";

const FB_CFG = {
  apiKey: "AIzaSyARwlU42Ov0FmzHB8P6hQ2wEs3VWQHRMeM",
  authDomain: "terawatts-inventory.firebaseapp.com",
  projectId: "terawatts-inventory",
  storageBucket: "terawatts-inventory.firebasestorage.app",
  messagingSenderId: "363641456880",
  appId: "1:363641456880:web:aa71b5c3a7a64c51679a35"
};

const CATEGORIES = ["Electrical","Programming","Raw Materials","Tools","Safety","Consumables","Other"];
const CAT_COLOR = {
  Electrical:"#185FA5", Programming:"#3B6D11", "Raw Materials":"#854F0B",
  Tools:"#533AB7", Safety:"#993C1D", Consumables:"#0F6E56", Other:"#5F5E5A"
};

function classifyItem(n) {
  n = n.toLowerCase();
  if (/motor|battery|wire|sensor|spark|talon|neo|pdh|pdp|rio|fuse|relay|solenoid|compressor|capacitor|resistor|led|radio/.test(n)) return "Electrical";
  if (/code|software|raspberry|jetson|camera|lidar|gyro|imu|vision|limelight|photon/.test(n)) return "Programming";
  if (/aluminum|steel|tube|plate|bolt|nut|screw|rivet|washer|hex|standoff|channel|polycarbonate|lexan|wood/.test(n)) return "Raw Materials";
  if (/wrench|screwdriver|drill|saw|clamp|plier|hammer|soldering|crimper|stripper/.test(n)) return "Tools";
  if (/safety|glasses|gloves|vest|helmet|first aid/.test(n)) return "Safety";
  if (/tape|zip tie|velcro|lubricant|solder|flux|adhesive|glue/.test(n)) return "Consumables";
  return "Other";
}

function Badge({ cat }) {
  return <span style={{fontSize:12,fontWeight:500,padding:"2px 9px",borderRadius:100,
    background:CAT_COLOR[cat]+"22",color:CAT_COLOR[cat],border:`0.5px solid ${CAT_COLOR[cat]}55`,whiteSpace:"nowrap"}}>{cat}</span>;
}

function Modal({ title, onClose, children }) {
  return (
    <div style={{position:"fixed",inset:0,background:"rgba(0,0,0,0.65)",zIndex:100,display:"flex",alignItems:"center",justifyContent:"center"}}
      onClick={e=>e.target===e.currentTarget&&onClose()}>
      <div style={{background:"#fff",borderRadius:16,border:"1px solid #e0e0e0",padding:"1.5rem",
        width:"min(540px,95vw)",maxHeight:"88vh",overflowY:"auto",boxShadow:"0 8px 40px rgba(0,0,0,0.2)"}}>
        <div style={{display:"flex",alignItems:"center",justifyContent:"space-between",marginBottom:"1rem"}}>
          <span style={{fontWeight:500,fontSize:17,color:"#111"}}>{title}</span>
          <button onClick={onClose} style={{background:"none",border:"none",cursor:"pointer",fontSize:22,color:"#888",lineHeight:1,padding:"0 4px"}}>×</button>
        </div>
        {children}
      </div>
    </div>
  );
}

const lbl = {fontSize:14,color:"#444",marginBottom:5,display:"block",fontWeight:500};
const inp = {width:"100%",marginBottom:12,background:"#fff",color:"#111",border:"1px solid #d0d0d0",
  borderRadius:8,padding:"9px 11px",fontSize:15,boxSizing:"border-box"};
const btn = (extra={}) => ({background:"#111",color:"#fff",border:"none",borderRadius:8,
  padding:"10px 16px",fontSize:15,cursor:"pointer",fontWeight:500,...extra});

let db = null, fns = null;

async function initFB() {
  if (db) return;
  const { initializeApp, getApps } = await import("https://www.gstatic.com/firebasejs/10.12.0/firebase-app.js");
  const f = await import("https://www.gstatic.com/firebasejs/10.12.0/firebase-firestore.js");
  const app = getApps().length ? getApps()[0] : initializeApp(FB_CFG);
  db = f.getFirestore(app);
  fns = f;
}

export default function App() {
  const [items, setItems] = useState([]);
  const [logs, setLogs] = useState([]);
  const [ready, setReady] = useState(false);
  const [err, setErr] = useState(null);
  const [filter, setFilter] = useState("All");
  const [search, setSearch] = useState("");
  const [modal, setModal] = useState(null);
  const [logModal, setLogModal] = useState(null);
  const [aiModal, setAiModal] = useState(false);
  const [aiTab, setAiTab] = useState("text");
  const [aiInput, setAiInput] = useState("");
  const [aiLoading, setAiLoading] = useState(false);
  const [aiResult, setAiResult] = useState(null);
  const [imgPreview, setImgPreview] = useState(null);
  const [imgData, setImgData] = useState(null);
  const [addForm, setAddForm] = useState({name:"",category:"Electrical",qty:1,min:1,unit:"pcs",note:""});
  const [logForm, setLogForm] = useState({type:"in",qty:1,note:""});
  const [tab, setTab] = useState("inventory");
  const unsubs = useRef([]);
  const fileRef = useRef();
  const camRef = useRef();

  useEffect(() => {
    initFB().then(() => {
      const { collection, onSnapshot, query, orderBy } = fns;
      unsubs.current.push(
        onSnapshot(collection(db,"items"), snap => {
          setItems(snap.docs.map(d=>({id:d.id,...d.data()})));
          setReady(true);
        }, e => setErr(e.message))
      );
      unsubs.current.push(
        onSnapshot(query(collection(db,"logs"),orderBy("ts","desc")), snap => {
          setLogs(snap.docs.map(d=>({id:d.id,...d.data()})));
        }, ()=>{})
      );
    }).catch(e=>setErr(e.message));
    return () => unsubs.current.forEach(u=>u&&u());
  }, []);

  async function saveItem(item) {
    const { collection, addDoc } = fns;
    await addDoc(collection(db,"items"), {...item, lastUpdated: new Date().toISOString().slice(0,10)});
    await addDoc(collection(db,"logs"), {
      ts: Date.now(), time: new Date().toLocaleString(),
      type:"add", action:`Added "${item.name}"`,
      detail:`${item.qty} ${item.unit} · ${item.category}`, category:item.category
    });
  }

  async function logTx(item, type, qty, note) {
    const { doc, updateDoc, collection, addDoc } = fns;
    const prev = item.qty;
    const nq = type==="in" ? prev+qty : Math.max(0,prev-qty);
    await updateDoc(doc(db,"items",item.id), {qty:nq, lastUpdated:new Date().toISOString().slice(0,10)});
    await addDoc(collection(db,"logs"), {
      ts: Date.now(), time: new Date().toLocaleString(),
      type, action:`${type==="in"?"Checked IN":"Checked OUT"} — ${item.name}`,
      detail:`${qty} ${item.unit} · ${prev} → ${nq}${note?" · "+note:""}`, category:item.category
    });
  }

  function exportCSV() {
    const rows = [["Name","Category","Qty","Min","Unit","Last Updated","Note"],
      ...items.map(i=>[i.name,i.category,i.qty,i.min,i.unit,i.lastUpdated,i.note||""])];
    const a = document.createElement("a");
    a.href = URL.createObjectURL(new Blob([rows.map(r=>r.join(",")).join("\n")],{type:"text/csv"}));
    a.download = "terawatts_inventory.csv"; a.click();
  }

  function handleImg(e) {
    const f = e.target.files[0]; if (!f) return;
    const r = new FileReader();
    r.onload = ev => { setImgPreview(ev.target.result); setImgData(ev.target.result.split(",")[1]); };
    r.readAsDataURL(f);
  }

  async function parseAI(useImg) {
    setAiLoading(true); setAiResult(null);
    try {
      const content = useImg && imgData
        ? [{type:"image",source:{type:"base64",media_type:"image/jpeg",data:imgData}},
           {type:"text",text:"Extract all inventory items from this order list image. Return ONLY a JSON array with fields: name, qty (number), unit, category (one of: Electrical, Programming, Raw Materials, Tools, Safety, Consumables, Other), note. No markdown."}]
        : `Parse this order list into a JSON array with fields: name, qty (number), unit, category (one of: Electrical, Programming, Raw Materials, Tools, Safety, Consumables, Other), note. Return ONLY valid JSON, no markdown.\n\n${aiInput}`;
      const res = await fetch("https://api.anthropic.com/v1/messages",{
        method:"POST", headers:{"Content-Type":"application/json"},
        body:JSON.stringify({model:"claude-sonnet-4-20250514",max_tokens:1000,messages:[{role:"user",content}]})
      });
      const data = await res.json();
      const txt = data.content?.find(b=>b.type==="text")?.text||"[]";
      setAiResult(JSON.parse(txt.replace(/```json|```/g,"").trim()));
    } catch { setAiResult([]); }
    setAiLoading(false);
  }

  async function importAll(parsed) {
    for (const p of parsed)
      await saveItem({name:p.name,category:p.category||classifyItem(p.name),qty:p.qty||1,min:1,unit:p.unit||"pcs",note:p.note||""});
    setAiModal(false); setAiInput(""); setAiResult(null); setImgPreview(null); setImgData(null);
  }

  const lowStock = items.filter(i=>i.qty<=i.min);
  const filtered = items.filter(i=>(filter==="All"||i.category===filter)&&i.name.toLowerCase().includes(search.toLowerCase()));
  const logColors = {in:{bg:"#DCFCE7",c:"#166534",lbl:"IN"},out:{bg:"#FEE2E2",c:"#991B1B",lbl:"OUT"},add:{bg:"#EFF6FF",c:"#1e40af",lbl:"NEW"}};

  if (err) return <div style={{padding:"2rem",color:"#991B1B",fontSize:15}}>Firebase error: {err}<br/><br/>Check that Firestore is in test mode.</div>;
  if (!ready) return <div style={{padding:"3rem",textAlign:"center",color:"#888",fontSize:15}}>Connecting to Firebase...</div>;

  return (
    <div style={{fontFamily:"var(--font-sans)",padding:"1rem 0",maxWidth:920,margin:"0 auto",fontSize:15}}>

      <div style={{display:"flex",alignItems:"center",justifyContent:"space-between",marginBottom:"1.25rem",flexWrap:"wrap",gap:8}}>
        <div>
          <div style={{fontWeight:500,fontSize:20,color:"var(--color-text-primary)"}}>TeraWatts Robotics</div>
          <div style={{fontSize:13,color:"#22c55e",fontWeight:500}}>● Live sync active</div>
        </div>
        <div style={{display:"flex",gap:8,flexWrap:"wrap"}}>
          <button onClick={()=>{setAiModal(true);setAiTab("text");setAiResult(null);}}>AI Import</button>
          <button onClick={()=>setModal("add")}>+ Add Item</button>
          <button onClick={exportCSV}>Export CSV</button>
        </div>
      </div>

      <div style={{display:"grid",gridTemplateColumns:"repeat(auto-fit,minmax(120px,1fr))",gap:10,marginBottom:"1.25rem"}}>
        {[["Total Items",items.length],["Total Qty",items.reduce((s,i)=>s+i.qty,0)],["Categories",CATEGORIES.length],["Low Stock",lowStock.length]].map(([label,val])=>(
          <div key={label} style={{background:"var(--color-background-secondary)",borderRadius:8,padding:"0.75rem 1rem"}}>
            <div style={{fontSize:13,color:"var(--color-text-secondary)",marginBottom:2}}>{label}</div>
            <div style={{fontSize:24,fontWeight:500,color:label==="Low Stock"&&val>0?"#B91C1C":"var(--color-text-primary)"}}>{val}</div>
          </div>
        ))}
      </div>

      {lowStock.length>0&&(
        <div style={{background:"#FEE2E2",border:"0.5px solid #FECACA",borderRadius:8,padding:"0.85rem 1rem",marginBottom:"1rem",fontSize:14,color:"#7F1D1D",display:"flex",gap:8}}>
          <span style={{fontWeight:600}}>Low stock alert:</span>{lowStock.map(i=>i.name).join(", ")}
        </div>
      )}

      <div style={{display:"flex",borderBottom:"0.5px solid var(--color-border-tertiary)",marginBottom:"1rem"}}>
        {["inventory","activity"].map(t=>(
          <button key={t} onClick={()=>setTab(t)} style={{background:"none",border:"none",
            borderBottom:tab===t?"2px solid var(--color-text-primary)":"2px solid transparent",
            padding:"0.5rem 1.25rem",cursor:"pointer",fontWeight:tab===t?500:400,
            color:tab===t?"var(--color-text-primary)":"var(--color-text-secondary)",fontSize:15}}>
            {t==="inventory"?"Inventory":"Activity Log"}
            {t==="activity"&&logs.length>0&&<span style={{marginLeft:6,fontSize:12,background:"var(--color-background-secondary)",
              padding:"1px 7px",borderRadius:100,color:"var(--color-text-secondary)"}}>{logs.length}</span>}
          </button>
        ))}
      </div>

      {tab==="inventory"&&<>
        <div style={{display:"flex",gap:8,marginBottom:"1rem",flexWrap:"wrap"}}>
          <input placeholder="Search items..." value={search} onChange={e=>setSearch(e.target.value)} style={{flex:1,minWidth:160,fontSize:15}}/>
          <select value={filter} onChange={e=>setFilter(e.target.value)} style={{width:"auto",fontSize:15}}>
            <option value="All">All categories</option>
            {CATEGORIES.map(c=><option key={c}>{c}</option>)}
          </select>
        </div>

        {CATEGORIES.filter(c=>filter==="All"||filter===c).map(cat=>{
          const ci = filtered.filter(i=>i.category===cat);
          if (!ci.length) return null;
          return (
            <div key={cat} style={{marginBottom:"1.75rem"}}>
              <div style={{display:"flex",alignItems:"center",gap:8,marginBottom:8}}>
                <span style={{width:11,height:11,borderRadius:2,background:CAT_COLOR[cat],display:"inline-block"}}></span>
                <span style={{fontWeight:500,fontSize:15}}>{cat}</span>
                <span style={{fontSize:13,color:"var(--color-text-secondary)"}}>({ci.length} items)</span>
              </div>
              <div style={{border:"1px solid #e0e0e0",borderRadius:10,overflow:"hidden"}}>
                <table style={{width:"100%",borderCollapse:"collapse",fontSize:15}}>
                  <thead>
                    <tr style={{background:"#f5f5f5"}}>
                      {["Name","Qty","Min","Unit","Last Updated","Action"].map(h=>(
                        <th key={h} style={{padding:"10px 14px",textAlign:"left",fontWeight:500,color:"#555",
                          borderBottom:"1px solid #e0e0e0",whiteSpace:"nowrap",fontSize:14}}>{h}</th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {ci.map((item,idx)=>{
                      const low = item.qty<=item.min;
                      return (
                        <tr key={item.id} style={{background:low?"#FEE2E2":idx%2===0?"#fff":"#fafafa",borderBottom:"1px solid #e8e8e8"}}>
                          <td style={{padding:"11px 14px",color:low?"#7F1D1D":"var(--color-text-primary)",fontWeight:low?500:400}}>
                            {item.name}
                            {low&&<span style={{fontSize:11,fontWeight:600,marginLeft:8,padding:"2px 7px",background:"#B91C1C",color:"#fff",borderRadius:100}}>LOW</span>}
                            {item.note&&<span style={{fontSize:12,color:"#999",marginLeft:6}}>({item.note})</span>}
                          </td>
                          <td style={{padding:"11px 14px",fontWeight:600,fontSize:16,color:low?"#B91C1C":"var(--color-text-primary)"}}>{item.qty}</td>
                          <td style={{padding:"11px 14px",color:low?"#991B1B":"var(--color-text-secondary)"}}>{item.min}</td>
                          <td style={{padding:"11px 14px",color:low?"#991B1B":"var(--color-text-secondary)"}}>{item.unit}</td>
                          <td style={{padding:"11px 14px",color:low?"#991B1B":"var(--color-text-secondary)",fontSize:13}}>{item.lastUpdated}</td>
                          <td style={{padding:"11px 14px"}}>
                            <button onClick={()=>{setLogModal(item);setLogForm({type:"in",qty:1,note:""}); }}
                              style={{fontSize:13,padding:"5px 14px",background:low?"#B91C1C":"#111",
                                color:"#fff",border:"none",borderRadius:7,cursor:"pointer",fontWeight:500}}>
                              + Log
                            </button>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>
          );
        })}
        {!filtered.length&&<div style={{color:"var(--color-text-secondary)",fontSize:15,padding:"2rem 0",textAlign:"center"}}>No items found.</div>}
      </>}

      {tab==="activity"&&(
        <div style={{border:"1px solid #e0e0e0",borderRadius:10,overflow:"hidden"}}>
          {!logs.length&&<div style={{color:"var(--color-text-secondary)",fontSize:15,padding:"2rem",textAlign:"center"}}>No activity yet. Use "+ Log" on any item to record changes.</div>}
          {logs.map((l,i)=>{
            const ts = logColors[l.type]||logColors.add;
            return (
              <div key={l.id||i} style={{display:"grid",gridTemplateColumns:"auto 1fr auto",alignItems:"center",
                gap:12,padding:"12px 16px",borderBottom:i<logs.length-1?"1px solid #ebebeb":"none",
                background:i%2===0?"#fff":"#fafafa"}}>
                <span style={{fontSize:12,fontWeight:600,padding:"3px 10px",borderRadius:100,
                  background:ts.bg,color:ts.c,minWidth:44,textAlign:"center",letterSpacing:"0.04em"}}>{ts.lbl}</span>
                <div>
                  <div style={{fontWeight:500,fontSize:15,color:"#111"}}>{l.action}</div>
                  <div style={{fontSize:13,color:"#777",marginTop:2}}>{l.detail}</div>
                </div>
                <div style={{textAlign:"right",minWidth:110}}>
                  <div style={{fontSize:12,color:"#999"}}>{l.time}</div>
                  <div style={{marginTop:4}}><Badge cat={l.category}/></div>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {modal==="add"&&(
        <Modal title="Add new item" onClose={()=>setModal(null)}>
          <label style={lbl}>Item name</label>
          <input style={inp} value={addForm.name} placeholder="e.g. NEO Motor, Aluminum Tube..."
            onChange={e=>setAddForm(p=>({...p,name:e.target.value,category:classifyItem(e.target.value)}))}/>
          <label style={lbl}>Category (auto-detected)</label>
          <select style={inp} value={addForm.category} onChange={e=>setAddForm(p=>({...p,category:e.target.value}))}>
            {CATEGORIES.map(c=><option key={c}>{c}</option>)}
          </select>
          <div style={{display:"grid",gridTemplateColumns:"1fr 1fr 1fr",gap:8}}>
            <div><label style={lbl}>Qty</label><input type="number" min={0} style={inp} value={addForm.qty} onChange={e=>setAddForm(p=>({...p,qty:+e.target.value}))}/></div>
            <div><label style={lbl}>Min stock</label><input type="number" min={0} style={inp} value={addForm.min} onChange={e=>setAddForm(p=>({...p,min:+e.target.value}))}/></div>
            <div><label style={lbl}>Unit</label><input style={inp} value={addForm.unit} onChange={e=>setAddForm(p=>({...p,unit:e.target.value}))}/></div>
          </div>
          <label style={{...lbl,marginTop:4}}>Note (optional)</label>
          <input style={inp} value={addForm.note} onChange={e=>setAddForm(p=>({...p,note:e.target.value}))}/>
          <button style={{...btn(),width:"100%",marginTop:4}}
            onClick={async()=>{if(addForm.name.trim()){await saveItem(addForm);setAddForm({name:"",category:"Electrical",qty:1,min:1,unit:"pcs",note:""});setModal(null);}}}>
            Add to inventory
          </button>
        </Modal>
      )}

      {logModal&&(
        <Modal title="Log inventory change" onClose={()=>setLogModal(null)}>
          <div style={{background:"#f5f5f5",borderRadius:9,padding:"12px 14px",marginBottom:16,display:"flex",alignItems:"center",gap:10}}>
            <div style={{flex:1}}>
              <div style={{fontWeight:500,fontSize:16,color:"#111"}}>{logModal.name}</div>
              <div style={{fontSize:13,color:"#777",marginTop:2}}>{logModal.category} · Current stock: <strong style={{color:"#111"}}>{logModal.qty} {logModal.unit}</strong></div>
            </div>
            <Badge cat={logModal.category}/>
          </div>
          <label style={lbl}>Transaction type</label>
          <div style={{display:"flex",gap:8,marginBottom:14}}>
            {["in","out"].map(t=>(
              <button key={t} onClick={()=>setLogForm(p=>({...p,type:t}))} style={{
                flex:1,fontWeight:logForm.type===t?600:400,fontSize:15,
                background:logForm.type===t?(t==="in"?"#166534":"#991B1B"):"#f0f0f0",
                color:logForm.type===t?"#fff":"#333",border:"none",borderRadius:8,padding:"10px",cursor:"pointer"}}>
                {t==="in"?"Check IN  +":"Check OUT  −"}
              </button>
            ))}
          </div>
          <label style={lbl}>Quantity</label>
          <input type="number" min={1} style={inp} value={logForm.qty} onChange={e=>setLogForm(p=>({...p,qty:+e.target.value}))}/>
          <label style={lbl}>Note — who took/added it and why</label>
          <input style={inp} placeholder="e.g. Marcus — build day" value={logForm.note} onChange={e=>setLogForm(p=>({...p,note:e.target.value}))}/>
          <div style={{fontSize:13,color:"#888",marginBottom:14,padding:"8px 12px",background:"#f9f9f9",borderRadius:7,border:"0.5px solid #e5e5e5"}}>
            After logging: <strong style={{color:"#111"}}>
              {logForm.type==="in"?logModal.qty+logForm.qty:Math.max(0,logModal.qty-logForm.qty)} {logModal.unit}
            </strong> remaining
          </div>
          <button style={{...btn({background:logForm.type==="in"?"#166534":"#991B1B"}),width:"100%"}}
            onClick={async()=>{await logTx(logModal,logForm.type,logForm.qty,logForm.note);setLogModal(null);}}>
            Confirm — {logForm.type==="in"?"Add":"Remove"} {logForm.qty} {logModal.unit}
          </button>
        </Modal>
      )}

      {aiModal&&(
        <Modal title="AI Import" onClose={()=>{setAiModal(false);setAiInput("");setAiResult(null);setImgPreview(null);setImgData(null);}}>
          <div style={{display:"flex",borderBottom:"1px solid #e0e0e0",marginBottom:16}}>
            {[["text","Paste text"],["photo","Take / upload photo"]].map(([id,label])=>(
              <button key={id} onClick={()=>{setAiTab(id);setAiResult(null);}} style={{
                flex:1,background:"none",border:"none",borderBottom:aiTab===id?"2px solid #111":"2px solid transparent",
                padding:"8px",cursor:"pointer",fontWeight:aiTab===id?500:400,
                color:aiTab===id?"#111":"#888",fontSize:14}}>{label}</button>
            ))}
          </div>
          {aiTab==="text"&&<>
            <div style={{fontSize:14,color:"#666",marginBottom:10}}>Paste an order list, packing slip, or describe items.</div>
            <textarea rows={6} style={{...inp,resize:"vertical",marginBottom:10}}
              placeholder="e.g. 10 NEO motors, 4 SparkMAX controllers, 20ft aluminum tube..."
              value={aiInput} onChange={e=>setAiInput(e.target.value)}/>
            <button style={{...btn(),width:"100%",marginBottom:12,opacity:aiLoading?0.6:1}}
              onClick={()=>parseAI(false)} disabled={aiLoading||!aiInput.trim()}>
              {aiLoading?"Analyzing...":"Parse with AI"}
            </button>
          </>}
          {aiTab==="photo"&&<>
            <div style={{fontSize:14,color:"#666",marginBottom:12}}>Take or upload a photo of your order list — Claude reads it automatically.</div>
            <div style={{display:"flex",gap:8,marginBottom:12}}>
              <button onClick={()=>camRef.current.click()} style={{flex:1,padding:"10px",fontSize:14,borderRadius:8,border:"1px solid #ccc",cursor:"pointer",background:"#f9f9f9",color:"#111"}}>Take photo</button>
              <button onClick={()=>fileRef.current.click()} style={{flex:1,padding:"10px",fontSize:14,borderRadius:8,border:"1px solid #ccc",cursor:"pointer",background:"#f9f9f9",color:"#111"}}>Upload image</button>
            </div>
            <input ref={camRef} type="file" accept="image/*" capture="environment" style={{display:"none"}} onChange={handleImg}/>
            <input ref={fileRef} type="file" accept="image/*" style={{display:"none"}} onChange={handleImg}/>
            {imgPreview&&<div style={{marginBottom:12,textAlign:"center"}}>
              <img src={imgPreview} alt="Order list" style={{maxWidth:"100%",maxHeight:200,borderRadius:8,border:"1px solid #e0e0e0",objectFit:"contain"}}/>
              <div style={{fontSize:12,color:"#888",marginTop:4}}>Image loaded — ready to scan</div>
            </div>}
            <button style={{...btn(),width:"100%",marginBottom:12,opacity:(aiLoading||!imgData)?0.5:1}}
              onClick={()=>parseAI(true)} disabled={aiLoading||!imgData}>
              {aiLoading?"Reading image...":"Scan image with AI"}
            </button>
          </>}
          {aiResult&&<>
            <div style={{fontSize:14,fontWeight:500,marginBottom:8,color:"#111"}}>
              {aiResult.length>0?`Detected ${aiResult.length} item(s):`:"No items detected. Try a clearer image or paste text instead."}
            </div>
            {aiResult.map((r,i)=>(
              <div key={i} style={{display:"flex",alignItems:"center",gap:8,padding:"8px 0",borderBottom:"0.5px solid #eee",fontSize:14}}>
                <Badge cat={r.category}/><span style={{flex:1,color:"#111"}}>{r.name}</span>
                <span style={{color:"#666"}}>{r.qty} {r.unit}</span>
              </div>
            ))}
            {aiResult.length>0&&<button style={{...btn(),width:"100%",marginTop:12}} onClick={()=>importAll(aiResult)}>
              Import all to inventory
            </button>}
          </>}
        </Modal>
      )}
    </div>
  );
}