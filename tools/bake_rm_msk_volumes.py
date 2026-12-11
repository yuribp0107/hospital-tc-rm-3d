#!/usr/bin/env python3
"""Offline generator for open-access MSK 3D MRI JPEG mosaics in rm/assets/volumes/.

Uses Python 3.12 stdlib + Pillow 13.0.0 only (no numpy).
Decodes cached NIfTI (.nii.gz) and MetaImage (.mha) volumes, reorients to canonical RAS+
(L->R, P->A, I->S), resamples trilinearly to balanced isotropic grids, normalizes intensities
with robust percentiles [p1, p99.2], and packs axial slices into grayscale JPEG mosaics.
"""

import argparse
import array
import gzip
import math
import os
import struct
import sys
import zlib
from PIL import Image, ImageDraw, ImageFont

DEFAULT_INPUT_DIR = (
    "/home/antigravity/.gemini/jetski/brain/v1/default/"
    "jetski_remote_agents_3p_devbox/de7437ce-243a-47e7-be91-430c4d4c5bf3/scratch/msk_candidates"
)
REPO_ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), ".."))
DEFAULT_OUTPUT_DIR = os.path.join(REPO_ROOT, "rm", "assets", "volumes")

VOLUME_SPECS = [
    {
        "anatomy": "knee",
        "label": "RODILLA — TotalSegmentator v3 s0475 (3.0T GRE)",
        "src_file": "ts_knee_s0475.nii.gz",
        "out_file": "knee_s0475_mosaic.jpg",
        "nx": 96,
        "ny": 180,
        "nz": 180,
        "voxel_mm": 1.0,
        "cols": 15,
        "rows": 12,
        "quality": 80,
        "localizer_fov_mm": 230,
    },
    {
        "anatomy": "cervical",
        "label": "CERVICAL — TotalSegmentator v3 s0506 (3.0T T2 SE)",
        "src_file": "ts_cervical_s0506.nii.gz",
        "out_file": "cervical_s0506_mosaic.jpg",
        "nx": 150,
        "ny": 150,
        "nz": 145,
        "voxel_mm": 1.2,
        "cols": 13,
        "rows": 12,
        "quality": 80,
        "localizer_fov_mm": 260,
    },
    {
        "anatomy": "lumbar",
        "label": "LUMBAR — SPIDER 107_t2_SPACE (1.5T 3D T2 SPACE)",
        "src_file": "spider_107_t2_SPACE.mha",
        "out_file": "lumbar_spider107_mosaic.jpg",
        "nx": 78,
        "ny": 172,
        "nz": 214,
        "voxel_mm": 1.4,
        "cols": 20,
        "rows": 11,
        "quality": 80,
        "localizer_fov_mm": 280,
    },
    {
        "anatomy": "wrist",
        "label": "MUÑECA — TotalSegmentator v3 s0461 (3.0T 3D GRE)",
        "src_file": "ts_wrist_s0461.nii.gz",
        "out_file": "wrist_s0461_mosaic.jpg",
        "nx": 156,
        "ny": 70,
        "nz": 166,
        "voxel_mm": 0.6,
        "cols": 12,
        "rows": 14,
        "quality": 82,
        "localizer_fov_mm": 160,
    },
    {
        "anatomy": "hip",
        "label": "CADERA BILAT. — TotalSegmentator v3 s0699 (3.0T GRE)",
        "src_file": "ts_hip_s0699.nii.gz",
        "out_file": "hip_s0699_mosaic.jpg",
        "nx": 180,
        "ny": 64,
        "nz": 194,
        "voxel_mm": 1.6,
        "cols": 10,
        "rows": 20,
        "quality": 82,
        "localizer_fov_mm": 300,
    },
]


