import html
import json
import re
import zipfile
from pathlib import Path

EPUB_FLOW = Path(r"C:\Users\Dread\Desktop\书\印刷数字化流程与输出_现代精修版.epub")
EPUB_INKJET = Path(r"C:\Users\Dread\Desktop\书\喷墨印刷_现代精修版.epub")
OUT_ROOT = Path(r"d:\antigravity\printing-web")

# Official answers from Book 1 ch07.xhtml (verified against errata note on Project 4 Q8)
BOOK1_ANSWERS = {
    "ch01": {
        "tf": ["√", "√", "×", "×", "×", "√", "√", "√", "√", "×"],
        "mc": ["A", "C", "B", "D", "C"],
    },
    "ch02": {
        "tf": [
            "√", "√", "×", "√", "√", "×", "×", "√", "√", "√",
            "×", "×", "√", "√", "√", "×", "√", "×", "×", "√",
            "√", "×", "√", "√",
        ],
        "mc": ["D", "A", "C", "B", "C", "A", "D", "B"],
    },
    "ch03": {
        "tf": [
            "√", "√", "×", "×", "×", "√", "√", "√", "×", "√",
            "√", "×", "×", "×", "√", "×", "√", "√", "×", "√",
            "×", "√", "√", "√", "√",
        ],
        "mc": [],
    },
    "ch04": {
        "tf": ["√", "√", "√", "×", "√", "×", "√", "×", "×", "×"],
        "mc": ["A", "D", "C", "D", "D", "A", "B", "D", "D", "C"],
    },
    "ch05": {
        "tf": ["×", "√", "×", "×", "×", "√", "√", "×", "×", "√"],
        "mc": ["A", "A", "D", "C", "C", "D", "B", "C", "D", "C"],
    },
    "ch06": {
        "tf": ["√", "√", "√", "×", "√", "√", "√", "×", "√", "√"],
        "mc": ["C", "D", "B", "A", "C"],
    },
}


def strip_tags(s: str) -> str:
    s = re.sub(r"<br\s*/?>", " ", s, flags=re.I)
    s = re.sub(r"<[^>]+>", "", s)
    s = html.unescape(s)
    return re.sub(r"\s+", " ", s).strip()


def extract_assets(epub_path: Path, target_subdir: str) -> None:
    """Extract images/ and math/ from EPUB into web assets directory."""
    dest_base = OUT_ROOT / "assets" / target_subdir
    with zipfile.ZipFile(epub_path) as z:
        for name in z.namelist():
            if not name.startswith("OEBPS/"):
                continue
            rel = name[len("OEBPS/") :]
            if rel.startswith(("images/", "math/")) and not rel.endswith("/"):
                out_file = dest_base / rel
                out_file.parent.mkdir(parents=True, exist_ok=True)
                out_file.write_bytes(z.read(name))


def rewrite_body_html(raw_xhtml: str, asset_prefix: str, book_id: str) -> str:
    """Extract <body> inner HTML and rewrite image/math/chapter links for SPA."""
    m = re.search(r"<body[^>]*>(.*)</body>", raw_xhtml, flags=re.S | re.I)
    body = m.group(1) if m else raw_xhtml
    # Rewrite ../images/ and ../math/
    body = body.replace('src="../images/', f'src="assets/{asset_prefix}/images/')
    body = body.replace('src="../math/', f'src="assets/{asset_prefix}/math/')
    # Rewrite internal chapter links like href="ch07.xhtml" -> data-jump="flow:ch07"
    body = re.sub(
        r'href="(ch\d+)\.xhtml(?:#[^"]*)?"',
        lambda mm: f'href="#read/{book_id}/{mm.group(1)}" data-jump="{book_id}:{mm.group(1)}"',
        body,
    )
    # Add loading="lazy" to regular content images (not tiny math svgs)
    body = re.sub(
        r'<img (?![^>]*loading=)(?=[^>]*assets/[^"]*/images/)',
        '<img loading="lazy" ',
        body,
    )
    return body.strip()


def extract_headings(body_html: str) -> list[dict]:
    headings = []
    for m in re.finditer(r'<(h[23])\s+id="([^"]+)"[^>]*>(.*?)</\1>', body_html, flags=re.S | re.I):
        headings.append(
            {
                "level": int(m.group(1)[1]),
                "id": m.group(2),
                "text": strip_tags(m.group(3)),
            }
        )
    return headings


