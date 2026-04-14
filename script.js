// ═══════════════════════════════════════════════════════
//  STATE
// ═══════════════════════════════════════════════════════
let poolSize=16, taskRate=2, taskDur=1500, blockChance=10, quantum=4;
let threads=[], taskQueue=[], completedCount=0, totalLatency=0;
let tickInterval, taskInterval, uptimeInterval, startTime=Date.now();
let selectedAlgo='rr';
let mutexLocked=false, mutexOwner=null, mutexWaiters=[];
let semCount=3, semMax=3, semBlockedList=[];
let spinLocked=false, spinCount=0, spinContend=0;
let cvWaiting=0, cvSignals=0;
let ragEdges={}, ragSelected=null;
let taskIdCounter=0, taskNames=['CPU-bound','I/O wait','sort()','malloc','render','netCall','hash()','compress','parse()','query','encrypt','decomp','fetch()','write()'];

const STATES=['idle','running','blocked','sleeping','waiting','terminated'];
const stateColors={'running':'#3dd68c','blocked':'#f0a83d','sleeping':'#5b8af0','waiting':'#9b6af0','idle':'#454c68','terminated':'#e85b5b'};

// ═══════════════════════════════════════════════════════
//  INIT
// ═══════════════════════════════════════════════════════
function init(){
  buildPool(poolSize);
  buildSemaphore();
  buildRAG();
  renderMemBar();
  renderAlgoComparison();
  injectCode();
  startTime=Date.now();
  tickInterval=setInterval(tick,200);
  taskInterval=setInterval(autoAddTask,1000/Math.max(taskRate,0.01));
  uptimeInterval=setInterval(updateUptime,1000);
  log('sys','STML Engine initialized — '+poolSize+' worker threads spawned');
  log('info','Scheduler: Round Robin (quantum='+quantum+'ms)');
  log('ok','Lock-free MPMC task queue ready');
}

function buildPool(n){
  poolSize=n;
  document.getElementById('vl-pool').textContent=n;
  document.getElementById('pool-count-badge').textContent=n+' workers';
  document.getElementById('hdr-status').textContent='Engine: Running';
  // preserve existing thread states up to n
  while(threads.length<n) threads.push({id:threads.length,state:'idle',task:null,progress:0,elapsed:0,blockTimer:0,cpu:0});
  threads=threads.slice(0,n);
  renderThreadGrid();
}

function resizePool(n){
  const old=poolSize;
  buildPool(n);
  log(n>old?'ok':'warn','Pool resized: '+old+' → '+n+' threads');
}

// ═══════════════════════════════════════════════════════
//  THREAD GRID
// ═══════════════════════════════════════════════════════
function renderThreadGrid(){
  const g=document.getElementById('thread-grid');
  g.innerHTML='';
  threads.forEach(t=>{
    const d=document.createElement('div');
    d.className='thread-cell '+t.state;
    d.id='tc-'+t.id;
    d.innerHTML=`<div class="tooltip">T${t.id} | ${t.state.toUpperCase()}${t.task?'<br>Task: '+t.task:''}</div><div class="t-id">T${t.id}</div><div class="t-state">${t.state.slice(0,4)}</div>`;
    g.appendChild(d);
  });
}

function updateThreadCell(t){
  const el=document.getElementById('tc-'+t.id);
  if(!el)return;
  el.className='thread-cell '+t.state;
  el.innerHTML=`<div class="tooltip">T${t.id} | ${t.state.toUpperCase()}${t.task?'<br>'+t.task:''}</div><div class="t-id">T${t.id}</div><div class="t-state">${t.state.slice(0,4)}</div>`;
}