def best_ras_bijection(mat3x3):
    col_norms = [math.sqrt(sum(mat3x3[r][c] ** 2 for r in range(3))) or 1.0 for c in range(3)]
    norm_m = [[mat3x3[r][c] / col_norms[c] for c in range(3)] for r in range(3)]
    perms = [
        (0, 1, 2),
        (0, 2, 1),
        (1, 0, 2),
        (1, 2, 0),
        (2, 0, 1),
        (2, 1, 0),
    ]
    best_p = max(perms, key=lambda p: sum(abs(norm_m[r][p[r]]) for r in range(3)))
    signs = [1 if mat3x3[r][best_p[r]] >= 0 else -1 for r in range(3)]
    return best_p, signs


def decode_nifti(path: str):
    with gzip.open(path, "rb") as f:
        raw = f.read()
    endian = "<"
    sizeof_hdr = struct.unpack_from("<i", raw, 0)[0]
    if sizeof_hdr != 348:
        if struct.unpack_from(">i", raw, 0)[0] == 348:
            endian = ">"
        else:
            raise ValueError(f"Bad NIfTI header size {sizeof_hdr} in {path}")
    dims = struct.unpack_from(endian + "8h", raw, 40)
    nx, ny, nz = dims[1], dims[2], dims[3]
    datatype = struct.unpack_from(endian + "h", raw, 70)[0]
    pix = struct.unpack_from(endian + "8f", raw, 76)
    vox_offset = int(struct.unpack_from(endian + "f", raw, 108)[0])
    scl_slope, scl_inter = struct.unpack_from(endian + "2f", raw, 112)
    qform_code, sform_code = struct.unpack_from(endian + "2h", raw, 252)

    if sform_code > 0:
        srow = [struct.unpack_from(endian + "4f", raw, 280 + 16 * r) for r in range(3)]
        mat = [[srow[r][c] for c in range(3)] for r in range(3)]
    elif qform_code > 0:
        qb, qc, qd = struct.unpack_from(endian + "3f", raw, 256)
        qa = math.sqrt(max(0.0, 1.0 - (qb * qb + qc * qc + qd * qd)))
        rmat = [
            [qa * qa + qb * qb - qc * qc - qd * qd, 2 * (qb * qc - qa * qd), 2 * (qb * qd + qa * qc)],
            [2 * (qb * qc + qa * qd), qa * qa + qc * qc - qb * qb - qd * qd, 2 * (qc * qd - qa * qb)],
            [2 * (qb * qd - qa * qc), 2 * (qc * qd + qa * qb), qa * qa + qd * qd - qb * qb - qc * qc],
        ]
        qfac = -1.0 if pix[0] < 0 else 1.0
        sc = [pix[1], pix[2], pix[3] * qfac]
        mat = [[rmat[r][c] * sc[c] for c in range(3)] for r in range(3)]
    else:
        mat = [[pix[1], 0, 0], [0, pix[2], 0], [0, 0, pix[3]]]

    dt_map = {2: "B", 4: "h", 8: "i", 16: "f", 64: "d", 512: "H"}
    if datatype not in dt_map:
        raise ValueError(f"Unsupported NIfTI datatype {datatype} in {path}")
    tc = dt_map[datatype]
    itemsize = array.array(tc).itemsize
    nvox = nx * ny * nz
    arr = array.array(tc)
    arr.frombytes(raw[vox_offset : vox_offset + nvox * itemsize])
    if (endian == ">" and sys.byteorder == "little") or (endian == "<" and sys.byteorder == "big"):
        arr.byteswap()

    perm, signs = best_ras_bijection(mat)
    return {
        "shape": (nx, ny, nz),
        "spacing": (pix[1], pix[2], pix[3]),
        "arr": arr,
        "slope": scl_slope if (math.isfinite(scl_slope) and scl_slope != 0.0) else 1.0,
        "inter": scl_inter if math.isfinite(scl_inter) else 0.0,
        "perm": perm,
        "signs": signs,
    }


