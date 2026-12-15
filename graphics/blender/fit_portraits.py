"""Optional offline step when a fictional crew portrait changes.

Python 3.12, mediapipe==0.10.21. Blender reads the resulting measurements,
so neither serving the site nor re-exporting the model runs inference.
"""
import ast
import json
from pathlib import Path

import cv2
import mediapipe as mp
from mediapipe.python.solutions import face_mesh_connections


DIRECTORY = Path(__file__).resolve().parent
CAST = ('mira', 'theo', 'ava', 'max', 'nina', 'jules')


def topology():
    # The Python API exposes a frozenset of individual edges. Read the
    # ordered triples from the installed, pinned source to retain winding
    # without adding triangles across the open mouths and eyelids.
    tree = ast.parse(Path(face_mesh_connections.__file__).read_text())
    assignment = next(n for n in tree.body if isinstance(n, ast.Assign)
                      and n.targets[0].id == 'FACEMESH_TESSELATION')
    edges = ast.literal_eval(assignment.value.args[0])
    triangles = []
    for index in range(0, len(edges), 3):
        (a, b), (c, d), (e, f) = edges[index:index+3]
        assert b == c and d == e and f == a
        triangles.append((a, b, d))
    assert len(triangles) == 852
    return triangles


def save(name, rows):
    text = ',\n'.join(json.dumps(row, separators=(',', ':')) for row in rows)
    (DIRECTORY / 'portraits' / (name + '.json')).write_text('[\n' + text + '\n]\n')


if __name__ == '__main__':
    save('triangles', topology())
    with mp.solutions.face_mesh.FaceMesh(static_image_mode=True, max_num_faces=1,
                                         refine_landmarks=True) as detector:
        for name in CAST:
            path = DIRECTORY.parents[1] / 'assets/lab/portraits' / (name + '.webp')
            image = cv2.imread(str(path))
            assert image.shape[:2] == (412, 412)
            result = detector.process(cv2.cvtColor(image, cv2.COLOR_BGR2RGB))
            points = result.multi_face_landmarks[0].landmark
            assert len(points) == 478
            save(name, [[round(value * 412, 2) for value in (p.x, p.y, p.z)] for p in points])
