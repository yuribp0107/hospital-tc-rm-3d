#!/usr/bin/env python3
"""Offline generator for McCausland 3.0T Chris T1/T2 3D brain volume mosaics.

Reads chris_t1.nii.gz and chris_t2.nii.gz (stdlib + Pillow, no numpy),
resamples trilinearly to 1.2 mm isotropic (138x188x139), normalizes to 8-bit,
applies a conservative air mask to avoid background noise, and packs the
139 axial slices into a 14x10 grayscale JPEG mosaic under rm/assets/volumes/.
"""

import argparse
import gzip
import os
import struct
import urllib.request
from PIL import Image, ImageChops, ImageFilter

DEFAULT_SCRATCH_DIR = (
    "/home/antigravity/.gemini/jetski/brain/v1/default/"
    "jetski_remote_agents_3p_devbox/de7437ce-243a-47e7-be91-430c4d4c5bf3/scratch"
)
REPO_ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), ".."))
DEFAULT_OUTPUT_DIR = os.path.join(REPO_ROOT, "rm", "assets", "volumes")

NIIVUE_BASE_URL = "https://raw.githubusercontent.com/niivue/niivue-demo-images/main"
VOXEL_MM = 1.2
OUT_NX = 138
OUT_NY = 188
OUT_NZ = 139
COLS = 14
ROWS = 10
JPEG_QUALITY = 80


def ensure_input_file(input_dir: str, filename: str) -> str:
    os.makedirs(input_dir, exist_ok=True)
    path = os.path.join(input_dir, filename)
    if not os.path.exists(path):
        url = f"{NIIVUE_BASE_URL}/{filename}"
        print(f"Downloading {url} -> {path}")
        urllib.request.urlretrieve(url, path)
    return path


def load_nifti_u8(path: str):
    with gzip.open(path, "rb") as f:
        raw = f.read()
    sizeof_hdr = struct.unpack_from("<i", raw, 0)[0]
    if sizeof_hdr != 348:
        raise ValueError(f"Unsupported NIfTI header size {sizeof_hdr} in {path}")
    nx, ny, nz = struct.unpack_from("<hhh", raw, 42)
    datatype = struct.unpack_from("<h", raw, 70)[0]
    if datatype != 2:
        raise ValueError(f"Expected uint8 NIfTI datatype=2, got {datatype} in {path}")
    pix = struct.unpack_from("<fff", raw, 80)
    vox_offset = int(struct.unpack_from("<f", raw, 108)[0])
    srow = [struct.unpack_from("<ffff", raw, 280 + 16 * r) for r in range(3)]
    n_vox = nx * ny * nz
    data = raw[vox_offset : vox_offset + n_vox]
    if len(data) != n_vox:
        raise ValueError(f"Truncated NIfTI payload in {path}")
    return {
        "nx": nx,
        "ny": ny,
        "nz": nz,
        "pix": pix,
        "srow": srow,
        "data": data,
    }


def compute_p995_nonzero(data: bytes, threshold: int = 10) -> float:
    hist = [0] * 256
    total = 0
    for b in data:
        if b > threshold:
            hist[b] += 1
            total += 1
    if total == 0:
        return 255.0
    target = int(total * 0.995)
    acc = 0
    for val in range(256):
        acc += hist[val]
        if acc >= target:
            return float(max(1, val))
    return 255.0


def resample_trilinear_u8(vol: dict, p995: float) -> bytearray:
    nx_in, ny_in, nz_in = vol["nx"], vol["ny"], vol["nz"]
    pix_in = vol["pix"][0]
    data = vol["data"]
    step = VOXEL_MM / pix_in
    scale_val = 255.0 / max(1.0, p995)

    stride_y = nx_in
    stride_z = nx_in * ny_in

    # Precompute integer indices and interpolation weights for each output axis
    x_map = []
    for x in range(OUT_NX):
        fx = min(nx_in - 1.0001, max(0.0, x * step))
        i0 = int(fx)
        x_map.append((i0, fx - i0))

    y_map = []
    for y in range(OUT_NY):
        fy = min(ny_in - 1.0001, max(0.0, y * step))
        j0 = int(fy)
        y_map.append((j0, fy - j0))

    z_map = []
    for z in range(OUT_NZ):
        fz = min(nz_in - 1.0001, max(0.0, z * step))
        k0 = int(fz)
        z_map.append((k0, fz - k0))

    out = bytearray(OUT_NX * OUT_NY * OUT_NZ)
    idx_out = 0
    for k0, tk in z_map:
        om_tk = 1.0 - tk
        base_z = k0 * stride_z
        for j0, tj in y_map:
            om_tj = 1.0 - tj
            base_yz0 = base_z + j0 * stride_y
            base_yz1 = base_yz0 + stride_z
            for i0, ti in x_map:
                om_ti = 1.0 - ti
                p00 = base_yz0 + i0
                p10 = p00 + stride_y
                p01 = base_yz1 + i0
                p11 = p01 + stride_y

                c00 = data[p00] * om_ti + data[p00 + 1] * ti
                c10 = data[p10] * om_ti + data[p10 + 1] * ti
                c01 = data[p01] * om_ti + data[p01 + 1] * ti
                c11 = data[p11] * om_ti + data[p11 + 1] * ti

                c0 = c00 * om_tj + c10 * tj
                c1 = c01 * om_tj + c11 * tj
                val = (c0 * om_tk + c1 * tk) * scale_val
                iv = int(val + 0.5)
                if iv < 0:
                    iv = 0
                elif iv > 255:
                    iv = 255
                out[idx_out] = iv
                idx_out += 1
    return out


