import React,{useState,useEffect} from "react";
import {Link,useNavigate,useLocation} from "react-router-dom";
import "./StudentAccount.css";
import StudentIcon from "../components/StudentIcon";
import {StudentHeader} from "../components/StudentNavigation";
import "./StudentDashboard.css";
const base=(import.meta.env.VITE_API_BASE_URL||"https://vidyaneer.onvoroa.com").replace(/\/$/,"");
async function api(path,body,token){
 const res=await fetch(base+"/api/auth/"+path,{method:body===undefined?"GET":"POST",headers:{"Content-Type":"application/json",...(token?{Authorization:"Bearer "+token}:{})},...(body===undefined?{}:{body:JSON.stringify(body)})});
 if(res.status!==204&&!res.headers.get("content-type")?.includes("application/json"))throw new Error("Student service unavailable. Please check server deployment.");
 const data=res.status===204?{}:await res.json();
 if(!res.ok)throw new Error(data.error||"Request failed");
 return data;
}
const key="vidyaneer.student.session";
function token(){return sessionStorage.getItem(key)||localStorage.getItem(key);}
export default function StudentAccount(){
 const {pathname,hash}=useLocation(),navigate=useNavigate();
 const profile=pathname==="/profile",reset=pathname==="/reset-password",verify=pathname==="/verify-email",signup=pathname==="/signup",forgot=pathname==="/forgot-password";
 const [devices,setDevices]=useState([]),[edit,setEdit]=useState(false),[study,setStudy]=useState(null);
 const [name,setName]=useState(""),[email,setEmail]=useState(""),[password,setPassword]=useState(""),[remember,setRemember]=useState(true),[show,setShow]=useState(false),[busy,setBusy]=useState(false),[message,setMessage]=useState(""),[user,setUser]=useState(null),[dark,setDark]=useState(false);
 useEffect(()=>{setMessage("");setPassword("");if(profile){if(!token()){navigate("/login",{replace:true});return;}api("me",undefined,token()).then(d=>{setUser(d.user);setName(d.user.name);}).catch(e=>setMessage(e.message));api("settings",undefined,token()).then(d=>{setDark(d.settings.dark);}).catch(e=>setMessage(e.message));api("devices",undefined,token()).then(d=>setDevices(d.devices)).catch(e=>setMessage(e.message));api("study",undefined,token()).then(setStudy).catch(e=>setMessage(e.message));}},[pathname]);
 async function submit(e){e.preventDefault();setBusy(true);setMessage("");try{
 const linkToken=new URLSearchParams(hash.slice(1)).get("token");
 if(verify){await api("verify-email",{token:linkToken});setMessage("Email verified. You can now log in.");}
 else if(reset){await api("reset-password",{token:linkToken,password});setMessage("Password updated. Please log in.");}
 else if(forgot){await api("forgot-password",{email});setMessage("If eligible, a reset email will be sent.");}
 else {const d=await api(signup?"register":"login",{name,email,password,remember});localStorage.removeItem(key);sessionStorage.removeItem(key);(remember?localStorage:sessionStorage).setItem(key,d.token);navigate("/");}
 }catch(e){setMessage(e.message);}finally{setBusy(false);}}
 async function logout(){setBusy(true);try{await api("logout",{},token());localStorage.removeItem(key);sessionStorage.removeItem(key);navigate("/login");}catch(e){setMessage(e.message);}finally{setBusy(false);}}
 const history=study?.history||[],scored=history.filter(r=>r.scoreVerified),correct=scored.reduce((n,r)=>n+(r.correct||0),0),attempted=scored.reduce((n,r)=>n+(r.correct||0)+(r.wrong||0),0);
 const day=t=>new Date(t).toLocaleDateString("en-CA",{timeZone:"Asia/Kolkata"}),dates=new Set(history.map(r=>day(r.completedAt)));let streak=0,now=Date.now();if(!dates.has(day(now)))now-=86400000;while(dates.has(day(now-streak*86400000)))streak++;
 return <main className={"vn-account "+(profile?"vn-profile ":"")+(dark?"vn-dark":"")}>{profile?<StudentHeader title="My Profile" icon="user" dark={dark} onTheme={()=>setDark(!dark)}/>:<><header><Link to="/">‹ Home</Link><strong>Vidya Neer</strong><button onClick={()=>setDark(!dark)} aria-label="Toggle theme"><StudentIcon name={dark?"sun":"moon"}/></button></header><section className="vn-brand"><div className="vn-brand-icon"><StudentIcon name="cap" size={38}/></div><h1>Vidya Neer</h1><p>Learn • Practice • Achieve</p></section></>}<section className="vn-panel">
 {profile?<><h2>My Profile</h2>{user&&<><div className="vn-profile-identity"><div className="vn-avatar">{user.name.trim().split(/\s+/).slice(0,2).map(s=>s[0]?.toUpperCase()).join("")}</div><div><h3>{user.name}</h3><p>{user.email}</p><span className={"vn-verified "+(user.verified?"yes":"")}>{user.verified?"Verified account":"Email not verified"}</span></div></div><div className="vn-wrong-stats vn-profile-stats">{[[history.length,"Tests","purple","test"],[attempted?Math.round(correct/attempted*100)+"%":"—","Accuracy","green","target"],[streak,"Day Streak","orange","flame"]].map(([v,l,c,i])=><div key={l} className={c}><strong>{study?v:"—"}</strong><StudentIcon name={i}/><small>{l}</small></div>)}</div>{!user.verified&&<button className="vn-profile-verification" disabled={busy} onClick={async()=>{setBusy(true);try{await api("request-verification",{email:user.email});setMessage("Verification requested.");}catch(e){setMessage(e.message);}finally{setBusy(false);}}}>Request verification</button>}<details><summary><StudentIcon name="user" size={19}/> Account Settings</summary>{edit?<form onSubmit={async e=>{e.preventDefault();setBusy(true);try{const d=await api("profile",{name},token());setUser(d.user);setEdit(false);}catch(e){setMessage(e.message);}finally{setBusy(false);}}}><label>Name<input required maxLength={100} value={name} onChange={e=>setName(e.target.value)}/></label><button disabled={busy}>Save</button><button type="button" onClick={()=>setEdit(false)}>Cancel</button></form>:<button onClick={()=>{setName(user.name);setEdit(true);}}>Edit Profile</button>}<Link to="/forgot-password">Change password via email</Link></details>
 <details><summary><StudentIcon name="shield" size={19}/> Security & Devices</summary>{devices.map((d,i)=><div key={d.id||i}><span>{d.current?"Current device":"Other session"} · {new Date(d.expiresAt).toLocaleDateString()}</span>{!d.current&&d.id&&<button disabled={busy} onClick={async()=>{setBusy(true);try{await api("remove-device",{id:d.id},token());setDevices(old=>old.filter(x=>x.id!==d.id));}catch(e){setMessage(e.message);}finally{setBusy(false);}}}>Remove</button>}</div>)}<button disabled={busy} onClick={async()=>{setBusy(true);try{await api("logout-other-devices",{},token());setDevices(old=>old.filter(d=>d.current));}catch(e){setMessage(e.message);}finally{setBusy(false);}}}>Logout Other Devices</button></details>
 <details><summary><StudentIcon name="cloud" size={19}/> Cloud Data & Sync</summary><p>{study?history.length+" completed quizzes · "+(study.activeExams?.length||0)+" incomplete":"Cloud data not loaded"}</p><button disabled={busy} onClick={async()=>{setBusy(true);try{setStudy(await api("study",undefined,token()));setMessage("Cloud data refreshed.");}catch(e){setMessage(e.message);}finally{setBusy(false);}}}>Refresh Cloud Data</button></details><button className="vn-logout" disabled={busy} onClick={logout}>Logout</button></>}</>:<>
 {!reset&&!verify&&!forgot&&<nav><Link to="/login" className={!signup?"active":""}>Login</Link><Link to="/signup" className={signup?"active":""}>Sign Up</Link></nav>}
 <h2>{verify?"Verify Email":reset?"Reset Password":forgot?"Forgot Password":signup?"Create Account":"Welcome Back!"}</h2>
 <form onSubmit={submit}>{signup&&<label>Full name<input required maxLength={100} value={name} onChange={e=>setName(e.target.value)}/></label>}
 {!reset&&!verify&&<label>Email<input required type="email" value={email} onChange={e=>setEmail(e.target.value)}/></label>}
 {!forgot&&!verify&&<label>Password<div className="vn-password"><input required type={show?"text":"password"} minLength={signup||reset?12:undefined} maxLength={256} value={password} onChange={e=>setPassword(e.target.value)}/><button type="button" onClick={()=>setShow(!show)}><StudentIcon name="eye" size={20}/><span className="vn-sr-only">{show?"Hide password":"Show password"}</span></button></div></label>}
 {!forgot&&!verify&&!reset&&<div className="vn-options"><label><input type="checkbox" checked={remember} onChange={e=>setRemember(e.target.checked)}/> Remember me</label><Link to="/forgot-password">Forgot password?</Link></div>}
 <button className="vn-primary" disabled={busy}>{busy?"Please wait…":verify?"Verify Email":reset?"Reset Password":forgot?"Send Reset Link":signup?"Create Account":"Login"}</button></form>
 <div className="vn-or"><span>OR</span></div><Link className="vn-quick vn-quick-practice" to="/?mode=quick"><StudentIcon name="zap" size={25}/><span>Quick Practice<small>Start without login</small></span><StudentIcon name="arrow" size={18}/></Link><div className="vn-benefits">{[["shield","Secure Account"],["cloud","Cloud Sync"],["phone","All Devices"]].map(([i,l])=><div key={i}><StudentIcon name={i}/><small>{l}</small></div>)}</div>
 </>}{message&&<p role="status">{message}</p>}</section>{!profile&&<footer>© 2026 Vidya Neer</footer>}</main>;
}
