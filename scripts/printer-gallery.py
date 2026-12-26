"""Build original, approximate family portraits. These are not hardware or slot specifications.
blender -b --factory-startup -t 3 -P scripts/printer-gallery.py [-- p2s a1-mini]
For the interactive models install gltfpack 1.3.0 on PATH and append -- --glb [p2s a1-mini].
Share geometry and material definitions with the H3C illustration.
"""
from pathlib import Path
import runpy
import sys
import shutil
import subprocess
import tempfile
import bpy

lib=runpy.run_path(str(Path(__file__).with_name('h3c-studio.py')))
globals().update({name:value for name,value in lib.items() if not name.startswith('_')})
dest=out/'printers'
dest.mkdir(exist_ok=True)
scene.render.resolution_x=800
scene.render.resolution_y=800
scene.render.image_settings.file_format='WEBP'
scene.render.image_settings.quality=92
scene.render.image_settings.color_mode='RGBA'
scene.cycles.samples=16
scene.cycles.max_bounces=4
titan=mat('Titanium','87888c',.37,.55)
grey=mat('Graphite','33343a',.36,.36)
body=mat('Bone','e7e7e4',.32,.2)
highlight=mat('Trim','ff5c21',.23)
paper=mat('Paper','fcfaf8',.36)
graphite=mat('Frame','484950',.28,.36)
green=mat('Gantry light','b0f7e8',.35,0,1,1.7)

def illumination(h,width,dist):
    def aim(o,pt):
        o.rotation_euler=(Vector(pt)-o.location).to_track_quat('-Z','Y').to_euler()
    def lamp(x,y,z,energy,w,d,target):
        bpy.ops.object.light_add(type='AREA',location=(x,y,z))
        o=bpy.context.object
        o.data.shape='RECTANGLE'
        o.data.energy=energy*1e6
        o.data.size=w
        o.data.size_y=d
        aim(o,target)
    lamp(-690,-1350,1480,28,1220,540,(0,0,h/2))
    lamp(1080,-500,1690,9,1020,563,(0,0,h/2))
    lamp(209,1100,1145,29,780,1000,(0,0,h*.64))
    lamp(-1250,-525,539,23,130,840,(0,0,h*.52))
    lamp(560,200,2100,21,1080,720,(0,0,h))
    lamp(-1180,-1650,427,2.6,124,1550,(0,0,h*.56))
    if dist<.3:
        lamp(0,-107,418,.32,300,57,(0,0,218))
        lamp(0,-238,438,.205,294,35,(0,-194,369))
    bpy.ops.object.camera_add(location=(.43*width*5,-.90*width*5,(h/2)+dist*width*5))
    camera=bpy.context.object
    scene.camera=camera
    camera.data.lens=175
    camera.data.clip_end=10000
    aim(camera,(0,0,h*.485))

def screen(x,y,z,scale=1,mono=False):
    arm=bpy.data.objects.new('Mount',None)
    scene.collection.objects.link(arm)
    arm.location=(x,y,z)
    arm.rotation_euler=(math.radians(-18),0,0)
    arm.scale=(scale,scale,scale)
    def face(m,x,z,w,h,d):
        ob=box(m,x,-d,z,w,1.1,h,.35)
        ob.parent=arm
    box(shell,x,y+16,z,71*scale,31*scale,27*scale,4)
    box(black,0,0,0,132,14,74,4).parent=arm
    if mono:
        face(panel,-20,0,76,59,8)
        for i in range(5):
            face(white,-34,18-9*i,35+i*3,2,9)
        for a,b in [(30,0),(46,0),(38,8),(38,-8),(38,0)]:
            rod(grey,(a,-8,b),(a,-10,b),3.9).parent=arm
        return
    face(lcd,0,0,125,67,8)
    face(panel,-50,0,17,62,9)
    for i in range(4):
        face(white,-50,19-i*13,6,6,10)
    for i in range(3):
        face(panel,7,18-i*19,91,16,9)
        face(blue,-18,19-i*19,22,1.1,10)
        face(white,-15,15-i*19,27,1.1,10)
        face(sage,44,18-i*19,5,4,10)

