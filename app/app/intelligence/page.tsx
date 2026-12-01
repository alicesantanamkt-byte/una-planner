import { analyzeContribution } from "@/lib/openai/analyze-intelligence";
import { after } from "next/server";
import { replenishIntelligence } from "@/lib/openai/generate-intelligence";
import { AppShell } from "@/components/AppShell";
import { createServerSupabaseClient } from "@/lib/supabase/server";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { categories, validCategory } from "@/lib/intelligence";
export const dynamic="force-dynamic";
async function context(){
 const db=await createServerSupabaseClient(); if(!db) throw new Error("Supabase não configurado.");
 const {data:{user}}=await db.auth.getUser(); if(!user) redirect("/login");
 const {data:client}=await db.from("clients").select("id").eq("user_id",user.id).single(); if(!client) redirect("/onboarding");
 return {db,client};
}
async function save(form:FormData){
 "use server";
 const {db,client}=await context();
 const question=String(form.get("question")||""); const answer=String(form.get("answer")||"").trim(); const observation=String(form.get("observation")||"").trim();
 let category=String(form.get("category")||"");
 if(question){const {data:q}=await db.from("intelligence_questions").select("category,options").eq("id",question).eq("client_id",client.id).eq("active",true).single();if(!q) throw new Error("Pergunta indisponível.");category=q.category;if(q.options.length&&!q.options.includes(answer))throw new Error("Escolha uma opção válida.");}
 if(!validCategory(category)||!answer||answer.length>4000||observation.length>4000)throw new Error("Confira sua resposta.");
 const {data:entry,error}=await db.from("intelligence_entries").insert({client_id:client.id,question_id:question||null,category,answer,observation:observation||null}).select("id").single();if(error)throw new Error("Não foi possível registrar a contribuição.");
 after(async()=>{try{await analyzeContribution(entry!.id,client.id);}catch{} try{await replenishIntelligence(client.id);}catch{}});
 revalidatePath("/app/intelligence");revalidatePath("/admin/intelligence");
}
export default async function Intelligence(){
 const {db,client}=await context();
 try{await replenishIntelligence(client.id);}catch{ /* mantém acesso às perguntas existentes */ }
 const [q,e]=await Promise.all([db.from("intelligence_questions").select("*").eq("client_id",client.id).eq("active",true).order("created_at",{ascending:false}),db.from("intelligence_entries").select("*").eq("client_id",client.id).order("created_at",{ascending:false})]);
 if(q.error||e.error)return <AppShell><h1>Inteligência de conteúdo</h1><p>Área temporariamente indisponível.</p></AppShell>;
 const entries=e.data||[];const pending=(q.data||[]).filter(x=>!entries.some(y=>y.question_id===x.id));
 return <AppShell><div className="page-head"><div><div className="eyebrow">UNA Intelligence</div><h1>Inteligência de conteúdo</h1><p className="sub">Sua rotina tem histórias que merecem ser contadas. Compartilhe em menos de um minuto.</p></div></div>
 <div className={`settings-layout intelligence-layout ${pending.length===0?"intelligence-empty":""}`}><section><h2>Perguntas da UNA</h2>{pending.length===0&&<div className="empty-state"><strong>Você está em dia!</strong>As próximas perguntas da UNA aparecerão aqui. Enquanto isso, compartilhe uma dúvida, opinião ou descoberta da sua rotina.</div>}{pending.map(x=><form className="card" key={x.id} action={save} style={{marginBottom:16}}><span className="pill">{x.category}</span><h3>{x.prompt}</h3><input type="hidden" name="question" value={x.id}/>{x.options.length?x.options.map((o:string)=><label key={o} style={{display:"flex",gap:8,alignItems:"center",margin:"10px 0"}}><input style={{width:"auto"}} type="radio" name="answer" value={o} required/>{o}</label>):<textarea name="answer" required maxLength={4000} placeholder="Conte com suas palavras"/>}<label>Quer acrescentar algo? (opcional)<textarea name="observation" maxLength={4000}/></label><button className="btn btn-primary">Enviar resposta</button></form>)}</section>
 <section><form className="card" action={save}><h2>Registre um acontecimento</h2><p className="meta">Uma dúvida, opinião, caso ou descoberta. Não inclua nomes nem dados identificáveis de terceiros.</p><label>Categoria<select name="category">{categories.map(c=><option key={c}>{c}</option>)}</select></label><label>O que aconteceu?<textarea name="answer" required maxLength={4000}/></label><button className="btn btn-primary">Registrar</button></form><div className="card" style={{marginTop:16}}><h2>Minhas contribuições ({entries.length})</h2>{entries.length===0&&<p className="meta">Seus registros aparecerão aqui depois do envio.</p>}{entries.map(x=><div key={x.id} style={{borderTop:"1px solid #ddd",padding:"12px 0"}}><span className="pill">{x.category}</span><p>{x.answer}</p>{x.observation&&<p className="meta">{x.observation}</p>}</div>)}</div></section></div></AppShell>;
}