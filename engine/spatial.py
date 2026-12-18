"""Rectilinear plan calibration and clearance-aware layout, dimensions in meters."""
import copy
import heapq
import math
from pathlib import Path

import cv2 as cv
import numpy as np
from PIL import Image, ImageOps


def read_image(path):
    with Image.open(path) as src:
        if src.width * src.height > 32_000_000 or getattr(src, "n_frames", 1) != 1:
            raise ValueError("请用 3200 万像素以内的单张图纸或照片")
        im = ImageOps.exif_transpose(src)
        return Image.alpha_composite(Image.new("RGBA", im.size, "white"), im.convert("RGBA")).convert("RGB")


def calibrate(path, width, depth, bounds=None):
    """Locate a dark outside wall, retaining door gaps. Reject ambiguous scale."""
    image = read_image(path)
    w, h = image.size
    if min(w, h) < 80:
        raise ValueError("图纸分辨率过低")
    ink = (cv.cvtColor(np.array(image), cv.COLOR_RGB2GRAY) < 144).astype("uint8")
    ink = cv.morphologyEx(ink,cv.MORPH_CLOSE,np.ones((3,3),np.uint8))
    boxes = cv.connectedComponentsWithStats(ink, 8)[2][1:]
    candidates = []
    for x, y, a, b, area in boxes.tolist():
        if a < .35*w or b < .35*h or abs(a*depth/(b*width)-1) > .08:
            continue
        pad = max(2, round(min(a, b)*.012))
        seg = ink[y:y+b, x:x+a]
        cover = [seg[:pad].any(0).mean(),seg[-pad:].any(0).mean(),
                 seg[:,:pad].any(1).mean(),seg[:,-pad:].any(1).mean()]
        if min(cover) > .52:
            candidates.append((sum(cover)*a*b, (x,y,x+a,y+b)))
    if bounds is None:
        if candidates:
            bounds = max(candidates)[1]
        else:
            raise ValueError("未识别到比例匹配的矩形外墙，请核对长宽，或指定室内边界像素坐标")
    x,y,r,b = map(int,bounds)
    if not (0<=x<r<=w and 0<=y<b<=h) or abs((r-x)*depth/((b-y)*width)-1)>.08:
        raise ValueError("平面图比例与给定场地尺寸不符")
    sx,sy = (r-x)/width,(b-y)/depth
    roi=ink[y:b,x:r].copy()
    inset=max(5,round(min(sx,sy)*.12))
    roi[:inset]=roi[-inset:]=0
    roi[:,:inset]=roi[:,-inset:]=0
    obstacles=[]
    for u,v,a,c,pixels in cv.connectedComponentsWithStats(roi,8)[2][1:].tolist():
        if (a/sx<.12 and c/sy<.8) or (c/sy<.12 and a/sx<.8) or pixels/(sx*sy)<.025:
            continue
        if pixels/(a*c)<.45:
            if max(a/sx,c/sy)>1.3:
                raise ValueError("平面图有复杂墙线，请用仅含外框与实心障碍的简图或手动标注")
            continue
        obstacles.append(tuple(round(n,3) for n in (u/sx,v/sy,(u+a)/sx,(v+c)/sy)))
    if len(obstacles)>70:
        raise ValueError("图纸注释过密，请移除内部文字后重试")
    return image.crop((x,y,r,b)),list(bounds),obstacles


def rect(p):
    return p.x_m,p.y_m,p.x_m+p.footprint_w_m,p.y_m+p.footprint_d_m


def intersects(a,b,pad=0):
    return not (a[2]+pad<=b[0] or a[3]+pad<=b[1] or b[2]+pad<=a[0] or b[3]+pad<=a[1])


def arrange(points, walls, width, depth):
    occupied=list(walls)
    changes=[]
    for p in sorted(points,key=lambda p:p.category=="floor"):
        w,d=p.footprint_w_m,p.footprint_d_m
        if not (0<w<=width and 0<d<=depth):
            raise ValueError(p.name+" 占地尺寸不适合该场地")
        def valid(x,y):
            blocks=walls if p.category=="floor" else occupied
            return 0<=x<=width-w and 0<=y<=depth-d and not any(
                intersects((x,y,x+w,y+d),b,.08) for b in blocks)
        if not valid(p.x_m,p.y_m):
            xs=np.arange(0,width-w+.001,.2)
            ys=np.arange(0,depth-d+.001,.2)
            options=((round(float(x),2),round(float(y),2)) for x in xs for y in ys)
            pos=min((xy for xy in options if valid(*xy)),key=lambda xy:math.dist(xy,(p.x_m,p.y_m)),default=None)
            if pos is None:
                raise ValueError(p.name+" 没有无冲突的空位，请减少点位")
            changes.append([p.point_id,[p.x_m,p.y_m],list(pos)])
            p.x_m,p.y_m=pos
        if p.category!="floor":
            occupied.append(rect(p))
    return changes