// ═══════════════════════════════════════════════════════
//  TICK — main simulation loop
// ═══════════════════════════════════════════════════════
function tick(){
  threads.forEach(t=>{
    if(t.state==='running'){
      t.elapsed+=200;
      t.cpu+=200;
      if(t.elapsed>=taskDur*(0.8+Math.random()*0.4)){
        completeTask(t);
      } else if(Math.random()*100<blockChance/5){
        t.state='blocked';
        t.blockTimer=800+Math.random()*1200;
        log('warn','T'+t.id+' BLOCKED — waiting for resource');
        updateThreadCell(t);
      }
    } else if(t.state==='blocked'){
      t.blockTimer-=200;
      if(t.blockTimer<=0){t.state='running';log('info','T'+t.id+' UNBLOCKED — resumed');updateThreadCell(t);}
    } else if(t.state==='sleeping'){
      t.blockTimer-=200;
      if(t.blockTimer<=0){t.state='idle';t.task=null;updateThreadCell(t);}
    } else if(t.state==='idle' && taskQueue.length>0){
      assignTask(t);
    }
  });
  updateMetrics();
  renderMemBar();
}

function assignTask(t){
  const task=taskQueue.shift();
  t.state='running';t.task=task.name;t.elapsed=0;task.startTime=Date.now();
  updateThreadCell(t);
  renderQueue();
  log('info','T'+t.id+' ← ['+task.name+'] (prio:'+task.prio+')');
}

function completeTask(t){
  const dur=t.elapsed;
  completedCount++;totalLatency+=dur;
  log('ok','T'+t.id+' ✓ ['+t.task+'] in '+Math.round(dur)+'ms');
  t.state=Math.random()<0.1?'sleeping':'idle';
  if(t.state==='sleeping')t.blockTimer=500+Math.random()*1000;
  t.task=null;t.elapsed=0;
  updateThreadCell(t);
}

// ═══════════════════════════════════════════════════════
//  TASK QUEUE
// ═══════════════════════════════════════════════════════
let autoTaskTimer=0;
function autoAddTask(){
  if(taskRate>0) addTask(['hi','med','lo'][Math.floor(Math.random()*3)],true);
}

function addTask(prio,silent=false){
  const name=taskNames[taskIdCounter%taskNames.length]+'#'+taskIdCounter;
  taskIdCounter++;
  taskQueue.push({name,prio,ts:Date.now()});
  if(!silent) log('sys','Enqueued ['+name+'] prio='+prio);
  renderQueue();
  updateMetrics();
}

function clearTasks(){taskQueue=[];renderQueue();updateMetrics();log('warn','Task queue cleared');}

function renderQueue(){
  const q=document.getElementById('task-queue');
  document.getElementById('queue-count').textContent='('+taskQueue.length+')';
  if(!taskQueue.length){q.innerHTML='<span style="font-size:.72rem;color:var(--dim);font-family:var(--mono)">— empty —</span>';return;}
  q.innerHTML=taskQueue.slice(0,20).map(t=>`<div class="task-chip prio-${t.prio}" onclick="removeTask('${t.name}')"><div class="chip-prio"></div>${t.name}</div>`).join('');
}

function removeTask(name){
  taskQueue=taskQueue.filter(t=>t.name!==name);
  renderQueue();
  updateMetrics();
}

// ═══════════════════════════════════════════════════════
//  METRICS
// ═══════════════════════════════════════════════════════
let tpsCount=0,lastTpsTime=Date.now();
function updateMetrics(){
  const running=threads.filter(t=>t.state==='running').length;
  const qlen=taskQueue.length;
  const tps=completedCount>0?Math.min(completedCount/((Date.now()-startTime)/1000),20):0;
  const lat=completedCount>0?Math.round(totalLatency/completedCount):0;

  document.getElementById('m-active').textContent=running;
  document.getElementById('m-pool-size').textContent=poolSize;
  document.getElementById('m-queue').textContent=qlen;
  document.getElementById('m-through').textContent=tps.toFixed(1);
  document.getElementById('m-lat').textContent=lat;

  setBar('mf-active',running/poolSize*100);
  setBar('mf-queue',Math.min(qlen/20*100,100));
  setBar('mf-through',Math.min(tps/20*100,100));
  setBar('mf-lat',Math.min(lat/5000*100,100));
}
function setBar(id,pct){const el=document.getElementById(id);if(el)el.style.width=pct.toFixed(1)+'%';}
function updateUptime(){
  const s=Math.floor((Date.now()-startTime)/1000);
  const m=Math.floor(s/60).toString().padStart(2,'0');
  const ss=(s%60).toString().padStart(2,'0');
  document.getElementById('hdr-uptime').textContent=m+':'+ss;
}

