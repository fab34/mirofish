"""Durable completed-run and report checkpoints; never store source images or document uploads."""
import json
import os
from pathlib import Path
import re
import shutil
import tempfile
import threading
import zipfile

from ..config import Config

_ID = re.compile(r"[A-Za-z0-9_-]{1,100}\Z")
_LOCK = threading.RLock()
_LIMIT = 256 * 1024 * 1024
_SIM_FILES = re.compile(r"(?:state\.json|run_state\.json|simulation_config\.json|[a-z_]*(?:profiles|_profiles)\.(?:json|csv)|(?:twitter/|reddit/)?actions\.jsonl|(?:twitter|reddit)_simulation\.db)\Z")
_GRAPH_FILES = {"graph.kuzu", "graph.kuzu.wal", "meta.json", "ontology.json", "episodes.json", "nodes.json", "edges.json"}
_REPORT_FILES = re.compile(r"(?:meta\.json|outline\.json|progress\.json|section_\d+\.md|full_report\.md|agent_log\.jsonl|console_log\.txt)\Z")
_KINDS = {"runs", "reports", "by-run"}


def enabled():
    return bool(os.environ.get("MIROFISH_CHECKPOINT_BUCKET") or os.environ.get("MIROFISH_CHECKPOINT_TEST_DIR"))


def writable():
    """A denied archive destination may stay readable without saving new data."""
    read_only = os.environ.get("MIROFISH_CHECKPOINT_READ_ONLY", "").strip().lower()
    return enabled() and read_only not in {"1", "true", "yes", "on"}


def _key(kind, item_id):
    if kind not in _KINDS or not isinstance(item_id, str) or not _ID.fullmatch(item_id):
        raise ValueError("Invalid checkpoint identifier")
    return f"report-checkpoints/v1/{kind}/{item_id}"


def _blob(key):
    from google.cloud import storage
    return storage.Client().bucket(os.environ["MIROFISH_CHECKPOINT_BUCKET"]).blob(key)


def _put(key, path):
    if os.environ.get("MIROFISH_CHECKPOINT_BUCKET"):
        _blob(key).upload_from_filename(str(path), timeout=30)
    else:
        dest = Path(os.environ["MIROFISH_CHECKPOINT_TEST_DIR"]) / key
        dest.parent.mkdir(parents=True, exist_ok=True)
        with tempfile.NamedTemporaryFile(dir=dest.parent, delete=False) as f:
            temp = Path(f.name)
        try:
            shutil.copyfile(path, temp)
            temp.replace(dest)
        finally:
            temp.unlink(missing_ok=True)


def _get(key, path):
    if os.environ.get("MIROFISH_CHECKPOINT_BUCKET"):
        from google.api_core.exceptions import NotFound
        try:
            _blob(key).download_to_filename(str(path), timeout=30)
        except NotFound:
            return False
    else:
        src = Path(os.environ["MIROFISH_CHECKPOINT_TEST_DIR"]) / key
        if not src.is_file():
            return False
        shutil.copyfile(src, path)
    return True


def _target(name, kind, item_id):
    parts = name.split("/")
    if len(parts) < 3 or not _ID.fullmatch(parts[1]):
        raise ValueError("Invalid checkpoint path")
    group, ident = parts[:2]
    rel = "/".join(parts[2:])
    if kind == "runs" and group == "simulations" and ident == item_id and _SIM_FILES.fullmatch(rel):
        return Path(Config.UPLOAD_FOLDER) / name
    if kind == "runs" and group == "projects" and rel == "project.json":
        return Path(Config.UPLOAD_FOLDER) / name
    if kind == "runs" and group == "graphs" and rel in _GRAPH_FILES:
        return Path(Config.GRAPH_DB_PATH) / ident / rel
    if kind == "reports" and group == "reports" and ident == item_id and _REPORT_FILES.fullmatch(rel):
        return Path(Config.UPLOAD_FOLDER) / name
    raise ValueError("Unexpected checkpoint file")


def _pack(kind, item_id, groups, overrides=None):
    overrides = overrides or {}
    with tempfile.TemporaryDirectory() as td:
        dest = Path(td) / "bundle.zip"
        total = 0
        with zipfile.ZipFile(dest, "w", zipfile.ZIP_DEFLATED, compresslevel=3) as archive:
            for group, ident, base, predicate in groups:
                for src in sorted(base.rglob("*")):
                    rel = src.relative_to(base).as_posix()
                    if src.is_symlink() or not src.is_file() or not predicate(rel):
                        continue
                    name = f"{group}/{ident}/{rel}"
                    _target(name, kind, item_id)
                    total += src.stat().st_size
                    if total > _LIMIT:
                        raise RuntimeError("Report checkpoint exceeds storage limit")
                    if name in overrides:
                        archive.writestr(name, overrides[name])
                    elif rel.endswith("_simulation.db"):
                        # Even when the live interview process stays running, copy a
                        # consistent SQLite snapshot rather than copying a WAL file.
                        import sqlite3
                        clone = Path(td) / "snapshot.db"
                        with sqlite3.connect(src.as_uri() + "?mode=ro", uri=True) as a, sqlite3.connect(clone) as b:
                            a.backup(b)
                        archive.write(clone, name)
                        clone.unlink()
                    else:
                        archive.write(src, name)
        _put(_key(kind, item_id), dest)


