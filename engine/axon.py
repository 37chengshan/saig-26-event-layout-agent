"""Vector preview of the exact footprints and walk routes, with no network resources."""
from html import escape


def draw(layout, path):
    w, d = layout.venue.width_m, layout.venue.depth_m
    k = min(1090/(w+d), 540/(.45*(w+d)+4))
    def xy(x,y,z=0):
        return (600+k*(x-y-(w-d)/2),185+k*((x+y)*.45-z))
    def coords(pts):
        return " ".join("%.1f,%.1f" % xy(*p) for p in pts)
    parts=['''<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1200 800">
    <metadata>AI生成 · 布置示意 · LocalPerspective</metadata>
    <style>
    text{font-family:system-ui,sans-serif;fill:#173437}
    @media(prefers-reduced-motion:no-preference){
      .place{animation:land .42s ease-out both}
      .line{animation:walk 1.7s ease-in-out .85s both}
      @keyframes land{from{opacity:0;transform:translateY(-15px)}to{opacity:1;transform:translateY(0)}}
      @keyframes walk{from{stroke-dashoffset:1}to{stroke-dashoffset:0}}
    }
    </style><rect width="1200" height="800" fill="#f7f6ee"/>''']
    def line(pts, color, width, attr=""):
        parts.append(f'<polyline points="{coords(pts)}" fill="none" stroke="{color}" stroke-width="{width}" stroke-linejoin="round" {attr}/>')
    def label(x,y,text,size):
        parts.append(f'<text x="{x}" y="{y}" font-size="{size}">{escape(text)}</text>')
    def face(pts,c):
        parts.append(f'<polygon points="{coords(pts)}" fill="{c}" stroke="#173437" stroke-opacity=".18"/>')
    def box(x,y,r,b,z,colors):
        face([(x,b),(r,b),(r,b,z),(x,b,z)],colors[0])
        face([(r,y),(r,b),(r,b,z),(r,y,z)],colors[1])
        face([(x,y,z),(r,y,z),(r,b,z),(x,b,z)],colors[2])
    label(54,63,layout.venue.event_theme[:26],32)
    label(54,102,f"{w:g} × {d:g} 米  ·  {len(layout.points)} 组物料",18)
    label(934,60,"布置示意 · AI生成",20)
    box(0,0,w,d,-.26,["#cbcabe","#bdbcae","#fffefa"])
    for x in range(2,int(w),2):line([(x,0),(x,d)],"#e8e8dd",1)
    for y in range(2,int(d),2):line([(0,y),(w,y)],"#e8e8dd",1)
    for x,y,r,b in layout.spatial_checks["obstacles_m"]:
        box(x,y,r,b,2.4,["#9fa7a8","#67777a","#bbc3c4"])
    for i,f in enumerate(layout.flows):
        line(f.waypoints_m,f.color_hex,4,'pathLength="1" stroke-dasharray="1" class="line"')
        offset=50+375*i
        parts.append(f'<circle cx="{offset}" cy="753" r="6" fill="{f.color_hex}"/>')
        label(offset+16,760,f"{f.name} · {f.min_aisle_width_m:g} m",17)
    for i,p in enumerate(sorted(layout.points,key=lambda p:p.x_m+p.y_m)):
        if p.category=="floor":continue
        x,y,z=p.x_m,p.y_m,p.height_m
        r,b=x+p.footprint_w_m,y+p.footprint_d_m
        hue=["#bc5940","#873b30","#e19868"] if p.category in ["stage","checkin"] else ["#347972","#255656","#89b9a5"]
        parts.append(f'<g class="place" style="animation-delay:{i*.065}s">')
        if "门头" in p.name:
            for a in (x,r-.35):box(a,y,a+.35,b,z,hue)
            face([(x,b,z),(r,b,z),(r,b,z-.55),(x,b,z-.55)],hue[0])
        elif p.category=="booth":
            for n in range(p.qty):
                box(x,y+n*(b-y)/p.qty,r,y+(n+1)*(b-y)/p.qty-.1,2.4,hue)
        else:box(x,y,r,b,z,hue)
        u,v=xy((x+r)/2,(y+b)/2,2.4 if p.category=="booth" else z)
        label(round(u-18),round(v-14),p.point_id,16)
        parts.append('</g>')
    path.write_text("".join(parts)+"</svg>",encoding="utf-8")
