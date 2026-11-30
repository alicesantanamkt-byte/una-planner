import { createServerSupabaseClient } from "@/lib/supabase/server";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { categories, validCategory, statuses } from "@/lib/intelligence";
export const dynamic="force-dynamic";
async function admin(){
 const db=await createServerSupabaseClient(); if(!db)throw new Error("Supabase não configurado.");
 const {data:{user}}=await db.auth.getUser();if(!user)redirect("/login");
 const {data:p}=await db.from("profiles").select("role").eq("id",user.id).single();if(p?.role!=="admin")redirect("/app");return db;
}
async function publish(f:FormData){"use server";const db=await admin();
 const client_id=String(f.get("client")||""),category=String(f.get("category")||""),prompt=String(f.get("prompt")||"").trim();
 const options=[...new Set(String(f.get("options")||"").split(/\r?\n/).map(s=>s.trim()).filter(Boolean))];
 if(!client_id||!validCategory(category)||!prompt||prompt.length>1000||options.length===1||options.length>10||options.some(x=>x.length>250))throw new Error("Confira a pergunta e as opções (zero ou 2–10).");
 const {error}=await db.from("intelligence_questions").insert({client_id,category,prompt,options});if(error)throw new Error("Não foi possível publicar.");revalidatePath("/admin/intelligence");revalidatePath("/app/intelligence");
}
async function close(id:string){"use server";const db=await admin();const {error}=await db.from("intelligence_questions").update({active:false}).eq("id",id);if(error)throw error;revalidatePath("/admin/intelligence");revalidatePath("/app/intelligence");}
async function review(id:string,f:FormData){"use server";const db=await admin();const status=String(f.get("status")||""),notes=String(f.get("notes")||"").trim();if(!Object.keys(statuses).includes(status)||notes.length>4000)throw new Error("Confira a análise.");const {error}=await db.from("intelligence_reviews").upsert({entry_id:id,status,notes,updated_at:new Date().toISOString()});if(error)throw error;revalidatePath("/admin/intelligence");}
export default async function Page(){
 const db=await admin();const [c,q,e,r]=await Promise.all([db.from("clients").select("id,brand").order("brand"),db.from("intelligence_questions").select("*").order("created_at",{ascending:false}),db.from("intelligence_entries").select("*").order("created_at",{ascending:false}),db.from("intelligence_reviews").select("*")]);
 if(c.error||q.error||e.error||r.error)return <><h1>Central de inteligência</h1><p>Não foi possível carregar os dados. Verifique a configuração do banco.</p></>;
 const clients=c.data||[],questions=q.data||[],entries=e.data||[],reviews=r.data||[];const brand=(id:string)=>clients.find(x=>x.id===id)?.brand||"Cliente";
 return <><div className="page-head"><div><div className="eyebrow">UNA · Área interna</div><h1>Central de inteligência</h1><p className="sub">Conhecimento real, pautas autorais e oportunidades estratégicas.</p></div></div>
 <div className="settings-layout"><section><h2>Contribuições ({entries.length})</h2>{entries.map(x=>{const rev=reviews.find(y=>y.entry_id===x.id);return <div className="card" key={x.id} style={{marginBottom:16}}><span className="pill">{brand(x.client_id)} · {x.category}</span><h3>{questions.find(y=>y.id===x.question_id)?.prompt||"Registro espontâneo"}</h3><p>{x.answer}</p><p>{x.observation}</p><form action={review.bind(null,x.id)}><label>Status<select name="status" defaultValue={rev?.status||"new"}>{Object.entries(statuses).map(([k,v])=><option key={k} value={k}>{v}</option>)}</select></label><label>Análise e pautas (somente UNA)<textarea name="notes" maxLength={4000} defaultValue={rev?.notes||""}/></label><button className="btn btn-primary">Salvar análise</button></form></div>})}</section>
 <section><form className="card" action={publish}><h2>Nova interação</h2><label>Cliente<select name="client" required><option value="">Selecione</option>{clients.map(x=><option value={x.id} key={x.id}>{x.brand||"Cliente"}</option>)}</select></label><label>Categoria<select name="category">{categories.map(x=><option key={x}>{x}</option>)}</select></label><label>Pergunta<textarea name="prompt" required maxLength={1000}/></label><label>Opções de enquete (uma por linha; deixe vazio para resposta aberta)<textarea name="options" rows={5}/></label><button className="btn btn-primary" disabled={!clients.length}>Publicar pergunta</button></form><div className="card" style={{marginTop:16}}><h2>Perguntas publicadas</h2>{questions.map(x=><div key={x.id} style={{padding:"12px 0",borderTop:"1px solid #ddd"}}><span className="pill">{brand(x.client_id)} · {x.active?"Ativa":"Encerrada"}</span><p>{x.prompt}</p>{x.active&&<form action={close.bind(null,x.id)}><button className="btn btn-soft">Encerrar</button></form>}</div>)}</div></section></div></>;
}