def save_run(simulation_id, run_dir, terminal_state):
    if not writable():
        return
    run_dir = Path(run_dir).resolve()
    state = json.loads((run_dir / "state.json").read_text(encoding="utf-8"))
    project_id, graph_id = state["project_id"], state["graph_id"]
    _key("runs", project_id)
    _key("runs", graph_id)
    project = Path(Config.UPLOAD_FOLDER) / "projects" / project_id
    graph = Path(Config.GRAPH_DB_PATH) / graph_id
    if not (project / "project.json").is_file() or not (graph / "graph.kuzu").is_file():
        raise RuntimeError("Simulation checkpoint is missing project or graph data")
    _pack("runs", simulation_id, [
        ("simulations", simulation_id, run_dir, _SIM_FILES.fullmatch),
        ("projects", project_id, project, lambda f: f == "project.json"),
        ("graphs", graph_id, graph, _GRAPH_FILES.__contains__),
    ], {
        f"simulations/{simulation_id}/run_state.json": json.dumps(terminal_state, ensure_ascii=False),
        f"projects/{project_id}/project.json": json.dumps({
            **json.loads((project / "project.json").read_text(encoding="utf-8")), "files": []
        }, ensure_ascii=False),
    })


def _restore(kind, item_id, marker):
    _key(kind, item_id)
    if not enabled() or marker.is_file():
        return marker.is_file()
    with _LOCK, tempfile.TemporaryDirectory() as td:
        if marker.is_file():
            return True
        bundle = Path(td) / "bundle.zip"
        if not _get(_key(kind, item_id), bundle):
            return False
        with zipfile.ZipFile(bundle) as archive:
            entries = archive.infolist()
            if len(entries) > 50 or sum(e.file_size for e in entries) > _LIMIT:
                raise ValueError("Invalid checkpoint size")
            targets = {e.filename: _target(e.filename, kind, item_id) for e in entries}
            if marker not in targets.values() or len(targets) != len(entries):
                raise ValueError("Invalid checkpoint payload")
            # Publish the marker last. Readers never see a half-restored run/report.
            for name, target in sorted(targets.items(), key=lambda kv: kv[1] == marker):
                if target.exists():
                    continue
                target.parent.mkdir(parents=True, exist_ok=True)
                with tempfile.NamedTemporaryFile(dir=target.parent, delete=False) as f:
                    temp = Path(f.name)
                    try:
                        with archive.open(name) as src:
                            shutil.copyfileobj(src, f)
                        f.close()
                        temp.replace(target)
                    finally:
                        temp.unlink(missing_ok=True)
        return True


def restore_run(simulation_id):
    _key("runs", simulation_id)
    marker = Path(Config.UPLOAD_FOLDER) / "simulations" / simulation_id / "state.json"
    return _restore("runs", simulation_id, marker)


def restore_report(report_id, report_dir):
    marker = Path(report_dir) / "meta.json"
    return _restore("reports", report_id, marker)


def save_report(report_id, simulation_id, report_dir):
    if not writable():
        return
    _pack("reports", report_id, [("reports", report_id, Path(report_dir), _REPORT_FILES.fullmatch)])
    with tempfile.TemporaryDirectory() as td:
        dest = Path(td) / "index"
        dest.write_text(report_id, encoding="ascii")
        _put(_key("by-run", simulation_id), dest)


def find_report(simulation_id):
    if not enabled():
        return None
    with tempfile.TemporaryDirectory() as td:
        dest = Path(td) / "index"
        if _get(_key("by-run", simulation_id), dest):
            report_id = dest.read_text(encoding="ascii")
            if _ID.fullmatch(report_id):
                return report_id
    return None


def delete_report(report_id, simulation_id):
    if not writable():
        return
    if find_report(simulation_id) == report_id:
        _delete(_key("by-run", simulation_id))
    _delete(_key("reports", report_id))


def _delete(key):
    if os.environ.get("MIROFISH_CHECKPOINT_BUCKET"):
        from google.api_core.exceptions import NotFound
        try:
            _blob(key).delete(timeout=30)
        except NotFound:
            pass
    else:
        (Path(os.environ["MIROFISH_CHECKPOINT_TEST_DIR"]) / key).unlink(missing_ok=True)
