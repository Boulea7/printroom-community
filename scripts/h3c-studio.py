"""Generate original Printroom equipment illustration.
blender -b -t 4 --factory-startup -P scripts/h3c-studio.py
References: https://bambulab.cn/zh-cn/h3c/specs and H3C product photos.
All geometry in mm. Illustration only, never use for manufacturing.
"""
import math
from pathlib import Path
import sys

import bpy
from mathutils import Vector

out = Path(__file__).resolve().parents[1] / 'public'
preview = '--draft' in sys.argv
bpy.ops.wm.read_factory_settings(use_empty=True)
scene = bpy.context.scene
scene.render.engine = 'CYCLES'
scene.cycles.samples = 12 if preview else 56
scene.cycles.use_denoising = True
scene.cycles.transparent_max_bounces = 24
scene.cycles.max_bounces = 5
scene.render.resolution_x,scene.render.resolution_y = (624,832) if preview else (1152,1536)
scene.render.resolution_percentage = 100
scene.render.film_transparent = True
scene.view_settings.view_transform = 'AgX'
scene.view_settings.look = 'AgX - Medium High Contrast'
scene.world = bpy.data.worlds.new('Studio')
scene.world.use_nodes = True
scene.world.node_tree.nodes['Background'].inputs[0].default_value=(.74,.78,.86,1)
scene.world.node_tree.nodes['Background'].inputs[1].default_value=.36
pi=math.pi
sin,cos=math.sin,math.cos

def mat(name,c,r=.32,m=0,opacity=1,emission=0):
    a=bpy.data.materials.new(name)
    a.use_nodes=True
    rgb=tuple(pow(int(c[i:i+2],16)/255,2.2) for i in [0,2,4])
    p=a.node_tree.nodes.get('Principled BSDF')
    p.inputs['Base Color'].default_value=(*rgb,1)
    p.inputs['Roughness'].default_value=r
    p.inputs['Metallic'].default_value=m
    p.inputs['Alpha'].default_value=opacity
    if opacity<1:
        a.surface_render_method='BLENDED'
        p.inputs['Specular IOR Level'].default_value=.94
        p.inputs['Coat Weight'].default_value=.65
        p.inputs['Coat Roughness'].default_value=.1
    if emission:
        p.inputs['Emission Color'].default_value=(*rgb,1)
        p.inputs['Emission Strength'].default_value=emission
    return a

silver=mat('Silver aluminium','c1c2c4',.35,.71)
steel=mat('Steel','afb6bf',.21,.83)
gold=mat('Bed','82735b',.63,.73)
dark=mat('Anodized','24252a',.33,.63)
shell=mat('ABS','17181a',.4,.08)
panel=mat('Moulding','383a40',.35,.35)
black=mat('Gasket','0a0b0f',.55)
rubber=mat('Lines','16161a',.65)
glass=mat('Glass','10141a',.11,.15,.43)
smoke=mat('Lid','12131a',.12,.14,.29)
smoke2=mat('Side','0c0f14',.19,.34,.77)
tint=mat('Visor','212328',.17,.51,.85)
lcd=mat('LCD','11151d',.15,.12)
blue=mat('LED','b2defc',.23,.05,1,2)
sage=mat('LED-green','56c49e',.4,0,1,1.5)
white=mat('Ink','d9d9da')
ivory=mat('Spool polymer','e0dfdc',.46)
brass=mat('Nozzle','b78a49',.22,.7)

def geom(m,vs,fs,bevel=0,smooth=False):
    data=bpy.data.meshes.new(m.name)
    data.from_pydata(vs,[],fs)
    data.update()
    o=bpy.data.objects.new(m.name,data)
    scene.collection.objects.link(o)
    data.materials.append(m)
    if smooth or bevel:
        for f in data.polygons: f.use_smooth=True
    if bevel:
        b=o.modifiers.new('Edge radius','BEVEL')
        b.width=bevel
        b.segments=3
        b.harden_normals=True
        o.modifiers.new('Normals','WEIGHTED_NORMAL')
    return o

