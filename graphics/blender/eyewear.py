"""Fitted eyewires based on Humanoit src/clothing/night/glasses.js.
MIT, Avetis Zakharyan and Humanoit contributors (assets/vendor/humanoit-LICENSE.txt).
Use millimetre contours in the eye frame. Opaque bevels share the existing
accessory mesh. The web renderer fits clear lenses to these bevels at load time.
"""
from math import sqrt
from mathutils import Vector


def spectacles(part, name, skull):
    round_frame = name == 'max'
    pigment = '483125' if round_frame else '172940'
    bridge = skull.data.vertices[168].co
    depth = -bridge.y*1000+5.2
    # Follow the rise of the nasal saddle. Wrap toward the temple and
    # tip the lower edge back toward the cheek.
    def point(side, x, h, z=0):
        drop = (.38*side+.22)*(x/74)**2
        return Vector((side*x, -20-depth-.17*h+.00155*x*x-z, 1650+h-drop))*.001

    # The upper eyewire widens near the hinge. Each cubic runs tangentially
    # into the next. Nina wears a chamfered panto frame, Max a round one.
    if round_frame:
        path = [(11,-4), (11,11),(21,19),(39,19),
                (57,19),(68,13),(68,-3), (68,-19),(56,-31),(40,-31),
                (24,-31),(11,-20),(11,-4)]
    else:
        path = [(11,-4),(11,12),(16,15),(40,15),
                (65,15),(71,14),(69,-2), (66,-23),(61,-25),(40,-25),
                (21,-25),(14,-22),(11,-4)]
    contour = []
    for i in range(0,12,3):
        a,b,c,d = (Vector(pair) for pair in path[i:i+4])
        for j in range(6):
            u, v = j/6, 1-j/6
            contour.append(v**3*a+3*u*v*v*b+3*u*u*v*c+u**3*d)
    for side in (-1,1):
        rows = []
        for i,(x,h) in enumerate(contour):
            dx, dy = contour[(i+1)%len(contour)]-contour[i-1]
            radius = (.93 if round_frame else 1.25) + .36*(h+21)/40
            r = radius/sqrt(dx*dx+dy*dy)
            # Four bevel stations keep a thin light-catching edge on
            # either side of the channel, even in a profile view.
            row = [point(side,x-a*dy*r,h+a*dx*r,b) for a,b in
                   ((-1,-1),(-1,.88),(.72,1.19),(1,-1.12))]
            rows.append(row if side>0 else row[::-1])
        start = len(part.verts)
        part.rings(rows, pigment)
        del part.faces[-2:]
        end = start+4*(len(rows)-1)
        for j in range(4):
            k = (j+1)%4
            part.faces.append((end+j,end+k,start+k,start+j))
        pin = point(side,67,5)
        post = point(side,75,5,-2)
        part.cord([pin,post,Vector((side*.086,-.077,1.656)),
                   Vector((side*.09,-.029,1.655)),Vector((side*.088,-.012,1.642))],
                  [.002,.002,.00175,.0015,.001],pigment,5)
        part.cord([pin,post],.00225,'b99669' if round_frame else '64798d',5)
        # Keep hardware seated against the nose even on a head turn.
        part.cord([point(side,12,-3),point(side,9,-8,-4)],.0013,'a28a70',4)
    part.cord([point(1,x,h,1) for x,h in
               [(-12,4),(-9,6.5),(0,7.8),(9,6.5),(12,4)]],
              .00132 if round_frame else .00163,pigment,6)
