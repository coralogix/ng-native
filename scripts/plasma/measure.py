import json
import statistics
import subprocess
import sys
import time
import zipfile
from pathlib import Path
from tempfile import TemporaryFile


def run(*args):
    return subprocess.check_output(args, text=True).strip()


def sim(action, *args):
    return run("xcrun", "simctl", action, device, *args)


def sizes(bundle):
    files = [f for f in bundle.rglob("*") if f.is_file()]
    with TemporaryFile() as archive:
        with zipfile.ZipFile(archive, "w", zipfile.ZIP_DEFLATED, compresslevel=9) as z:
            for file in files:
                z.write(file, file.relative_to(bundle))
        return dict(bytes=sum(f.stat().st_size for f in files), zip_bytes=archive.tell(),
                    js_bytes=sum(f.stat().st_size for f in files if f.suffix in (".js", ".jsbundle")))


def measure(app):
    path = Path(sim("get_app_container", app, "data")) / "Documents" / "Tapped_0_times"
    before = path.stat().st_mtime_ns if path.exists() else 0
    pid = run("xcrun", "simctl", "launch", "--terminate-running-process", device, app).split(": ")[-1]
    for _ in range(300):
        if path.exists() and path.stat().st_mtime_ns > before:
            break
        time.sleep(0.03)
    else:
        raise RuntimeError(f"{app} did not render the counter")
    time.sleep(2)
    result = dict(launch_ms=float(path.read_text()), rss_kib=int(run("ps", "-p", pid, "-o", "rss=")))
    sim("terminate", app)
    return result


device = sys.argv[1]
apps = {}
for filename in sys.argv[2:]:
    bundle = Path(filename)
    app = run("plutil", "-extract", "CFBundleIdentifier", "raw", str(bundle / "Info.plist"))
    if app not in {"dev.ngnative.experiment.expo", "dev.ngnative.experiment.plasma"}:
        raise ValueError(app)
    sim("install", str(bundle))
    apps[app] = dict(**sizes(bundle), warmup=measure(app), runs=[])
for i in range(6):
    for app in list(apps)[::(-1 if i % 2 else 1)]:
        apps[app]["runs"].append(measure(app))
for result in apps.values():
    result["median"] = {k: statistics.median(r[k] for r in result["runs"]) for k in result["runs"][0]}
print(json.dumps(apps, indent=2))
