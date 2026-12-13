"""Reference run of the original (non-GGUF) pix2text-mfr model.

Runs breezedeus/pix2text-mfr through Hugging Face Transformers + Optimum
ONNX Runtime exactly as its model card shows, on the same benchmark images
the browser engine uses. It exists only to tell whether accuracy limits come
from the model itself or from the GGUF/WASM port. It is not part of the app.

Usage: python pix2text_reference.py <bench-data-dir> <out.json>
"""
import json
import sys
import time
from pathlib import Path

from PIL import Image
from optimum.onnxruntime import ORTModelForVision2Seq
from transformers import TrOCRProcessor

MODEL = "breezedeus/pix2text-mfr"


def main():
    data_dir = Path(sys.argv[1])
    out_path = Path(sys.argv[2])
    processor = TrOCRProcessor.from_pretrained(MODEL)
    model = ORTModelForVision2Seq.from_pretrained(MODEL, use_cache=False)
    results = []
    for set_name in ("printed", "printed-photo", "handwritten"):
        manifest = json.loads((data_dir / set_name / "manifest.json").read_text())
        items = manifest
        for item in items:
            img = Image.open(data_dir / set_name / item["file"]).convert("RGB")
            t0 = time.perf_counter()
            pixel_values = processor(images=[img], return_tensors="pt").pixel_values
            ids = model.generate(pixel_values, max_new_tokens=256)
            text = processor.batch_decode(ids, skip_special_tokens=True)[0]
            ms = (time.perf_counter() - t0) * 1000
            results.append({"set": set_name, "id": item["id"], "prediction": text, "ms": round(ms, 1)})
            print(f"{set_name}/{item['id']}: {text}", flush=True)
    out_path.parent.mkdir(parents=True, exist_ok=True)
    out_path.write_text(json.dumps({"model": MODEL, "runtime": "onnxruntime (Optimum)", "results": results}, indent=1))


if __name__ == "__main__":
    main()