// ═══════════════════════════════════════════════════════
//  MEMORY MAP
// ═══════════════════════════════════════════════════════
function renderMemBar(){
  const segs=[
    {label:'Stack×'+poolSize,pct:poolSize*2,color:'#5b8af0'},
    {label:'TCB',pct:8,color:'#9b6af0'},
    {label:'Task Q',pct:Math.min(taskQueue.length*1.5+4,20),color:'#f0a83d'},
    {label:'Heap',pct:20,color:'#3dd68c'},
    {label:'Free',pct:0,color:'#1c1f2b'},
  ];
  const total=segs.slice(0,4).reduce((a,s)=>a+s.pct,0);
  segs[4].pct=Math.max(100-total,5);
  const bar=document.getElementById('mem-bar');
  const leg=document.getElementById('mem-legend');
  bar.innerHTML=segs.map(s=>`<div class="mem-seg" style="width:${s.pct}%;background:${s.color}30;border:1px solid ${s.color}40;color:${s.color};font-size:.56rem">${s.pct>8?s.label:''}</div>`).join('');
  leg.innerHTML=segs.map(s=>`<div class="mem-leg-item"><div class="mem-leg-dot" style="background:${s.color}"></div>${s.label} (${Math.round(s.pct)}%)</div>`).join('');
}

// ═══════════════════════════════════════════════════════
//  LOGGER
// ═══════════════════════════════════════════════════════
let logLines=[];
function log(level,msg){
  const now=new Date();
  const t=now.getHours().toString().padStart(2,'0')+':'+now.getMinutes().toString().padStart(2,'0')+':'+now.getSeconds().toString().padStart(2,'0');
  logLines.push({t,level,msg});
  if(logLines.length>200)logLines.shift();
  const c=document.getElementById('log-console');
  const line=document.createElement('div');
  line.className='log-line';
  line.innerHTML=`<span class="log-time">[${t}]</span><span class="log-lvl ${level}">${level.toUpperCase().padEnd(5)}</span><span class="log-msg">${msg}</span>`;
  c.appendChild(line);
  c.scrollTop=c.scrollHeight;
  while(c.children.length>200)c.removeChild(c.firstChild);
}
function clearLog(){document.getElementById('log-console').innerHTML='';logLines=[];}

// ═══════════════════════════════════════════════════════
//  TAB SWITCHING
// ═══════════════════════════════════════════════════════
function switchTab(tab){
  document.querySelectorAll('.content').forEach(c=>c.classList.remove('active'));
  document.querySelectorAll('.tab-btn').forEach(b=>b.classList.remove('active'));
  document.getElementById('tab-'+tab).classList.add('active');
  event.target.classList.add('active');
}

// ═══════════════════════════════════════════════════════
//  SCHEDULER
// ═══════════════════════════════════════════════════════
function selectAlgo(algo,el){
  selectedAlgo=algo;
  document.querySelectorAll('.sched-algo').forEach(a=>a.classList.remove('selected'));
  el.classList.add('selected');
  const names={'rr':'Round Robin','fcfs':'FCFS','sjf':'Shortest Job First','pri':'Priority Queue','mlq':'Multi-Level Queue','ws':'Work Stealing'};
  document.getElementById('algo-badge').textContent=names[algo];
  log('sys','Scheduler changed to: '+names[algo]);
}

const algoData=[
  {name:'RR',wait:'12ms',tp:'High',fair:'★★★★★'},
  {name:'FCFS',wait:'28ms',tp:'Med',fair:'★★★★☆'},
  {name:'SJF',wait:'6ms',tp:'High',fair:'★★☆☆☆'},
  {name:'PRI',wait:'9ms',tp:'High',fair:'★★★☆☆'},
  {name:'MLQ',wait:'11ms',tp:'High',fair:'★★★★☆'},
  {name:'WS',wait:'4ms',tp:'V.High',fair:'★★★★☆'},
];
function renderAlgoComparison(){
  document.getElementById('algo-comparison').innerHTML=algoData.map(a=>`
    <div style="display:grid;grid-template-columns:80px 1fr 1fr 1fr;gap:.5rem;padding:3px 0;border-bottom:1px solid var(--border)">
      <span style="color:var(--text)">${a.name}</span>
      <span style="color:var(--green)">${a.wait}</span>
      <span style="color:var(--accent)">${a.tp}</span>
      <span style="color:var(--amber)">${a.fair}</span>
    </div>`).join('');
}