def decode_mha(path: str):
    with open(path, "rb") as f:
        raw = f.read()
    pos = 0
    hdr = {}
    while pos < len(raw):
        nl = raw.find(b"\n", pos)
        if nl == -1:
            break
        line = raw[pos:nl].decode("latin1").strip()
        pos = nl + 1
        if "=" in line:
            k, v = [x.strip() for x in line.split("=", 1)]
            hdr[k] = v
            if k == "ElementDataFile":
                break
    payload = raw[pos:]
    if hdr.get("CompressedData", "False").lower() == "true":
        payload = zlib.decompress(payload)

    nx, ny, nz = [int(x) for x in hdr["DimSize"].split()[:3]]
    sx, sy, sz = [float(x) for x in hdr["ElementSpacing"].split()[:3]]
    tm = [float(x) for x in hdr.get("TransformMatrix", "1 0 0 0 1 0 0 0 1").split()[:9]]
    # MetaImage TransformMatrix encodes axis direction cosines per image axis c: tm[c*3 + lps_row]
    s = [sx, sy, sz]
    mat = [
        [-tm[0] * s[0], -tm[3] * s[1], -tm[6] * s[2]],
        [-tm[1] * s[0], -tm[4] * s[1], -tm[7] * s[2]],
        [tm[2] * s[0], tm[5] * s[1], tm[8] * s[2]],
    ]
    et_map = {
        "MET_UCHAR": "B",
        "MET_SHORT": "h",
        "MET_USHORT": "H",
        "MET_FLOAT": "f",
        "MET_INT": "i",
        "MET_DOUBLE": "d",
    }
    et = hdr["ElementType"]
    if et not in et_map:
        raise ValueError(f"Unsupported MHA ElementType {et} in {path}")
    tc = et_map[et]
    itemsize = array.array(tc).itemsize
    nvox = nx * ny * nz
    arr = array.array(tc)
    arr.frombytes(payload[: nvox * itemsize])
    if hdr.get("ElementByteOrderMSB", "False").lower() == "true" and sys.byteorder == "little":
        arr.byteswap()

    perm, signs = best_ras_bijection(mat)
    return {
        "shape": (nx, ny, nz),
        "spacing": (sx, sy, sz),
        "arr": arr,
        "slope": 1.0,
        "inter": 0.0,
        "perm": perm,
        "signs": signs,
    }


def decode_volume(path: str):
    if path.endswith(".mha"):
        return decode_mha(path)
    return decode_nifti(path)