def head(x,y,z,m,count=1):
    box(dark,x,y+19,z,77,58,86,5)
    box(m,x,y-20,z,71,53,77,7)
    rod(black,(x,y-48,z+3),(x,y-44,z+3),25,32)
    for k in range(9):
        a=2*pi*k/9
        ob=box(panel,x+14*cos(a),y-49,z+3+14*sin(a),21,2,6,1)
        ob.rotation_euler[1]=.36-a
    rod(grey,(x,y-52,z+3),(x,y-48,z+3),9,24)
    for k in range(count):
        px=x+(k-(count-1)*.5)*30
        box(black,px,y-21,z-44,26,33,19,3)
        rod(brass,(px,y-21,z-61),(px,y-21,z-50),4,10)
    box(blue,x,y-40,z-40,15,2,2)
    for a in [-1,1]:
        rod(steel,(x+29*a,y-46,z+29),(x+29*a,y-48,z+29),2,10)

def bed(z,wide=310):
    box(dark,0,-20,z-15,wide+9,wide,22,4)
    box(steel,0,-20,z-2,wide+6,wide,6,2)
    box(gold,0,-20,z+2,wide,wide-2,3,.9)
    box(black,0,-wide/2-19,z+2,57,14,2)
    box(blue,0,-wide/2-21,z-9,wide-10,2,2)

def rear_panel(w,d,h):
    # Illustrative cabinet detailing for views absent from the front portrait.
    # No labels, port assignments, access codes or machine identifiers.
    panel_y=d-1
    for side in (-1,1):
        for z in (74,h-78):
            rod(black,(side*(w-56),d-5,z),(side*(w-56),d,z),5,12)
            rod(grey,(side*(w-56),d,z),(side*(w-56),d+1,z),3,6)
    x,z=w-101,h-147
    box(panel,x,panel_y,z,110,8,110,5)
    rod(black,(x,d+3,z),(x,d+6,z),46,32)
    rod(grey,(x,d+6,z),(x,d+8,z),13,16)
    for level in range(-6,7):
        y=level*7
        box(panel,x,d+9,z+y,2*math.sqrt(47**2-y**2),4,2)
    for i in range(18):
        box(black,-w+62+i*6,panel_y,94,3,7,55)
    box(shell,w-98,panel_y,78,82,9,34,2)
    box(black,w-110,d+3,78,37,4,25,1)
    box(grey,w-76,d+4,78,16,4,22)
    box(shell,-w+98,panel_y,h-97,86,9,48,4)
    for index in range(4):
        box(grey,-w+68+index*19,d+5,h-97,13,5,22,1)
    for i in range(2):
        wire(rubber,[(-w+80+i*18,d,h-118),(-w+80+i*18,d+17,h-156),(-w+107+i*20,d+19,h-194),(-w+172+i*11,d-3,h-206)],3.4)

def open_printer(mini,large=False):
    # Cantilever mini, full-width gantry for the larger A1.
    floor=314 if mini else (513 if large else 413)
    L=172 if mini else (249 if large else 205)
    H=362 if mini else (521 if large else 460)
    C=258 if mini else (365 if large else 325)
    for x in [-121,120]:
        for y in [-134,120]:
            box(black,x,y,6,47,48,12,5)
    box(grey,0,0,17,floor,363,23,8)
    box(body,0,0,39,floor,368,38,10)
    box(shell,0,-10,55,110,341,10,4)
    for x in [-40,40]:
        rod(steel,(x,-176,67),(x,143,67),7,24)
    box(grey,0,0,78,127,146,31,4)
    bed(114,226 if mini else (364 if large else 297))
    for x in ([L] if mini else [-L,L]):
        box(body,x,65,55,73,95,89,12)
        box(steel,x,65,H*.5+55,52,69,H-63,4)
        box(body,x,59,H+1,58,81,41,6)
        rod(panel,(x,26,75),(x,26,H),6,24)
        box(grey,x,17,C,58,62,78,5)
        box(body,x,4,C,66,54,74,9)
        for i in range(7):
            box(panel,x+33,4+i*2,C+18-i*6,.7,18,2)
    if not mini:
        box(body,0,60,H,L*2+4,57,42,6)
        if large:
            box(grey,0,27,H,2*L-66,11,33,3)
            label(white,'Bambu Lab',159,20,H,11)
            for x in [-137,137]:box(body,x,94,76,42,102,46,6)
        box(grey,0,65,H-23,346,51,9,2)
    box(steel,0,-5,C,2*L+20,43,50,3)
    box(shell,0,-28,C,2*L,4,16,1)
    for z in [C-18,C+18]:
        rod(steel,(-L,-30,z),(L,-30,z),5,16)
    box(body,-L,-4,C,30,69,64,6)
    head(-34,-44,C,graphite if large else body)
    box(highlight,-34,-97,C+4,14,4,14,2)
    for i in range(2 if mini else 4):
        x=-43+i*6
        wire(white,[(x,-46,C+39),(x,-33,C+81),(29+i*7,4,H+50),(113+i*8,57,H+44),(L,91,H-8)],2.8)
    wire(rubber,[(-32,-20,C+34),(-13,14,H+8),(L-23,53,H+26),(L+34,64,C),(L+17,65,87)],5)
    screen(L-53,-176,66,.59 if mini else (1.15 if large else .87))
    label(dark,'A1 mini' if mini else ('A2L' if large else 'A1'),-89,-184.6,39,13)
    illumination(H+57,584 if mini else (785 if large else 690),.36)
    if interactive:
        for k in range(15):
            box(panel,-125+k*5,184,40,2,2,18)
        box(black,74,184,40,51,4,24,1)
        box(panel,64,187,40,22,3,14,1)
        box(grey,90,187,40,10,3,14)
        for x in ([L] if mini else [-L,L]):
            for z in [C-22,C+22]:
                rod(panel,(x,44,z),(x,101,z),4,8)
        for x in (-40,40):
            for y in (-45,45):
                box(steel,x,y,90,24,16,16,2)