function runGantt(){
  const n=6;
  const tasks=['T-Alpha','T-Beta','T-Gamma','T-Delta','T-Eps','T-Zeta'];
  const colors=['#5b8af0','#9b6af0','#3dd68c','#f0a83d','#e85b5b','#3dc6d6'];
  const total=40;
  // Generate schedule based on selected algo
  let schedule=[];
  if(selectedAlgo==='rr'){
    const q=quantum;let t=0;
    while(t<total){
      tasks.forEach((tk,i)=>{if(t<total){schedule.push({thread:i,start:t,dur:Math.min(q,total-t),color:colors[i],label:tk});t+=q;}});
    }
  } else if(selectedAlgo==='fcfs'){
    let t=0;
    tasks.forEach((tk,i)=>{const d=4+Math.random()*8|0;schedule.push({thread:i,start:t,dur:d,color:colors[i],label:tk});t+=d;});
  } else {
    // Generic for others
    let t=0;
    for(let i=0;i<20;i++){
      const th=Math.floor(Math.random()*n);
      const d=1+Math.floor(Math.random()*4);
      schedule.push({thread:th,start:t,dur:Math.min(d,total-t),color:colors[th],label:tasks[th]});
      t+=d;if(t>=total)break;
    }
  }
  const area=document.getElementById('gantt-area');
  area.innerHTML='';
  for(let i=0;i<n;i++){
    const row=document.createElement('div');row.className='gantt-row';
    const label=document.createElement('div');label.className='gantt-label';label.textContent=tasks[i].split('-')[1];
    const track=document.createElement('div');track.className='gantt-track';
    schedule.filter(s=>s.thread===i).forEach(s=>{
      const block=document.createElement('div');block.className='gantt-block';
      block.style.left=(s.start/total*100)+'%';
      block.style.width=(s.dur/total*100)+'%';
      block.style.background=colors[i]+'25';
      block.style.borderLeft='2px solid '+colors[i];
      block.style.color=colors[i];
      block.textContent=s.dur+'ms';
      track.appendChild(block);
    });
    row.appendChild(label);row.appendChild(track);area.appendChild(row);
  }
  // Time axis
  const axis=document.createElement('div');axis.className='gantt-row';
  axis.innerHTML='<div class="gantt-label"></div><div style="flex:1;display:flex;justify-content:space-between;font-size:.6rem;font-family:var(--mono);color:var(--dim);padding:4px 0">'+
    Array.from({length:9},(_,i)=>'<span>'+i*5+'ms</span>').join('')+'</div>';
  area.appendChild(axis);
  log('sys','Gantt simulation: '+selectedAlgo+' with '+n+' threads');
}

function resetGantt(){document.getElementById('gantt-area').innerHTML='<div style="color:var(--muted);font-size:.78rem;padding:.5rem;font-family:var(--mono)">Click "Simulate" to run scheduler visualization →</div>';}

