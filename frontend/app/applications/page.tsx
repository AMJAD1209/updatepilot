"use client";
import { useEffect, useState } from "react";
import { Search, SlidersHorizontal, ChevronLeft, ChevronRight, PackageCheck, PackageX, Layers3 } from "lucide-react";
import { api } from "../lib/api";
import { AppIcon } from "../../components/AppIcon";

export default function ApplicationsPage(){
 const [rows,setRows]=useState<any[]>([]); const [pagination,setPagination]=useState<any>(); const [search,setSearch]=useState(""); const [status,setStatus]=useState(""); const [page,setPage]=useState(1); const [error,setError]=useState("");
 async function load(p=page,s=search,st=status){setError("");try{const d=await api(`/applications?search=${encodeURIComponent(s)}&status=${encodeURIComponent(st)}&page=${p}&limit=25`);setRows(d.items);setPagination(d.pagination);setPage(p)}catch(e:any){setError(e.message)}}
 useEffect(()=>{load(1,"","")},[]);
 const matchedCount=rows.filter(r=>r.matchStatus==="matched").length;
 const unmatchedCount=rows.filter(r=>r.matchStatus==="unmatched").length;
 return <div className="content"><div className="page-head"><div><h1>Applications</h1><div className="subtle">Installed software inventory from local agent scans</div></div></div>{error&&<div className="error">{error}</div>}
 <div className="app-summary" aria-label="Application summary">
  <div className="app-stat"><span className="app-stat-icon"><Layers3 size={17}/></span><div><span className="app-stat-label">Total Installed</span><strong>{pagination?.total ?? rows.length}</strong></div></div>
  <div className="app-stat"><span className="app-stat-icon app-stat-success"><PackageCheck size={17}/></span><div><span className="app-stat-label">Matched / Updatable</span><strong>{matchedCount}</strong></div></div>
  <div className="app-stat"><span className="app-stat-icon app-stat-warning"><PackageX size={17}/></span><div><span className="app-stat-label">Unmatched</span><strong>{unmatchedCount}</strong></div></div>
 </div>
 <div className="toolbar app-toolbar"><div className="app-search"><Search size={16}/><input className="input" aria-label="Search applications" placeholder="Search by name, publisher, or package" value={search} onChange={e=>setSearch(e.target.value)} onKeyDown={e=>e.key==="Enter"&&load(1,e.currentTarget.value,status)}/></div><select className="select" aria-label="Filter package status" value={status} onChange={e=>{setStatus(e.target.value);load(1,search,e.target.value)}}><option value="">All statuses</option><option value="matched">Matched</option><option value="unmatched">Unmatched</option><option value="unsupported">Unsupported</option><option value="unknown">Unknown</option></select><button className="btn" onClick={()=>load(1)}><SlidersHorizontal size={16}/> Apply filters</button></div>
 <div className="card table-wrap app-table"><table><thead><tr><th>Application</th><th>Publisher</th><th>Installed</th><th>Package ID</th><th>Status</th><th>Available</th></tr></thead><tbody>{rows.map(r=><tr key={r.id}><td><div className="app-name-cell"><AppIcon name={r.displayName} publisher={r.publisher} packageId={r.packageId}/><div><strong>{r.displayName}</strong><span>{r.packageId||"Installed application"}</span></div></div></td><td className="app-secondary">{r.publisher||"—"}</td><td>{r.installedVersion||"Unknown"}</td><td className="app-secondary">{r.packageId||"—"}</td><td><span className={`badge badge-${r.matchStatus==="matched"?"success":r.matchStatus==="unsupported"?"warning":r.matchStatus==="unmatched"?"danger":"muted"}`}>{r.matchStatus}</span></td><td>{r.availableVersion||"—"}</td></tr>)}</tbody></table>{!rows.length&&!error&&<div className="empty">No applications found. Pair an agent and run a scan.</div>}</div>
 {pagination&&<div className="toolbar" style={{justifyContent:"flex-end",marginTop:14}}><button className="icon-btn" aria-label="Previous page" disabled={page<=1} onClick={()=>load(page-1)}><ChevronLeft size={17}/></button><span className="subtle">Page {pagination.page} of {pagination.pages||1}</span><button className="icon-btn" aria-label="Next page" disabled={page>=pagination.pages} onClick={()=>load(page+1)}><ChevronRight size={17}/></button></div>}
 </div>
}