def extract_lead_and_summary(body_html: str) -> tuple[str, list[dict]]:
    """Extract 本章导读 HTML and 本章小结 bullets."""
    lead_html = ""
    lead_m = re.search(
        r'<aside class="callout[^"]*">\s*<div class="callout-title">本章导读</div>(.*?)</aside>',
        body_html,
        flags=re.S,
    )
    if lead_m:
        lead_html = lead_m.group(1).strip()

    summary_items: list[dict] = []
    sum_m = re.search(
        r'<h2[^>]*>本章小结[^<]*</h2>\s*(.*?)(?=<h2\b|$)',
        body_html,
        flags=re.S,
    )
    if sum_m:
        block = sum_m.group(1)
        for li in re.findall(r"<li[^>]*>(.*?)</li>", block, flags=re.S):
            txt = strip_tags(li)
            if txt:
                # Split "标题：内容" if present
                if "：" in txt:
                    k, v = txt.split("：", 1)
                    summary_items.append({"term": k.strip(), "detail": v.strip(), "html": li.strip()})
                else:
                    summary_items.append({"term": "核心要点", "detail": txt, "html": li.strip()})
        # Also handle table-based summary (e.g. inkjet ch02)
        if not summary_items and "<table" in block:
            rows = re.findall(r"<tr>(.*?)</tr>", block, flags=re.S)
            for r in rows[1:]:
                cols = [strip_tags(c) for c in re.findall(r"<td[^>]*>(.*?)</td>", r, flags=re.S)]
                if len(cols) >= 2:
                    summary_items.append(
                        {"term": cols[0], "detail": " | ".join(cols[1:]), "html": ""}
                    )
    return lead_html, summary_items


def parse_mc_options(li_inner: str) -> tuple[str, list[dict]]:
    """Parse question stem and A/B/C/D options from an MC <li> block."""
    ul_m = re.search(r"<ul>(.*?)</ul>", li_inner, flags=re.S)
    if not ul_m:
        return strip_tags(li_inner), []
    stem = strip_tags(li_inner[: ul_m.start()])
    opt_lis = re.findall(r"<li>(.*?)</li>", ul_m.group(1), flags=re.S)
    options: list[dict] = []
    for opt_raw in opt_lis:
        txt = strip_tags(opt_raw)
        # Some chapters put all options on one line: "A. xx　　B. yy　　C. zz　　D. ww"
        parts = re.split(r"\s*(?=[A-D][\.．、]\s*)", txt)
        for p in parts:
            p = p.strip()
            m = re.match(r"^([A-D])[\.．、]\s*(.+)$", p)
            if m:
                options.append({"key": m.group(1), "text": m.group(2).strip()})
    return stem, options


def extract_book1_quizzes(ch_id: str, raw_xhtml: str, ch_title: str) -> dict:
    """Extract TF, MC, and essay questions for a Book 1 chapter."""
    ans = BOOK1_ANSWERS.get(ch_id)
    if not ans or "项目训练题" not in raw_xhtml:
        return {"tf": [], "mc": [], "essay": []}

    part = raw_xhtml[raw_xhtml.find("项目训练题") :]
    if "<h2" in part[10:]:
        # cut off at 本章小结
        m_end = re.search(r'<h2[^>]*>本章小结', part)
        if m_end:
            part = part[: m_end.start()]

    tf_list = []
    tf_m = re.search(r"<h3[^>]*>一、判断题.*?</h3>\s*<ol>(.*?)</ol>", part, flags=re.S)
    if tf_m:
        items = re.findall(r"<li>(.*?)</li>", tf_m.group(1), flags=re.S)
        if len(items) != len(ans["tf"]):
            raise ValueError(f"{ch_id} TF count mismatch: {len(items)} vs {len(ans['tf'])}")
        for idx, (q_raw, a) in enumerate(zip(items, ans["tf"]), 1):
            tf_list.append(
                {
                    "id": f"{ch_id}-tf-{idx}",
                    "chapterId": ch_id,
                    "chapterTitle": ch_title,
                    "num": idx,
                    "type": "tf",
                    "question": strip_tags(q_raw),
                    "answer": a,
                }
            )

    mc_list = []
    mc_m = re.search(
        r"<h3[^>]*>二、(?:选择题|单选题).*?</h3>(.*?)(?=<h3\b|$)", part, flags=re.S
    )
    if mc_m:
        mc_block = mc_m.group(1)
        # Match each top-level <li> inside <ol>...</ol>
        q_items = []
        for ol_m in re.finditer(r"<ol>(.*?)</ol>", mc_block, flags=re.S):
            ol_inner = ol_m.group(1)
            # Split top-level <li> items (they contain <ul>...</ul>)
            for li_m in re.finditer(r"<li>(.*?</ul>\s*)</li>", ol_inner, flags=re.S):
                q_items.append(li_m.group(1))
        if len(q_items) != len(ans["mc"]):
            raise ValueError(f"{ch_id} MC count mismatch: {len(q_items)} vs {len(ans['mc'])}")
        for idx, (q_raw, a) in enumerate(zip(q_items, ans["mc"]), 1):
            stem, options = parse_mc_options(q_raw)
            if len(options) < 2:
                raise ValueError(f"{ch_id} MC Q{idx} parsed <2 options: {options}")
            mc_list.append(
                {
                    "id": f"{ch_id}-mc-{idx}",
                    "chapterId": ch_id,
                    "chapterTitle": ch_title,
                    "num": idx,
                    "type": "mc",
                    "question": stem,
                    "options": options,
                    "answer": a,
                }
            )

    essay_list = []
    es_m = re.search(r"<h3[^>]*>三、问答题.*?</h3>\s*<ol>(.*?)</ol>", part, flags=re.S)
    if es_m:
        for idx, q_raw in enumerate(re.findall(r"<li>(.*?)</li>", es_m.group(1), flags=re.S), 1):
            essay_list.append({"num": idx, "question": strip_tags(q_raw)})

    return {"tf": tf_list, "mc": mc_list, "essay": essay_list}