// ═══════════════════════════════════════════════════════
//  SYNC PRIMITIVES
// ═══════════════════════════════════════════════════════
function mutexLock(){
  if(mutexLocked){
    const waiter='T'+Math.floor(Math.random()*poolSize);
    mutexWaiters.push(waiter);
    log('warn',waiter+' BLOCKED on mutex (owner: '+mutexOwner+')');
  } else {
    mutexLocked=true;
    mutexOwner='T'+Math.floor(Math.random()*poolSize);
    log('ok',mutexOwner+' acquired mutex lock');
  }
  updateMutexUI();
}
function mutexUnlock(){
  if(!mutexLocked){log('error','Mutex is already unlocked');return;}
  log('ok',mutexOwner+' released mutex lock');
  mutexLocked=false;
  if(mutexWaiters.length>0){
    mutexOwner=mutexWaiters.shift();mutexLocked=true;
    log('ok',mutexOwner+' acquired mutex (from wait queue)');
  } else mutexOwner=null;
  updateMutexUI();
}
function updateMutexUI(){
  const icon=document.getElementById('mutex-icon');
  const badge=document.getElementById('mutex-state-badge');
  const owner=document.getElementById('mutex-owner');
  const queue=document.getElementById('mutex-queue');
  if(mutexLocked){icon.className='lock-icon locked';icon.textContent='🔒';badge.textContent='LOCKED';badge.className='badge badge-red';}
  else{icon.className='lock-icon unlocked';icon.textContent='🔓';badge.textContent='UNLOCKED';badge.className='badge badge-green';}
  owner.textContent='Owner: '+(mutexOwner||'None');
  queue.innerHTML=mutexWaiters.length?mutexWaiters.map(w=>`<div class="task-chip">${w}</div>`).join(''):'<span style="font-size:.72rem;color:var(--dim);font-family:var(--mono)">—</span>';
}

function buildSemaphore(){
  const s=document.getElementById('sem-slots');
  s.innerHTML=Array.from({length:semMax},(_,i)=>`<div class="sem-slot ${i<semCount?'free':'taken'}" id="sem-slot-${i}">${i<semCount?'○':'●'}</div>`).join('');
}
function semWait(){
  if(semCount>0){
    semCount--;
    const th='T'+Math.floor(Math.random()*poolSize);
    log('ok',th+' acquired semaphore ('+semCount+' remaining)');
  } else {
    const th='T'+Math.floor(Math.random()*poolSize);
    semBlockedList.push(th);
    log('warn',th+' BLOCKED — semaphore count=0');
  }
  updateSemUI();
}
function semSignal(){
  if(semBlockedList.length){
    const th=semBlockedList.shift();
    log('ok','sem signal — '+th+' unblocked');
  } else if(semCount<semMax){
    semCount++;
    log('info','Semaphore released (count='+semCount+')');
  } else log('warn','Semaphore already at max');
  updateSemUI();
}
function updateSemUI(){
  document.getElementById('sem-count').textContent=semCount;
  document.getElementById('sem-blocked').textContent=semBlockedList.length;
  document.getElementById('sem-badge').textContent=semCount+'/'+semMax+' available';
  document.getElementById('sem-queue').innerHTML=semBlockedList.length?semBlockedList.map(t=>`<div class="task-chip">${t}</div>`).join(''):'<span style="font-size:.72rem;color:var(--dim);font-family:var(--mono)">—</span>';
  for(let i=0;i<semMax;i++){
    const el=document.getElementById('sem-slot-'+i);
    if(el){el.className='sem-slot '+(i<semCount?'free':'taken');el.textContent=i<semCount?'○':'●';}
  }
}

let spinInterval=null;
function spinTry(){
  if(spinLocked){
    spinCount+=Math.floor(10+Math.random()*50);
    spinContend=Math.min(spinContend+1,10);
    document.getElementById('spin-count').textContent=spinCount;
    document.getElementById('spin-contend').textContent=spinContend>7?'Critical':spinContend>4?'High':spinContend>2?'Medium':'Low';
    document.getElementById('spin-contend').style.color=spinContend>7?'var(--red)':spinContend>4?'var(--amber)':'var(--green)';
    log('warn','Spinlock busy-wait: '+spinCount+' cycles');
    document.getElementById('spin-badge').textContent='SPINNING';
    document.getElementById('spin-badge').className='badge badge-amber';
  } else {
    spinLocked=true;
    log('ok','Spinlock acquired');
    document.getElementById('spin-badge').textContent='LOCKED';
    document.getElementById('spin-badge').className='badge badge-red';
  }
}
function spinRelease(){
  if(!spinLocked){log('error','Spinlock not held');return;}
  spinLocked=false;spinContend=Math.max(spinContend-2,0);
  log('ok','Spinlock released (contention: '+spinCount+' total cycles)');
  document.getElementById('spin-badge').textContent='Available';
  document.getElementById('spin-badge').className='badge badge-purple';
}

