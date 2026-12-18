/* First-person navigation in metres, same walls and column footprints as the model. */
(function(root){
  function inside(v,x,z){
    const px=x+v.W/2,py=z+v.D/2,r=.19;
    return px>=r&&py>=r&&px<=v.W-r&&py<=v.D-r&&!v.columns.some(c=>px>c.x-r&&px<c.x+c.w+r&&py>c.y-r&&py<c.y+c.d+r);
  }
  function bind(canvas,camera,controls,getPlan,busy){
    const keys=new Set(),T=root.THREE,look=new T.Vector3(),angles=new T.Euler(0,0,0,'YXZ');
    let active=false,drag=null,last=performance.now();
    const clear=()=>{keys.clear();drag=null};
    function exit(){clear();active=false;controls.enabled=true;canvas.classList.remove('walking')}
    function enter(v){
      active=true;controls.enabled=false;canvas.classList.add('walking');
      if(!inside(v,camera.position.x,camera.position.z)||camera.position.y>(v.H||6)){
        const d=v.doors.find(p=>p.main)||v.doors[0],a=d?d.pos+d.width/2:v.W/2;
        const [x,y]=!d||d.wall==='bottom'?[a,v.D-.65]:d.wall==='top'?[a,.65]:d.wall==='left'?[.65,a]:[v.W-.65,a];
        camera.position.set(x-v.W/2,1.6,y-v.D/2);camera.lookAt(0,1.6,-v.D/2);
      }
      angles.setFromQuaternion(camera.quaternion,'YXZ');angles.z=0;last=performance.now();
    }
    function key(e){
      if(e.code==='Escape'){exit();return}
      if(!['KeyW','KeyA','KeyS','KeyD','KeyE','KeyQ','Space','ShiftLeft','ShiftRight'].includes(e.code)||e.metaKey||e.ctrlKey||e.altKey||e.target.closest('input,textarea,select,dialog,[contenteditable]')||document.querySelector('dialog[open]')||!canvas.clientWidth||busy()||!getPlan())return;
      if(e.code==='Space'&&e.target.closest('button')&&!active)return;
      e.preventDefault();if(!active)enter(getPlan().venue);keys.add(e.code);
    }
    window.addEventListener('keydown',key);window.addEventListener('keyup',e=>keys.delete(e.code));window.addEventListener('blur',clear);
    canvas.addEventListener('pointerdown',e=>{if(!active)return;drag=[e.clientX,e.clientY];canvas.setPointerCapture(e.pointerId)});
    canvas.addEventListener('pointermove',e=>{if(!drag)return;angles.y-=(e.clientX-drag[0])*.004;angles.x=T.MathUtils.clamp(angles.x-(e.clientY-drag[1])*.004,-1.48,1.48);drag=[e.clientX,e.clientY]});
    canvas.addEventListener('lostpointercapture',()=>drag=null);
    function step(){
      if(!active)return false;
      const v=getPlan().venue,now=performance.now(),dt=Math.min(.05,(now-last)/1000);last=now;
      const down=k=>Number(keys.has('Key'+k));const shift=keys.has('ShiftLeft')||keys.has('ShiftRight');
      const f=down('W')-down('S'),r=down('D')-down('A');const h=down('E')+Number(keys.has('Space'))-down('Q')-Number(shift&&keys.size===1);
      const len=dt*(shift&&keys.size>1?5:2.2)/Math.max(1,Math.hypot(f,r,h));
      const x=(r*Math.cos(angles.y)-f*Math.sin(angles.y))*len,z=(-f*Math.cos(angles.y)-r*Math.sin(angles.y))*len;
      const p=camera.position;
      if(inside(v,p.x+x,p.z))p.x+=x;if(inside(v,p.x,p.z+z))p.z+=z;
      p.y=T.MathUtils.clamp(p.y+h*len,.42,(v.H||14)-.18);
      camera.quaternion.setFromEuler(angles);camera.getWorldDirection(look);controls.target.copy(p).addScaledVector(look,3);return true;
    }
    return {step,exit,clear,enter};
  }
  if(typeof module==='object')module.exports={inside};else root.Walk={bind};
})(typeof self!=='undefined'?self:this);
