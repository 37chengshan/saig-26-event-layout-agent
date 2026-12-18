/* Scene assemblies are defined in point-local coordinates; their parent handles facing and picking. */
window.Decor=(()=>{
  function draw({g,it,L,T,h,th,std,box,cyl,textTexture}){
    const k=it.kind,main=it.color||th.primary,colors=[main,th.secondary,th.light,'#fff8ec',th.accent];
    const material=new Map();
    function mat(c){if(!material.has(c))material.set(c,std(c));return material.get(c)}
    function solid(shape,x,y,z,w,height,depth,color,text){
      let mesh;
      if(shape==='sphere'){
        mesh=new THREE.Mesh(new THREE.SphereGeometry(.5,12,9),mat(color));mesh.scale.set(w,height,depth);
      }else if(shape==='cylinder'){
        mesh=cyl(.5,.5,height,mat(color),24);mesh.scale.set(w,1,depth);
      }else if(shape==='plane')mesh=new THREE.Mesh(new THREE.PlaneGeometry(w,height),std(color,{side:THREE.DoubleSide}));
      else mesh=box(w,height,depth,mat(color),0,0,0);
      mesh.position.set(x,y,z);mesh.castShadow=true;mesh.receiveShadow=true;g.add(mesh);
      if(text){
        const map=textTexture([text],{w:768,h:220,fs:Math.min(88,660/text.length),bg:th.bg,color:'#fff'});
        const sign=new THREE.Mesh(new THREE.PlaneGeometry(w*.93,Math.min(w*.25,height*.78)),new THREE.MeshBasicMaterial({map,side:THREE.DoubleSide}));
        sign.position.set(x,y,z+(shape==='plane'?0:depth/2)+.005);g.add(sign);
      }
      return mesh;
    }
    if(it.parts?.length){
      for(const p of it.parts)solid(p.shape,(p.x+p.w/2-.5)*L,(p.z+p.h/2)*h,(p.y+p.d/2-.5)*T,p.w*L,p.h*h,p.d*T,p.color||main,p.text);
    }else if(k==='weddingArch'){
      const r=L*.45,rise=h*.43;
      for(const side of [-1,1])solid('cylinder',side*r,(h-rise)/2,0,.11,h-rise,.11,th.secondary);
      for(let i=0;i<43;i++){
        const a=i*Math.PI/42,b=i%4===0?.34:.24;
        solid('sphere',r*Math.cos(a),h-rise-.1+rise*Math.sin(a),.06*Math.cos(i*6.8),b,b,b,colors[i%5]);
      }
      for(const side of [-1,1])for(let i=0;i<8;i++)solid('sphere',r*side, .2+i*.14,.05,.35,.28,.32,colors[i%5]);
    }else if(k==='flowerWall'){
      solid('box',0,h*.5,-T*.15,L,h,T*.5,'#688261');
      for(let i=0;i<15;i++)for(let j=0;j<9;j++)solid('sphere',((i+.5)/15-.5)*L,(j+.5)/9*h,T*.16,L/13,h/8,T*.54,colors[(i*7+j*3+i*j)%5]);
    }else if(k==='runway'||k==='rug'){
      solid('box',0,h/2,0,L,h,T,it.color||th.carpet);
      for(const side of [-1,1])solid('box',side*(L/2-.04),h+.01,0,.055,.02,T,th.secondary);
    }else if(k==='balloons'){
      for(let i=0;i<16;i++){
        const x=Math.sin(i*2.4)*L*.34,z=Math.cos(i*2.4)*T*.31,y=h*(.53+i*.024);
        solid('cylinder',x,y/2,z,.008,y,.008,'#bda684');solid('sphere',x,y,z,.31*L,.21*h,.4*T,colors[i%5]);
      }
    }else if(k==='champagne'||k==='dessert'){
      const table=k==='champagne'?h*.45:h;
      solid('box',0,table/2,0,L,table,T,th.light);solid('box',0,table-.05,0,L+.01,.05,T+.01,main);
      if(k==='champagne'){
        for(let n=4;n>=1;n--)for(let a=0;a<n;a++)for(let b=0;b<n;b++){
          const x=(a-(n-1)/2)*L/5,z=(b-(n-1)/2)*T/5;
          const cup=cyl(.082,.028,h*.13,mat('#edc565'),12);cup.position.set(x,table+(4.5-n)*h*.13,z);g.add(cup);
        }
      }else for(let i=0;i<9;i++)solid('cylinder',L*(i/10-.4),h+.09,0,.13,.18,.13,colors[i%5]);
    }else if(k==='shelf'){
      for(let i=0;i<5;i++)solid('box',0,.025+(h-.05)*i/4,0,L,.05,T,main);
      for(const x of [-1,1])solid('box',x*(L-.06)/2,h/2,0,.06,h,T,th.secondary);
    }else if(k==='sofa'){
      solid('box',0,.24,0,L,.34,T,main);
      solid('box',0,.56,-T*.34,L,.48,T*.28,main);
      for(const s of [-1,1])solid('box',s*(L/2-.1),h*.52,0,.18,h*.55,T,th.secondary);
      for(const x of [-L*.26,0,L*.26])solid('box',x,.48,-T*.12,L*.26,.28,.16,th.light);
    }else if(k==='coffeeTable'){
      solid('cylinder',0,h-.03,0,L,.06,T,'#f5efe4');
      solid('cylinder',0,h/2,0,.09,h-.06,.09,'#2e3440');
      solid('cylinder',0,.03,0,L*.52,.05,T*.52,'#2e3440');
      for(const dx of [-.18,.18])solid('cylinder',dx,h+.05,0,.08,.1,.08,th.accent);
    }else if(k==='barCounter'){
      solid('box',0,h/2,0,L,h,T*.85,'#2a303c');
      solid('box',0,h+.02,0,L+.08,.06,T,'#f7f3eb');
      solid('box',0,h*.65,T*.44,L*.92,.05,.04,th.accent);
      for(let i=0;i<Math.max(2,Math.round(L/0.85));i++){
        const x=-L/2+.45+i*(L-.9)/Math.max(1,Math.round(L/0.85)-1);
        solid('cylinder',x,.34,T*.78,.06,.66,.06,'#3a414c');
        solid('cylinder',x,.69,T*.78,.34,.06,.34,th.light);
      }
    }else if(k==='podium'){
      solid('box',0,h/2,0,L,h,T,th.bg);
      solid('box',0,h+.02,0,L+.06,.05,T+.06,th.light);
      for(let i=0;i<4;i++)solid('cylinder',(-1.5+i)*L*.2,h+.08,0,.18,.1,.18,th.accent);
      if(it.label)solid('plane',0,h*.52,T/2+.01,L*.85,h*.5,.02,main,it.label);
    }else if(k==='photoBooth'){
      solid('box',0,.02,0,L,.03,T,th.light);
      for(const s of [-1,1])solid('box',s*(L/2-.16),h/2,0,.32,h,.26,main);
      solid('box',0,h-.2,0,L,.38,.28,th.bg,it.label||'打卡合影');
      solid('box',0,h-.02,0,L-.4,.06,.06,th.accent);
    }else if(k==='lightingTruss'){
      for(const s of [-1,1])solid('box',s*(L/2-.15),h/2,0,.28,h,.28,'#cfd4dc');
      solid('box',0,h-.15,0,L,.28,.28,'#cfd4dc');
      for(let i=0;i<6;i++)solid('cylinder',(-2.5+i)*L*.15,h-.38,0,.14,.22,.14,'#1b1e26');
    }else if(k==='awardWall'){
      solid('box',0,h/2,0,L,h,T*.6,th.bg,it.label||'荣誉签名墙');
      solid('box',0,h+.08,T*.35,L,.06,.35,'#2a2f3a');
      for(let i=0;i<4;i++)solid('sphere',(-1.5+i)*L*.24,h+.03,T*.48,.1,.08,.1,'#fff7d6');
    }else if(k==='registrationKiosk'){
      solid('box',0,.04,0,L,.08,T,'#2c323c');
      solid('box',0,h*.48,0,L*.36,h*.82,T*.36,'#dfe4ea');
      solid('box',0,h*.72,T*.18,L*.82,h*.42,.08,'#182030');
      solid('plane',0,h*.72,T*.23,L*.74,h*.36,.02,th.primary,'扫码签到');
    }else if(k==='flagStand'){
      solid('box',0,.06,0,L*.65,.12,T,'#3a414c');
      solid('cylinder',-L*.22,h/2,0,.04,h,.04,'#bfc5ce');
      solid('plane',L*.06,h*.58,0,L*.6,h*.72,.02,main,it.label||'欢迎莅临');
    }else if(k==='spotlight'){
      solid('cylinder',0,.06,0,L,.12,T,'#262b34');
      solid('cylinder',0,h*.45,0,.08,h*.82,.08,'#bfc5ce');
      solid('sphere',0,h*.9,0,.32,.36,.32,'#fff5d6');
    }else if(k==='tree'){
      solid('cylinder',0,.26,0,L*.45,.52,T*.45,'#7c5a44');
      solid('cylinder',0,h*.46,0,.18,h*.58,.18,'#694b37');
      solid('sphere',0,h*.76,0,L*.85,h*.42,T*.85,'#4a8f4e');
      solid('sphere',L*.18,h*.68,T*.12,L*.58,h*.32,T*.58,'#5ea65b');
      solid('sphere',-L*.16,h*.72,-T*.1,L*.56,h*.32,T*.56,'#3d7d44');
    }else if(k==='chargingStation'){
      solid('box',0,h*.45,0,L,h*.9,T,'#f4f6f8');
      solid('box',0,h*.92,0,L+.04,.05,T+.04,'#2b313c');
      solid('box',0,h*.58,T/2+.01,L*.75,h*.36,.03,th.primary,'补给 · 充电');
    }else if(['box','cylinder','sphere','plane','screen','display','partition'].includes(k)){
      solid(k,0,h/2,0,L,h,T,main,it.label);
    }else return false;
    return true;
  }
  return {draw};
})();
