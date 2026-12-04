import { NextResponse } from "next/server";
import { createServerSupabaseClient } from "@/lib/supabase/server";
import { createAdminSupabaseClient } from "@/lib/supabase/admin";

export async function POST(){
  const db=await createServerSupabaseClient();
  if(!db)return NextResponse.json({error:"Serviço indisponível."},{status:503});
  const {data:{user}}=await db.auth.getUser();
  if(!user)return NextResponse.json({error:"Não autenticado."},{status:401});
  const {data:client,error:ce}=await db.from("clients").select("id").eq("user_id",user.id).single();
  if(ce||!client)return NextResponse.json({error:"Cliente não encontrado."},{status:404});
  const admin=createAdminSupabaseClient();
  if(!admin)return NextResponse.json({error:"Serviço indisponível."},{status:503});
  const {data:connection,error:co}=await admin.from("calendar_connections").select("id").eq("client_id",client.id).eq("provider","google").maybeSingle();
  if(co)return NextResponse.json({error:"Não foi possível verificar a conexão."},{status:500});
  if(connection)return NextResponse.json({error:"Desconecte o Google Agenda antes de excluir os dados importados."},{status:409});
  // Preserve app-created recordings, including older records whose metadata was overwritten.
  const {data:slots,error:se}=await admin.from("suggested_slots").select("google_event_id").eq("client_id",client.id).not("google_event_id","is",null);
  if(se)return NextResponse.json({error:"Não foi possível verificar as gravações."},{status:500});
  const preserved=new Set((slots||[]).map(s=>s.google_event_id));
  const {data:events,error:ee}=await admin.from("calendar_events").select("id,external_id,metadata_json").eq("client_id",client.id).eq("source","google");
  if(ee)return NextResponse.json({error:"Não foi possível consultar os dados importados."},{status:500});
  const ids=(events||[]).filter(e=>!preserved.has(e.external_id)&&e.metadata_json?.created_by_una!==true).map(e=>e.id);
  for(let i=0;i<ids.length;i+=100){
    const {error}=await admin.from("calendar_events").delete().eq("client_id",client.id).eq("source","google").in("id",ids.slice(i,i+100));
    if(error)return NextResponse.json({error:"A exclusão não foi concluída. Tente novamente."},{status:500});
  }
  return NextResponse.json({ok:true,removed:ids.length});
}