def extract_book2_symbols(raw_xhtml: str) -> list[dict]:
    """Extract the 91 physics symbols table from Book 2 ch11.xhtml."""
    symbols = []
    tbody_m = re.search(r"<tbody>(.*?)</tbody>", raw_xhtml, flags=re.S)
    if not tbody_m:
        return symbols
    for r in re.findall(r"<tr>(.*?)</tr>", tbody_m.group(1), flags=re.S):
        cols = re.findall(r"<td[^>]*>(.*?)</td>", r, flags=re.S)
        if len(cols) >= 2:
            symbols.append(
                {
                    "symbolHtml": cols[0].strip(),
                    "symbolText": strip_tags(cols[0]),
                    "meaning": strip_tags(cols[1]),
                }
            )
    return symbols


def process_book(epub_path: Path, book_id: str, title: str, subtitle: str, asset_prefix: str, ch_files: list[str]) -> dict:
    extract_assets(epub_path, asset_prefix)
    chapters = []
    all_quizzes = []
    symbols = []

    with zipfile.ZipFile(epub_path) as z:
        for ch_name in ch_files:
            ch_id = ch_name.replace(".xhtml", "")
            raw = z.read(f"OEBPS/text/{ch_name}").decode("utf-8", "ignore")
            h1_m = re.search(r"<h1[^>]*>(.*?)</h1>", raw, flags=re.S)
            ch_title = strip_tags(h1_m.group(1)) if h1_m else ch_id
            body_html = rewrite_body_html(raw, asset_prefix, book_id)
            headings = extract_headings(body_html)
            lead_html, summary_items = extract_lead_and_summary(body_html)
            plain_text = strip_tags(body_html)

            if book_id == "flow" and ch_id in BOOK1_ANSWERS:
                q_bundle = extract_book1_quizzes(ch_id, raw, ch_title)
                all_quizzes.extend(q_bundle["tf"])
                all_quizzes.extend(q_bundle["mc"])
            else:
                q_bundle = {"tf": [], "mc": [], "essay": []}

            if book_id == "inkjet" and ch_id == "ch11":
                symbols = extract_book2_symbols(raw)

            chapters.append(
                {
                    "id": ch_id,
                    "title": ch_title,
                    "headings": headings,
                    "leadHtml": lead_html,
                    "summary": summary_items,
                    "essays": q_bundle["essay"],
                    "plainText": plain_text,
                    "html": body_html,
                    "charCount": len(plain_text),
                }
            )

    return {
        "id": book_id,
        "title": title,
        "subtitle": subtitle,
        "chapters": chapters,
        "quizzes": all_quizzes,
        "symbols": symbols,
    }


