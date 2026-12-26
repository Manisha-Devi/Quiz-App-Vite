import React,{useLayoutEffect} from "react";
import "./StudentNavigation.css";
import {Link,useLocation} from "react-router-dom";
import StudentIcon from "./StudentIcon";
import {studentToken} from "../services/studentStudyApi";
export function StudentHeader({title,icon="book",dark,onTheme,cloud=false}){
 return <header className="vn-student-header"><Link className="vn-header-button" to="/dashboard" aria-label="Back to Dashboard"><StudentIcon name="back"/></Link><span className="vn-header-title"><StudentIcon name={icon}/><strong>{title}</strong></span><div className="vn-header-actions">{cloud&&<span className="vn-header-button" title="Cloud account"><StudentIcon name="cloud" size={19}/></span>}{onTheme&&<button type="button" className="vn-header-button" onClick={onTheme} aria-label="Toggle theme"><StudentIcon name={dark?"sun":"moon"} size={20}/></button>}</div></header>;
}
const dashboardPages=new Set(["/dashboard","/history","/wrong-questions","/bookmarks","/mock-test","/analytics","/resume"]);
export function studentNavTab(pathname,search=""){
 if(!studentToken())return null;
 const path=pathname.replace(/\/+$/,"")||"/";
 if((path==="/"||path==="/server-data")&&["upload","quick"].includes(new URLSearchParams(search).get("mode")))return null;
 if(path==="/"||path==="/server-data")return "/";
 if(dashboardPages.has(path))return "/dashboard";
 if(path==="/revision"||path==="/profile")return path;
 return null;
}
export function StudentBottomNav(){
 const {pathname,search}=useLocation(),tab=studentNavTab(pathname,search);
 if(!tab)return null;
 return <nav className="vn-global-bottom-nav" aria-label="Student navigation">{[["/","home","Home"],["/dashboard","grid","Dashboard"],["/revision","calendar","Revision"],["/profile","user","Profile"]].map(([url,icon,label])=><Link key={url} to={url} aria-current={url===tab?(url===pathname?"page":"location"):undefined}><StudentIcon name={icon} size={23}/><span>{label}</span></Link>)}</nav>;
}
export function StudentNavigationFrame({children}){
 const {pathname,search}=useLocation(),tab=studentNavTab(pathname,search);
 useLayoutEffect(()=>{if(tab)window.scrollTo(0,0);},[pathname,search,tab]);
 return <div className={"App"+(tab?" vn-bottom-layout":"")}>{children}{tab&&<StudentBottomNav/>}</div>;
}
