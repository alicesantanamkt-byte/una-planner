import { Sidebar } from "./Sidebar";
import { createServerSupabaseClient } from "@/lib/supabase/server";

export async function AppShell({children}:{children:React.ReactNode}){
  const db=await createServerSupabaseClient();
  const user=db?(await db.auth.getUser()).data.user:null;
  const profile=db&&user?(await db.from("profiles").select("role").eq("id",user.id).maybeSingle()).data:null;
  return <div className="shell"><Sidebar isAdmin={profile?.role==="admin"}/><main className="main">{children}</main></div>;
}