def box(m,x,y,z,w,d,h,b=0):
    points=[(a*w/2,f*d/2,g*h/2) for g in [-1,1] for a,f in [(-1,-1),(1,-1),(1,1),(-1,1)]]
    faces=[(3,2,1,0),(4,5,6,7)]+[(i,(i+1)%4,(i+1)%4+4,i+4) for i in range(4)]
    o=geom(m,points,faces,b)
    o.location=(x,y,z)
    return o

def rod(m,p1,p2,r=1,n=16,b=0):
    p1,p2=Vector(p1),Vector(p2)
    axis=p2-p1
    q=axis.to_track_quat('Z','Y')
    vs=[q @ Vector((r*cos(i*2*pi/n),r*sin(i*2*pi/n),a))+p1 for a in [0,axis.length] for i in range(n)]
    fs=[(i,(i+1)%n,(i+1)%n+n,i+n) for i in range(n)]+[tuple(range(n-1,-1,-1)),tuple(range(n,2*n))]
    o=geom(m,vs,fs,b,True)
    for f in list(o.data.polygons)[-2:]: f.use_smooth=False
    return o

def wire(m,points,r):
    crv=bpy.data.curves.new(m.name,'CURVE')
    crv.dimensions='3D'
    crv.resolution_u=12
    crv.bevel_depth=r
    crv.bevel_resolution=1
    spline=crv.splines.new('BEZIER')
    spline.bezier_points.add(len(points)-1)
    for pt,co in zip(spline.bezier_points,points):
        pt.co=co
        pt.handle_left_type=pt.handle_right_type='AUTO'
    ob=bpy.data.objects.new(m.name,crv)
    scene.collection.objects.link(ob)
    ob.data.materials.append(m)
    return ob

def label(m,txt,x,y,z,size,side=False):
    ft=bpy.data.curves.new('Type','FONT')
    ft.body=txt
    ft.size=size
    ft.resolution_u=4
    ft.align_x='CENTER'
    ft.align_y='CENTER'
    ob=bpy.data.objects.new('Type',ft)
    scene.collection.objects.link(ob)
    ob.location=(x,y,z)
    ob.rotation_euler=(pi/2,0,pi/2 if side else 0)
    ft.materials.append(m)
    return ob

