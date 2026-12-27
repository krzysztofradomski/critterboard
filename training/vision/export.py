"""Export a trained checkpoint to ExecuTorch (.pte) with the XNNPACK delegate
and verify it by running the .pte itself on the held-out test split.

Use executorch==1.0.1: react-native-executorch 0.9.3 bundles an ExecuTorch
1.0-era runtime (program format ET12). ExecuTorch guarantees backward
compatibility from 1.0 on, so an older exporter is the safe choice.

  python export.py --data /path/to/vdata --arch vit_small_patch16_224 \\
      --ckpt runs/vits/best.pth --out runs/vits [--int8]
"""

import argparse
import csv
import json
import time
from pathlib import Path

import timm
import torch
from timm.layers import resample_abs_pos_embed, set_fused_attn
from torch.utils.data import DataLoader

from train import Photos, eval_tf, load_species


def build(arch, ckpt, n_cls, size=224):
    # Explicit matmul + softmax attention (same maths as the fused kernel):
    # XNNPACK delegates bmm/softmax, whereas the fused SDPA op decomposes into
    # where/eq/logical_not ops that stay on the portable kernels.
    set_fused_attn(False)
    is_vit = arch.startswith("vit")
    model = timm.create_model(arch, num_classes=n_cls, **({"img_size": size} if is_vit else {}))
    state = torch.load(ckpt, map_location="cpu", weights_only=True)
    if is_vit and state["pos_embed"].shape != model.pos_embed.shape:
        # Exporting at a size other than the trained one: resample the position grid once,
        # the same maths timm's dynamic_img_size uses at run time.
        state["pos_embed"] = resample_abs_pos_embed(
            state["pos_embed"], new_size=model.patch_embed.grid_size,
            num_prefix_tokens=model.num_prefix_tokens)
    model.load_state_dict(state)
    return model.eval()


class Scaled(torch.nn.Module):
    """Logits / T, baked into the .pte: the app's softmax then gives calibrated confidence."""

    def __init__(self, model, t: float):
        super().__init__()
        self.model, self.t = model, t

    def forward(self, x):
        return self.model(x) / self.t


class ForPack(torch.nn.Module):
    """The model as a region pack uses it: classes never seen in the region held back (as eval_garden.py's
    apply_prior), and the last class, "No animal", removed by spreading its share evenly over the species.

    The app classifies tiles of a photo and trusts the most confident one. As a class of its own, "No animal" on an
    empty tile would beat the tile with the bug; spread out, an empty tile is simply sure of nothing.
    """

    def __init__(self, model, weights):
        super().__init__()
        self.model = model
        self.register_buffer("weights", weights[None])

    def forward(self, x):
        p = torch.softmax(self.model(x), dim=1) * self.weights
        n = p.shape[1] - 1
        return torch.log(torch.clamp(p[:, :n] + p[:, n:] / n, min=1e-9))


def region_weights(species, regions_csv: Path, region: str, floor=0.05):
    with regions_csv.open() as f:
        seen = {r["taxon_id"]: int(r[region]) for r in csv.DictReader(f)}
    return torch.tensor([1.0 if seen.get(s["taxon_id"], 1) > 0 else floor for s in species])


def quantize_int8(model, example, calib_loader, n_batches, dynamic=False):
    from executorch.backends.xnnpack.quantizer.xnnpack_quantizer import (
        XNNPACKQuantizer,
        get_symmetric_quantization_config,
    )
    from torchao.quantization.pt2e.quantize_pt2e import convert_pt2e, prepare_pt2e

    # dynamic: int8 weights, activations quantised on the fly per inference —
    # only Linear layers, but that is most of a ConvNeXt's parameters.
    config = get_symmetric_quantization_config(is_per_channel=True, is_dynamic=dynamic)
    quantizer = (XNNPACKQuantizer().set_module_type(torch.nn.Linear, config) if dynamic
                 else XNNPACKQuantizer().set_global(config))
    m = torch.export.export(model, (example,)).module()
    m = prepare_pt2e(m, quantizer)
    with torch.no_grad():
        for i, (x, _) in enumerate(calib_loader):
            if i >= n_batches:
                break
            for xi in x:  # graph was exported for batch size 1
                m(xi[None])
    return convert_pt2e(m)


