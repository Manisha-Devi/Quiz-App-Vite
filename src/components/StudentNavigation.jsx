import React from "react";
import {Link,useLocation} from "react-router-dom";
import StudentIcon from "./StudentIcon";
export function StudentHeader({title,icon="book",dark,onTheme,cloud=false}){
 return <header className="vn-student-header"><Link className="vn-header-button" to="/dashboard" aria-label="Back to Dashboard"><StudentIcon name="back"/></Link><span className="vn-header-title"><StudentIcon name={icon}/><strong>{title}</strong></span><div className="vn-header-actions">{cloud&&<span className="vn-header-button" title="Cloud account"><StudentIcon name="cloud" size={19}/></span>}{onTheme&&<button type="button" className="vn-header-button" onClick={onTheme} aria-label="Toggle theme"><StudentIcon name={dark?"sun":"moon"} size={20}/></button>}</div></header>;
}
export function StudentBottomNav(){
 const {pathname}=useLocation();
 return <nav className="vn-student-nav" aria-label="Student navigation">{[["/","home","Home"],["/dashboard","grid","Dashboard"],["/revision","calendar","Revision"],["/profile","user","Profile"]].map(([url,icon,label])=><Link key={url} to={url} aria-current={url===pathname?"page":undefined}><StudentIcon name={icon}/><small>{label}</small></Link>)}</nav>;
}
