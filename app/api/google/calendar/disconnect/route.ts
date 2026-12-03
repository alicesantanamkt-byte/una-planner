import { NextResponse } from "next/server";
import { createServerSupabaseClient } from "@/lib/supabase/server";
import { createAdminSupabaseClient } from "@/lib/supabase/admin";
import { decryptSecret } from "@/lib/crypto";
import { getClientGoogleCalendar } from "@/lib/google/client-connection";

export async function POST(){
  const supabase = await createServerSupabaseClient();
  if(!supabase) return NextResponse.json({error:"Supabase não configurado."},{status:500});

  const {data:authData} = await supabase.auth.getUser();
  if(!authData.user) return NextResponse.json({error:"Não autenticado."},{status:401});

  const {data:client} = await supabase
    .from("clients")
    .select("id")
    .eq("user_id",authData.user.id)
    .single();

  if(!client) return NextResponse.json({error:"Cliente não encontrado."},{status:404});

  const admin=createAdminSupabaseClient();
  if(!admin) return NextResponse.json({error:"Configuração interna indisponível."},{status:503});
  const {data:connection,error:connectionError}=await admin
    .from("calendar_connections")
    .select("watch_channel_id,watch_resource_id,refresh_token_encrypted,access_token_encrypted")
    .eq("client_id",client.id)
    .eq("provider","google")
    .maybeSingle();
  if(connectionError) return NextResponse.json({error:"Não foi possível consultar a conexão."},{status:500});

  if(connection?.watch_channel_id && connection?.watch_resource_id){
    try{
      const calendar=await getClientGoogleCalendar(client.id);
      if(calendar){
        await calendar.channels.stop({requestBody:{id:connection.watch_channel_id,resourceId:connection.watch_resource_id}});
      }
    }catch{}
  }

  // Revoke the grant before removing local credentials. Never log tokens.
  if(connection){
    const encrypted=connection.refresh_token_encrypted || connection.access_token_encrypted;
    if(encrypted){
      try{
        const token=decryptSecret(encrypted);
        const response=await fetch("https://oauth2.googleapis.com/revoke",{
          method:"POST",headers:{"Content-Type":"application/x-www-form-urlencoded"},
          body:new URLSearchParams({token}),signal:AbortSignal.timeout(10000)
        });
        if(!response.ok){
          const result=await response.json().catch(()=>({}));
          if(response.status!==400 || result.error!=="invalid_token")
            return NextResponse.json({error:"Não foi possível revogar o acesso no Google. Tente novamente."},{status:502});
        }
      }catch{
        return NextResponse.json({error:"Não foi possível revogar o acesso no Google. Tente novamente."},{status:502});
      }
    }
  }

  const {error}=await admin
    .from("calendar_connections")
    .delete()
    .eq("client_id",client.id)
    .eq("provider","google");

  if(error) return NextResponse.json({error:"Não foi possível desconectar."},{status:500});
  const {data:remaining,error:checkError}=await admin.from("calendar_connections").select("id").eq("client_id",client.id).eq("provider","google").maybeSingle();
  if(checkError||remaining)return NextResponse.json({error:"Não foi possível confirmar a desconexão."},{status:500});
  return NextResponse.json({ok:true});
}