def pack_mosaic_jpeg(t1_buf: bytearray, t2_buf: bytearray, out_t1_path: str, out_t2_path: str):
    w_total = COLS * OUT_NX
    h_total = ROWS * OUT_NY
    mosaic_t1 = Image.new("L", (w_total, h_total), 0)
    mosaic_t2 = Image.new("L", (w_total, h_total), 0)
    slice_len = OUT_NX * OUT_NY

    for z in range(OUT_NZ):
        start = z * slice_len
        end = start + slice_len
        im1 = Image.frombytes("L", (OUT_NX, OUT_NY), bytes(t1_buf[start:end]))
        im2 = Image.frombytes("L", (OUT_NX, OUT_NY), bytes(t2_buf[start:end]))

        # Conservative air mask from both contrasts, dilated by 1 px so scalp/skin stay crisp
        joint = ImageChops.lighter(im1, im2)
        mask = joint.point(lambda v: 255 if v >= 16 else 0).filter(ImageFilter.MaxFilter(3))
        im1_clean = ImageChops.multiply(im1, mask)
        im2_clean = ImageChops.multiply(im2, mask)

        tx = (z % COLS) * OUT_NX
        ty = (z // COLS) * OUT_NY
        mosaic_t1.paste(im1_clean, (tx, ty))
        mosaic_t2.paste(im2_clean, (tx, ty))

    os.makedirs(os.path.dirname(out_t1_path), exist_ok=True)
    mosaic_t1.save(out_t1_path, format="JPEG", quality=JPEG_QUALITY, optimize=True)
    mosaic_t2.save(out_t2_path, format="JPEG", quality=JPEG_QUALITY, optimize=True)
    return {
        "dims": (w_total, h_total),
        "t1_bytes": os.path.getsize(out_t1_path),
        "t2_bytes": os.path.getsize(out_t2_path),
    }


def main():
    parser = argparse.ArgumentParser(description="Bake Chris T1/T2 3D JPEG mosaics for RM World.")
    parser.add_argument("--input-dir", default=DEFAULT_SCRATCH_DIR)
    parser.add_argument("--output-dir", default=DEFAULT_OUTPUT_DIR)
    args = parser.parse_args()

    t1_nii = ensure_input_file(args.input_dir, "chris_t1.nii.gz")
    t2_nii = ensure_input_file(args.input_dir, "chris_t2.nii.gz")

    vol_t1 = load_nifti_u8(t1_nii)
    vol_t2 = load_nifti_u8(t2_nii)
    print(f"Loaded T1 {vol_t1['nx']}x{vol_t1['ny']}x{vol_t1['nz']} pix={vol_t1['pix'][0]:.4f} origin={[round(r[3], 2) for r in vol_t1['srow']]}")
    print(f"Loaded T2 {vol_t2['nx']}x{vol_t2['ny']}x{vol_t2['nz']} pix={vol_t2['pix'][0]:.4f} origin={[round(r[3], 2) for r in vol_t2['srow']]}")

    p995_t1 = compute_p995_nonzero(vol_t1["data"])
    p995_t2 = compute_p995_nonzero(vol_t2["data"])
    print(f"Normalization p99.5: T1={p995_t1:.1f}, T2={p995_t2:.1f}")

    buf_t1 = resample_trilinear_u8(vol_t1, p995_t1)
    buf_t2 = resample_trilinear_u8(vol_t2, p995_t2)

    out_t1 = os.path.join(args.output_dir, "chris_t1_mosaic.jpg")
    out_t2 = os.path.join(args.output_dir, "chris_t2_mosaic.jpg")
    info = pack_mosaic_jpeg(buf_t1, buf_t2, out_t1, out_t2)
    print(f"Wrote {out_t1} ({info['t1_bytes']} B, {info['dims'][0]}x{info['dims'][1]})")
    print(f"Wrote {out_t2} ({info['t2_bytes']} B, {info['dims'][0]}x{info['dims'][1]})")


if __name__ == "__main__":
    main()
