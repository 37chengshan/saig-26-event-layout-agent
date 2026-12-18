"""Reference-photo projection. Coordinates on the floor are normalized far-left clockwise."""
from pathlib import Path
import math
import cv2 as cv
import numpy as np
from PIL import Image, ImageDraw, ImageOps, ImageFont

from .spatial import read_image
from .effect_renderer import stamp_demo_and_ai_label, _load_font


def estimate_floor(photo):
    """Find a plausible back-of-floor edge, and the direction of converging lines."""
    gray=cv.cvtColor(np.array(photo.resize((800,450))),cv.COLOR_RGB2GRAY)
    lines=cv.HoughLinesP(cv.Canny(gray,32,102),1,np.pi/180,45,minLineLength=65,maxLineGap=15)
    candidates=[]
    vanishing=[]
    if lines is not None:
        for x,y,r,b in lines[:,0]:
            if r==x:continue
            slope=(b-y)/(r-x)
            if abs(slope)<.07 and .42<y/450<.73:
                candidates.append((abs(r-x)-abs(y-251)*2,(y+b)/900))
            if .3<abs(slope)<2 and max(y,b)>300:
                u=x+(220-y)/slope
                if 260<u<540: vanishing.append(float(u/800))
    horizon=float(max(candidates)[1]) if candidates else .57
    center=float(np.median(vanishing)) if vanishing else .5
    center=min(.58,max(.42,center))
    return [[center-.335,horizon],[center+.335,horizon],[1.08,.925],[-.08,.925]],len(candidates)


def texture(theme,caption,wide,palette):
    bg,ink,accent=palette
    width,height=(1080,460) if wide else (420,740)
    im=Image.new("RGB",(width,height),bg)
    d=ImageDraw.Draw(im)
    unit=width if wide else height
    for i in range(17):
        size=unit*(.45+i*.016)
        cx,cy=(width*.92,height*1.06)
        d.arc([cx-size/2,cy-size/2,cx+size/2,cy+size/2],180,359,fill=accent,width=5)
    if wide:
        d.ellipse((815,63,941,189),fill=accent)
        label=theme[:24]
        font=_load_font(max(24,min(78,int(725/max(1,len(label))))))
        d.text((65,175),label,font=font,fill=ink,anchor="lm")
        d.line((70,260,306,260),fill=accent,width=4)
        d.text((69,310),caption,font=_load_font(33),fill=ink,anchor="lm")
    else:
        d.ellipse((54,55,127,128),fill=accent)
        for i in range(3):
            d.text((52,193+77*i),caption[i*5:i*5+5],font=_load_font(55),fill=ink)
    return np.array(im)


