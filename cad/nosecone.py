"""모형 로켓 노즈콘: 접선 오자이브(tangent ogive), 속이 빈 3D 프린트용.

어깨(shoulder)를 몸통 튜브 안에 끼우는 방식. 기본값은 지름 24.8mm 튜브(BT-50)에 맞춤.
숫자를 바꾸고 `cad run cad/nosecone.py`로 다시 만들면 된다.
"""
import math

import build123d as bd
from cad import model

BODY_OD = model.param("body_od", 24.8, min=10, max=100, unit="mm")        # 몸통 튜브 바깥 지름
BODY_ID = model.param("body_id", 24.1, min=8, max=98, unit="mm")          # 몸통 튜브 안 지름
LENGTH = model.param("length", 75.0, min=20, max=300, unit="mm")          # 노즈콘 길이(끝~어깨)
SHOULDER = model.param("shoulder", 20.0, min=5, max=60, unit="mm")        # 튜브에 들어가는 길이
WALL = model.param("wall", 1.2, min=0.8, max=4, unit="mm")                # 벽 두께
FIT = model.param("fit", 0.2, min=0, max=0.6, unit="mm")                  # 어깨 지름 여유


def ogive_solid(r, rs, length, shoulder, z0=0.0):
    """어깨(반지름 rs, 높이 z0~shoulder) 위에 반지름 r, 길이 length인 접선 오자이브를 얹은 회전체."""
    # 접선 오자이브는 원호: 반지름 rho = (R² + L²) / 2R
    rho = (r * r + length * length) / (2 * r)
    zm = shoulder + length / 2
    rm = math.sqrt(rho * rho - (length / 2) ** 2) + r - rho
    tip = bd.Vector(0, 0, shoulder + length)
    edges = [
        bd.Line((0, 0, z0), (rs, 0, z0)),
        bd.Line((rs, 0, z0), (rs, 0, shoulder)),
        bd.Line((rs, 0, shoulder), (r, 0, shoulder)),
        bd.ThreePointArc((r, 0, shoulder), (rm, 0, zm), tip),
        bd.Line(tip, (0, 0, z0)),
    ]
    return bd.revolve(bd.make_face(bd.Wire(edges)), bd.Axis.Z)


def nosecone_body(od, id_, length, shoulder, wall, fit):
    r = od / 2
    rs = id_ / 2 - fit / 2
    outer = ogive_solid(r, rs, length, shoulder)
    # 안쪽 빈 공간: 바닥은 뚫리고(z0 < 0), 끝 부분은 벽 두께의 3배만큼 꽉 채움
    inner = ogive_solid(r - wall, rs - wall, length - 3 * wall, shoulder, z0=-1.0)
    body = outer - inner
    body.label = "nosecone"
    body.color = "#e8e8e8"
    return body


@model
def nosecone():
    return nosecone_body(BODY_OD, BODY_ID, LENGTH, SHOULDER, WALL, FIT)


if __name__ == "__main__":
    nosecone()
