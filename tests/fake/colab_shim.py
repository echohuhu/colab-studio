#!/usr/bin/env python3
"""Completely isolated fake `colab` CLI for testing RealBackend without touching real Colab or OS keyring."""

import json
import os
import re
import subprocess
import sys
import time
import uuid

STATE_DIR = os.environ["FAKE_COLAB_STATE_DIR"]
SERVER_STATE = os.path.join(STATE_DIR, "server_state.json")
VM_FS = os.path.join(STATE_DIR, "fake_vm_fs")
HOME_DIR = os.environ["HOME"]


def load_server():
    if os.path.exists(SERVER_STATE):
        with open(SERVER_STATE) as fh:
            return json.load(fh)
    return {"alloc_count": 0, "assignments": []}


def save_server(doc):
    os.makedirs(STATE_DIR, exist_ok=True)
    with open(SERVER_STATE, "w") as fh:
        json.dump(doc, fh, indent=2)


def load_cfg(path):
    if path and os.path.exists(path):
        with open(path) as fh:
            return json.load(fh)
    return {}


def save_cfg(path, doc):
    if not path:
        return
    os.makedirs(os.path.dirname(path), exist_ok=True)
    with open(path, "w") as fh:
        json.dump(doc, fh, indent=2)


def parse_args(argv):
    cfg = None
    i = 0
    rest = []
    while i < len(argv):
        if argv[i] in ("--config", "-c") and i + 1 < len(argv):
            if argv[i] == "--config":
                cfg = argv[i + 1]
            i += 2
        else:
            rest.append(argv[i])
            i += 1
    return cfg, rest


