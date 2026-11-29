import "./globals.css";
import type { ReactNode } from "react";
import Link from "next/link";
import { LayoutDashboard, Package, RefreshCw, ShieldCheck, History, Settings, MonitorCog, RadioTower } from "lucide-react";

export default function RootLayout({ children }: { children: ReactNode }) {
  const nav = [
    ["Overview","/",LayoutDashboard],["Applications","/applications",Package],["Updates","/updates",RefreshCw],
    ["Security","/security",ShieldCheck],["History","/history",History],["Settings","/settings",Settings],["Agents","/agents",MonitorCog]
  ] as const;
  return <html lang="en" suppressHydrationWarning><body><div className="shell"><aside className="sidebar"><div className="brand"><div className="brand-mark"><RadioTower size={19}/></div><span>UpdatePilot</span></div><nav className="nav">{nav.map(([label,href,Icon]) => <Link href={href} key={href}><Icon size={18}/><span>{label}</span></Link>)}</nav></aside><main className="main"><header className="topbar"><button className="icon-btn" aria-label="Toggle theme" id="theme-toggle">◐</button></header>{children}</main></div><script dangerouslySetInnerHTML={{__html:`document.getElementById('theme-toggle')?.addEventListener('click',()=>{const r=document.documentElement; r.dataset.theme=r.dataset.theme==='dark'?'light':'dark';localStorage.setItem('theme',r.dataset.theme)});try{document.documentElement.dataset.theme=localStorage.getItem('theme')||'light'}catch(e){}`} } /></body></html>;
}