def route(anchors, obstacles, width, depth, aisle):
    """Shortest 4-connected polyline on a 20cm grid, with square clearance."""
    step=.2
    radius=aisle/2
    xs=np.arange(0,width+.00001,step)
    ys=np.arange(0,depth+.00001,step)
    grid=((xs[None,:]>=radius)&(xs[None,:]<=width-radius)&
          (ys[:,None]>=radius)&(ys[:,None]<=depth-radius))
    for x,y,r,b in obstacles:
        grid&=~((xs[None,:]>x-radius)&(xs[None,:]<r+radius)&
                (ys[:,None]>y-radius)&(ys[:,None]<b+radius))
    yy,xx=np.nonzero(grid)
    if not len(yy):
        raise ValueError("当前点位未留出通道")
    def snap(a):
        i=np.argmin((xs[xx]-a[0])**2+(ys[yy]-a[1])**2)
        u,v=int(xx[i]),int(yy[i])
        if math.dist(a,(xs[u],ys[v]))>max(3,aisle*1.5):
            raise ValueError("原路线被阻挡，请调整出入口或点位")
        return u,v
    def connect(start,end):
        q=[(0,0,start)]
        dist={start:0}
        prev={}
        while q:
            _,g,k=heapq.heappop(q)
            if k==end:
                out=[k]
                while k in prev:
                    k=prev[k];out.append(k)
                return out[::-1]
            if g!=dist[k]:continue
            u,v=k
            for n in ((u-1,v),(u+1,v),(u,v-1),(u,v+1)):
                a,b=n
                if not (0<=b<len(ys) and 0<=a<len(xs) and grid[b,a]):continue
                if g+1<dist.get(n,math.inf):
                    prev[n]=k;dist[n]=g+1
                    heapq.heappush(q,(g+1+abs(a-end[0])+abs(b-end[1]),g+1,n))
        raise ValueError("通道被隔断，请复核墙体与出入口")
    waypoints=[snap(p) for p in anchors]
    line=[waypoints[0]]
    for a,b in zip(waypoints,waypoints[1:]):
        for pt in connect(a,b)[1:]:
            if len(line)>=2 and any(line[-2][i]==line[-1][i]==pt[i] for i in (0,1)):
                line.pop()
            if pt!=line[-1]:line.append(pt)
    if len(line)<2:raise ValueError("通道过短")
    return [[round(xs[u].item(),2),round(ys[v].item(),2)] for u,v in line]


def refine_layout(layout, out_dir, *, bounds=None, blocked=()):
    plan=copy.deepcopy(layout)
    venue=plan.venue
    width,depth=venue.width_m,venue.depth_m
    if not (4<=width<=160 and 4<=depth<=160):
        raise ValueError("请复核场地尺寸，单边支持 4 至 160 米")
    obstacles=list(blocked)
    if any(not (0<=x<r<=width and 0<=y<b<=depth) for x,y,r,b in obstacles):
        raise ValueError("障碍范围超出场地")
    if venue.floorplan_path:
        image,bounds,found=calibrate(venue.floorplan_path,width,depth,bounds)
        obstacles.extend(found)
        path=Path(out_dir)/"calibrated-plan.png"
        path.parent.mkdir(parents=True,exist_ok=True)
        image.save(path)
        venue.floorplan_path=str(path)
    changes=arrange(plan.points,obstacles,width,depth)
    solids=list(obstacles)
    for p in plan.points:
        if p.height_m>venue.ceiling_m and venue.venue_type!="outdoor_plaza":
            raise ValueError(p.name+" 超过净高")
        if p.category=="floor":continue
        x,y,r,b=rect(p)
        if "门头" in p.name:
            solids.extend([(x,y,x+.35,b),(r-.35,y,r,b)])
        else:solids.append(rect(p))
    for flow in plan.flows:
        width_request=max(1.8,flow.min_aisle_width_m)
        for target in sorted({width_request,1.8},reverse=True):
            try:
                flow.waypoints_m=route(flow.waypoints_m,solids,width,depth,target)
                flow.min_aisle_width_m=target
                break
            except ValueError:
                if target==1.8:raise
        if flow.kind=="vip_exit":
            flow.name="场内后勤参考路线"
    from .planner import validate_spatial_layout
    checks=validate_spatial_layout(venue,plan.points,plan.flows)
    if not checks["passed"]:
        raise ValueError("调整后仍存在空间冲突")
    checks.update(plan_bounds_px=bounds,obstacles_m=obstacles,moves=changes,
                  route_resolution_m=.2,inside_paths_only=True)
    plan.spatial_checks=checks
    from .axon import draw
    Path(out_dir).mkdir(parents=True,exist_ok=True)
    draw(plan,Path(out_dir)/"06_walk.svg")
    plan.design_summary=[
        f"{venue.venue_name}，{width:g} × {depth:g} 米，按 {venue.guest_count} 人需求排布。",
        f"识别及指定 {len(obstacles)} 处避让区，移动 {len(changes)} 个点位。图中路线为场内建议，需现场确认入口和通行条件。",
        "物料按点位编号核对。实际出口、净高、承重和疏散条件应由场地方复核。"]
    return plan