function cvSignal(){cvWaiting=Math.max(cvWaiting-1,0);cvSignals++;updateCVUI();log('ok','cv.signal() — 1 thread woken');}
function cvBroadcast(){const n=cvWaiting;cvWaiting=0;cvSignals+=n;updateCVUI();log('ok','cv.broadcast() — '+n+' threads woken');}
function updateCVUI(){
  if(!cvWaiting){const r=Math.floor(Math.random()*3);cvWaiting=r;}
  document.getElementById('cv-waiting').textContent=cvWaiting;
  document.getElementById('cv-signals').textContent=cvSignals;
}

// ═══════════════════════════════════════════════════════
//  DEADLOCK DETECTOR
// ═══════════════════════════════════════════════════════
const ragThreads=['T0','T1','T2','T3'];
const ragResources=['R0','R1','R2'];
let ragAlloc={};

function buildRAG(){
  document.getElementById('rag-threads').innerHTML=ragThreads.map(t=>`<button class="ctrl-btn" onclick="ragSelect('${t}',this)" id="rag-btn-${t}">${t}</button>`).join('');
  document.getElementById('rag-resources').innerHTML=ragResources.map(r=>`<button class="ctrl-btn" onclick="ragSelectRes('${r}',this)" id="rag-res-${r}">${r}</button>`).join('');
}

let ragSelT=null,ragSelR=null;
function ragSelect(t,el){ragSelT=t;ragSelR=null;document.querySelectorAll('#rag-threads .ctrl-btn').forEach(b=>b.style.borderColor='');el.style.borderColor='var(--accent)';document.getElementById('rag-status').textContent='Selected '+t+' — now select a resource';}
function ragSelectRes(r,el){
  if(!ragSelT){document.getElementById('rag-status').textContent='Select a thread first';return;}
  if(!ragAlloc[ragSelT])ragAlloc[ragSelT]=[];
  if(!ragAlloc[ragSelT].includes(r)){ragAlloc[ragSelT].push(r);log('info',ragSelT+' → holds '+r);}
  document.getElementById('rag-status').textContent=ragSelT+' holds: '+ragAlloc[ragSelT].join(', ');
  el.style.background='var(--accent)15';el.style.borderColor='var(--accent)';
}
function ragReset(){ragAlloc={};ragSelT=null;ragSelR=null;document.querySelectorAll('#rag-threads .ctrl-btn,#rag-resources .ctrl-btn').forEach(b=>{b.style.background='';b.style.borderColor='';});document.getElementById('rag-status').textContent='Reset — select a thread, then a resource';document.getElementById('dl-badge').textContent='No Deadlock';document.getElementById('dl-badge').className='badge badge-green';log('info','RAG reset');}
function detectDeadlock(){
  // Simple cycle detection: if any two threads hold each other's needed resources
  const threads=Object.keys(ragAlloc);
  let deadlock=false;
  for(let i=0;i<threads.length;i++)for(let j=i+1;j<threads.length;j++){
    const a=ragAlloc[threads[i]]||[];const b=ragAlloc[threads[j]]||[];
    if(a.some(r=>b.includes(r))){deadlock=true;break;}
  }
  if(deadlock){document.getElementById('dl-badge').textContent='⚠ DEADLOCK';document.getElementById('dl-badge').className='badge badge-red';log('error','DEADLOCK DETECTED in resource allocation graph!');}
  else{document.getElementById('dl-badge').textContent='No Deadlock';document.getElementById('dl-badge').className='badge badge-green';log('ok','No deadlock — graph is acyclic');}
}
function injectDeadlock(){ragAlloc={'T0':['R0','R1'],'T1':['R1','R2'],'T2':['R2','R0']};document.getElementById('rag-status').textContent='Circular wait injected: T0→R1←T1→R2←T2→R0←T0';log('warn','Injected circular wait: T0→R1→T1→R2→T2→R0→T0');detectDeadlock();}

