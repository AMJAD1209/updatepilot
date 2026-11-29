"use client";
import { useEffect, useState } from "react";
import { Package, RefreshCw, CheckCircle2, Monitor, Activity, Play } from "lucide-react";
import { api } from "./lib/api";

export default function Overview() {
  const [data,setData]=useState<any>(null); const [error,setError]=useState("");
  useEffect(()=>{api("/dashboard").then(setData).catch(e=>setError(e.message))},[]);
  return <div className="content"><div className="page-head"><div><h1>Overview</h1><div className="subtle">Software inventory and update status</div></div><button className="btn btn-primary" onClick={()=>window.location.href="/applications"}><Play size={16}/> View inventory</button></div>
  {error&&<div className="error">{error}</div>}
  {!data&&!error&&<div className="loading">Loading dashboard...</div>}
  {data&&<><div className="grid">{[
    ["Installed applications",data.totalApplications,Package],["Available updates",data.availableUpdates,RefreshCw],["Up to date",data.upToDate,CheckCircle2],["Agent status",data.agentStatus,Monitor]
  ].map(([label,value,Icon]:any)=><div className="card" key={label}><div className="metric"><div><div className="metric-value">{value}</div><div className="metric-label">{label}</div></div><div className="metric-icon"><Icon size={20}/></div></div></div>)}</div>
  <div className="section-grid"><div className="card"><h3>Recent activity</h3>{data.recentActivities?.length?<div className="activity">{data.recentActivities.map((a:any)=><div className="activity-row" key={a.id}><div className="dot"/><div><strong>{a.eventType}</strong><div className="subtle">{new Date(a.createdAt).toLocaleString()}</div></div></div>)}</div>:<div className="empty">No recent activity</div>}</div>
  <div className="card"><h3>Quick actions</h3><div style={{display:"grid",gap:10}}><a className="btn" href="/applications">Open applications</a><a className="btn" href="/updates">Review updates</a><a className="btn" href="/agents">Manage agents</a></div></div></div></>}
  </div>;
}
