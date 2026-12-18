/* SAIG: simplified from 16 authorized reference frames. No images or attendee data embedded. */
(function(root){
  const T=root.THREE;
  function art(width,height,paint){
    const canvas=document.createElement('canvas'),scale=width===180?2:1;canvas.width=width*scale;canvas.height=height*scale;
    const ctx=canvas.getContext('2d');ctx.scale(scale,scale);paint(ctx);
    const map=new T.CanvasTexture(canvas);map.colorSpace=T.SRGBColorSpace;map.anisotropy=8;return map;
  }
  function ranking(){
    return art(1536,640,g=>{
      const shade=g.createLinearGradient(0,0,1200,640);shade.addColorStop(0,'#10124d');shade.addColorStop(.5,'#141476');shade.addColorStop(1,'#521f94');g.fillStyle=shade;g.fillRect(0,0,1536,640);
      g.fillStyle='#fff';g.textAlign='center';g.font='600 40px sans-serif';g.fillText('SAIG   黑客松赛场   /   积分排行榜',768,63);
      for(let j=0;j<3;j++)for(let i=0;i<10;i++){
        const x=32+j*500,y=91+i*50,id=j*10+i+1;
        g.fillStyle=i%2?'#262791':'#222376';g.fillRect(x,y,474,45);
        g.fillStyle=id<4?'#ffbd68':'#b9d8ff';g.font='600 23px monospace';g.fillText(String(id).padStart(2,'0'),x+36,y+30);
        g.fillStyle='#eeeefe';g.fillText('TEAM  '+String(103+id),x+148,y+30);g.fillText((318-id*6)+' pts',x+394,y+30);
        g.fillStyle='#dc79fe';g.fillRect(x+237,y+20,82-id*2,5);
      }
      g.font='20px sans-serif';g.fillStyle='#d3dbff';g.fillText('虚拟积分 · 示意图 · AI 生成',768,619);
    });
  }
  function factory(world,v,box,std,roof,walls){
    const {W,D,H}=v,iron=std('#4b4948'),steel=std('#929293',{metalness:.45,roughness:.58}),neon=new T.MeshBasicMaterial({color:0xfffef4,toneMapped:false});
    const sign=new T.MeshBasicMaterial({map:art(180,780,g=>{
      const bg=g.createLinearGradient(0,0,0,780);bg.addColorStop(0,'#23315f');bg.addColorStop(.5,'#111931');bg.addColorStop(1,'#070d22');g.fillStyle=bg;g.fillRect(0,0,180,780);
      g.textAlign='center';g.font='bold 38px sans-serif';g.fillStyle='#9daadf';g.fillText('SAIG',90,83);g.fillStyle='#fff';g.font='bold 84px sans-serif';
      [...'黑客松赛场'].forEach((s,i)=>g.fillText(s,90,202+i*99));g.fillStyle='#b3c8ff';g.font='20px sans-serif';g.fillText('HACKATHON',90,747);
    })});
    v.columns.forEach(c=>{
      const x=c.x+c.w/2-W/2,z=c.y+c.d/2-D/2;
      for(let side=0;side<4;side++){
        const a=side*Math.PI/2;
        const panel=box(.83,3.65,.036,sign,x+.401*Math.sin(a),1.94,z+.401*Math.cos(a));
        panel.rotation.y=a;panel.castShadow=false;world.add(panel);
      }
      world.add(box(c.w+.18,.23,c.d+.18,steel,x,H-.4,z));
    });
    // Survey frames 05–13: black steel sashes, low coloured partitions, exposed ducts and strip lights.
    const glass=art(384,300,g=>{
      const sky=g.createLinearGradient(0,0,0,300);sky.addColorStop(0,'#f7f9fa');sky.addColorStop(1,'#cbd4cf');
      g.fillStyle=sky;g.fillRect(0,0,384,300);g.fillStyle='#393939';
      for(let i=0;i<=6;i++)g.fillRect(i*63,0,i===3?9:5,300);
      for(let i=0;i<=4;i++)g.fillRect(0,i*74,384,i===2?8:5);
    });
    function wallPanel(width,height,map,x,y,z,side){
      const mat=new T.MeshBasicMaterial({map,toneMapped:false});
      const panel=box(width,height,.055,mat,x,y,z);
      panel.rotation.y=-side*Math.PI/2;panel.castShadow=false;
      panel.userData.nrm=side?[side,0]:[0,-1];walls.push(panel);world.add(panel);
    }
    const partitions=art(1024,288,g=>{
      const colors=['#151523','#d71971','#e7e438','#242326','#c4e94b','#9cdbdf','#1c1a25','#e92887'];
      colors.forEach((color,i)=>{
        g.fillStyle=color;g.fillRect(i*128,0,128,288);g.fillStyle=i%3===0?'white':'#191924';
        g.textAlign='center';g.font='bold 80px sans-serif';g.fillText('武汉黑客松创造营'[i],i*128+64,164);
        g.font='bold 16px sans-serif';g.fillText('SAIG   /   26',i*128+64,246);
      });
    });
    for(const side of [-1,1]){
      for(let j=-2;j<=2;j++)wallPanel(3.05,2.65,glass,side*(W/2-.06),2.91,j*D/5,side);
      wallPanel(4.4,2.7,glass,side*W*.35,3,-D/2+.06,0);
      wallPanel(6.6,1.76,partitions,side*W*.36,.89,-D/2+.17,0);
      wallPanel(7,1.82,partitions,side*(W/2-.16),.92,-D*.295,side);
    }
    const overhead=new T.Group();world.add(overhead);roof.push(overhead);
    overhead.add(box(W,.1,D,iron,0,H+.05,0));
    for(let i=-2;i<=2;i++){
      const z=i*D/5,x=i*W/5;
      overhead.add(box(W,.38,.28,iron,0,H-.2,z),box(.24,.38,D,iron,x,H-.37,0));
      overhead.add(box(W-.4,.055,.095,neon,0,H-1.02,z+.52),box(.095,.055,D-.35,neon,x+.42,H-1.03,0));
      for(const side of [-1,1])overhead.add(box(W,.08,.08,steel,0,H-.62,z+side*.2));
      if(i%2===0){
        overhead.add(box(.74,.39,D,steel,x-.65,H-.62,0));
        for(let j=-5;j<=5;j++)overhead.add(box(.77,.42,.05,iron,x-.65,H-.62,j*D/11));
      }
    }
    for(const side of [-1,1]){
      const pipe=new T.Mesh(new T.CylinderGeometry(.064,.064,D,12),std('#923b2f'));
      pipe.rotation.x=Math.PI/2;pipe.position.set(side*(W/2-.72),H-.85,0);overhead.add(pipe);
    }
    overhead.traverse(m=>{m.castShadow=false});
  }
  function classroom(group,seats,W,D){
    const stripe=new T.MeshBasicMaterial({map:art(96,128,g=>{g.fillStyle='#26282a';g.fillRect(0,0,96,128);g.fillStyle='#c6c9c7';for(let y=7;y<124;y+=11)g.fillRect(5,y,86,6)})});
    const board=new T.MeshStandardMaterial({color:0xf5efe4,roughness:.55,metalness:.05});
    const trim=new T.MeshStandardMaterial({color:0x2b313c,roughness:.5,metalness:.25});
    const apron=new T.MeshStandardMaterial({color:0x3c4352,roughness:.65});
    const silver=new T.MeshStandardMaterial({color:0x9aa7b8,metalness:.4,roughness:.35});
    const screen=new T.MeshBasicMaterial({color:0x589cff});
    const cube=new T.BoxGeometry(),matrix=new T.Matrix4(),quat=new T.Quaternion();
    function batch(w,h,d,mat,dx,dy,dz,tilt=0,shadow=true,scaleDesk=false){
      const mesh=new T.InstancedMesh(cube,mat,seats.length);
      quat.setFromEuler(new T.Euler(tilt,0,0));
      seats.forEach((s,i)=>{
        const sx=scaleDesk&&s.deskW?s.deskW/0.78:1, sz=scaleDesk&&s.deskD?s.deskD/0.48:1;
        mesh.setMatrixAt(i,matrix.compose(new T.Vector3(s.x-W/2+dx*sx,dy,s.y-D/2+dz),quat,new T.Vector3(w*sx,h,d*sz)));
      });
      mesh.instanceMatrix.needsUpdate=true;mesh.castShadow=shadow;mesh.receiveShadow=shadow;
      mesh.userData.seats=seats;group.add(mesh);
    }
    // 清晰对比色桌面 + 深色桌沿与挡板 + 钢架桌腿 + 笔记本电脑（支持单张小桌独立改宽深）
    batch(.80,.055,.54,board,0,.74,-.50,0,true,true);
    batch(.82,.025,.56,trim,0,.705,-.50,0,true,true);
    batch(.76,.32,.03,apron,0,.53,-.74,0,true,true);
    for(const x of [-.35,.35]){
      batch(.045,.70,.045,trim,x,.35,-.70,0,true,true);batch(.045,.70,.045,trim,x,.35,-.30,0,true,true);
      batch(.05,.04,.46,trim,x,.02,-.50,0,true,true);
    }
    batch(.34,.022,.22,silver,0,.78,-.48,0,false);
    batch(.34,.22,.018,trim,0,.89,-.59,-.2,false);
    batch(.31,.19,.01,screen,0,.89,-.58,-.2,false);
    batch(.46,.45,.032,stripe,0,.72,.244,0,false);
  }
  root.Hall={ranking,factory,classroom};
})(window);
