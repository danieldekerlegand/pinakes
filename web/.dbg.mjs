import { chromium } from "playwright";
const S=process.env.S, B="http://localhost:3055";
const L=["/?view=tree","/?view=network","/?view=timeline","/?view=map-3d","/?view=contribute","/?panel=data-overview","/?panel=text-analyzer","/?panel=comparison","/?panel=distance","/?panel=phonology","/?panel=grammar","/?panel=writing","/?panel=verbs","/mesopotamia","/civilization-timeline","/endangered-languages","/collections","/entity/civilizations/roman-empire","/entity/language/lat","/culture-profile/cp-roman/report","/embed","/advanced-tools","/hypotheses","/scraper","/ai-review","/living-dataset"];
const b=await chromium.launch({executablePath:"/opt/pw-browsers/chromium"});
const one=async(u,i)=>{const p=await (await b.newContext({serviceWorkers:"block",viewport:{width:1440,height:900}})).newPage();const e=[];p.on("pageerror",x=>e.push(x.message.slice(0,110)));p.on("response",r=>{if(r.url().includes("/api/")&&r.status()>=400)e.push(r.status()+" "+r.url().slice(21,110))});
await p.goto(B+u);await p.waitForTimeout(5000);await p.screenshot({path:`${S}/s${i}.png`});const t=(await p.locator("main, body").last().innerText()).replace(/\s+/g," ");console.log(i,u,"| len",t.length,"|",[...new Set(e)].join(" ; "));await p.context().close()};
for(let i=0;i<L.length;i+=4)await Promise.all(L.slice(i,i+4).map((u,k)=>one(u,i+k)));await b.close();
