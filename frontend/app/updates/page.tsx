"use client";
import { useEffect, useState } from "react";
import { RefreshCw } from "lucide-react";
import { api } from "../lib/api";
import { AppIcon } from "../../components/AppIcon";

export default function UpdatesPage(){
 const [rows,setRows]=useState<any[]>([]); const [preview,setPreview]=useState<any>(null); const [error,setError]=useState(""); const [message,setMessage]=useState("");
 async function load(){setError("");try{setRows(await api("/updates"))}catch(e:any){setError(e.message)}}
 useEffect(()=>{load()},[]);
 async function openPreview(id:string){setError("");try{setPreview(await api(`/updates/${id}/preview`,{method:"POST"}))}catch(e:any){setError(e.message)}}
 async function execute(){setError("");setMessage("");try{const job=await api(`/updates/${preview.applicationId}/execute`,{method:"POST",body:JSON.stringify({targetVersion:preview.targetVersion,confirmed:true})});setPreview(null);setMessage(`Update job ${job.id} created. Monitoring will begin when the agent claims the job.`)}catch(e:any){setError(e.message)}}
 return <div className="content"><div className="page-head"><div><h1>Updates</h1><div className="subtle">Available verified package updates</div></div><button className="btn" onClick={load}><RefreshCw size={16}/> Refresh</button></div>{error&&<div className="error">{error}</div>}{message&&<div className="card" style={{marginBottom:14,color:"var(--success)"}}>{message}</div>}
 <div className="card table-wrap app-table"><table><thead><tr><th>Application</th><th>Source</th><th>Installed</th><th>Available</th><th></th></tr></thead><tbody>{rows.map(r=><tr key={r.id}><td><div className="app-name-cell"><AppIcon name={r.displayName} packageId={r.packageId}/><div><strong>{r.displayName}</strong><span>{r.packageId||"Verified package"}</span></div></div></td><td>{r.source||"Unknown"}</td><td>{r.installedVersion||"Unknown"}</td><td><span className="badge badge-success">{r.availableVersion}</span></td><td><button className="btn btn-primary" onClick={()=>openPreview(r.id)}>Review</button></td></tr>)}</tbody></table>{!rows.length&&!error&&<div className="empty">No supported updates are currently available.</div>}</div>
 {preview&&<div className="dialog-backdrop" role="presentation"><div className="dialog" role="dialog" aria-modal="true" aria-labelledby="update-title"><h2 id="update-title">Confirm software update</h2><p className="subtle">Review the exact package and target version before continuing.</p><div className="card"><dl><dt>Package</dt><dd>{preview.packageId}</dd><dt>Installed version</dt><dd>{preview.installedVersion||"Unknown"}</dd><dt>Target version</dt><dd><strong>{preview.targetVersion}</strong></dd><dt>Source</dt><dd>{preview.source||"Unknown"}</dd></dl></div><div className="dialog-actions"><button className="btn" onClick={()=>setPreview(null)}>Cancel</button><button className="btn btn-primary" onClick={execute}>Confirm update</button></div></div></div>}
 </div>
}