def build_flashcards(flow_book: dict, inkjet_book: dict) -> list[dict]:
    cards: list[dict] = []

    # Curated high-yield conceptual comparison cards across both books
    curated = [
        ("两书总览", "《印刷数字化流程与输出》与《喷墨印刷》在印刷体系中分别承担什么角色？", "前者是上游“数字化大脑”（PDF 图文 + JDF 控制/管理信息，串联印前-印刷-印后）；后者是具体“成像执行端”（墨水喷射流体力学、CIJ/DOD 各喷头原理与印刷质量控制）。"),
        ("数字化流程", "数字化工作流程的“两大信息流”与对应通行文件格式是什么？", "技术信息流（图文信息 + 生产控制信息）和非技术信息流（经营管理与商务信息）。通行分工：PDF 记载图文信息；JDF 记载生产控制与管理信息。"),
        ("数字化流程", "数字化工作流程的四个演进阶段分别是什么？", "1. 桌面出版系统 DTP（手工拼大版）→ 2. 数字拼大版 + 计算机到胶片 CTF → 3. 计算机直接制版 CTP（彻底省去胶片与晒版）→ 4. 计算机集成制造 CIM（印前成为全厂数据发源地，消除自动化孤岛）。"),
        ("数字化流程", "CIP3/PPF 与 CIP4/JDF 的核心区别是什么？", "PPF（1995，基于 PostScript）实现印前-印刷-印后“垂直集成”，但属于单向开环控制、不含 MIS 排程；JDF（2000 合并 CIP4，基于 XML）实现“垂直集成 + 水平整合”，带节点输入输出与“消息服务”双向闭环。"),
        ("数字化流程", "企业落地 PPF 或 JDF 必须同时具备哪四个条件？", "1. 印前配置 CTP 及可生成 PPF/JDF 的工作流程；2. 印刷车间局域网互联；3. 部署 CIP3/4 控制系统服务器；4. 印刷机硬件配备油墨预置系统。"),
        ("喷墨印刷", "为什么绝对不能用运动黏度 ν 跨密度比较流体的“黏稠度”？", "因为 ν = μ / ρ。空气的运动黏度 ν 比水大十余倍，但水的动力黏度 μ 是空气的几十倍！μ 才是衡量流体真实黏滞阻力的指标。"),
        ("喷墨印刷", "温度升高时，液体和气体的黏性为何变化相反？", "液体升温黏性减小（分子间距增大、分子间引力减弱）；气体升温黏性增大（分子热运动与碰撞动量交换加剧）。"),
        ("喷墨印刷", "什么是喷墨喷嘴的哈根–泊肃叶“四次方效应”？", "直圆管层流流量与半径/管径的四次方成正比（Q ∝ r⁴）。喷嘴直径哪怕缩小一半，相同压差下流量直接跌为原来的 1/16（或需 16 倍压差）。"),
        ("喷墨印刷", "雷诺数 Re 与韦伯数 We 分别衡量什么？热气泡喷墨临界 Re 常取多少？", "Re = 惯性力 / 黏性力，判别层流 vs 紊流（常规圆管下临界 2300，热气泡喷墨微尺度常取 1160）；We = 惯性力 / 表面张力，分析射流断裂、弯月面薄膜流与墨滴撞纸扩展。"),
    ]
    for idx, (tag, front, back) in enumerate(curated, 1):
        cards.append(
            {
                "id": f"curated-{idx}",
                "bookId": "both",
                "tag": tag,
                "front": front,
                "back": back,
            }
        )

    # Auto-add every chapter summary item as a flashcard
    for book in (flow_book, inkjet_book):
        for ch in book["chapters"]:
            for j, item in enumerate(ch["summary"], 1):
                cards.append(
                    {
                        "id": f"{book['id']}-{ch['id']}-sum-{j}",
                        "bookId": book["id"],
                        "chapterId": ch["id"],
                        "tag": f"{book['title']} · {ch['title']}",
                        "front": f"【{ch['title']}】{item['term']} — 核心要点是什么？",
                        "back": item["detail"],
                    }
                )

    return cards


def main() -> None:
    OUT_ROOT.mkdir(parents=True, exist_ok=True)
    flow_files = [f"ch{i:02d}.xhtml" for i in range(8)]
    inkjet_files = [f"ch{i:02d}.xhtml" for i in range(12)]

    flow_book = process_book(
        EPUB_FLOW,
        "flow",
        "印刷数字化流程与输出",
        "现代精修版 · 六大项目全流程实战与训练",
        "flow",
        flow_files,
    )
    inkjet_book = process_book(
        EPUB_INKJET,
        "inkjet",
        "喷墨印刷",
        "现代精修版 · 流体动力学原理与十大核心技术",
        "inkjet",
        inkjet_files,
    )

    flashcards = build_flashcards(flow_book, inkjet_book)

    payload = {
        "books": [flow_book, inkjet_book],
        "flashcards": flashcards,
    }

    data_dir = OUT_ROOT / "data"
    data_dir.mkdir(parents=True, exist_ok=True)
    js_out = data_dir / "books_data.js"
    js_text = "window.BOOKS_DATA = " + json.dumps(payload, ensure_ascii=False) + ";\n"
    js_out.write_text(js_text, encoding="utf-8")

    print(
        f"Flow chapters: {len(flow_book['chapters'])}, quizzes: {len(flow_book['quizzes'])}"
    )
    print(
        f"Inkjet chapters: {len(inkjet_book['chapters'])}, symbols: {len(inkjet_book['symbols'])}"
    )
    print(f"Flashcards: {len(flashcards)}")
    print(f"Wrote {js_out} ({js_out.stat().st_size / 1024:.1f} KB)")


if __name__ == "__main__":
    main()
