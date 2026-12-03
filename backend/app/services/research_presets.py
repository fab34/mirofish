"""Bounded, non-representative audience presets for simulation."""
import json

PRESETS = {
    "quick": {"roles": 8, "rounds": 12},
    "standard": {"roles": 16, "rounds": 24},
    "deep": {"roles": 32, "rounds": 36},
}


def validate_research_preset(name):
    if name is None:
        return None
    if not isinstance(name, str) or name not in PRESETS:
        raise ValueError("請選擇快速、標準或深入的調研規模。")
    return name


def audience_entities(requirement, document, preset, *, llm=None):
    from .kuzu_entity_reader import EntityNode
    if llm is None:
        from ..utils.llm_client import LLMClient
        llm = LLMClient()
    count = PRESETS[preset]["roles"]
    neutral = [
        ("第一次接觸的人", "沒有預先讀過介紹，依當下可見內容理解。"),
        ("對同類情境有經驗的人", "有一般使用經驗，但不假設知道本案決策。"),
        ("為具體目的而來的人", "會找清楚下一步、資格、時間或使用方式。"),
        ("停留時間有限的人", "先掃讀，不預設最後是否喜歡或採用。"),
    ]
    prompt = (
        "你是台灣使用者研究設計師。根據題目與素材規劃 4 個真實情境中的受眾類型，但不是招募到的真人；不要給虛構比例。"
        "只可以是匿名的人類角色或受眾類型。品牌、場地、產品、機器、服務名稱、公司和真實具名人物都不能當成受訪者。"
        "依題目挑選有用的不同任務和情境，不要預填結論、支持率、刻板印象或預設購買意願。"
        '輸出 JSON：{"audiences":[{"name":"第一次到場的訪客","context":"沒有先看介紹，想找入口"}]}。audiences 應有 4 筆，名稱和情境用台灣繁體中文。'
    )
    try:
        response = llm.chat_json(messages=[{"role": "system", "content": prompt},
            {"role": "user", "content": json.dumps({"題目": str(requirement)[:2600], "素材摘要": str(document)[:2600]},ensure_ascii=False)}],
            temperature=0.35, max_tokens=1000)
        rows = response.get("audiences")
        if not isinstance(rows, list):
            rows = []
        picked = []
        for row in rows:
            if not isinstance(row, dict) or not isinstance(row.get("name"), str) or not isinstance(row.get("context"), str):
                continue
            name, context = (row["name"].strip()[:34], row["context"].strip()[:150])
            if len(name) < 2 or not context or name in {x[0] for x in picked}:
                continue
            if not any(x in name for x in ("人","客","者","員","族","生","家長","住戶","家庭","粉絲","民眾","觀眾","旅客","玩家")):
                continue
            picked.append((name, context))
            if len(picked) == 4:
                break
        cohorts = (picked + [x for x in neutral if x[0] not in {y[0] for y in picked}])[:4]
    except Exception:
        cohorts = neutral
    modes = ("快速掃讀後先回想", "以實際任務逐一確認", "在干擾情境下做取捨", "比較兩個可能解讀")
    return [EntityNode(uuid=f"audience-{i+1:02d}", name=f"{cohorts[i%4][0]} {i//4+1:02d}",
            labels=["Entity","ResearchParticipant"],
            summary=f"虛構人類受眾。{cohorts[i%4][1]} 閱讀方式：{modes[(i//4)%len(modes)]}。在實際看素材前沒有預設評價。",
            attributes={"研究受眾": cohorts[i%4][0], "資料性質": "AI 模擬角色，不是真人調查"})
            for i in range(count)]