// ═══════════════════════════════════════════════════════
//  CODE SNIPPETS
// ═══════════════════════════════════════════════════════
function hl(code){
  return code
    .replace(/\/\/.*/g,m=>`<span class="cm">${m}</span>`)
    .replace(/\b(auto|const|void|int|size_t|bool|return|if|while|for|struct|class|public|private|using|namespace|template|typename|explicit|noexcept|override|virtual|static|inline)\b/g,'<span class="kw">$1</span>')
    .replace(/\b([A-Z][a-zA-Z]+(?:Pool|Queue|Task|Lock|Guard|Config|Scheduler|Handle|Future|Mutex|Semaphore|Spinlock|Barrier))\b/g,'<span class="ty">$1</span>')
    .replace(/"([^"]*)"/g,'<span class="str">"$1"</span>')
    .replace(/\b(\d+(?:u|ms|s)?)\b/g,'<span class="num">$1</span>')
    .replace(/\b([a-z_]+)\(/g,(m,fn)=>`<span class="fn">${fn}</span>(`)
    .replace(/([=\+\-\*\/&\|&lt;&gt;]+)/g,'<span class="op">$1</span>');
}

const codes={
  init:`// STML — ThreadPool Initialization
#include "stml/thread_pool.hpp"

int main() {
    // Create pool with 16 worker threads
    ThreadPoolConfig config;
    config.num_workers    = std::thread::hardware_concurrency();
    config.queue_capacity = 4096;
    config.scheduler      = SchedulerType::WORK_STEALING;
    config.stack_size     = 8 * 1024 * 1024; // 8MB per thread
    config.numa_aware     = true;

    ThreadPool pool(config);
    pool.start();

    // Submit tasks
    auto handle = pool.submit([]{
        return compute_fib(42);
    }, Priority::HIGH);

    // Wait for result
    auto result = handle.get(); // blocks until done
    pool.shutdown(ShutdownMode::GRACEFUL);
    return 0;
}`,
  tasks:`// STML — Task Submission & Futures
#include "stml/task.hpp"

// Submit a simple task — returns Future<T>
auto fut = pool.submit([]{ return 42; });
int val  = fut.get(); // blocking wait

// Batch submit — vector of futures
auto futs = pool.submit_batch({
    []{ return process_chunk(0, 1024); },
    []{ return process_chunk(1024, 2048); },
    []{ return process_chunk(2048, 3072); },
});
pool.wait_all(futs); // wait for all

// Task with timeout
auto timed = pool.submit_with_timeout(
    []{ return slow_operation(); },
    std::chrono::milliseconds(500)
);
if (timed.wait_for(500ms) == FutureStatus::TIMEOUT) {
    timed.cancel();
}

// Chained tasks (continuations)
pool.submit([]{ return fetch_data(); })
    .then([](auto data){ return parse(data); })
    .then([](auto parsed){ return render(parsed); });`,
  sync2:`// STML — Synchronization Primitives
#include "stml/sync.hpp"

// Mutex with RAII guard
STMLMutex mtx;
{
    MutexGuard lock(mtx); // auto unlock on scope exit
    shared_data.push_back(42);
} // lock released here

// Read-Write Lock
RWLock rw_lock;
{
    ReadGuard rg(rw_lock);  // many readers OK
    auto val = cache.get(key);
}
{
    WriteGuard wg(rw_lock); // exclusive write
    cache.put(key, value);
}

// Semaphore — limit concurrent access
Semaphore pool_sem(4); // max 4 concurrent
pool_sem.wait();        // acquire
use_database_connection();
pool_sem.signal();      // release

// Condition Variable
CondVar cv;
STMLMutex cv_mtx;
// Producer
cv_mtx.lock();
queue.push(item);
cv.notify_one(); // wake one waiter
cv_mtx.unlock();

// Barrier — synchronize N threads
Barrier barrier(16);
barrier.wait(); // all threads rendezvous here`,
  sched2:`// STML — Custom Scheduler Configuration
#include "stml/scheduler.hpp"

// Round Robin (default)
pool.set_scheduler(SchedulerType::ROUND_ROBIN);
pool.set_time_quantum(std::chrono::milliseconds(4));

// Priority Queue with aging
auto sched = std::make_unique<PriorityScheduler>();
sched->set_aging_factor(2);       // boost priority over time
sched->set_preemptive(true);      // allow preemption
pool.set_scheduler(std::move(sched));

// Work Stealing (recommended for CPU-bound)
auto ws = std::make_unique<WorkStealingScheduler>();
ws->set_steal_attempts(3);        // max steals per idle check
ws->set_local_queue_size(256);    // per-thread deque capacity
pool.set_scheduler(std::move(ws));

// Multi-Level Queue
MLQScheduler mlq;
mlq.add_level(Priority::REALTIME, SchedulerType::FCFS);
mlq.add_level(Priority::HIGH,     SchedulerType::ROUND_ROBIN, 2ms);
mlq.add_level(Priority::NORMAL,   SchedulerType::ROUND_ROBIN, 4ms);
mlq.add_level(Priority::IDLE,     SchedulerType::FCFS);
pool.set_scheduler(std::move(mlq));

// NUMA pinning
for (int i = 0; i < pool.size(); i++) {
    pool.set_affinity(i, i % numa_node_count());
}`,
  cpp:`// STML — Lock-Free MPMC Queue (core data structure)
#include <atomic>
#include <array>

template<typename T, size_t Capacity>
class MPMCQueue {
    struct alignas(64) Slot {   // 64-byte cache line
        std::atomic<size_t> seq{0};
        T                   data;
    };
    std::array<Slot, Capacity> slots_;
    alignas(64) std::atomic<size_t> head_{0};
    alignas(64) std::atomic<size_t> tail_{0};

public:
    bool push(T const& val) {
        size_t pos = tail_.load(std::memory_order_relaxed);
        for (;;) {
            auto& slot = slots_[pos % Capacity];
            size_t seq  = slot.seq.load(std::memory_order_acquire);
            intptr_t diff = (intptr_t)seq - (intptr_t)pos;
            if (diff == 0) {
                if (tail_.compare_exchange_weak(
                    pos, pos+1, std::memory_order_relaxed)) {
                    slot.data = val;
                    slot.seq.store(pos+1, std::memory_order_release);
                    return true;
                }
            } else if (diff < 0) return false; // queue full
            else pos = tail_.load(std::memory_order_relaxed);
        }
    }

    bool pop(T& val) {
        size_t pos = head_.load(std::memory_order_relaxed);
        for (;;) {
            auto& slot = slots_[pos % Capacity];
            size_t seq  = slot.seq.load(std::memory_order_acquire);
            intptr_t diff = (intptr_t)seq - (intptr_t)(pos+1);
            if (diff == 0) {
                if (head_.compare_exchange_weak(
                    pos, pos+1, std::memory_order_relaxed)) {
                    val = std::move(slot.data);
                    slot.seq.store(pos+Capacity, std::memory_order_release);
                    return true;
                }
            } else if (diff < 0) return false; // empty
            else pos = head_.load(std::memory_order_relaxed);
        }
    }
};`
};