def compute_window(vol: dict):
    arr = vol["arr"]
    slope, inter = vol["slope"], vol["inter"]
    n = len(arr)
    step = max(1, n // 200000)
    vals = []
    for i in range(0, n, step):
        v = arr[i] * slope + inter
        if v > 0:
            vals.append(v)
    if not vals:
        return 0.0, 1.0
    vals.sort()
    p_lo = vals[int(0.01 * (len(vals) - 1))]
    p_hi = vals[int(0.992 * (len(vals) - 1))]
    if p_hi <= p_lo:
        p_hi = vals[-1] + 1e-3
    return p_lo, p_hi


def _axis_trilinear_map(out_len: int, voxel_mm: float, in_len: int, in_sp: float, sign: int, stride: int):
    in_center = 0.5 * (in_len - 1)
    out_center = 0.5 * (out_len - 1)
    mapping = []
    max_raw = in_len - 1.0001
    for u in range(out_len):
        f_canon = (u - out_center) * voxel_mm / in_sp + in_center
        if f_canon < 0.0:
            f_canon = 0.0
        elif f_canon > max_raw:
            f_canon = max_raw
        f_raw = f_canon if sign > 0 else (in_len - 1.0 - f_canon)
        if f_raw < 0.0:
            f_raw = 0.0
        elif f_raw > max_raw:
            f_raw = max_raw
        i0 = int(f_raw)
        if i0 >= in_len - 1:
            i0 = max(0, in_len - 2)
        t = f_raw - i0
        o0 = i0 * stride
        o1 = (i0 + 1) * stride if in_len > 1 else o0
        mapping.append((o0, o1, 1.0 - t, t))
    return mapping


def resample_ras_trilinear_u8(vol: dict, spec: dict, w_lo: float, w_hi: float) -> bytearray:
    nx_out, ny_out, nz_out = spec["nx"], spec["ny"], spec["nz"]
    voxel_mm = spec["voxel_mm"]
    shp = vol["shape"]
    sp = vol["spacing"]
    perm = vol["perm"]
    signs = vol["signs"]
    arr = vol["arr"]
    strides = (1, shp[0], shp[0] * shp[1])

    x_map = _axis_trilinear_map(nx_out, voxel_mm, shp[perm[0]], sp[perm[0]], signs[0], strides[perm[0]])
    y_map = _axis_trilinear_map(ny_out, voxel_mm, shp[perm[1]], sp[perm[1]], signs[1], strides[perm[1]])
    z_map = _axis_trilinear_map(nz_out, voxel_mm, shp[perm[2]], sp[perm[2]], signs[2], strides[perm[2]])

    span = max(1e-6, w_hi - w_lo)
    norm_scale = vol["slope"] * (255.0 / span)
    norm_offset = (vol["inter"] - w_lo) * (255.0 / span)

    out = bytearray(nx_out * ny_out * nz_out)
    idx_out = 0
    for z0, z1, om_tz, tz in z_map:
        for y0, y1, om_ty, ty in y_map:
            b00 = z0 + y0
            b10 = z0 + y1
            b01 = z1 + y0
            b11 = z1 + y1
            for x0, x1, om_tx, tx in x_map:
                c00 = arr[b00 + x0] * om_tx + arr[b00 + x1] * tx
                c10 = arr[b10 + x0] * om_tx + arr[b10 + x1] * tx
                c01 = arr[b01 + x0] * om_tx + arr[b01 + x1] * tx
                c11 = arr[b11 + x0] * om_tx + arr[b11 + x1] * tx
                c0 = c00 * om_ty + c10 * ty
                c1 = c01 * om_ty + c11 * ty
                raw_val = c0 * om_tz + c1 * tz
                iv = int(raw_val * norm_scale + norm_offset + 0.5)
                if iv < 0:
                    iv = 0
                elif iv > 255:
                    iv = 255
                out[idx_out] = iv
                idx_out += 1
    return out


def pack_mosaic_jpeg(buf: bytearray, spec: dict, out_path: str) -> int:
    nx, ny, nz = spec["nx"], spec["ny"], spec["nz"]
    cols, rows = spec["cols"], spec["rows"]
    w_total = cols * nx
    h_total = rows * ny
    mosaic = Image.new("L", (w_total, h_total), 0)
    slice_len = nx * ny
    for z in range(nz):
        start = z * slice_len
        tile = Image.frombytes("L", (nx, ny), bytes(buf[start : start + slice_len]))
        tx = (z % cols) * nx
        ty = (z // cols) * ny
        mosaic.paste(tile, (tx, ty))
    os.makedirs(os.path.dirname(out_path), exist_ok=True)
    mosaic.save(out_path, format="JPEG", quality=spec["quality"], optimize=True)
    return os.path.getsize(out_path)


def _sample_ras_u8(buf: bytes, spec: dict, origin_ras: list, x_ras: float, y_ras: float, z_ras: float) -> float:
    nx, ny, nz = spec["nx"], spec["ny"], spec["nz"]
    v = spec["voxel_mm"]
    fi = (x_ras - origin_ras[0]) / v
    fj = (y_ras - origin_ras[1]) / v
    fk = (z_ras - origin_ras[2]) / v
    if fi < 0 or fi > nx - 1 or fj < 0 or fj > ny - 1 or fk < 0 or fk > nz - 1:
        return 0.0
    i0 = min(nx - 2, int(fi)) if nx > 1 else 0
    j0 = min(ny - 2, int(fj)) if ny > 1 else 0
    k0 = min(nz - 2, int(fk)) if nz > 1 else 0
    ti = fi - i0
    tj = fj - j0
    tk = fk - k0
    dx = 1 if nx > 1 else 0
    dy = nx if ny > 1 else 0
    dz = nx * ny if nz > 1 else 0
    base = i0 + j0 * nx + k0 * (nx * ny)
    c00 = buf[base] * (1 - ti) + buf[base + dx] * ti
    c10 = buf[base + dy] * (1 - ti) + buf[base + dy + dx] * ti
    c01 = buf[base + dz] * (1 - ti) + buf[base + dz + dx] * ti
    c11 = buf[base + dz + dy] * (1 - ti) + buf[base + dz + dy + dx] * ti
    c0 = c00 * (1 - tj) + c10 * tj
    c1 = c01 * (1 - tj) + c11 * tj
    return c0 * (1 - tk) + c1 * tk


def verify_from_saved_jpegs(output_dir: str, verify_png: str):
    """Read back the saved JPEG mosaics just like JS extractVolumeFromMosaicRGBA & renderLocalizerPixels."""
    bold_p = "/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf"
    reg_p = "/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf"
    font_lg = ImageFont.truetype(bold_p, 14) if os.path.exists(bold_p) else ImageFont.load_default(size=14)
    font_sm = ImageFont.truetype(reg_p, 11) if os.path.exists(reg_p) else ImageFont.load_default(size=11)

    panel_sz = 220
    margin = 14
    row_h = 286
    width = margin * 2 + panel_sz * 3 + 14 * 2
    height = 44 + len(VOLUME_SPECS) * row_h + margin
    canvas = Image.new("RGB", (width, height), (14, 18, 26))
    draw = ImageDraw.Draw(canvas)
    draw.text((margin, 12), "Verificación Round-Trip desde Mosaicos JPEG Horneados (JS MRIVolumeMPR parity)", fill=(226, 232, 240), font=font_lg)

    markers = {
        "SAG": ("SAG (0mm)", "A", "P", "S", "I"),
        "COR": ("COR (0mm)", "R", "L", "S", "I"),
        "AX": ("AX (0mm)", "R", "L", "A", "P"),
    }

    for r_idx, spec in enumerate(VOLUME_SPECS):
        jpg_path = os.path.join(output_dir, spec["out_file"])
        im = Image.open(jpg_path).convert("L")
        nx, ny, nz = spec["nx"], spec["ny"], spec["nz"]
        cols = spec["cols"]
        v = spec["voxel_mm"]
        origin_ras = [
            round(-0.5 * (nx - 1) * v, 2),
            round(-0.5 * (ny - 1) * v, 2),
            round(-0.5 * (nz - 1) * v, 2),
        ]
        # Round-trip unpack like JS extractVolumeFromMosaicRGBA
        vol_buf = bytearray(nx * ny * nz)
        px_data = im.tobytes()
        mw = im.width
        for z in range(nz):
            tx = (z % cols) * nx
            ty = (z // cols) * ny
            dst_off = z * nx * ny
            for y in range(ny):
                src_off = (ty + y) * mw + tx
                vol_buf[dst_off + y * nx : dst_off + (y + 1) * nx] = px_data[src_off : src_off + nx]

        y0 = 44 + r_idx * row_h
        draw.rectangle([margin, y0, width - margin, y0 + row_h - 10], outline=(45, 58, 78), fill=(20, 26, 37))
        draw.text((margin + 8, y0 + 7), f"{spec['label']}  [{spec['out_file']}]", fill=(56, 189, 248), font=font_lg)

        fov_mm = spec["localizer_fov_mm"]
        denom = panel_sz - 1
        for p_idx, plane in enumerate(["SAG", "COR", "AX"]):
            pbuf = bytearray(panel_sz * panel_sz)
            oi = 0
            for py in range(panel_sz):
                off_v = ((py / denom) - 0.5) * fov_mm
                for px in range(panel_sz):
                    off_u = ((px / denom) - 0.5) * fov_mm
                    if plane == "SAG":
                        xr, yr, zr = 0.0, -off_u, -off_v
                    elif plane == "COR":
                        xr, yr, zr = -off_u, 0.0, -off_v
                    else:
                        xr, yr, zr = -off_u, -off_v, 0.0
                    val = int(_sample_ras_u8(vol_buf, spec, origin_ras, xr, yr, zr) + 0.5)
                    pbuf[oi] = 0 if val < 0 else (255 if val > 255 else val)
                    oi += 1
            panel_im = Image.frombytes("L", (panel_sz, panel_sz), bytes(pbuf)).convert("RGB")
            px0 = margin + p_idx * (panel_sz + 14)
            py0 = y0 + 28
            canvas.paste(panel_im, (px0, py0))
            pdraw = ImageDraw.Draw(canvas)
            pdraw.rectangle([px0, py0, px0 + panel_sz - 1, py0 + panel_sz - 1], outline=(71, 85, 105))
            pt, ll, lr, lt, lb = markers[plane]
            pdraw.text((px0 + 5, py0 + 4), pt, fill=(250, 204, 21), font=font_sm)
            pdraw.text((px0 + 106, py0 + 4), lt, fill=(148, 163, 184), font=font_sm)
            pdraw.text((px0 + 106, py0 + 204), lb, fill=(148, 163, 184), font=font_sm)
            pdraw.text((px0 + 4, py0 + 104), ll, fill=(148, 163, 184), font=font_sm)
            pdraw.text((px0 + 207, py0 + 104), lr, fill=(148, 163, 184), font=font_sm)

        kb = os.path.getsize(jpg_path) / 1024.0
        meta_line = (
            f"grid=({nx}x{ny}x{nz}) @ {v}mm | originRas={origin_ras} | locFOV={fov_mm}mm | "
            f"mosaic={cols}x{spec['rows']} ({im.width}x{im.height}px) | {kb:.1f} KB"
        )
        draw.text((margin + 8, y0 + 255), meta_line, fill=(148, 163, 184), font=font_sm)

    os.makedirs(os.path.dirname(verify_png), exist_ok=True)
    canvas.save(verify_png)
    print(f"Saved round-trip verification sheet: {verify_png}")


def main():
    parser = argparse.ArgumentParser(description="Bake 5 open MSK 3D volumes to JPEG mosaics for RM World.")
    parser.add_argument("--input-dir", default=DEFAULT_INPUT_DIR)
    parser.add_argument("--output-dir", default=DEFAULT_OUTPUT_DIR)
    parser.add_argument("--verify-png", default="", help="Optional round-trip verification PNG path")
    args = parser.parse_args()

    total_bytes = 0
    for spec in VOLUME_SPECS:
        src_path = os.path.join(args.input_dir, spec["src_file"])
        out_path = os.path.join(args.output_dir, spec["out_file"])
        if not os.path.exists(src_path):
            raise FileNotFoundError(f"Missing cached source volume: {src_path}")

        vol = decode_volume(src_path)
        w_lo, w_hi = compute_window(vol)
        buf = resample_ras_trilinear_u8(vol, spec, w_lo, w_hi)
        del vol

        n_bytes = pack_mosaic_jpeg(buf, spec, out_path)
        total_bytes += n_bytes
        del buf

        v = spec["voxel_mm"]
        origin_ras = [
            round(-0.5 * (spec["nx"] - 1) * v, 2),
            round(-0.5 * (spec["ny"] - 1) * v, 2),
            round(-0.5 * (spec["nz"] - 1) * v, 2),
        ]
        print(
            f"Wrote {out_path} ({n_bytes} B / {n_bytes/1024:.1f} KB) | "
            f"{spec['nx']}x{spec['ny']}x{spec['nz']}@{v}mm | mosaic={spec['cols']*spec['nx']}x{spec['rows']*spec['ny']} | originRas={origin_ras}"
        )

    print(f"Total MSK mosaics size: {total_bytes} B ({total_bytes / (1024*1024):.3f} MB)")
    if args.verify_png:
        verify_from_saved_jpegs(args.output_dir, args.verify_png)


if __name__ == "__main__":
    main()
