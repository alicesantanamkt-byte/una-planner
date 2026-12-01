'use client';

import Link from "next/link";
import { logout } from "@/app/login/actions";
import { usePathname } from "next/navigation";

const items = [
  {label:"Visão geral",href:"/admin",icon:"⌂"},
  {label:"Clientes",href:"/admin/clients",icon:"◎"},
  {label:"Calendários",href:"/admin/import",icon:"▣"},
  {label:"Motor",href:"/admin/suggestions",icon:"◇"},
  {label:"Estratégia",href:"/admin/strategy",icon:"◎"},
  {label:"Inteligência",href:"/admin/intelligence",icon:"◇"},
  {label:"Alertas",href:"/admin/alerts",icon:"!"},
];

export function AdminSidebar(){
  const pathname = usePathname();
  const active = (href:string)=> href==="/admin" ? pathname==="/admin" : pathname.startsWith(href);

  return <aside className="admin-sidebar">
    <div className="admin-brand">
      <img src="/una-logo-white.svg" alt="UNA Studio Criativo"/>
      <span>operação</span>
    </div>
    <nav className="admin-nav" aria-label="Administração UNA">
      {items.map(item=><Link key={item.href} href={item.href} className={active(item.href)?"active":""}>
        <span className="admin-nav-icon">{item.icon}</span>
        <span>{item.label}</span>
      </Link>)}
      <Link href="/app"><span className="admin-nav-icon" aria-hidden="true">↗</span><span>Meu painel de cliente</span></Link>
      <form action={logout} style={{margin:0}}><button type="submit" className="admin-logout" style={{display:"flex",alignItems:"center",gap:10,width:"100%",padding:"11px 12px",background:"transparent",border:0,color:"#fff",font:"inherit",fontSize:12,cursor:"pointer",textAlign:"left"}}><span className="admin-nav-icon" aria-hidden="true">↪</span><span>Sair da conta</span></button></form>
    </nav>
    <div className="admin-sidebar-foot">
      <div className="admin-badge">UNA</div>
      <div><strong>Área administrativa</strong><span>operação interna</span></div>
    </div>
  </aside>;
}