def enclosure(model):
    h2=model.startswith('h2')
    h3=model=='p3c'
    x1=model.startswith('x1')
    p1=model.startswith('p1')
    hollow=model=='p1p'
    isGeneric=model=='generic'
    alloy=(silver if h2 or x1 else grey if p1 else titan)
    if model in ('h2d-pro','x1e'):alloy=graphite
    if model=='x2d':alloy=silver
    W=244 if h2 else 203
    H=560 if h2 else 490
    D=253 if h2 else 210
    if interactive:rear_panel(W,D,H)
    box(black,0,0,10,W*2-8,D*2-9,18,6)
    box(alloy,0,0,28,W*2,D*2,25,5)
    box(dark,0,0,49,W*2-25,D*2-15,19,5)
    box(grey,0,D-14,H/2,W*2-23,22,H-31,6)
    box(shell,0,D-27,H/2,W*2-65,5,H-52,2)
    if not hollow:box(dark,0,0,H-41,W*2-20,D*2-15,18,5)
    box(alloy,0,-D+15,H-26,W*2-43,31,51,3)
    if not hollow:box(shell,0,0,H-6,W*2-33,D*2-19,9,2)
    if not hollow:box(tint,0,0,H+1,W*2-60,D*2-53,7,3)
    for a in [-1,1]:
        x=a*(W-15)
        if not hollow:
            box(alloy,x,0,H/2+4,31,2*D,H-7,11)
        for b in [-1,1]:
            box(alloy,x,b*(D-16),H/2+5,29,31,H-12,8)
            rod(steel,(a*(W-47),b*(D-56),53),(a*(W-47),b*(D-56),H-55),6,16)
            if hollow:
                for y in range(3):
                    box(black,x,b*(D-32)+y*3,H/2,21,1,H-135)
        if hollow:
            box(alloy,x,0,H-30,31,D*2-23,61,4)
        box(shell,a*(W-34),-D+6,H/2,7,6,H-70,1)
        box(grey,a*(W-41),0,H-85,13,D*2-79,25,3)
        for i in range(12):
            box(dark,78*a+4*i,D-34,204,2,15,243)
    if not hollow:
        box(black,0,-D+6,H-55,W*2-58,9,10)
        box(black,0,-D+6,42,W*2-58,10,13)
        geom(glass,[(-W+28,-D,42),(W-28,-D,42),(W-28,-D,H-55),(-W+28,-D,H-55)],[(0,1,2,3)])
        if model in ('p2s','x2d'):
            box(black,W-28,-D-9,H/2,53,25,15,5)
            box(steel,W-28,-D-24,H/2,49,6,13,2)
        else:
            box(black,W-41,-D-13,H/2,14,30,94,5)
            box(panel,W-41,-D-29,H/2,11,4,87,1)
        for z in [74,H-94]:
            box(panel,-W+34,-D-1,z,12,12,47,2)
        if h2:
            box(shell,W,0,H-83,5,2*D-62,119,2)
            label(white,'Bambu Lab',W+3,0,H-51,10,True)
            for k in range(16):
                box(panel,W+3,-D+51+k*6,H-60,1,4,37)
        if p1:
            for j in range(22):
                box(black,W+.6,D-59-j*7,92,1,4,78)
        if not h2 and not isGeneric:
            label(dark,'Bambu Lab',W+1,0,H*.49,22,True)
        if model=='x1c':
            for k in range(19):
                box(grey,W+1,D-59-k*7,79,1.6,3,49)
    if not isGeneric:
        label(white if p1 else dark,model.upper().replace('-',' '),W-94,-D-1,H-23,16)
    if x1 or h2: box(panel,0,-D-1,H-42,2*W-70,1,2)
    bed(181 if h2 else 161,361 if h2 else 291)
    for y in [-64,-107]:
        rod(steel,(-W+30,y,H-99),(W-30,y,H-99),5,24)
        box(dark,0,y+8,H-87,2*W-61,18,15,3)
    box(blue,0,-D+21,H-56,W*2-101,5,3)
    screen(-W+97,-D-23,H-20,.78 if p1 else 1.04,p1)
    if not h3:
        head(31,-121,H-109,grey if h2 or p1 else ivory,2 if (h2 and model!='h2s') or model=='x2d' else 1)
        wire(rubber,[(42,-101,H-68),(55,-93,H-33),(W-69,83,H-37),(W-62,125,H-80)],5)
    if h3:
        for i in range(7):
            x=(i-3)*44
            box(black,x,-D+44,H-98,42,63,73,4)
            box(panel,x,-D+11,H-95,36,6,61,2)
            box(dark,x,-D+6,H-93,31,4,51,1)
            box(blue,x+10,-D+3,H-110,4,1,7)
            box(panel,x,-D+31,H-136,31,32,16,3)
            rod(brass,(x,-D+31,H-150),(x,-D+31,H-136),4)
            wire(rubber,[(x,-133,H+5),(x,-112,H+57),(x*.63,-30,H+93),(x*.3,66,H+130)],3)
    if model=='h2c':
        for i in range(6):
            x=(i-2.5)*42
            box(panel,x,-D+35,H-89,40,57,61,5)
            box(blue,x+9,-D+5,H-105,4,3,6)
    if h3 or model in ('p2s','x2d') or h2:
        ams(H,h3)
        hh=H+(367 if h3 else 233)
        illumination(hh,hh*1.17,.16)
    else:
        illumination(H,662,.229)

