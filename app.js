(function(){
"use strict";
var TH_M=["มกราคม","กุมภาพันธ์","มีนาคม","เมษายน","พฤษภาคม","มิถุนายน","กรกฎาคม","สิงหาคม","กันยายน","ตุลาคม","พฤศจิกายน","ธันวาคม"];
var TH_MS=["ม.ค.","ก.พ.","มี.ค.","เม.ย.","พ.ค.","มิ.ย.","ก.ค.","ส.ค.","ก.ย.","ต.ค.","พ.ย.","ธ.ค."];
var TH_D=["อาทิตย์","จันทร์","อังคาร","พุธ","พฤหัสบดี","ศุกร์","เสาร์"];
var TH_DS=["อา.","จ.","อ.","พ.","พฤ.","ศ.","ส."];
var CATS={out:["อาหาร","เดินทาง","ที่พัก/สาธารณูปโภค","ช้อปปิ้ง","สุขภาพ","บันเทิง","โอนให้ผู้อื่น","อื่น ๆ"],
          in:["เงินเดือน","รายได้เสริม","เงินโอนเข้า","อื่น ๆ"]};
var $=function(id){return document.getElementById(id)};
var esc=function(s){return String(s).replace(/[&<>"']/g,function(c){return {"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]})};
var pad=function(n){return String(n).padStart(2,"0")};
var dim=function(y,m){return new Date(y,m,0).getDate()};
var keyOf=function(y,m){return "m-"+y+"-"+pad(m)};
var r2=function(v){return Math.round(v*100)/100};
var num=function(v){var r=r2(v);return r.toLocaleString("en-US",{maximumFractionDigits:2,minimumFractionDigits:(r%1?2:0)})};
var baht=function(v){return (v<0?"−":"")+"฿"+num(Math.abs(v))};
var axisFmt=function(v){return v>=1000?String(Math.round(v/100)/10).replace(/\.0$/,"")+"k":(v<=-1000?"−"+String(Math.round(-v/100)/10).replace(/\.0$/,"")+"k":String(v))};

var now=new Date(), TY=now.getFullYear(), TM=now.getMonth()+1, TD=now.getDate();
var S={y:TY,m:TM,doc:null,loaded:false,type:"out"};
var store=null, unsub=null, pending=0, chain=Promise.resolve(), loadTimer=null, toastTimer=null;

function normalize(d){
  var tx=(d&&Array.isArray(d.tx)?d.tx:[]).filter(function(t){
    return t&&typeof t.amount==="number"&&isFinite(t.amount)&&typeof t.date==="string"&&t.date.length>=10&&(t.type==="in"||t.type==="out");
  });
  return {opening:(d&&typeof d.opening==="number"&&isFinite(d.opening))?d.opening:0,tx:tx};
}

/* ---------- storage ---------- */
function sbStore(sb,uid){
  var tbl=function(){return sb.from("months")};
  return {kind:"db",
    subscribe:function(key,cb,err){
      var dead=false;
      tbl().select("data").eq("month_key",key).maybeSingle().then(function(r){
        if(dead)return;
        if(r.error){if(err)err(r.error);return}
        cb(r.data?r.data.data:null,false);
      },function(e){if(!dead&&err)err(e)});
      return function(){dead=true};
    },
    get:function(key){return tbl().select("data").eq("month_key",key).maybeSingle().then(function(r){if(r.error)throw r.error;return r.data?r.data.data:null})},
    save:function(key,data){return tbl().upsert({user_id:uid,month_key:key,data:data,updated_at:new Date().toISOString()}).then(function(r){if(r.error)throw r.error})}
  };
}
function setNote(t){
  $("storeNote").textContent=t||(S.email?"บันทึกส่วนตัวในบัญชี "+S.email:"");
}
function subscribe(keepNote){
  if(unsub){unsub();unsub=null}
  clearTimeout(loadTimer);
  S.doc=null;S.loaded=false;
  if(!store){render();return}
  var key=keyOf(S.y,S.m);
  if(!keepNote)setNote();
  loadTimer=setTimeout(function(){if(!S.loaded)setNote("ยังเชื่อมต่อที่เก็บข้อมูลไม่ได้ ข้อมูลอาจไม่เป็นปัจจุบัน")},10000);
  unsub=store.subscribe(key,function(data,fromCache){
    if(key!==keyOf(S.y,S.m))return;
    if(pending>0&&S.loaded)return;
    if(fromCache&&!data&&store.kind==="db")return;
    clearTimeout(loadTimer);
    S.doc=data?normalize(data):null;S.loaded=true;
    if(!keepNote)setNote();
    render();
  },function(){
    setNote("โหลดข้อมูลไม่สำเร็จ ตรวจอินเทอร์เน็ตแล้วรีเฟรชหน้านี้");
  });
  render();
}
function persist(){
  var key=keyOf(S.y,S.m), snap=JSON.parse(JSON.stringify(S.doc));
  pending++;
  chain=chain.then(function(){return store.save(key,snap)}).catch(function(){
    toast("บันทึกไม่สำเร็จ ตรวจอินเทอร์เน็ต แล้วลองอีกครั้ง");
  }).then(function(){pending--});
}
function realDoc(){if(!S.doc)S.doc={opening:0,tx:[]};return S.doc}

/* ---------- demo data ---------- */
function rng(seed){return function(){seed|=0;seed=seed+0x6D2B79F5|0;var t=Math.imul(seed^seed>>>15,1|seed);t=t+Math.imul(t^t>>>7,61|t)^t;return((t^t>>>14)>>>0)/4294967296}}
function demoDoc(y,m){
  var r=rng(y*100+m), cur=(y===TY&&m===TM), past=y*12+m<TY*12+TM;
  var last=cur?TD:(past?dim(y,m):0), tx=[], id=0;
  var add=function(d,type,cat,amt,note){tx.push({id:"d"+(id++),date:y+"-"+pad(m)+"-"+pad(d),type:type,cat:cat,amount:Math.round(amt),note:note})};
  if(last>=1)add(1,"in","เงินเดือน",28000,"เงินเดือน");
  if(last>=5)add(5,"out","ที่พัก/สาธารณูปโภค",4500,"ค่าห้อง");
  for(var d=1;d<=last;d++){
    var wd=new Date(y,m-1,d).getDay(), wk=(wd===0||wd===6), g=1+0.5*d/Math.max(last,1);
    add(d,"out","อาหาร",((wk?140:90)+r()*90)*g,"มื้อกลางวัน/เย็น");
    if(!wk&&r()<.6)add(d,"out","เดินทาง",(40+r()*60)*g,"ค่าเดินทาง");
    if(wk&&r()<.7)add(d,"out","ช้อปปิ้ง",(200+r()*600)*g,"ซื้อของ");
    if(r()<.12)add(d,"out","บันเทิง",(150+r()*350)*g,"ดูหนัง / สังสรรค์");
  }
  return {opening:12000,tx:tx};
}

/* ---------- numbers ---------- */
function compute(doc){
  var y=S.y,m=S.m,days=dim(y,m),cur=(y===TY&&m===TM),past=y*12+m<TY*12+TM;
  var last=cur?TD:(past?days:0);
  var out=new Array(days+1).fill(0),inc=new Array(days+1).fill(0),cat={},tin=0,tout=0,maxd=0,i,d;
  doc.tx.forEach(function(t){
    var dd=+t.date.slice(8,10);if(!(dd>=1&&dd<=days))return;
    if(dd>maxd)maxd=dd;
    if(t.type==="in"){inc[dd]+=t.amount;tin+=t.amount}else{out[dd]+=t.amount;tout+=t.amount;cat[t.cat]=(cat[t.cat]||0)+t.amount}
  });
  last=Math.max(last,maxd);
  var bal=new Array(days+1).fill(null),b=doc.opening;
  for(d=1;d<=last;d++){b+=inc[d]-out[d];bal[d]=b}
  var ma=new Array(days+1).fill(null);
  for(d=1;d<=last;d++){var s=0,c=0;for(i=Math.max(1,d-6);i<=d;i++){s+=out[i];c++}ma[d]=s/c}
  var slope=0,icpt=0;
  if(last>=2){var sx=0,sy=0,sxy=0,sxx=0;for(d=1;d<=last;d++){sx+=d;sy+=out[d];sxy+=d*out[d];sxx+=d*d}
    var den=last*sxx-sx*sx;slope=den?(last*sxy-sx*sy)/den:0;icpt=(sy-slope*sx)/last}
  var wk=[0,1,2,3,4,5,6].map(function(){return {s:0,n:0}});
  for(d=1;d<=last;d++){var w=new Date(y,m-1,d).getDay();wk[w].s+=out[d];wk[w].n++}
  var top=0;for(d=1;d<=last;d++)if(out[d]>out[top])top=d;
  return {days:days,last:last,cur:cur,out:out,inc:inc,cat:cat,tin:tin,tout:tout,bal:bal,ma:ma,slope:slope,icpt:icpt,wk:wk,top:top,
          avg:last?tout/last:0,recent:last?ma[last]:0,closing:doc.opening+tin-tout};
}
function niceRange(lo,hi){
  if(hi<=lo)hi=lo+100;
  var raw=(hi-lo)/4,p=Math.pow(10,Math.floor(Math.log10(raw))),n=raw/p;
  var st=(n<=1?1:n<=2?2:n<=2.5?2.5:n<=5?5:10)*p;
  return {lo:Math.floor(lo/st)*st,hi:Math.ceil(hi/st)*st,st:st};
}
function xLabelDays(days){
  var a=[];for(var d=1;d<=days;d++){if(d===1||d%5===0||(d===days&&days%5>=3))a.push(d)}return a;
}

/* ---------- charts ---------- */
function frame(el){var W=Math.max(280,Math.floor(el.clientWidth||320));return {W:W,H:W<480?210:250,L:40,R:10,T:12,B:26}}
function dailyChart(M){
  var el=$("chartDaily"),f=frame(el),W=f.W,H=f.H,pw=W-f.L-f.R,ph=H-f.T-f.B,n=M.days;
  var mx=1,d;for(d=1;d<=n;d++)mx=Math.max(mx,M.out[d]);
  var sc=niceRange(0,mx),band=pw/n;
  var x=function(k){return f.L+(k-.5)*band},y=function(v){return f.T+ph-(v-sc.lo)/(sc.hi-sc.lo)*ph};
  var g="",v;
  for(d=1;d<=n;d++){var wd=new Date(S.y,S.m-1,d).getDay();if(wd===0||wd===6)g+='<rect class="wk" x="'+(f.L+(d-1)*band).toFixed(1)+'" y="'+f.T+'" width="'+band.toFixed(1)+'" height="'+ph+'"/>'}
  for(v=sc.lo;v<=sc.hi+1e-9;v+=sc.st){g+='<line class="gl" x1="'+f.L+'" x2="'+(W-f.R)+'" y1="'+y(v).toFixed(1)+'" y2="'+y(v).toFixed(1)+'"/><text x="'+(f.L-6)+'" y="'+(y(v)+4).toFixed(1)+'" text-anchor="end">'+axisFmt(Math.round(v*100)/100)+'</text>'}
  var bw=Math.max(2,band*.64);
  for(d=1;d<=n;d++)if(M.out[d]>0)g+='<rect class="bar" x="'+(x(d)-bw/2).toFixed(1)+'" y="'+y(M.out[d]).toFixed(1)+'" width="'+bw.toFixed(1)+'" height="'+(y(0)-y(M.out[d])).toFixed(1)+'" rx="1.5"/>';
  if(M.last>=5){g+='<line class="tr" x1="'+x(1).toFixed(1)+'" y1="'+y(Math.max(0,M.icpt+M.slope)).toFixed(1)+'" x2="'+x(M.last).toFixed(1)+'" y2="'+y(Math.max(0,M.icpt+M.slope*M.last)).toFixed(1)+'"/>'}
  if(M.last>=2){var pts=[];for(d=1;d<=M.last;d++)pts.push(x(d).toFixed(1)+","+y(M.ma[d]).toFixed(1));g+='<polyline class="ma" points="'+pts.join(" ")+'"/>'}
  xLabelDays(n).forEach(function(k){g+='<text x="'+x(k).toFixed(1)+'" y="'+(H-8)+'" text-anchor="middle">'+k+'</text>'});
  for(d=1;d<=n;d++){var w=new Date(S.y,S.m-1,d).getDay();
    g+='<rect class="hit" x="'+(f.L+(d-1)*band).toFixed(1)+'" y="'+f.T+'" width="'+band.toFixed(1)+'" height="'+ph+'"><title>'+TH_DS[w]+' '+d+' '+TH_MS[S.m-1]+' · ใช้ '+baht(M.out[d])+'</title></rect>'}
  el.innerHTML='<svg viewBox="0 0 '+W+' '+H+'" role="img" aria-label="กราฟแท่งรายจ่ายรายวันพร้อมค่าเฉลี่ย 7 วัน">'+g+'</svg>';
}
function balChart(M){
  var el=$("chartBal"),f=frame(el),W=f.W,H=f.H,pw=W-f.L-f.R,ph=H-f.T-f.B,n=M.days,d;
  if(M.last<1){el.innerHTML='<p class="empty">ยังไม่มีข้อมูลของเดือนนี้</p>';return}
  var proj=(M.cur&&M.last<n&&M.recent>0)?M.bal[M.last]-M.recent*(n-M.last):null;
  var lo=Math.min(0,M.bal[M.last]),hi=Math.max(0,M.bal[M.last]);
  for(d=1;d<=M.last;d++){lo=Math.min(lo,M.bal[d]);hi=Math.max(hi,M.bal[d])}
  if(proj!==null){lo=Math.min(lo,proj);hi=Math.max(hi,proj)}
  var sc=niceRange(lo,hi),band=pw/n;
  var x=function(k){return f.L+(k-.5)*band},y=function(v){return f.T+ph-(v-sc.lo)/(sc.hi-sc.lo)*ph};
  var g="",v;
  for(v=sc.lo;v<=sc.hi+1e-9;v+=sc.st){var vv=Math.round(v*100)/100;g+='<line class="'+(Math.abs(vv)<1e-9?"zero":"gl")+'" x1="'+f.L+'" x2="'+(W-f.R)+'" y1="'+y(vv).toFixed(1)+'" y2="'+y(vv).toFixed(1)+'"/><text x="'+(f.L-6)+'" y="'+(y(vv)+4).toFixed(1)+'" text-anchor="end">'+axisFmt(vv)+'</text>'}
  var pts=[];for(d=1;d<=M.last;d++)pts.push(x(d).toFixed(1)+","+y(M.bal[d]).toFixed(1));
  g+='<polygon class="area" points="'+x(1).toFixed(1)+","+y(0).toFixed(1)+" "+pts.join(" ")+" "+x(M.last).toFixed(1)+","+y(0).toFixed(1)+'"/>';
  if(proj!==null)g+='<line class="proj" x1="'+x(M.last).toFixed(1)+'" y1="'+y(M.bal[M.last]).toFixed(1)+'" x2="'+x(n).toFixed(1)+'" y2="'+y(proj).toFixed(1)+'"/>';
  g+='<polyline class="bl" points="'+pts.join(" ")+'"/>';
  var ex=x(M.last),ey=y(M.bal[M.last]);
  g+='<circle class="dot" cx="'+ex.toFixed(1)+'" cy="'+ey.toFixed(1)+'" r="4.5"/>';
  var left=ex>W-110,ly=ey<f.T+16?ey+18:ey-10;
  g+='<text class="endl" x="'+(left?ex-8:ex+8).toFixed(1)+'" y="'+ly.toFixed(1)+'" text-anchor="'+(left?"end":"start")+'">'+baht(M.bal[M.last])+'</text>';
  xLabelDays(n).forEach(function(k){g+='<text x="'+x(k).toFixed(1)+'" y="'+(H-8)+'" text-anchor="middle">'+k+'</text>'});
  for(d=1;d<=M.last;d++)g+='<rect class="hit" x="'+(f.L+(d-1)*band).toFixed(1)+'" y="'+f.T+'" width="'+band.toFixed(1)+'" height="'+ph+'"><title>วันที่ '+d+' '+TH_MS[S.m-1]+' · คงเหลือ '+baht(M.bal[d])+'</title></rect>';
  el.innerHTML='<svg viewBox="0 0 '+W+' '+H+'" role="img" aria-label="กราฟเส้นเงินคงเหลือสะสมรายวัน">'+g+'</svg>';
}

/* ---------- rendering ---------- */
function insightList(M,doc){
  var li=[],tag=function(s){return "<b>"+s+"</b>"};
  if(M.tout<=0||M.last<1)return ['<li>ยังไม่มีรายจ่ายในเดือนนี้ บันทึกสลิปแรกเพื่อเริ่มดูแนวโน้ม</li>'];
  li.push("<li>ใช้เฉลี่ยวันละ "+tag(baht(M.avg))+(M.last>=7?" และ 7 วันล่าสุดเฉลี่ย "+tag(baht(M.recent)):"")+"</li>");
  if(M.last>=7){
    var rel=M.avg?M.slope*(M.last-1)/M.avg:0,w=rel>.15?"เพิ่มขึ้น":rel<-.15?"ลดลง":"ทรงตัว";
    li.push("<li>รายจ่ายรายวันมีแนวโน้ม "+tag(w)+" ดูจากเส้นประในกราฟ</li>");
  }else li.push("<li>บันทึกให้ครบ 7 วันเพื่อให้เห็นแนวโน้มที่ชัดขึ้น</li>");
  var wd=new Date(S.y,S.m-1,M.top).getDay();
  li.push("<li>วันที่ใช้มากที่สุดคือ"+TH_D[wd]+"ที่ "+M.top+" "+TH_MS[S.m-1]+" จำนวน "+tag(baht(M.out[M.top]))+"</li>");
  if(M.last>=7){
    var bi=-1,bv=0;M.wk.forEach(function(o,i){if(o.n&&o.s/o.n>bv){bv=o.s/o.n;bi=i}});
    if(bi>=0)li.push("<li>ช่วงที่ใช้สูงสุดคือวัน"+TH_D[bi]+" เฉลี่ย "+tag(baht(bv))+" ต่อวัน</li>");
  }
  if(M.cur&&M.last<M.days&&M.recent>0){
    var left=M.days-M.last,proj=M.closing-M.recent*left;
    if(M.closing<=0)li.push("<li>ยอดคงเหลือติดลบแล้ว "+tag(baht(M.closing))+"</li>");
    else if(proj>=0)li.push("<li>ถ้าใช้เท่า 7 วันล่าสุด คาดว่าสิ้นเดือนเหลือ "+tag(baht(proj))+"</li>");
    else li.push("<li>ถ้าใช้เท่า 7 วันล่าสุด เงินจะพอใช้อีกประมาณ "+tag(Math.floor(M.closing/M.recent)+" วัน")+" ก่อนถึงสิ้นเดือน</li>");
  }
  return li;
}
function render(){
  var real=!!(S.loaded&&S.doc&&(S.doc.tx.length||S.doc.opening));
  var doc=real?S.doc:demoDoc(S.y,S.m),M=compute(doc);
  S.view={doc:doc,M:M,real:real};
  $("monthLabel").textContent=TH_M[S.m-1]+" "+(S.y+543);
  var dm=$("demo");dm.hidden=real;
  dm.textContent=S.loaded?"กำลังแสดงข้อมูลตัวอย่าง ยังไม่มีรายการจริงในเดือนนี้ เมื่อบันทึกเงินตั้งต้นหรือสลิปแรก ตัวอย่างจะหายไป":"กำลังเปิดสมุด แสดงข้อมูลตัวอย่างระหว่างรอ";
  var cell=function(k,v,c){return '<div class="cell"><div class="k">'+k+'</div><div class="v '+(c||"")+'">'+v+'</div></div>'};
  $("summary").innerHTML=cell("เงินตั้งต้น",baht(doc.opening))+cell("รายรับ",baht(M.tin),"in")+cell("รายจ่าย",baht(M.tout),"out")+cell("คงเหลือ",baht(M.closing),M.closing<0?"out":"");
  var op=$("opening");if(document.activeElement!==op)op.value=real&&doc.opening?doc.opening:"";
  $("insights").innerHTML=insightList(M,doc).join("");
  dailyChart(M);balChart(M);
  /* categories */
  var cats=Object.keys(M.cat).sort(function(a,b){return M.cat[b]-M.cat[a]}),cm=cats.length?M.cat[cats[0]]:1;
  $("cats").innerHTML=cats.length?cats.map(function(c){return '<div class="catrow"><span class="nm">'+esc(c)+'</span><span class="am">'+baht(M.cat[c])+' · '+Math.round(M.cat[c]/M.tout*100)+'%</span><div class="track"><i style="width:'+(M.cat[c]/cm*100).toFixed(1)+'%"></i></div></div>'}).join(""):'<p class="empty">ยังไม่มีรายจ่าย</p>';
  /* weekday */
  var order=[1,2,3,4,5,6,0],avgs=order.map(function(w){return M.wk[w].n?M.wk[w].s/M.wk[w].n:0}),wm=Math.max.apply(null,avgs);
  $("weekday").innerHTML=wm>0?'<div class="wd">'+order.map(function(w,i){return '<div class="'+(avgs[i]===wm?"hi":"")+'"><span class="bv">'+axisFmt(Math.round(avgs[i]))+'</span><span class="bb" style="height:'+(avgs[i]/wm*120).toFixed(0)+'px"></span><span class="dn">'+TH_DS[w]+'</span></div>'}).join("")+'</div>':'<p class="empty">ยังไม่มีรายจ่าย</p>';
  /* ledger */
  var rows=doc.tx.map(function(t,i){return {t:t,i:i}}).sort(function(a,b){return a.t.date<b.t.date?1:a.t.date>b.t.date?-1:b.i-a.i});
  $("txCount").textContent=doc.tx.length?doc.tx.length+" รายการ"+(real?"":" (ตัวอย่าง)"):"";
  if(!rows.length){$("ledgerList").innerHTML='<p class="empty">ยังไม่มีรายการ เริ่มจากกรอกสลิปในฟอร์ม</p>'}
  else{
    var html="",cur=null,sum={},dayOut=function(ds){return doc.tx.reduce(function(s,t){return s+(t.date===ds&&t.type==="out"?t.amount:0)},0)};
    rows.forEach(function(o){
      var t=o.t;
      if(t.date!==cur){
        if(cur!==null)html+="</ul></div>";
        cur=t.date;var dd=new Date(+t.date.slice(0,4),+t.date.slice(5,7)-1,+t.date.slice(8,10)),so=dayOut(t.date);
        html+='<div class="day"><div class="dh"><span>'+TH_DS[dd.getDay()]+" "+(+t.date.slice(8,10))+" "+TH_MS[dd.getMonth()]+'</span><span>'+(so?"ใช้ "+baht(so):"")+'</span></div><ul class="tx">';
      }
      html+='<li><span class="chip">'+esc(t.cat||"อื่น ๆ")+'</span><div class="what"><div class="nt">'+esc(t.note||"—")+'</div>'+(t.ref?'<div class="rf">อ้างอิง '+esc(t.ref)+'</div>':"")+'</div><span class="amt '+t.type+'">'+(t.type==="in"?"+":"−")+baht(t.amount)+'</span>'+(real?'<button class="del" data-id="'+esc(t.id)+'" aria-label="ลบรายการ">×</button>':'<span class="del-sp"></span>')+'</li>';
    });
    $("ledgerList").innerHTML=html+"</ul></div>";
  }
}

/* ---------- actions ---------- */
function toast(msg,act){
  var el=$("toast");el.textContent="";
  var s=document.createElement("span");s.textContent=msg;el.appendChild(s);
  if(act){var b=document.createElement("button");b.type="button";b.textContent=act.label;b.onclick=function(){el.hidden=true;act.fn()};el.appendChild(b)}
  el.hidden=false;clearTimeout(toastTimer);toastTimer=setTimeout(function(){el.hidden=true},act?7000:3500);
}
function fillCats(){
  $("f-cat").innerHTML=CATS[S.type].map(function(c){return '<option>'+esc(c)+'</option>'}).join("");
}
function setFormDate(){
  var dt=$("f-date"),p=S.y+"-"+pad(S.m)+"-";
  dt.min=p+"01";dt.max=p+pad(dim(S.y,S.m));
  dt.value=(S.y===TY&&S.m===TM)?p+pad(TD):p+"01";
}
function ready(){if(!S.loaded){toast("กำลังโหลดข้อมูลเดือนนี้ รอสักครู่");return false}return true}
function addTx(e){
  e.preventDefault();
  if(!ready())return;
  var date=$("f-date").value,amt=r2(parseFloat($("f-amount").value)),note=$("f-note").value.trim(),ref=$("f-ref").value.trim();
  if(!date||date.slice(0,7)!==S.y+"-"+pad(S.m)){toast("วันที่ต้องอยู่ในเดือนที่เปิดอยู่");return}
  if(!(amt>0)){toast("กรอกจำนวนเงินให้มากกว่า 0");$("f-amount").focus();return}
  if(Object.keys(S.slip.issues).length&&!$("slipOk").checked){toast("ตรวจตัวเลขที่ติดธงกับรูปสลิป แล้วติ๊กยืนยันก่อนบันทึก");$("slipOk").focus();return}
  var doc=realDoc();
  if(ref&&doc.tx.some(function(t){return normRef(t.ref)===normRef(ref)})){toast("เลขอ้างอิงนี้ถูกบันทึกแล้ว อาจเป็นสลิปซ้ำ");return}
  var t={id:Date.now().toString(36)+Math.random().toString(36).slice(2,6),date:date,type:S.type,cat:$("f-cat").value,amount:amt,note:note};
  if(ref)t.ref=ref;
  doc.tx.push(t);persist();render();resetSlip();
  $("f-amount").value="";$("f-note").value="";$("f-ref").value="";$("f-amount").focus();
  toast("บันทึกแล้ว "+(S.type==="in"?"+":"−")+baht(amt));
}
function delTx(id){
  if(!S.doc)return;
  var i=S.doc.tx.findIndex(function(t){return t.id===id});if(i<0)return;
  var rm=S.doc.tx.splice(i,1)[0];persist();render();
  toast("ลบรายการแล้ว",{label:"เลิกทำ",fn:function(){S.doc.tx.splice(Math.min(i,S.doc.tx.length),0,rm);persist();render()}});
}
function setOpening(v){realDoc().opening=r2(v);persist();render()}
function carry(){
  if(!ready()||!store)return;
  var py=S.y,pm=S.m-1;if(pm<1){pm=12;py--}
  store.get(keyOf(py,pm)).then(function(d){
    if(!d){toast("ยังไม่มีข้อมูลของเดือนก่อนหน้า");return}
    var dd=normalize(d),c=dd.opening;dd.tx.forEach(function(t){c+=t.type==="in"?t.amount:-t.amount});
    setOpening(c);toast("ยกยอด "+baht(c)+" จาก"+TH_M[pm-1]);
  }).catch(function(){toast("อ่านข้อมูลเดือนก่อนไม่ได้")});
}
function go(dm){
  S.m+=dm;if(S.m<1){S.m=12;S.y--}if(S.m>12){S.m=1;S.y++}
  setFormDate();subscribe();
}

/* ---------- wiring ---------- */
$("prev").onclick=function(){go(-1)};
$("next").onclick=function(){go(1)};
$("today").onclick=function(){S.y=TY;S.m=TM;setFormDate();subscribe()};
$("entry").addEventListener("submit",addTx);
Array.prototype.forEach.call(document.querySelectorAll('input[name=type]'),function(r){r.addEventListener("change",function(){S.type=r.value;fillCats()})});
$("opening").addEventListener("change",function(){
  if(!ready()){return}
  var v=parseFloat(this.value);setOpening(isFinite(v)?v:0);
});
$("carry").onclick=carry;
$("ledgerList").addEventListener("click",function(e){var b=e.target.closest(".del");if(b)delTx(b.getAttribute("data-id"))});
var rt=null;window.addEventListener("resize",function(){cancelAnimationFrame(rt);rt=requestAnimationFrame(function(){if(S.view){dailyChart(S.view.M);balChart(S.view.M)}})});

/* ---------- slip reading (Claude reads the image, then a second read cross-checks the numbers) ---------- */
S.slip={issues:{}};
var slipUrl=null;
var FIELD_INPUT={amount:"f-amount",date:"f-date",ref:"f-ref"};
var todayStr=TY+"-"+pad(TM)+"-"+pad(TD);
function parseAmt(s){if(s==null)return null;var v=parseFloat(String(s).replace(/,/g,"").replace(/[^0-9.]/g,""));return isFinite(v)&&v>0?r2(v):null}
function normRef(s){if(s==null||s==="")return null;return String(s).replace(/[^0-9A-Za-z]/g,"").toUpperCase()||null}
function fixDate(s){
  var m=/^(\d{4})-(\d{2})-(\d{2})$/.exec(String(s||""));if(!m)return null;
  var y=+m[1];if(y>2400)y-=543;
  var d=new Date(y,+m[2]-1,+m[3]);
  if(y<2000||d.getMonth()!==+m[2]-1||d.getDate()!==+m[3])return null;
  return y+"-"+m[2]+"-"+m[3];
}
function fmtDate(ds){return (+ds.slice(8,10))+" "+TH_MS[+ds.slice(5,7)-1]+" "+(+ds.slice(0,4)+543)}
function updateConfirm(){
  var n=Object.keys(S.slip.issues).length;
  $("slipConfirm").hidden=n===0;if(n===0)$("slipOk").checked=false;
}
function clearFlags(){Object.keys(FIELD_INPUT).forEach(function(k){$(FIELD_INPUT[k]).classList.remove("flag")})}
function resetSlip(){
  S.slip.issues={};clearFlags();updateConfirm();
  $("slipRes").hidden=true;$("slipRes").classList.remove("big");$("slipBody").innerHTML="";
  $("slipFile").value="";
  if(slipUrl){URL.revokeObjectURL(slipUrl);slipUrl=null}
}
function row(k,v,st,n){
  var lab=st==="ok"?"✓ ตรงกัน":(st==="warn"?"! ตรวจอีกครั้ง":"");
  return '<li class="r-'+st+'"><span class="rk">'+esc(k)+'</span><span class="rv">'+esc(v)+'</span>'+(lab?'<span class="st st-'+st+'">'+lab+'</span>':'')+'<span class="rn">'+esc(n)+'</span></li>';
}
function isObj(o){return o&&typeof o==="object"&&!Array.isArray(o)}
function applySlip(a,b){
  a=isObj(a)?a:{};b=isObj(b)?b:{};
  if(a.is_slip===false){$("slipBody").innerHTML='<p class="empty">รูปนี้ดูไม่เหมือนสลิปโอนเงิน ลองรูปที่เห็นยอดเงินและวันที่ชัดเจน หรือกรอกเอง</p>';return}
  var iss={},rows=[],notes=[],unclear=Array.isArray(a.unclear)?a.unclear.map(String):[];
  var am1=parseAmt(a.amount_text),am2=parseAmt(b.amount_text),dt1=fixDate(a.date),dt2=fixDate(b.date),rf1=normRef(a.ref),rf2=normRef(b.ref);
  var monthKey=S.y+"-"+pad(S.m);
  /* amount */
  if(am1==null){iss.amount=1;rows.push(row("จำนวนเงิน","อ่านไม่ได้","warn","กรอกจำนวนเงินเองจากสลิป"))}
  else if(am2==null){iss.amount=1;rows.push(row("จำนวนเงิน",baht(am1),"warn","รอบตรวจอ่านไม่ได้ ดูรูปเทียบอีกครั้ง"))}
  else if(am1!==am2){iss.amount=1;rows.push(row("จำนวนเงิน",baht(am1),"warn","สองรอบอ่านไม่ตรงกัน: "+baht(am1)+" และ "+baht(am2)))}
  else if(unclear.indexOf("amount")>=0){iss.amount=1;rows.push(row("จำนวนเงิน",baht(am1),"warn","ตัวเลขบนสลิปไม่ชัด ดูรูปเทียบอีกครั้ง"))}
  else rows.push(row("จำนวนเงิน",baht(am1),"ok","อ่านสองรอบได้ตรงกัน"));
  /* date */
  var dtxt=dt1?fmtDate(dt1)+(a.time?" · "+String(a.time):""):"อ่านไม่ได้";
  if(!dt1){iss.date=1;rows.push(row("วันที่","อ่านไม่ได้","warn","เลือกวันที่เองจากสลิป"))}
  else if(dt2!==dt1){iss.date=1;rows.push(row("วันที่",dtxt,"warn",dt2?"สองรอบอ่านไม่ตรงกัน: "+fmtDate(dt1)+" และ "+fmtDate(dt2):"รอบตรวจอ่านไม่ได้ ดูรูปเทียบอีกครั้ง"))}
  else if(dt1>todayStr){iss.date=1;rows.push(row("วันที่",dtxt,"warn","เป็นวันที่ในอนาคต ตรวจปีบนสลิป"))}
  else if(unclear.indexOf("date")>=0){iss.date=1;rows.push(row("วันที่",dtxt,"warn","ตัวเลขบนสลิปไม่ชัด ดูรูปเทียบอีกครั้ง"))}
  else rows.push(row("วันที่",dtxt,"ok","อ่านสองรอบได้ตรงกัน"));
  if(dt1&&dt1.slice(0,7)!==monthKey){iss.date=1;notes.push('สลิปลงวันที่ '+esc(fmtDate(dt1))+' ซึ่งไม่อยู่ในเดือนที่เปิดอยู่ <button type="button" class="btn" data-goto="'+esc(dt1)+'">ไปเดือนนั้น</button>')}
  /* reference */
  if(rf1){
    if(rf2&&rf1===rf2&&unclear.indexOf("ref")<0)rows.push(row("เลขอ้างอิง",rf1,"ok","อ่านสองรอบได้ตรงกัน"));
    else{iss.ref=1;rows.push(row("เลขอ้างอิง",rf1,"warn",rf2&&rf1!==rf2?"สองรอบอ่านไม่ตรงกัน: "+rf1+" และ "+rf2:(rf2?"ตัวเลขบนสลิปไม่ชัด ดูรูปเทียบอีกครั้ง":"รอบตรวจอ่านไม่ได้ ดูรูปเทียบอีกครั้ง")))}
  }else rows.push(row("เลขอ้างอิง","ไม่พบ","info","ไม่บังคับ แต่ช่วยกันบันทึกสลิปซ้ำ"));
  /* info rows */
  if(a.receiver)rows.push(row("ผู้รับ",String(a.receiver),"info","นำไปใส่ช่องรายละเอียดแล้ว"));
  var fee=parseAmt(a.fee_text);if(fee)rows.push(row("ค่าธรรมเนียม",baht(fee),"info","ยังไม่รวมในจำนวนเงินที่กรอก"));
  var cat=CATS.out.indexOf(a.category)>=0?a.category:null;
  rows.push(row("หมวดหมู่",cat||"เลือกเอง","info",cat?"Claude แนะนำจากชื่อผู้รับ เปลี่ยนได้ในช่องหมวดหมู่":"ยังเดาหมวดไม่ได้ เลือกในช่องหมวดหมู่"));
  /* duplicates */
  var existing=S.doc?S.doc.tx:[];
  if(rf1&&existing.some(function(t){return normRef(t.ref)===rf1})){iss.dup=1;notes.push("เลขอ้างอิงนี้มีอยู่ในสมุดแล้ว อาจเป็นสลิปซ้ำ")}
  else if(!rf1&&dt1&&am1!=null&&existing.some(function(t){return t.date===dt1&&t.amount===am1&&t.type==="out"})){iss.dup=1;notes.push("มีรายจ่ายวันเดียวกัน จำนวนเท่ากันอยู่แล้ว อาจเป็นสลิปซ้ำ")}
  /* fill the form */
  S.type="out";document.querySelector('input[name=type][value=out]').checked=true;fillCats();
  if(dt1&&dt1.slice(0,7)===monthKey)$("f-date").value=dt1;
  if(am1!=null)$("f-amount").value=am1;
  $("f-ref").value=rf1||"";
  $("f-note").value=[a.receiver,a.memo].filter(Boolean).map(String).join(" · ").slice(0,120);
  if(cat)$("f-cat").value=cat;
  S.slip.issues=iss;clearFlags();
  Object.keys(FIELD_INPUT).forEach(function(k){if(iss[k])$(FIELD_INPUT[k]).classList.add("flag")});
  $("slipOk").checked=false;updateConfirm();
  $("slipBody").innerHTML='<ul class="rows">'+rows.join("")+'</ul>'+notes.map(function(n){return '<p class="notew">'+n+'</p>'}).join("")+
    '<p class="hint">อ่านด้วย AI สองรอบแยกกัน เทียบกับรูปอีกครั้งก่อนบันทึก กดรูปเพื่อขยาย</p>';
}
function slipError(e){
  var c=e&&(e.name==="AbortError"?"cancelled":e.code),msg="อ่านสลิปไม่สำเร็จ ลองอีกครั้ง หรือกรอกเอง";
  if(c==="cancelled"){$("slipBody").innerHTML='<p class="empty">ยกเลิกการอ่านแล้ว</p>';return}
  if(c==="not_granted"||c==="sampling_disabled"||c==="not_declared"||c==="capability_disabled"||c==="capability_removed"||c==="images_unavailable"){
    $("slip").hidden=true;toast("ใช้ Claude อ่านสลิปไม่ได้ในบัญชีนี้ กรอกเองได้ตามปกติ");return}
  if(c==="image_rejected")msg="ไฟล์รูปนี้ใช้ไม่ได้ ลองรูป JPG หรือ PNG ที่ไม่ใหญ่เกินไป";
  else if(c==="session_expired")msg="หมดเวลาเข้าสู่ระบบ ออกจากระบบแล้วเข้าใหม่";
  else if(c==="forbidden")msg="อีเมลนี้ไม่ได้รับอนุญาตให้ใช้การอ่านสลิป";
  else if(c==="rate_limited")msg="ใช้งานบ่อยเกินไปหรือถึงขีดจำกัดของบัญชี รอสักครู่แล้วลองใหม่";
  else if(c==="invalid_json")msg="อ่านผลไม่สำเร็จ ลองรูปที่ชัดขึ้น หรือกรอกเอง";
  else if(c==="refused")msg="Claude อ่านรูปนี้ไม่ได้ ลองรูปอื่น หรือกรอกเอง";
  $("slipBody").innerHTML='<p class="empty">'+esc(msg)+'</p>';
}
var SLIP_TYPES=["image/jpeg","image/png","image/webp","image/gif"];
function toJpegB64(file,max){
  return new Promise(function(res,rej){
    var img=new Image(),u=URL.createObjectURL(file);
    img.onload=function(){
      var s=Math.min(1,max/Math.max(img.naturalWidth,img.naturalHeight)),c=document.createElement("canvas");
      c.width=Math.max(1,Math.round(img.naturalWidth*s));c.height=Math.max(1,Math.round(img.naturalHeight*s));
      var x=c.getContext("2d");x.fillStyle="#fff";x.fillRect(0,0,c.width,c.height);x.drawImage(img,0,0,c.width,c.height);
      URL.revokeObjectURL(u);
      res(c.toDataURL("image/jpeg",0.88).split(",")[1]);
    };
    img.onerror=function(){URL.revokeObjectURL(u);rej({code:"image_rejected"})};
    img.src=u;
  });
}
function setSlipFile(file){
  if(!session||!file)return;
  if(SLIP_TYPES.indexOf(file.type)<0){toast("รองรับไฟล์รูป JPG PNG WebP หรือ GIF เท่านั้น");return}
  if(file.size>20*1024*1024){toast("ไฟล์ใหญ่เกินไป ลองลดขนาดรูปก่อน");return}
  if(!ready())return;
  resetSlip();
  slipUrl=URL.createObjectURL(file);
  $("slipImg").src=slipUrl;$("slipRes").hidden=false;
  var ctl=new AbortController();
  $("slipBody").innerHTML='<p class="reading">กำลังอ่านสลิปและตรวจซ้ำอีกรอบ อาจใช้เวลาราว 30 วินาที <button type="button" class="btn" id="slipStop">หยุด</button></p>';
  $("slipStop").onclick=function(){ctl.abort()};
  toJpegB64(file,1600).then(function(b64){
    return sb.auth.getSession().then(function(r){
      var tk=r.data.session&&r.data.session.access_token;
      if(!tk)throw {code:"session_expired"};
      return fetch("/api/read-slip",{method:"POST",signal:ctl.signal,
        headers:{"Content-Type":"application/json","Authorization":"Bearer "+tk},
        body:JSON.stringify({image:b64,mediaType:"image/jpeg"})});
    });
  }).then(function(r){
    return r.json().catch(function(){return {}}).then(function(j){
      if(!r.ok)throw {code:r.status===401?"session_expired":r.status===403?"forbidden":r.status===429?"rate_limited":(r.status===413||r.status===400)?"image_rejected":"upstream_error"};
      return j;
    });
  }).then(function(j){
    if(ctl.signal.aborted)return;applySlip(j.a,j.b);
  }).catch(slipError);
}
function gotoMonth(ds){
  S.y=+ds.slice(0,4);S.m=+ds.slice(5,7);setFormDate();$("f-date").value=ds;subscribe();
  delete S.slip.issues.date;$("f-date").classList.remove("flag");updateConfirm();
}
(function wireSlip(){
  var drop=$("drop");
  drop.onclick=function(){$("slipFile").click()};
  drop.onkeydown=function(e){if(e.key==="Enter"||e.key===" "){e.preventDefault();$("slipFile").click()}};
  $("slipFile").onchange=function(){if(this.files&&this.files[0])setSlipFile(this.files[0])};
  ["dragenter","dragover"].forEach(function(ev){drop.addEventListener(ev,function(e){e.preventDefault();drop.classList.add("over")})});
  ["dragleave","drop"].forEach(function(ev){drop.addEventListener(ev,function(e){e.preventDefault();drop.classList.remove("over")})});
  drop.addEventListener("drop",function(e){var f=e.dataTransfer&&e.dataTransfer.files&&e.dataTransfer.files[0];if(f)setSlipFile(f)});
  $("slipImgBtn").onclick=function(){$("slipRes").classList.toggle("big")};
  $("slipBody").addEventListener("click",function(e){var b=e.target.closest("[data-goto]");if(b){gotoMonth(b.getAttribute("data-goto"));b.outerHTML="ย้ายไปเดือนนั้นแล้ว"}});
  Object.keys(FIELD_INPUT).forEach(function(k){
    $(FIELD_INPUT[k]).addEventListener("input",function(){
      if(S.slip.issues[k]){delete S.slip.issues[k];this.classList.remove("flag");updateConfirm()}
    });
  });
})();

fillCats();setFormDate();render();
var sb=null,session=null,curUid;
function onSession(s){
  var uid=s&&s.user?s.user.id:null;
  session=s||null;
  if(uid===curUid)return;
  curUid=uid;
  if(unsub){unsub();unsub=null}
  if(!uid){store=null;S.doc=null;S.email="";$("app").hidden=true;$("auth").hidden=false;return}
  S.email=s.user.email||"";
  store=sbStore(sb,uid);
  $("auth").hidden=true;$("app").hidden=false;$("authMsg").textContent="";$("a-pass").value="";
  $("slip").hidden=false;
  setFormDate();subscribe();
}
function authErr(m){
  m=String(m||"");
  if(/invalid login/i.test(m))return "อีเมลหรือรหัสผ่านไม่ถูกต้อง";
  if(/already registered/i.test(m))return "อีเมลนี้สมัครไว้แล้ว ลองเข้าสู่ระบบ";
  if(/not confirmed/i.test(m))return "ยังไม่ได้ยืนยันอีเมล ตรวจกล่องจดหมายก่อน";
  if(/signups? (not allowed|are disabled|disabled)/i.test(m))return "ปิดรับสมัครสมาชิกใหม่แล้ว";
  if(/rate limit/i.test(m))return "ลองบ่อยเกินไป รอสักครู่";
  return "เข้าสู่ระบบไม่สำเร็จ: "+m;
}
function doAuth(mode){
  var em=$("a-email").value.trim(),pw=$("a-pass").value,msg=$("authMsg");
  if(!em||pw.length<6){msg.textContent="กรอกอีเมลและรหัสผ่านอย่างน้อย 6 ตัวอักษร";return}
  msg.textContent="กำลังดำเนินการ…";
  var p=mode==="up"?sb.auth.signUp({email:em,password:pw}):sb.auth.signInWithPassword({email:em,password:pw});
  p.then(function(r){
    if(r.error){msg.textContent=authErr(r.error.message);return}
    msg.textContent="";
    if(mode==="up"&&!(r.data&&r.data.session))msg.textContent="สมัครแล้ว ตรวจอีเมลเพื่อยืนยัน แล้วกลับมาเข้าสู่ระบบ";
  }).catch(function(){msg.textContent="เชื่อมต่อไม่ได้ ตรวจอินเทอร์เน็ต"});
}
(function init(){
  var C=window.APP_CONFIG||{};
  $("authForm").addEventListener("submit",function(e){e.preventDefault();if(sb)doAuth("in")});
  $("signup").onclick=function(){if(sb)doAuth("up")};
  $("signout").onclick=function(){if(sb)sb.auth.signOut()};
  if(!window.supabase||!C.SUPABASE_URL||!C.SUPABASE_ANON_KEY||/YOUR_/.test(C.SUPABASE_URL+C.SUPABASE_ANON_KEY)){
    $("auth").hidden=false;$("authMsg").textContent="ยังไม่ได้ตั้งค่า config.js (ใส่ SUPABASE_URL และ SUPABASE_ANON_KEY)";return;
  }
  sb=window.supabase.createClient(C.SUPABASE_URL,C.SUPABASE_ANON_KEY);
  sb.auth.onAuthStateChange(function(ev,s){setTimeout(function(){onSession(s)},0)});
  sb.auth.getSession().then(function(r){onSession(r.data.session)});
})();
})();
