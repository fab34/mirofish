"""Run each phase in a fresh Cloud Run job container, with synthetic fixture content only."""
import json
import os
from pathlib import Path
import secrets
import sys
import time

from app import create_app

# Import blueprints in the same order as the production entry point.
app = create_app()

from app.config import Config
from app.models.project import ProjectManager, ProjectStatus
from app.services import report_checkpoint
from app.services.graph_db import GraphDatabase
from app.services.simulation_manager import SimulationManager, SimulationState, SimulationStatus
from app.services.simulation_runner import SimulationRunner, SimulationRunState, RunnerStatus

phase, run = sys.argv[1:]
work = Path(SimulationRunner.RUN_STATE_DIR) / run
if phase == 'produce':
    assert not work.exists()
    project = ProjectManager.create_project("合成測試海報")
    project.status = ProjectStatus.GRAPH_COMPLETED
    project.graph_id = "graph_" + secrets.token_hex(6)
    project.simulation_requirement = "請分析一張合成活動海報的閱讀順序。根據模擬記錄提出改版建議。以台灣繁體中文撰寫，不將 AI 意見當作真人訪談。"
    ProjectManager.save_project(project)
    graph = GraphDatabase()
    graph.create_graph(project.graph_id, "合成活動海報")
    graph.add_episode(project.graph_id, "活動海報包含醒目標題、日期和入口說明。角色認為日期容易漏看。")
    manager = SimulationManager()
    manager._save_simulation_state(SimulationState(run, project.project_id, project.graph_id, status=SimulationStatus.RUNNING))
    sim = SimulationRunState(run, runner_status=RunnerStatus.RUNNING,
                             total_rounds=1, current_round=1, twitter_completed=True)
    (work / "twitter").mkdir()
    (work / "twitter" / "actions.jsonl").write_text(json.dumps({
        "round": 1, "timestamp": "2026-12-03T00:00:00", "agent_id": 0, "agent_name": "合成角色",
        "action_type": "CREATE_POST", "action_args": {"content": "我先看見標題，但是日期太小。"},
        "success": True,
    }, ensure_ascii=False) + "\n", encoding="utf-8")
    (work / "synthetic-source.png").write_bytes(b"DO-NOT-PERSIST")
    SimulationRunner._save_run_state(sim)
    SimulationRunner._finalize_report_inputs(sim)
    assert sim.runner_status == RunnerStatus.COMPLETED
    print("CHECKPOINT_PRODUCED", run, flush=True)
else:
    assert not (work / "state.json").exists()
    client = app.test_client()
    status = client.get(f"/api/simulation/{run}/run-status")
    assert status.status_code == 200 and status.json["data"]["runner_status"] == "completed", status.get_data(as_text=True)
    assert not (work / "synthetic-source.png").exists()
    state = SimulationManager().get_simulation(run)
    assert GraphDatabase().graph_exists(state.graph_id)
    assert GraphDatabase().get_all_nodes(state.graph_id) == []
    if phase == "report":
        result = client.post("/api/report/generate", json={"simulation_id": run})
        assert result.status_code == 200, result.get_data(as_text=True)
        report = result.json['data']['report_id']
        end = time.monotonic() + 680
        while time.monotonic() < end:
            time.sleep(3)
            status = client.post("/api/report/generate/status", json={"task_id": result.json["data"]["task_id"]})
            data = status.json.get('data', {})
            assert data.get('status') != 'failed', status.get_data(as_text=True)
            if data.get('status') == 'completed':
                assert report_checkpoint.find_report(run) == report
                print("CROSS_INSTANCE_REPORT_GENERATED", report, flush=True)
                break
        else:
            raise RuntimeError("Report timed out")
    else:
        report = report_checkpoint.find_report(run)
        assert report, "No completed report persisted"
        assert not (Path(Config.UPLOAD_FOLDER) / "reports" / report).exists()
        result = client.get("/api/report/" + report)
        assert result.status_code == 200, result.get_data(as_text=True)
        assert result.json["data"]["status"] == "completed"
        assert "資料範圍" in result.json["data"]["markdown_content"]
        again = client.post("/api/report/generate", json={"simulation_id": run})
        assert again.json["data"]["report_id"] == report and again.json["data"]["already_generated"], again.get_data(as_text=True)
        print("CROSS_INSTANCE_REPORT_READBACK", report, flush=True)