def ams(h,tall):
    base=h+132 if tall else h+12
    def band(m,levels):
        vs=[]
        for z,w,d,r in levels:
            for i,(a,s) in enumerate([(1,1),(-1,1),(-1,-1),(1,-1)]):
                for j in range(7):
                    t=(i+j/6)*pi/2
                    vs.append((a*(w/2-r)+r*cos(t),s*(d/2-r)+r*sin(t),base+z))
        n=28
        fs=[(k*n+i,k*n+(i+1)%n,k*n+(i+1)%n+n,k*n+i+n) for k in range(len(levels)-1) for i in range(n)]
        geom(m,vs,fs,smooth=True)
    if tall:
        band(glass,[(-131,395,403,17),(-48,376,331,17),(-21,375,333,20),(26,394,405,19)])
        box(panel,0,147,h+65,342,19,130,4)
    else:
        box(panel,0,0,h+6,331,211,16,4)
    w=197 if tall else 182
    d=201 if tall else 126
    box(shell,0,0,base+25,w*2-12,d*2-11,63,17)
    band(shell if tall else smoke2,[(7,2*w-19,2*d-24,22),(60,2*w,d*2,17),(101,w*2,d*2,14)])
    box(black,0,0,base+97,w*2,d*2,9,4)
    box(dark,0,-d,base+100,168,13,16,4)
    label(white,'AMS 3P' if tall else 'AMS 2 Pro',122,-d-3,base+83,10)
    for i,c in enumerate(['dadbd6','3867bc','79a788','f26b33']):
        y=-d+113
        x=(i-1.5)*82
        z=base+111
        material=filaments[i] if interactive else mat('Filament',c)
        rod(material,(x-36,y,z),(x+36,y,z),94,64)
        if not interactive:
            for k in range(18):
                px=x-33+k*4
                rod(material,(px,y,z),(px+1,y,z),94.6,48)
        for a in [-1,1]:
            rod(ivory,(x+a*35,y,z),(x+a*39,y,z),100,64,1)
            rod(grey,(x+a*38,y,z),(x+a*40,y,z),29,25)
        if not tall:
            box(shell,x,-d,base+57,61,21,54,5)
            box(graphite,x,-d-12,base+65,41,7,26,2)
            box(highlight,x,-d-16,base+73,11,3,12)
    levels=[(100,w*2,d*2,14)]
    for j in range(14):
        t=j*pi/28
        levels.append((113+113*sin(t),w*2-9*(1-cos(t)),2*d-197*(1-cos(t)),13))
    band(smoke2 if tall else smoke,levels)
    box(smoke,0,0,base+226,w*2-12,d*2-181,2)
    if tall:box(panel,0,100,base+132,341,121,160,17)