def to_pte(model, example, path: Path):
    from executorch.backends.xnnpack.partition.xnnpack_partitioner import XnnpackPartitioner
    from executorch.exir import to_edge_transform_and_lower

    ep = torch.export.export(model, (example,))
    prog = to_edge_transform_and_lower(ep, partitioner=[XnnpackPartitioner()]).to_executorch()
    path.write_bytes(prog.buffer)


def eval_pte(path: Path, loader, limit: int = 0):
    from executorch.runtime import Runtime

    method = Runtime.get().load_program(str(path)).load_method("forward")
    top1 = top3 = n = 0
    t = 0.0
    for x, y in loader:
        for xi, yi in zip(x, y):
            t0 = time.time()
            logits = method.execute([xi[None].contiguous()])[0][0]
            t += time.time() - t0
            pred = logits.topk(3).indices
            top1 += int(pred[0] == yi)
            top3 += int((pred == yi).any())
            n += 1
            if limit and n >= limit:
                return top1 / n, top3 / n, 1000 * t / n
    return top1 / n, top3 / n, 1000 * t / n


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--data", type=Path, required=True)
    ap.add_argument("--arch", required=True)
    ap.add_argument("--ckpt", type=Path, required=True)
    ap.add_argument("--out", type=Path, required=True)
    ap.add_argument("--size", type=int, default=224)
    ap.add_argument("--int8", action="store_true", help="static int8 (weights + activations)")
    ap.add_argument("--int8-dynamic", action="store_true", help="int8 weights for Linear layers only")
    ap.add_argument("--calib-batches", type=int, default=16)
    ap.add_argument("--limit", type=int, default=0, help="smoke test: score only N test images")
    ap.add_argument("--temperature", type=float, default=1.0,
                    help="divide the logits by T inside the .pte (calibrate.py fits T)")
    ap.add_argument("--pack-region", help="column of --regions (europe, north_america): export for that region's pack")
    ap.add_argument("--regions", type=Path)
    args = ap.parse_args()
    args.out.mkdir(parents=True, exist_ok=True)
    torch.set_num_threads(4)

    species = load_species(args.data)
    model = build(args.arch, args.ckpt, len(species), args.size)
    if args.temperature != 1.0:
        model = Scaled(model, args.temperature).eval()
    if args.pack_region:
        assert species[-1]["latin"] == "No animal"
        model = ForPack(model, region_weights(species, args.regions, args.pack_region)).eval()
        species = species[:-1]
    example = torch.randn(1, 3, args.size, args.size)
    test_loader = DataLoader(Photos(args.data, "test", species, eval_tf(args.size)),
                             batch_size=64, shuffle=bool(args.limit))

    if args.int8 or args.int8_dynamic:
        calib = DataLoader(Photos(args.data, "train", species, eval_tf(args.size)),
                           batch_size=32, shuffle=True)
        model = quantize_int8(model, example, calib, args.calib_batches, dynamic=args.int8_dynamic)

    name = ("model_int8dyn.pte" if args.int8_dynamic
            else "model_int8.pte" if args.int8 else "model_fp32.pte")
    path = args.out / name
    to_pte(model, example, path)
    top1, top3, ms = eval_pte(path, test_loader, args.limit)
    report = {"pte": name, "mb": round(path.stat().st_size / 1e6, 1),
              "test_top1": top1, "test_top3": top3, "host_ms_per_image": round(ms, 1),
              "temperature": args.temperature}
    (args.out / f"{path.stem}_report.json").write_text(json.dumps(report, indent=1))
    print(json.dumps(report, indent=1))

    # Class order for the app's labelMap (index -> latin).
    with (args.out / "labels.csv").open("w", newline="") as f:
        w = csv.writer(f)
        w.writerow(["index", "taxon_id", "latin"])
        for i, s in enumerate(species):
            w.writerow([i, s["taxon_id"], s["latin"]])


if __name__ == "__main__":
    main()
