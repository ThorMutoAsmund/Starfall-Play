const lobby=$('lobby')
let session=null, racing=false, seed=0, previous
function randomPiece(){
 if(!racing)return Math.random()
 seed=(Math.imul(seed,1664525)+1013904223)>>>0
 return seed/4294967296
}
function statusText(msg){$('notice').textContent=msg}
function stop(){
 const old=session
 session=null
 clearInterval(old?.timer)
 old?.peer.destroy()
 $('options').hidden=false
 $('back').textContent='Back to solo'
}
function finish(msg){
 racing=false
 state='over'
 syncMusic()
 draw()
 $('message').textContent=msg
 $('again').textContent='Return to lobby'
 $('again').onclick=()=>openLobby(true)
 $('online').textContent='Online lobby'
 $('online').onclick=()=>openLobby(true)
 $('restart').disabled=true
 // Give the final packet time to leave before closing the channel.
 const old=session
 session=null
 clearInterval(old.timer)
 setTimeout(()=>old.peer.destroy(),1200)
}
function openLobby(fresh=false){
 if(fresh){reset();soloButtons()}
 previous=state
 state='paused';syncMusic();draw()
 statusText('')
 lobby.showModal()
}
function soloButtons(){
 $('restart').disabled=false
 $('again').onclick=()=>state==='over'?reset():act('KeyP')
 $('online').onclick=()=>openLobby()
}
soloButtons()
$('back').onclick=()=>{if(session){stop();statusText('')}else lobby.close()}
lobby.onclose=()=>{
 if(racing)return
 stop();state=previous;last=performance.now();draw();syncMusic()
}
function report(){
 const s=session
 if(!racing||!s)return
 const update={type:'progress',rows:lines,grid:board.flat().join(''),out:state==='over'}
 s.conn.send(update)
 if(!s.host&&lines>=10)state='waiting'
 if(s.host)queueMicrotask(()=>judge(update,true))
}
function judge(data,local){
 if(!racing||(!data.out&&data.rows<10))return
 const won=local!==data.out
 session.conn.send({type:'result',won:!won})
 finish(won?'You win!':'Opponent wins')
}
function rival(data){
 if(!Number.isInteger(data.rows)||data.rows<0||data.rows>13||
 typeof data.out!=='boolean'||typeof data.grid!=='string'||!/^[0-7]{144}$/.test(data.grid))return
 $('rivalRows').textContent=data.rows
 const g=$('rival').getContext('2d')
 g.clearRect(0,0,540,960)
 for(let i=0;i<144;i++)if(+data.grid[i])tile(g,i%9,Math.floor(i/9),+data.grid[i])
 if(session.host)judge(data,false)
}
function countdown(value){
 seed=value
 racing=true
 lobby.close()
 reset()
 state='countdown';syncMusic();draw()
 $('rivalRows').textContent='0'
 $('rival').getContext('2d').clearRect(0,0,540,960)
 $('online').textContent='Forfeit'
 $('online').onclick=()=>{
  session.conn.send({type:'quit'})
  finish('You forfeited')
 }
 const s=session
 let n=3
 function step(){
  if(session!==s)return
  if(n){$('message').textContent='Ready · '+n--;setTimeout(step,1000)}
  else{state='play';last=performance.now();draw();syncMusic()}
 }
 step()
}
function connect(room,host,quick=false){
 if(!window.Peer)return statusText('Connection library unavailable. Reload the page.')
 $('options').hidden=true
 $('back').textContent='Cancel'
 statusText('Connecting…')
 const peer=new Peer(host?room:undefined,{debug:0})
 const s=session={peer,host,deadline:Date.now()+20000}
 function fail(msg){
  if(session!==s)return
  if(racing)return finish('Connection lost')
  stop();statusText(msg)
 }
 function attach(c){
  if(session!==s||s.conn){c.close();return}
  s.conn=c
  s.deadline=Date.now()+20000
  statusText('Connecting to player…')
  c.on('close',()=>fail('Player disconnected. Try again.'))
  c.on('error',()=>fail('Connection failed. Try again.'))
  c.on('open',()=>{
   if(session!==s)return c.close()
   if(!host)c.send({type:'ready'})
  })
  c.on('data',d=>{
   if(session!==s||!d)return
   if(!racing){
    if(host&&d.type==='ready'){
     const value=crypto.getRandomValues(new Uint32Array(1))[0]
     c.send({type:'start',value})
     queueMicrotask(()=>peer.disconnect())
     countdown(value)
    }else if(!host&&d.type==='start'&&Number.isInteger(d.value))countdown(d.value)
    else return
   }else if(d.type==='progress')rival(d)
   else if(!host&&d.type==='result')finish(d.won?'You win!':'Opponent wins')
   else if(d.type==='quit')finish('You win!')
   if(session===s)s.deadline=Date.now()+16000
  })
 }
 peer.on('connection',c=>host?attach(c):c.close())
 peer.on('open',()=>{
  if(session!==s)return
  if(host){
   s.deadline=Infinity
   statusText(quick?'Waiting for another player…':'Room code · '+room.slice(-6)+'\nWaiting for your friend…')
  }else attach(peer.connect(room,{reliable:true}))
 })
 peer.on('error',e=>{
  if(session!==s)return
  if(host&&quick&&e.type==='unavailable-id'){stop();connect(room,false);return}
  if(!racing)fail(e.type==='peer-unavailable'?'Room unavailable. Try again.':'Unable to connect. Check your network and try again.')
 })
 peer.on('disconnected',()=>{if(!racing&&!peer.destroyed)fail('Lobby disconnected. Try again.')})
 s.timer=setInterval(()=>{
  if(Date.now()>s.deadline)return fail('Connection timed out. Try another network.')
  if(racing&&s.conn.open)s.conn.send({type:'ping'})
 },2500)
}
const prefix='starfall-thormuto-v1-'
$('quick').onclick=()=>connect(prefix+'queue',true,true)
$('create').onclick=()=>connect(prefix+crypto.getRandomValues(new Uint32Array(1))[0].toString(16).padStart(8,'0').slice(-6).toUpperCase(),true)
$('join').onclick=()=>{
 const code=$('code').value.trim().toUpperCase()
 if(!/^[A-F0-9]{6}$/.test(code))return statusText('Enter the six-character room code.')
 connect(prefix+code,false)
}