models=['a1-mini','a1','p3c','p2s','p1s','p1p','x1','x1e','x1c','h2d','h2d-pro','h2s','h2c','generic','a2l','x2d']
args=sys.argv[sys.argv.index('--')+1:] if '--' in sys.argv else []
interactive='--glb' in args
selected=[m for m in args if m!='--glb']
if interactive:
    packer=shutil.which('gltfpack')
    if not packer:raise RuntimeError('gltfpack required for --glb (see docs/catalog.md)')
    models.remove('generic')
    filaments=[mat('Filament'+str(i+1),c) for i,c in enumerate(['dadbd6','3867bc','79a788','f26b33'])]

def interactive_model(model):
    # Bake transforms (including the tilted LCD) before batching by material.
    # Keep the illustrated camera for the initial pose. No lights, paths, texture dependencies
    # or annotation extras. Quantized attributes are read directly by Three.
    bpy.ops.object.select_all(action='DESELECT')
    for ob in scene.objects:
        if ob.type not in ('MESH','CURVE','FONT'):continue
        for mod in ob.modifiers:
            if mod.type=='BEVEL':mod.segments=2 if mod.width>=3 else 1
        if ob.type=='CURVE':ob.data.resolution_u=6
        if ob.type=='FONT':ob.data.resolution_u=3
        ob.select_set(True)
    bpy.context.view_layer.objects.active=next(o for o in scene.objects if o.select_get())
    bpy.ops.object.convert(target='MESH')
    bpy.ops.object.parent_clear(type='CLEAR_KEEP_TRANSFORM')
    bpy.ops.object.transform_apply(location=True,rotation=True,scale=True)
    groups={}
    for ob in scene.objects:
        if ob.type=='MESH':
            groups.setdefault(ob.data.materials[0].name,[]).append(ob)
    for name,parts in groups.items():
        bpy.ops.object.select_all(action='DESELECT')
        for ob in parts:ob.select_set(True)
        bpy.context.view_layer.objects.active=parts[0]
        if len(parts)>1:bpy.ops.object.join()
        parts[0].name='Group_'+name
        parts[0].data.name='Part_'+name
    with tempfile.TemporaryDirectory() as work:
        raw=Path(work)/'raw.glb'
        done=Path(work)/(model+'.glb')
        bpy.ops.export_scene.gltf(filepath=str(raw),export_format='GLB',export_texcoords=False,export_yup=True,export_cameras=True)
        subprocess.run([packer,'-i',str(raw),'-o',str(done),'-vp','16','-km'],check=True)
        if done.stat().st_size>512*1024:raise ValueError(f'{model}: interactive portrait exceeds budget')
        shutil.copyfile(done,dest/done.name)

for model in (selected or models):
    if model not in models:raise ValueError(model)
    bpy.ops.object.select_all(action='SELECT')
    bpy.ops.object.delete(use_global=False)
    if model.startswith('a'):open_printer(model=='a1-mini',model=='a2l')
    else:enclosure(model)
    if interactive:
        interactive_model(model)
    else:
        scene.render.filepath=str(dest/(model+'.webp'))
        bpy.ops.render.render(write_still=True)