if __name__ == '__main__':
    # A shallow, directional satin finish. The same grain is procedural in WebGL.
    satin=silver.node_tree
    bsdf=satin.nodes.get('Principled BSDF')
    bsdf.inputs['Anisotropic'].default_value=.34
    coordinates=satin.nodes.new('ShaderNodeTexCoord')
    stretch=satin.nodes.new('ShaderNodeVectorMath')
    stretch.operation='MULTIPLY'
    stretch.inputs[1].default_value=(6,6,354)
    noise=satin.nodes.new('ShaderNodeTexNoise')
    noise.inputs['Scale'].default_value=2.8
    noise.inputs['Detail'].default_value=1.3
    grain=satin.nodes.new('ShaderNodeMapRange')
    grain.inputs['To Min'].default_value=.22
    grain.inputs['To Max'].default_value=.51
    satin.links.new(coordinates.outputs['Generated'],stretch.inputs[0])
    satin.links.new(stretch.outputs[0],noise.inputs['Vector'])
    satin.links.new(noise.outputs['Fac'],grain.inputs['Value'])
    satin.links.new(grain.outputs['Result'],bsdf.inputs['Roughness'])
    door=mat('Door','15181b',.125,.21,.48)
    edge=mat('Edge','586470',.17,.66)
    amber=mat('Amber','eea342',.42,0,1,.52)
    keyline=mat('Keyline','606572',.45,.21)
    latch=mat('Latch','707478',.29,.64)
    # Base, chamber, machined door frame
    box(black,0,0,16,470,509,13,5)
    for x in [-214,214]:
        for y in [-232,232]:
            box(rubber,x,y,8,47,60,14,5)
            box(black,x,y,4,48,61,4,2)
            box(dark,x,y,14,49,62,5,1)
    box(dark,0,-265,17,462,4,4,1)
    box(silver,0,-3,29,489,533,24,5)
    box(panel,0,245,294,466,42,542,5)
    box(black,0,220,301,427,20,536,3)
    box(rubber,0,0,42,447,470,15,3)
    for a in [-1,1]:
        box(silver,224*a,0,297,45,550,574,18)
        box(shell,204*a,-2,280,13,519,486,4)
        box(silver,221*a,-254,298,34,43,560,8)
        box(dark,199*a,-243,286,7,47,490,2)
        # Recessed side grip, trim and terminal indicators
        for y in [-149,149]:
            box(black,a*229,y,13,34,201,8,2)
        geom(black,[(a*246.55,-87,11),(a*246.55,-68,32),(a*246.55,68,32),(a*246.55,87,11)],[(0,1,2,3)])
        box(panel,a*246.8,0,32,.7,136,2)
        for y in range(-52,60,9):
            box(dark,a*246.99,y,20,.7,3,10)
        box(panel,246.6*a,-9,481,2,435,142,1)
        # Controller vent bay
        box(black,246*a,-9,482,4,437,146,2)
        box(tint,248*a,-9,482,3,432,141,1)
        for j in range(3):
            y=44+j*52
            box(black,249.6*a,y,473,1,44,47)
            box(dark,250*a,y,473,.9,36,39)
            for b in range(4):box(panel,250.6*a,y,483-b*6,.28,25,1)
        for j in range(3):
            y=-167+j*65
            box(dark,a*249.7,y,472,1,52,27)
            box(panel,a*250.2,y-9,472,.47,22,8)
            box(black,a*250.7,y-9,472,.52,20,6)
            box(keyline,a*250.4,y+14,472,.32,4,9)
        box(black,249.9*a,103,522,1,145,30)
        for j in range(20):
            box(panel,a*250.8,39+j*6.8,522,.8,3.3,24)
        for y in [-209,192]:
            for z in [423,542]:
                rod(black,(a*249,y,z),(a*251,y,z),3.3)
                rod(panel,(a*251,y,z),(a*251.3,y,z),1.7,6)
        for i in range(9):
            box(dark,a*249.8,-189+11*i,527,.9,6,26,.4)
        for i in range(4):
            box(shell,a*249.8,-100+i*63,451,.9,48,5)
        if a>0: label(white,'Bambu Lab',251,-14,525,10,True)
        for y in [-163,175]:
            rod(steel,(a*181,y,47),(a*181,y,490),5,18)
            rod(dark,(a*193,y,47),(a*193,y,490),6)
        for i in range(13):
            box(panel,108*a+i*5,204,259,2,20,305,.6)
        for z in [78,475]:
            box(dark,a*190,0,z,15,461,13,3)
    box(silver,0,-250,550,422,51,69,3)
    box(dark,0,-250,515,408,47,4,1)
    box(black,0,-264,511,403,15,6,1)
    box(edge,0,-273,512,379,.8,.9)
    for side in [-1,1]:
        box(tint,side*205,-275.6,550,.85,.5,66)
        box(dark,side*195,-272.3,282,1.5,1,451)
    # Print chamber: motor rail, shaft collars and carriage hardware
    for a in [-1,1]:
        for y in [-163,175]:
            box(panel,a*181,y,83,28,45,48,4)
            rod(steel,(a*181,y,106),(a*181,y,124),8,16)
            box(dark,a*181,y,194,27,35,23,3)
            box(panel,a*182,y,448,24,49,65,3)
        for k in range(7):
            box(panel,a*194,-169+46*k,463,12,17,11)
        wire(black,[(a*192,189,112),(a*189,154,123),(a*183,120,156),(a*176,126,188)],4)
    for x in [-103,103]:
        box(panel,x,195,326,138,23,184,5)
        box(shell,x,182,326,132,4,176)
        for j in range(26):
            box(dark,x+j*4.8-60,178,326,1.6,5,168)
        for a in [-1,1]:
            for b in [-1,1]:rod(steel,(x+63*a,177,326+b*87),(x+63*a,180,326+b*87),1.9,8)
    label(dark,'H3C',161,-276,563,18)
    label(dark,'Bambu',123,-276,566,7)
    label(dark,'Lab',123,-276,559,7)
    # Heat exchanger and cable relief visible from the rear
    for i in range(2):
        x = 104 if i else -104
        box(shell,x,270,401,173,12,168,6)
        rod(rubber,(x,275,401),(x,282,401),74,40)
        for j in range(-8,9):
            box(panel,x,283,401+j*8.5,2*math.sqrt(74**2-(j*8.5)**2),4,3,1)
        rod(panel,(x,281,401),(x,286,401),21,32)
    for i in range(8):
        box(dark,-105,266,87+10*i,151,3,5,1)
    box(black,124,270,87,76,12,50,4)
    box(panel,108,278,87,31,5,24,2)
    box(dark,144,278,87,17,4,27,1)
    box(silver,0,269,543,293,11,34,3)
    # Print bed and gantry
    box(shell,0,4,192,358,360,28,5)
    box(steel,0,0,208,356,353,6,2)
    box(gold,0,0,212,337,332,2,.7)
    box(blue,0,-177,202,323,2,1.4)
    box(gold,0,-170,212,81,18,2)
    box(black,0,-178,197,304,2,5)
    for x in [-163,163]:
        box(panel,x,-175,204,22,15,7,1)
        rod(steel,(x,-182,202),(x,-184,202),1.7,8)
    for y in [-155,155]:
        box(latch,0,y,213.16,316,.6,.28)
        box(latch,y,0,213.16,.6,310,.28)
    for k in range(33):
        box(steel,10*(k-16),-164,213.28,.66,4 if k%5 else 8,.37)
    for i in range(6):
        box(dark,0,-125+50*i,170,322,22,16,3)
    for y in [-64,-115]:
        rod(steel,(-190,y,459),(190,y,459),5,24)
        box(dark,0,y+6,466,380,11,20,2)
    box(black,0,19,532,403,452,42,2)
    box(blue,0,-211,507,387,6,5,1)
    # Nine print tools and individual PTFE feed lines
    for i in range(9):
        x=(i-4)*41
        box(black,x,-193,470,40,66,67,4)
        box(panel,x,-223,471,37,11,58,3)
        box(dark,x,-229,471,30,2,51,1)
        box(black,x,-231,478,11,2,30,.7)
        box(blue,x+9,-231.6,454,2.4,1.5,4.1)
        box(black,x,-228,438,38,10,6,1)
        box(edge,x,-231,441,29,1,1)
        for n in range(3):
            box(panel,x-10+n*9,-230.5,488,1,1,6)
        label(keyline,str(i+1),x-7,-231,456,7)
        box(latch,x,-232,481,4,.85,12)
        box(panel,x,-232.9,479,3,.8,5)
        box(shell,x,-227,414,26,4,17,1)
        box(dark,x,-194,423,34,53,26,4)
        box(panel,x,-218,418,30,7,22,3)
        box(black,x,-223,416,12,5,19,1)
        for a in [-1,1]:
            rod(steel,(x+a*11,-218,420),(x+a*11,-225,420),2.4)
            box(steel,x+a*15,-215,425,2,15,17)
            box(latch,x+a*11,-230,422,3,4,17,1)
            rod(steel,(x+11*a,-233,416),(x+11*a,-230,416),2,10)
        box(dark,x,-221,404,18,16,9,1)
        box(steel,x,-230,414,5,.8,3)
        box(edge,x,-228,429,12,3,3)
        box(latch,x,-219,397,13,15,7)
        rod(brass,(x,-219,391),(x,-219,398),2,8)

        rod(dark,(x,-173,581),(x,-173,611),5,18)
        rod(steel,(x,-173,602),(x,-173,607),6,18)
        rod(rubber,(x,-173,611),(x,-173,619),4.7,12)
        rod(latch,(x,-173,611),(x,-173,614),5.1,12)
        wire(panel,[(x,-173,610),(x,-157,648),(x*.89,-85,684),(x*.45,46,720),(x*.19,87,758)],2.7)
    # Door trim, hinge and transparent shell
    box(black,0,-267,46,407,10,12,2)
    for a in [-1,1]:
        box(black,198*a,-267,281,11,11,470,2)
    for z in [70,492]:
        box(panel,-196,-277,z,12,11,46,3)
        rod(black,(-196,-280,z),(-196,-286,z),3)
    box(panel,0,-271.6,46,382,2,1.3)
    for z in [62,78,484,500]:
        rod(dark,(-196,-286,z),(-196,-288,z),3.3,12)
        rod(black,(-196,-288,z),(-196,-288.4,z),1.6,6)
    geom(door,[(-199,-272,49),(199,-272,49),(199,-272,513),(-199,-272,513)],[(0,1,2,3)])
    box(shell,190,-282,270,16,25,94,5)
    box(panel,190,-295,270,13,4,83,1)
    box(edge,183.1,-293,270,.5,4,79)
    box(black,192,-290,270,12,3,76)
    box(shell,185,-279,229,19,14,7,2)
    box(shell,185,-279,311,19,14,7,2)
    # Tilted touchscreen
    arm=bpy.data.objects.new('Screen mount',None)
    scene.collection.objects.link(arm)
    arm.location=(-135,-299,568)
    arm.rotation_euler=(math.radians(-14),0,0)
    def display(m,x,y,z,w,d,h,b=.2):
        o=box(m,x,y,z,w,d,h,b)
        o.parent=arm
    box(shell,-136,-282,563,91,29,35,7)
    display(steel,0,0,0,137,14,76,4)
    display(black,0,-5,0,135,7,74,3)
    display(lcd,0,-9,0,124,2,65)
    # Recessed capacitive panel, simple navigation glyphs and material grid.
    # The miniature display has no numeric job or temperature telemetry.
    def glyph(m,x,z,points,r=.36):
        for (a,c),(b,d) in zip(points,points[1:]):
            rod(m,(x+a,-11.8,z+c),(x+b,-11.8,z+d),r,5).parent=arm
    display(rubber,-51,-10.2,0,17,.4,64)
    grey_ui=mat('LCD cells','2d3239',.68)
    display(grey_ui,-51,-10.9,22,15,.37,10)
    display(sage,-58,-11.1,22,1,.35,10)
    glyph(white,-51,22,[(-4,0),(0,3.5),(4,0),(3,0),(3,-3),(-3,-3),(-3,0)])
    glyph(white,-51,11,[(-3,2),(3,2),(3,-3),(-3,-3),(-3,2),(-2,3),(0,3),(1,2)])
    glyph(white,-51,0,[(-4,-2),(4,-2),(3,0),(-3,0),(-3,3),(3,3),(3,0)])
    for j in range(3):
        display(keyline,-51,-11.4,-9-j*2.6,8,.55,.8,0)
        display(white,-53+(j%2)*4,-11.9,-9-j*2.6,2,.48,2,0)
    glyph(white,-51,-23,[(3*cos(t*pi/4),3*sin(t*pi/4)) for t in range(9)])
    display(white,-51,-11.7,-23,1,.37,3,0)
    for i in range(3):
        display(grey_ui,-15,-10.6,14-i*18,48,.7,16,0)
        for j in range(3):
            display(white if not j else keyline,-13+j,-11.4,17-i*18-j*3.6,15+j*2,.55,1,0)
        display(sage,4,-11.5,14-i*18,3,.65,3,0)
    glyph(amber,-31,15,[(-3,-3),(0,3),(3,-3),(-3,-3)])
    glyph(blue,-31,-4,[(-4,-1),(4,-1),(2,1),(-2,1),(-4,-1)])
    glyph(white,-31,-21,[(3*cos(t*pi/4),3*sin(t*pi/4)) for t in range(9)])
    display(grey_ui,36,-10.6,-4,47,.7,52)
    for i in range(9):
        x=21+i%3*14
        z=11-15*(i//3)
        display(lcd,x,-11.3,z,11,.5,13,0)
        display(keyline,x,-11.8,z+1,7,.33,7,0)
        display(steel,x,-12,z-4,5,.33,.7,0)
    for i in range(4):
        display(sage,49+i*2,-11.3,26+i*.5,1.2,.6,2+i,0)
    display(white,-29,-11,27,19,.6,1.2)
    display(keyline,-9,-11,27,11,.6,1.2)
    rod(black,(0,-7,35),(0,-9.5,35),1.7,10).parent=arm
    # AMS 3H shroud. Rounded corners, pinched waist and overhead dual banks.
    def band(m,levels):
        vs=[]
        for z,w,d,r in levels:
            for i,(a,s) in enumerate([(1,1),(-1,1),(-1,-1),(1,-1)]):
                for j in range(7):
                    t=(i+j/6)*pi/2
                    vs.append((a*(w/2-r)+r*cos(t),s*(d/2-r)+r*sin(t),z))
        n=28
        fs=[(k*n+i,k*n+(i+1)%n,k*n+(i+1)%n+n,k*n+i+n) for k in range(len(levels)-1) for i in range(n)]
        return geom(m,vs,fs,smooth=True)

    band(dark,[(582,478,539,25),(590,479,539,25)])
    band(glass,[(589,479,539,25),(670,466,492,20),(716,463,472,21),(738,464,478,21),(762,470,502,22)])
    band(shell,[(733,466,478,21),(755,470,506,22),(796,477,541,24),(846,479,551,19),(854,479,551,19)])
    box(shell,0,0,775,451,484,65,20)
    box(dark,0,0,819,459,518,23,8)
    box(panel,0,0,592,413,453,9,2)
    box(black,0,211,672,393,24,166,6)
    for a in [-1,1]:
        box(shell,a*211,184,669,15,25,160,4)
        wire(black,[(218*a,-250,587),(218*a,-216,734),(218*a,-229,757)],3)
        box(panel,238*a,104,849,10,277,43,5)
        box(black,244*a,104,849,5,248,21,2)
        for j in range(12):
            box(dark,a*238,-181+j*7,830,3,3,21)
    band(black,[(849,480,552,20),(852,480,553,20)])
    band(edge,[(853,479,552,20),(854,479,553,20)])
    for a in [-1,1]:
        box(dark,a*156,-275,854,88,4,10,2)
        box(panel,a*158,-277,858,84,3,1.7)
        for j in [-1,1]:
            rod(shell,(a*248,104+j*112,850),(a*250,104+j*112,850),4,10)
            rod(dark,(a*250,104+j*112,850),(a*251,104+j*112,850),2,6)
        box(edge,a*246,104,856,1.1,220,1.2)
        for t in range(7):
            box(black,a*240.1,65+12*t,825,1.6,6,21)
    box(shell,0,-279,856,227,19,19,5)
    box(dark,0,-289,858,209,3,6,1)
    label(white,'AMS  3H',158,-276,826,12)
    # Spools are illustrative, replaced by verified slot colors in live view.
    def spool(i,x,y,c):
        filament=mat('Thread'+str(i),c,.385)
        z=890
        # Continuous winding profile. No stacked, intersecting cylinders.
        n=56
        verts=[]
        faces=[]
        rings=66 if i<=5 else 40
        for k in range(rings+1):
            px=x-35+70*k/rings
            r=92.12 if k%2==0 else 93.36
            for j in range(n):
                t=2*pi*j/n
                verts.append((px,y+r*cos(t),z+r*sin(t)))
                if k:
                    a=(k-1)*n+j
                    b=(k-1)*n+(j+1)%n
                    faces.append((a,b,b+n,a+n))
        body=geom(filament,verts,faces,smooth=True)
        for e in body.data.edges:
            a,b=e.vertices
            if a//n==b//n and a//n%2==0:e.use_edge_sharp=True
        for a in [-1,1]:
            px=x+a*37
            rod(ivory,(px-2.5,y,z),(px+2.5,y,z),99,56,.7)
            rod(panel,(px,y,z),(px+a*6,y,z),29,24)
            rod(black,(px+a*5,y,z),(px+a*7,y,z),26,24)
            if (a==1 and x>110) or (a==-1 and x<-110):
                for row in range(3):
                    for q in range(24):
                        t=(q+.5*(row%2))*pi/12
                        py,pz=y+(58+13*row)*sin(t),z+(58+13*row)*cos(t)
                        o=box(panel,px+2.73*a,py,pz,.75,7,9)
                        o.rotation_euler[0]=-t
                rod(latch,(px+a*3,y,z),(px+a*4,y,z),44,36)
                rod(ivory,(px+a*4,y,z),(px+a*5,y,z),41,36)
    for i,c in enumerate(['237af1','cf3580','ffb829','2d3135','efefef']):
        spool(i+1,(i-2)*88,-166,c)
    for i,c in enumerate(['373b40','cec4b1','202327','97a09f']):
        spool(i+6,(i-1.5)*94,127,c)

    levels=[(849,478,553,21),(879,478,555,21)]
    for i in range(1,15):
        t=i*pi/30
        levels.append((880+137*sin(t),478-27*(1-cos(t)),279+276*cos(t),21))
    levels.extend([(1017,448,266,21),(1018,433,238,20)])
    band(smoke,levels)
    box(smoke,0,0,1017,432,237,1)
    for a in [-1,1]:
        geom(smoke2,[(w*a/2+2,y*d*.5,z) for z,w,d,r in levels for y in [-.85,.85]],[(2*j,2*j+1,2*j+3,2*j+2) for j in range(len(levels)-1)],smooth=True)
        box(black,a*233,25,922,9,18,147,3)
        box(dark,a*238,22,918,6,40,72,2)
    for side in [-1,1]:
        # Side lid perimeter gasket follows the curved end profile.
        for sign in [-1,1]:
            wire(dark,[(side*(w/2-4),sign*(d/2-6),z) for z,w,d,r in levels[0:-2:2]],2.5)
        box(black,side*239,22,909,4,11,104,1)
        box(edge,side*241,22,914,1,4,53)
    box(black,0,19,1016,453,15,4,2)
    box(shell,0,0,896,458,20,218,7)
    # Group objects by material for cheap GPU draws
    bpy.ops.object.select_all(action='DESELECT')
    for o in scene.objects:
        if o.type in ['MESH','CURVE','FONT']: o.select_set(True)
    bpy.context.view_layer.objects.active=next(o for o in scene.objects if o.select_get())
    bpy.ops.object.convert(target='MESH')
    bpy.ops.object.parent_clear(type='CLEAR_KEEP_TRANSFORM')
    bpy.ops.object.transform_apply(location=True,rotation=True,scale=True)
    groups={}
    for o in scene.objects:
        if o.type=='MESH':
            groups.setdefault(o.data.materials[0].name,[]).append(o)
    for name,objs in groups.items():
        bpy.ops.object.select_all(action='DESELECT')
        for o in objs:o.select_set(True)
        bpy.context.view_layer.objects.active=objs[0]
        if len(objs)>1:
            bpy.ops.object.join()
        objs[0].name='Group_'+name
        objs[0].data.name='Part_'+name

    if not preview:
        bpy.ops.export_scene.gltf(filepath=str(out/'h3c-studio.glb'),export_format='GLB',export_texcoords=False,export_yup=True)
    def aim(o,pt):
        o.rotation_euler=(Vector(pt)-o.location).to_track_quat('-Z','Y').to_euler()
    def lamp(x,y,z,scale,w,h,target,color=(1,1,1)):
        bpy.ops.object.light_add(type='AREA',location=(x,y,z))
        o=bpy.context.object
        o.data.shape='RECTANGLE'
        o.data.energy=scale*1000000
        o.data.size=w
        o.data.size_y=h
        o.data.color=color
        aim(o,target)
    lamp(-600,-1300,1710,28,1220,480,(0,0,500))
    lamp(1280,-540,1680,10,1070,600,(0,0,481),(.9,.94,1))
    lamp(210,1200,1250,28,710,1190,(0,0,490))
    lamp(-1300,-470,620,27,90,975,(0,0,680))
    lamp(560,200,2330,19,1190,560,(0,0,580))
    lamp(0,-143,498,.74,321,31,(0,0,258),(.81,.91,1))
    lamp(0,-185,726,.16,309,33,(0,-39,595),(.95,.97,1))
    lamp(0,-247,515,.25,362,12,(0,-95,409))
    lamp(-125,-114,178,.045,70,26,(0,204,164))
    lamp(0,-237,388,.25,180,54,(0,-216,479))
    lamp(-1190,-1790,506,1.3,116,1750,(0,0,507))
    lamp(-1164,-1420,190,1.85,341,1382,(0,0,255))
    lamp(70,-1610,1350,.74,389,82,(0,0,829))
    bpy.ops.object.camera_add(location=(2150,-4060,1090))
    camera=bpy.context.object
    scene.camera=camera
    camera.data.lens=138
    camera.data.clip_end=10000
    aim(camera,(0,-4,489))
    scene.render.image_settings.file_format="WEBP"
    scene.render.image_settings.quality=94
    scene.render.image_settings.color_mode="RGBA"
    scene.render.filepath=str(out.parent/".tmp"/"h3c-draft.webp" if preview else out/"h3c-studio.webp")
    bpy.ops.render.render(write_still=True)