function injectCode(){
  ['init','tasks','sync2','sched2','cpp'].forEach(k=>{
    const el=document.getElementById('code-'+k+'-text');
    if(el) el.innerHTML=hl(codes[k in codes?k:k.replace('2','')]);
  });
}

function switchCode(tab,el){
  document.querySelectorAll('.code-content').forEach(c=>c.classList.remove('active'));
  document.querySelectorAll('.code-tab').forEach(b=>b.classList.remove('active'));
  document.getElementById('code-'+tab).classList.add('active');
  el.classList.add('active');
}

function copyCode(btn){
  const block=btn.nextElementSibling;
  const text=block.textContent;
  navigator.clipboard.writeText(text).then(()=>{
    btn.textContent='copied!';btn.classList.add('copied');
    setTimeout(()=>{btn.textContent='copy';btn.classList.remove('copied');},1500);
  });
}

// ═══════════════════════════════════════════════════════
//  AUTOSTART
// ═══════════════════════════════════════════════════════
window.addEventListener('load',()=>{
  init();
  // Pre-add some tasks
  for(let i=0;i<6;i++) addTask(['hi','med','lo'][i%3],true);
  setInterval(()=>{
    if(taskRate>0&&Math.random()<taskRate/10) addTask(['hi','med','lo'][Math.floor(Math.random()*3)],true);
  },1000);
});
