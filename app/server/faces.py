"""Local image analysis for Workshop. Encodings never leave this process."""
import base64
import io
import json
import sys
from pathlib import Path

import face_recognition as faces
import numpy as np
from PIL import Image, ImageOps


def open_rgb(path, maximum):
    with Image.open(path) as raw:
        image = ImageOps.exif_transpose(raw).convert("RGB")
        image.thumbnail((maximum, maximum), Image.Resampling.LANCZOS)
        return np.array(image)


def quality(image, boxes):
    if not boxes:
        return "none"
    if len(boxes) > 1:
        return "many"
    top, right, bottom, left = boxes[0]
    height, width = image.shape[:2]
    if min(right - left, bottom - top) < max(80, min(width, height) * 0.12):
        return "small"
    if min(top, left, height - bottom, width - right) <= 1:
        return "edge"
    # Compare light and detail at a common size, on the detected face only.
    face = Image.fromarray(image[top:bottom, left:right]).convert("L")
    grey = np.asarray(face.resize((128, 128), Image.Resampling.BILINEAR), dtype=np.float32)
    if grey.mean() < 32 or grey.mean() > 234:
        return "light"
    sharpness = grey[2:, 1:-1] + grey[:-2, 1:-1] + grey[1:-1, 2:] + grey[1:-1, :-2] - 4 * grey[1:-1, 1:-1]
    if sharpness.var() < 16:
        return "blur"
    return "ready"


def check_selfies():
    for line in sys.stdin.buffer:
        try:
            rgb = open_rgb(io.BytesIO(base64.b64decode(line)), 1024)
            print(quality(rgb, faces.face_locations(rgb)), flush=True)
        except Exception:
            print("unreadable", flush=True)
        finally:
            # No reference images or face encodings are cached in the idle worker.
            rgb = line = None


def selected_box(image, box):
    x, y, w, h = box
    height, width = image.shape[:2]
    return (round(y * height), min(width, round((x + w) * width)),
            min(height, round((y + h) * height)), round(x * width))


def scan(group):
    roster = []
    vectors = []
    # Only the explicitly selected rectangle in a photograph becomes a reference.
    # This works even if the source is a group picture or has since been approved.
    if Path("examples.json").exists():
        for guest, ref in json.loads(Path("examples.json").read_text()).items():
            image = open_rgb(Path("examples") / (ref["photo"] + ".jpg"), 1600)
            vectors.append(faces.face_encodings(image, [selected_box(image, ref["box"])])[0])
            roster.append(guest)
    for path in sorted(Path("known").glob("*.jpg")):
        image = open_rgb(path, 1024)
        boxes = faces.face_locations(image)
        if len(boxes) != 1:
            print(json.dumps({"excluded": path.stem}), flush=True)
            continue
        vectors.append(faces.face_encodings(image, boxes)[0])
        roster.append(path.stem)
    # Compare only to the first face in each set. Never chain weak matches,
    # join two faces in one shot, or write an embedding to disk.
    seeds = []
    for path in sorted(Path("photos").glob("*.jpg")):
        image = open_rgb(path, 1600)
        height, width = image.shape[:2]
        boxes = faces.face_locations(image)
        regions = []
        used = set()
        for (top, right, bottom, left), vector in zip(boxes, faces.face_encodings(image, boxes), strict=True):
            distances = faces.face_distance(vectors, vector)
            ids = [roster[i] for i, d in enumerate(distances) if d <= 0.45]
            # Near the acceptance limit, or with several candidates, require individual review.
            check = len(ids) != 1 or min(distances) > 0.40
            box = [left / width, top / height, (right - left) / width, (bottom - top) / height]
            region = {"box": [round(v, 5) for v in box], "people": ids, "check": bool(check)}
            if group and not ids:
                near = [i for i, d in enumerate(faces.face_distance(seeds, vector)) if d <= 0.40 and i not in used]
                if len(near) == 1:
                    index = near[0]
                else:
                    index = len(seeds)
                    seeds.append(vector)
                used.add(index)
                region["group"] = index
            regions.append(region)
        print(json.dumps({"id": path.stem, "faces": regions}, separators=(",", ":")), flush=True)


if __name__ == "__main__":
    if sys.argv[1] == "test":
        # Importing loads all four models. Check the detector, encoder and
        # quality path on synthetic pixels. No guest photos are needed.
        image = np.array(Image.new("RGB", (128, 128), "white"))
        if quality(image, faces.face_locations(image)) != "none":
            raise RuntimeError("Detector failed")
        vector = faces.face_encodings(image, [(16, 112, 112, 16)])[0]
        if faces.face_distance([vector], vector)[0] == 0:
            print("ready")
    elif sys.argv[1] == "check":
        check_selfies()
    elif sys.argv[1] == "scan":
        scan("--group" in sys.argv[2:])