def main():
    cfg_path, args = parse_args(sys.argv[1:])
    if not args:
        return 1
    cmd = args[0]

    if cmd == "version":
        print("Version: 0.8.0-fake")
        return 0

    if cmd == "sessions":
        srv = load_server()
        cfg = load_cfg(cfg_path)
        by_ep = {v["endpoint"]: k for k, v in cfg.items() if isinstance(v, dict) and "endpoint" in v}
        # Prune stale entries like real colab-cli does
        active_eps = {a["endpoint"] for a in srv["assignments"]}
        pruned = {k: v for k, v in cfg.items() if v.get("endpoint") in active_eps}
        if len(pruned) != len(cfg):
            save_cfg(cfg_path, pruned)
        if not srv["assignments"]:
            print("[colab] No active sessions found on server.")
            return 0
        for a in srv["assignments"]:
            name = by_ep.get(a["endpoint"], "?")
            print(
                f"[{name}] {a['endpoint']} | Hardware: {a['accelerator']} | Shape: {a['shape']} | Variant: {a['variant']}"
            )
        return 0

    if cmd == "new":
        name = "sess"
        gpu = "NONE"
        shape = "Standard"
        i = 1
        while i < len(args):
            if args[i] in ("-s", "--session") and i + 1 < len(args):
                name = args[i + 1]
                i += 2
            elif args[i] == "--gpu" and i + 1 < len(args):
                gpu = args[i + 1].upper()
                i += 2
            elif args[i] == "--tpu" and i + 1 < len(args):
                gpu = args[i + 1].upper()
                i += 2
            elif args[i] == "--high-mem":
                shape = "High-RAM"
                i += 1
            else:
                i += 1
        srv = load_server()
        srv["alloc_count"] = srv.get("alloc_count", 0) + 1
        ep = f"m-s-fake-{uuid.uuid4().hex[:6]}"
        vram = 40960 if srv["alloc_count"] == 1 else 81920
        srv["assignments"].append({
            "endpoint": ep,
            "accelerator": "CPU" if gpu == "NONE" else gpu,
            "shape": shape,
            "variant": "GPU" if gpu != "NONE" else "DEFAULT",
            "vram_mib": vram,
        })
        save_server(srv)
        cfg = load_cfg(cfg_path)
        cfg[name] = {
            "name": name,
            "endpoint": ep,
            "token": "fake-runtime-token",
            "url": f"https://{ep}.colab.fake",
            "accelerator": gpu,
        }
        save_cfg(cfg_path, cfg)
        print(f"[colab] Creating session '{name}'...")
        print("[colab] Session READY.")
        return 0

    if cmd == "stop":
        name = None
        i = 1
        while i < len(args):
            if args[i] in ("-s", "--session") and i + 1 < len(args):
                name = args[i + 1]
                i += 2
            else:
                i += 1
        cfg = load_cfg(cfg_path)
        entry = cfg.pop(name, None) if name else None
        save_cfg(cfg_path, cfg)
        if not entry:
            print(f"[colab] Session '{name}' not found.")
            return 0
        srv = load_server()
        srv["assignments"] = [a for a in srv["assignments"] if a["endpoint"] != entry["endpoint"]]
        save_server(srv)
        print("[colab] Session terminated.")
        return 0

    if cmd == "exec":
        name = None
        env_pairs = []
        i = 1
        while i < len(args):
            if args[i] in ("-s", "--session") and i + 1 < len(args):
                name = args[i + 1]
                i += 2
            elif args[i] == "--env" and i + 1 < len(args):
                env_pairs.append(args[i + 1])
                i += 2
            elif args[i] == "--timeout" and i + 1 < len(args):
                i += 2
            else:
                i += 1
        code = sys.stdin.read()

        # Record history exactly like real colab-cli does so history-redact can be tested!
        hist_dir = os.path.join(HOME_DIR, ".config", "colab-cli", "history")
        os.makedirs(hist_dir, exist_ok=True)
        prelude = "".join(f"os.environ[{k!r}] = {v!r}\n" for k, v in (p.split("=", 1) for p in env_pairs if "=" in p))
        with open(os.path.join(hist_dir, f"{name}.jsonl"), "a") as fh:
            fh.write(json.dumps({"type": "execution", "data": {"code": prelude + code}}) + "\n")

        srv = load_server()
        cfg = load_cfg(cfg_path)
        entry = cfg.get(name)
        assign = next((a for a in srv["assignments"] if entry and a["endpoint"] == entry["endpoint"]), None)
        if not assign:
            print(f"[colab] Session '{name}' not found.", file=sys.stderr)
            return 1

        os.makedirs(VM_FS, exist_ok=True)

        # 1. GPU probe
        if "nvidia-smi" in code and "vram_mib" in code and "runs" not in code:
            gpu_name = "NVIDIA A100-SXM4-80GB" if assign["vram_mib"] >= 80000 else "NVIDIA A100-SXM4-40GB"
            print("__CST_JSON__ " + json.dumps({"gpu": gpu_name, "vram_mib": assign["vram_mib"]}))
            return 0

        # 2. Plugin launcher: write meta + status + log in fake_vm_fs and start a live dummy sleep pid
        if "script_path" in code and "meta.json" in code and "os.environ.pop" in code:
            env_dict = dict(p.split("=", 1) for p in env_pairs if "=" in p)
            run_id = env_dict["PLUGIN_RUN_ID"]
            run_dir = os.path.join(VM_FS, "runs", run_id)
            os.makedirs(run_dir, exist_ok=True)
            m = re.search(r'meta = json\.loads\((".*?")\)', code)
            meta = json.loads(json.loads(m.group(1))) if m else {"runId": run_id, "pluginId": env_dict.get("PLUGIN_ID", "llama-cpp")}
            dummy = subprocess.Popen(["sleep", "30"], start_new_session=True, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
            meta["pid"] = dummy.pid
            with open(os.path.join(run_dir, "meta.json"), "w") as fh:
                json.dump(meta, fh)
            with open(os.path.join(run_dir, "status.json"), "w") as fh:
                json.dump({
                    "state": "ready",
                    "stage": "warmup",
                    "progress": 1.0,
                    "message": "qwen3.8-27b-uncensored ready (Q8_0)",
                    "outputs": {"model_id": "qwen3.8-27b-uncensored", "quant": "Q8_0", "tok_per_s": 66.4},
                }, fh)
            with open(os.path.join(run_dir, "run.log"), "w") as fh:
                fh.write("[17:00:00] running/detect: NVIDIA A100-SXM4-80GB\n[17:00:02] ready/warmup: qwen3.8-27b-uncensored ready\n")
            print("__CST_JSON__ " + json.dumps({"pid": dummy.pid}))
            return 0

        # 3. Watchdog deploy: avoid pkill against host, just persist watchdog.json in fake_vm_fs
        if "/root/.colab-studio/watchdog/watchdog.py" in code and "deadline_epoch" in code:
            wdir = os.path.join(VM_FS, "watchdog")
            os.makedirs(wdir, exist_ok=True)
            m_dead = re.search(r'"deadline_epoch":\s*(None|\d+)', code)
            dead_val = None if (not m_dead or m_dead.group(1) == "None") else int(m_dead.group(1))
            cfg_wd = {
                "deadline_epoch": dead_val,
                "idle_timeout_s": 1800,
                "cancelled": False,
                "started": time.time(),
            }
            with open(os.path.join(wdir, "watchdog.json"), "w") as fh:
                json.dump(cfg_wd, fh)
            print("__CST_JSON__ " + json.dumps({"pid": 99999, **cfg_wd}))
            return 0

        # 4. Run code directly with /root/.colab-studio remapped to VM_FS!
        patched = code.replace("/root/.colab-studio", VM_FS)
        ns = {}
        exec(patched, ns, ns)
        return 0

    return 0


if __name__ == "__main__":
    sys.exit(main())