def project(venue,layout,quad=None):
    photo=read_image(venue.photo_path)
    size=(1600,900)
    w,h=size
    photo=ImageOps.fit(photo,size,method=Image.Resampling.LANCZOS)
    if quad is None:
        quad,lines=estimate_floor(photo)
        source="水平线估算" if lines else "默认视角"
    else:source="人工标定"
    vertices=np.float32(quad)
    if (vertices.shape!=(4,2) or not np.isfinite(vertices).all() or
        np.max(abs(vertices))>2 or not cv.isContourConvex(vertices) or
        cv.contourArea(vertices,oriented=True)<.035 or vertices[:2,1].mean()>=vertices[2:,1].mean()):
        raise ValueError("依次标注远左、远右、近右、近左四个地面角点")
    width,depth=venue.width_m,venue.depth_m
    mat=cv.getPerspectiveTransform(np.float32([[0,0],[width,0],[width,depth],[0,depth]]),
                                   vertices*np.float32([w,h]))
    def point(x,y,z=0):
        a,b,c=mat@[x,y,1]
        dx,dy,dz=mat@[x+1,y,1]
        scale=math.hypot(dx/dz-a/c,dy/dz-b/c)
        return round(a/c),round(b/c-z*scale)
    surface=np.array(photo)
    colors=("#165657","#fff4d6","#eaa451") if "蓝" not in venue.color_scheme else ("#203e71","#fff7e2","#ecad70")
    if "红" in venue.color_scheme:colors=("#9d3e2c","#fff5dd","#ffbe76")
    secondary=("#f2ead5","#1c5151","#cd7247")
    def poly(coords,color):
        cv.fillConvexPoly(surface,np.int32(coords),color,cv.LINE_AA)
    def shade(coords):
        mask=np.zeros((h,w),np.uint8)
        cv.fillConvexPoly(mask,np.int32(coords),86)
        mask=cv.GaussianBlur(mask,(25,25),6)
        cv.multiply(surface,cv.cvtColor(255-mask,cv.COLOR_GRAY2RGB),dst=surface,scale=1/255)
    def panel(x,y,z,span,height,img,thick=.14):
        q=[point(x,y,z+height),point(x+span,y,z+height),point(x+span,y,z),point(x,y,z)]
        for a in [x,x+span]:
            poly([point(a,y,z),point(a,y-thick,z),point(a,y-thick,z+height),point(a,y,z+height)],(82,69,60))
        rows,cols=img.shape[:2]
        P=cv.getPerspectiveTransform(np.float32([[0,0],[cols,0],[cols,rows],[0,rows]]),np.float32(q))
        cv.warpPerspective(img,P,size,dst=surface,flags=cv.INTER_LINEAR,borderMode=cv.BORDER_TRANSPARENT)
        cv.polylines(surface,[np.int32(q)],True,(121,94,73),1,cv.LINE_AA)
    for p in sorted(layout.points,key=lambda p:p.y_m+p.footprint_d_m):
        x,y,span=p.x_m,p.y_m+p.footprint_d_m,p.footprint_w_m
        caption=p.name.split("(")[0]
        if p.category=="floor" or p.height_m<.4:continue
        if p.category=="booth":
            for i in range(p.qty):
                a=p.y_m+(i+1)*p.footprint_d_m/p.qty
                for col in (x,x+span):
                    cv.line(surface,point(col,a),point(col,a,2.55),(68,69,65),3,cv.LINE_AA)
                poly([point(x,a,2.45),point(x+span,a,2.45),point(x+span/2,a,3.15)],(202,116,65))
                panel(x,a,1.98,span,.5,texture(venue.event_theme,f"市集 {i+1:02}",True,secondary))
                panel(x,a,.03,span,.84,texture("市集",p.point_id,True,colors))
            continue
        shade([point(x,y),point(x+span,y),point(x+span+.45,y+.35),point(x+.3,y+.35)])
        if "门头" in p.name:
            for col in (x,x+span-.35):
                poly([point(col,y),point(col+.35,y),point(col+.35,y,3),point(col,y,3)],(153,61,45))
            panel(x,y,2.6,span,.62,texture(venue.event_theme,"入口",True,colors))
        elif p.category=="stage":
            if p.height_m>1:
                panel(x,y,0,span,p.height_m,texture(venue.event_theme,venue.venue_name[:20],True,colors))
            else:
                poly([point(x,y),point(x+span,y),point(x+span,y,p.height_m),point(x,y,p.height_m)],(85,52,39))
        elif p.category=="checkin":
            panel(x,y,0,span,p.height_m,texture("签到处",venue.event_theme[:16],True,secondary))
        else:
            n=min(p.qty,max(1,round(span/max(.6,p.width_m))))
            span_unit=span/n
            for i in range(n):
                px=x+i*span_unit
                panel(px,y,0,span_unit*.91,p.height_m,texture("",caption[:8],False,secondary if i%2==0 else colors))
    return Image.fromarray(surface),dict(floor_quad=vertices.tolist(),calibration=source)


def compose_view(venue,layout,out_png,quad=None):
    img,info=project(venue,layout,quad)
    layout.spatial_checks["photo"]=info
    return stamp_demo_and_ai_label(img,Path(out_png),venue,"LocalPerspective")


def render_effect(venue,layout,out_path,mode="offline"):
    p=compose_view(venue,layout,out_path)
    return dict(path=str(p),engine="local-perspective",resolution=[1600,900],
                explicit_label="效果示意 · AI生成 · 非实景",implicit_metadata=True,
                manifest_path=str(p.parent/"ai-labels.json"))
