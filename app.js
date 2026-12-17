(() => {
  const DATA = window.BOOKS_DATA;
  const STORAGE_KEY = "print_study_hub_v1";

  const defaultState = {
    theme: "light",
    fontSize: "md",
    activeTab: "overview",
    overviewBook: "flow",
    currentBook: "flow",
    currentChapter: "ch01",
    chapterStatus: {},
    quizAnswers: {},
    cardRatings: {},
  };

  let state = loadState();
  let expandAllSummaries = false;
  let quizOrderSeed = null;
  let activeDeck = "all";
  let cardIndex = 0;

  function loadState() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (!raw) return { ...defaultState };
      return { ...defaultState, ...JSON.parse(raw) };
    } catch {
      return { ...defaultState };
    }
  }

  function saveState() {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
    } catch {
      // ignore storage quota errors
    }
  }

  function esc(str) {
    return String(str)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;");
  }

  function getBook(bookId) {
    return DATA.books.find((b) => b.id === bookId) || DATA.books[0];
  }

  function getChapter(bookId, chId) {
    const b = getBook(bookId);
    return b.chapters.find((c) => c.id === chId) || b.chapters[0];
  }

  function getStatus(bookId, chId) {
    return state.chapterStatus[`${bookId}:${chId}`] || "unread";
  }

  function statusLabel(st) {
    if (st === "mastered") return "✓ 已掌握";
    if (st === "reading") return "◐ 在读";
    return "○ 未读";
  }

  // --- Theme & Font Size ---
  function applyTheme() {
    document.documentElement.setAttribute("data-theme", state.theme);
  }

  function applyFontSize() {
    const el = document.getElementById("chapterContent");
    el.classList.remove("size-sm", "size-md", "size-lg");
    el.classList.add(`size-${state.fontSize}`);
    document.querySelectorAll(".font-size-btns .mini-btn").forEach((b) => {
      b.classList.toggle("active", b.dataset.size === state.fontSize);
    });
  }

  // --- Tabs & Routing ---
  function switchTab(tab, skipHash = false) {
    state.activeTab = tab;
    saveState();
    document.querySelectorAll(".nav-tab").forEach((b) => {
      b.classList.toggle("active", b.dataset.tab === tab);
    });
    document.querySelectorAll(".tab-panel").forEach((p) => {
      p.classList.toggle("active", p.id === `tab-${tab}`);
    });
    if (!skipHash) {
      if (tab === "reader") {
        location.hash = `#read/${state.currentBook}/${state.currentChapter}`;
      } else {
        location.hash = `#${tab}`;
      }
    }
    if (tab === "overview") renderOverview();
    if (tab === "reader") renderReader();
    if (tab === "quiz") renderQuiz();
    if (tab === "cards") renderCards();
    if (tab === "lab") initLab();
  }

  function openChapter(bookId, chId) {
    state.currentBook = bookId;
    state.currentChapter = chId;
    if (getStatus(bookId, chId) === "unread") {
      state.chapterStatus[`${bookId}:${chId}`] = "reading";
    }
    saveState();
    switchTab("reader");
    document.getElementById("readerSidebar").classList.remove("open");
    window.scrollTo({ top: 0, behavior: "smooth" });
  }

  // --- Tab 1: Overview ---
  function renderHeroStats() {
    const totalChapters = DATA.books.reduce((s, b) => s + b.chapters.length, 0);
    const masteredCount = Object.values(state.chapterStatus).filter((v) => v === "mastered").length;
    const quizzes = DATA.books[0].quizzes;
    const answered = quizzes.filter((q) => state.quizAnswers[q.id] !== undefined);
    const correct = answered.filter((q) => state.quizAnswers[q.id] === q.answer);
    const acc = answered.length ? Math.round((correct.length / answered.length) * 100) : 0;

    document.getElementById("heroStats").innerHTML = `
      <div class="stat-pill"><strong>${masteredCount} / ${totalChapters}</strong><span>已掌握章节</span></div>
      <div class="stat-pill"><strong>${answered.length} / ${quizzes.length}</strong><span>训练题进度</span></div>
      <div class="stat-pill"><strong>${acc}%</strong><span>答题正确率</span></div>
    `;
  }

  function renderOverview() {
    renderHeroStats();
    const container = document.getElementById("overviewContent");
    const mode = state.overviewBook;

    document.querySelectorAll("#overviewBookFilter .pill").forEach((p) => {
      p.classList.toggle("active", p.dataset.book === mode);
    });

    if (mode === "symbols") {
      const symbols = DATA.books[1].symbols;
      container.innerHTML = `
        <div class="symbols-wrap">
          <input id="symbolSearchInput" class="symbols-filter" type="search" placeholder="筛选物理符号或含义，如：Re、黏度、表面张力..." />
          <div class="table-wrap">
            <table>
              <thead><tr><th style="width:120px">符号</th><th>物理含义与说明</th></tr></thead>
              <tbody id="symbolTableBody"></tbody>
            </table>
          </div>
        </div>
      `;
      const renderRows = (q = "") => {
        const kw = q.trim().toLowerCase();
        const rows = symbols.filter(
          (s) => !kw || s.symbolText.toLowerCase().includes(kw) || s.meaning.toLowerCase().includes(kw)
        );
        document.getElementById("symbolTableBody").innerHTML = rows
          .map((s) => `<tr><td><strong>${s.symbolHtml}</strong></td><td>${esc(s.meaning)}</td></tr>`)
          .join("");
      };
      renderRows();
      document.getElementById("symbolSearchInput").addEventListener("input", (e) => renderRows(e.target.value));
      return;
    }

    const book = getBook(mode);
    container.innerHTML = book.chapters
      .map((ch) => {
        const st = getStatus(book.id, ch.id);
        const sumHtml = ch.summary.length
          ? `<details class="summary-details" ${expandAllSummaries ? "open" : ""}>
              <summary>本章小结（${ch.summary.length} 条核心结论）</summary>
              <ul class="summary-list">${ch.summary
                .map((it) => `<li><strong>${esc(it.term)}</strong>：${esc(it.detail)}</li>`)
                .join("")}</ul>
            </details>`
          : "";
        const leadHtml = ch.leadHtml
          ? `<details class="summary-details" ${expandAllSummaries ? "open" : ""}>
              <summary>本章导读</summary>
              <div class="muted" style="margin-top:6px">${ch.leadHtml}</div>
            </details>`
          : "";

        return `
          <div class="chapter-card">
            <div class="chapter-card-head">
              <h3>${esc(ch.title)}</h3>
              <span class="badge-status badge-${st}">${statusLabel(st)}</span>
            </div>
            ${leadHtml}
            ${sumHtml}
            <div class="chapter-card-foot">
              <span>${Math.round(ch.charCount / 100) / 10}k 字 · ${ch.headings.length} 节</span>
              <button class="btn-secondary" data-open="${book.id}:${ch.id}">精读本章 →</button>
            </div>
          </div>
        `;
      })
      .join("");

    container.querySelectorAll("[data-open]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const [bId, cId] = btn.dataset.open.split(":");
        openChapter(bId, cId);
      });
    });
  }

  // --- Tab 2: Reader ---
  function renderReader() {
    const book = getBook(state.currentBook);
    const ch = getChapter(state.currentBook, state.currentChapter);
    state.currentChapter = ch.id;

    document.querySelectorAll(".book-btn").forEach((b) => {
      b.classList.toggle("active", b.dataset.book === book.id);
    });

    const listEl = document.getElementById("chapterList");
    listEl.innerHTML = book.chapters
      .map((item) => {
        const st = getStatus(book.id, item.id);
        const dot = st === "mastered" ? "✓" : st === "reading" ? "◐" : "";
        return `
          <button class="chapter-nav-item ${item.id === ch.id ? "active" : ""}" data-chid="${item.id}">
            <span>${esc(item.title)}</span>
            <span style="font-size:0.78rem;color:var(--green)">${dot}</span>
          </button>
        `;
      })
      .join("");

    listEl.querySelectorAll(".chapter-nav-item").forEach((b) => {
      b.addEventListener("click", () => openChapter(book.id, b.dataset.chid));
    });

    document.getElementById("readerBreadcrumb").textContent = `${book.title} / ${ch.title}`;

    const st = getStatus(book.id, ch.id);
    const stBtn = document.getElementById("btnChapterStatus");
    stBtn.dataset.status = st;
    stBtn.textContent = statusLabel(st);

    const contentEl = document.getElementById("chapterContent");
    contentEl.innerHTML = ch.html;

    // Mark 本章小结 list so skim mode preserves it
    const sumHeading = Array.from(contentEl.querySelectorAll("h2")).find((h) =>
      h.textContent.includes("本章小结")
    );
    if (sumHeading) {
      let sib = sumHeading.nextElementSibling;
      while (sib && sib.tagName !== "H2") {
        sib.classList.add("summary-keep");
        sib = sib.nextElementSibling;
      }
    }

    // Wire internal links & lightbox images
    contentEl.querySelectorAll("[data-jump]").forEach((a) => {
      a.addEventListener("click", (e) => {
        e.preventDefault();
        const [bId, cId] = a.dataset.jump.split(":");
        openChapter(bId, cId);
      });
    });

    contentEl.querySelectorAll(".fig-box img").forEach((img) => {
      img.addEventListener("click", () => {
        const cap = img.closest("figure")?.querySelector("figcaption")?.textContent || img.alt || "";
        openLightbox(img.src, cap);
      });
    });

    // In-page TOC
    const tocEl = document.getElementById("inPageToc");
    tocEl.innerHTML = ch.headings
      .map(
        (h) =>
          `<a href="#${esc(h.id)}" class="toc-l${h.level}" data-target="${esc(h.id)}">${esc(h.text)}</a>`
      )
      .join("");
    tocEl.querySelectorAll("a").forEach((a) => {
      a.addEventListener("click", (e) => {
        e.preventDefault();
        const target = document.getElementById(a.dataset.target);
        if (target) target.scrollIntoView({ behavior: "smooth", block: "start" });
      });
    });

    // Prev / Next buttons
    const idx = book.chapters.findIndex((c) => c.id === ch.id);
    const prevBtn = document.getElementById("btnPrevChapter");
    const nextBtn = document.getElementById("btnNextChapter");
    prevBtn.disabled = idx <= 0;
    nextBtn.disabled = idx >= book.chapters.length - 1;
    prevBtn.onclick = () => idx > 0 && openChapter(book.id, book.chapters[idx - 1].id);
    nextBtn.onclick = () => idx < book.chapters.length - 1 && openChapter(book.id, book.chapters[idx + 1].id);

    applyFontSize();
  }

  // --- Tab 3: Quiz ---
  function renderQuiz() {
    const allQ = DATA.books[0].quizzes;
    const answered = allQ.filter((q) => state.quizAnswers[q.id] !== undefined);
    const correct = answered.filter((q) => state.quizAnswers[q.id] === q.answer);
    const wrongCount = answered.length - correct.length;
    document.getElementById("quizStatsText").textContent =
      `已作答 ${answered.length} / ${allQ.length} 题 · 答对 ${correct.length} 题 · 错题本 ${wrongCount} 题`;

    const chFilter = document.getElementById("quizChapterSelect").value;
    const modeFilter = document.getElementById("quizModeSelect").value;

    let list = allQ.filter((q) => chFilter === "all" || q.chapterId === chFilter);
    if (modeFilter === "unanswered") list = list.filter((q) => state.quizAnswers[q.id] === undefined);
    if (modeFilter === "wrong") list = list.filter((q) => state.quizAnswers[q.id] && state.quizAnswers[q.id] !== q.answer);
    if (modeFilter === "tf") list = list.filter((q) => q.type === "tf");
    if (modeFilter === "mc") list = list.filter((q) => q.type === "mc");

    if (quizOrderSeed) {
      list = [...list].sort((a, b) => {
        const ha = ((a.id.charCodeAt(4) * 31 + a.num * quizOrderSeed) % 97);
        const hb = ((b.id.charCodeAt(4) * 31 + b.num * quizOrderSeed) % 97);
        return ha - hb;
      });
    }

    const listEl = document.getElementById("quizList");
    if (!list.length) {
      listEl.innerHTML = `<div class="quiz-card"><p class="muted" style="margin:0">当前筛选条件下没有题目 🎉</p></div>`;
    } else {
      listEl.innerHTML = list
        .map((q) => {
          const userAns = state.quizAnswers[q.id];
          const opts =
            q.type === "tf"
              ? [
                  { key: "√", text: "√ 正确" },
                  { key: "×", text: "× 错误" },
                ]
              : q.options;

          const optsHtml = opts
            .map((o) => {
              let cls = "opt-btn";
              if (userAns !== undefined) {
                if (o.key === q.answer) cls += " correct";
                else if (o.key === userAns) cls += " wrong";
              }
              const label = q.type === "tf" ? o.text : `${o.key}. ${o.text}`;
              return `<button class="${cls}" data-qid="${q.id}" data-key="${esc(o.key)}">${esc(label)}</button>`;
            })
            .join("");

          let fbHtml = "";
          if (userAns !== undefined) {
            const ok = userAns === q.answer;
            fbHtml = `
              <div class="quiz-feedback">
                <span style="color:${ok ? "var(--green)" : "var(--red)"};font-weight:700">
                  ${ok ? "✓ 回答正确" : `✗ 正确答案：${esc(q.answer)}`}
                </span>
                <button class="btn-ghost" data-jump-ch="${q.chapterId}">回看章节：${esc(q.chapterTitle)}</button>
              </div>
            `;
          }

          return `
            <div class="quiz-card">
              <div class="quiz-meta">
                <span>${esc(q.chapterTitle)} · ${q.type === "tf" ? "判断题" : "选择题"} #${q.num}</span>
              </div>
              <div class="quiz-q">${esc(q.question)}</div>
              <div class="quiz-options">${optsHtml}</div>
              ${fbHtml}
            </div>
          `;
        })
        .join("");

      listEl.querySelectorAll(".opt-btn").forEach((btn) => {
        btn.addEventListener("click", () => {
          state.quizAnswers[btn.dataset.qid] = btn.dataset.key;
          saveState();
          renderQuiz();
        });
      });

      listEl.querySelectorAll("[data-jump-ch]").forEach((btn) => {
        btn.addEventListener("click", () => openChapter("flow", btn.dataset.jumpCh));
      });
    }

    // Essay section
    const essayChapters = DATA.books[0].chapters.filter(
      (c) => c.essays && c.essays.length && (chFilter === "all" || c.id === chFilter)
    );
    document.getElementById("essaySection").innerHTML = essayChapters.length
      ? `<h3>问答题口头自测（对照各章小结检视）</h3>` +
        essayChapters
          .map(
            (c) => `
          <div class="essay-card">
            <strong>${esc(c.title)}</strong>
            <ol style="margin:8px 0">${c.essays.map((e) => `<li>${esc(e.question)}</li>`).join("")}</ol>
            <button class="btn-secondary" data-essay-ch="${c.id}">查看本章正文与小结 →</button>
          </div>`
          )
          .join("")
      : "";
    document.querySelectorAll("[data-essay-ch]").forEach((b) => {
      b.addEventListener("click", () => openChapter("flow", b.dataset.essayCh));
    });
  }

  // --- Tab 4: Flashcards ---
  function getActiveDeckCards() {
    if (activeDeck === "symbols") {
      return DATA.books[1].symbols.map((s, idx) => ({
        id: `sym-${idx}`,
        bookId: "inkjet",
        chapterId: "ch11",
        tag: "《喷墨印刷》91 物理符号",
        front: `符号：${s.symbolText}`,
        back: s.meaning,
      }));
    }
    let cards = DATA.flashcards;
    if (activeDeck === "flow") cards = cards.filter((c) => c.bookId === "flow" || c.bookId === "both");
    else if (activeDeck === "inkjet") cards = cards.filter((c) => c.bookId === "inkjet" || c.bookId === "both");
    else if (activeDeck === "review") {
      const hardOrMed = cards.filter((c) => {
        const r = state.cardRatings[c.id];
        return r === "hard" || r === "medium";
      });
      cards = hardOrMed.length ? hardOrMed : cards;
    }
    return cards;
  }

  function renderCards() {
    document.querySelectorAll("#cardDeckFilter .pill").forEach((p) => {
      p.classList.toggle("active", p.dataset.deck === activeDeck);
    });
    const deck = getActiveDeckCards();
    if (!deck.length) return;
    if (cardIndex >= deck.length) cardIndex = 0;
    if (cardIndex < 0) cardIndex = deck.length - 1;
    const card = deck[cardIndex];

    document.getElementById("cardCounter").textContent = `${cardIndex + 1} / ${deck.length}`;
    document.getElementById("cardTag").textContent = card.tag;
    document.getElementById("cardTagBack").textContent = card.tag;
    document.getElementById("cardFront").textContent = card.front;
    document.getElementById("cardBack").textContent = card.back;
    document.getElementById("flashcardInner").classList.remove("flipped");

    const srcEl = document.getElementById("cardSourceLink");
    if (card.chapterId && card.bookId !== "both") {
      srcEl.innerHTML = `<button class="btn-ghost" id="btnCardJump">打开原书对应章节 →</button>`;
      document.getElementById("btnCardJump").onclick = (e) => {
        e.stopPropagation();
        openChapter(card.bookId, card.chapterId);
      };
    } else {
      srcEl.textContent = "跨章节核心精炼卡";
    }
  }

  // --- Tab 5: Inkjet Physics Lab ---
  let labAnimId = null;
  let droplets = [];
  let lastDropTime = 0;

  function readLabParams() {
    const d_um = parseFloat(document.getElementById("slD").value);
    const u = parseFloat(document.getElementById("slU").value);
    const mu_mPas = parseFloat(document.getElementById("slMu").value);
    const sigma_mNm = parseFloat(document.getElementById("slSigma").value);
    const rho = parseFloat(document.getElementById("slRho").value);

    document.getElementById("valD").textContent = `${d_um} μm`;
    document.getElementById("valU").textContent = `${u.toFixed(1)} m/s`;
    document.getElementById("valMu").textContent = `${mu_mPas.toFixed(1)} mPa·s`;
    document.getElementById("valSigma").textContent = `${sigma_mNm} mN/m`;
    document.getElementById("valRho").textContent = `${rho} kg/m³`;

    const d = d_um * 1e-6;
    const mu = mu_mPas * 1e-3;
    const sigma = sigma_mNm * 1e-3;

    const Re = (rho * u * d) / mu;
    const We = (rho * u * u * d) / sigma;
    const Oh = Math.sqrt(We) / Re;
    const Z = 1 / Oh;
    const qRatio = Math.pow(d_um / 25, 4);

    return { d_um, u, mu_mPas, sigma_mNm, rho, Re, We, Oh, Z, qRatio };
  }

  function updateLabReadout() {
    const p = readLabParams();
    const flowRegime =
      p.Re <= 1160 ? "稳定层流 (满足热喷墨 1160 准则)" : p.Re <= 2300 ? "临界/微尺度过渡风险" : "紊流风险 (>2300)";
    const dropRegime =
      p.Z < 1
        ? "黏性过强：能量耗散大，难拉断成滴 / 易堵塞"
        : p.Z <= 10
        ? "理想可喷射窗口 (1 ≤ Z ≤ 10)：单滴干脆"
        : "低黏高惯性 (Z > 10)：射流易拖尾产生卫星墨滴";

    document.getElementById("labMetrics").innerHTML = `
      <div class="metric-box"><span>雷诺数 Re (惯性/黏性)</span><strong>${p.Re.toFixed(1)}</strong></div>
      <div class="metric-box"><span>韦伯数 We (惯性/表张力)</span><strong>${p.We.toFixed(1)}</strong></div>
      <div class="metric-box"><span>可喷射数 Z = 1/Oh</span><strong>${p.Z.toFixed(2)}</strong></div>
      <div class="metric-box"><span>层流流量比 (d/25)⁴</span><strong>${p.qRatio.toFixed(3)}×</strong></div>
    `;

    document.getElementById("labDiagnosis").innerHTML = `
      <strong>流态判断：</strong>${flowRegime}<br/>
      <strong>成滴窗口：</strong>${dropRegime}<br/>
      <strong>四次方效应提示：</strong>同等压差下，当前孔径流量为 25 μm 基准喷嘴的 <strong>${p.qRatio.toFixed(3)} 倍</strong>（所需同流量压差为 <strong>${(1 / p.qRatio).toFixed(2)} 倍</strong>）。
    `;
    return p;
  }

  function initLab() {
    if (labAnimId) cancelAnimationFrame(labAnimId);
    const canvas = document.getElementById("labCanvas");
    const ctx = canvas.getContext("2d");

    const step = (ts) => {
      if (state.activeTab !== "lab") return;
      const p = readLabParams();

      ctx.clearRect(0, 0, canvas.width, canvas.height);

      // Nozzle drawing on left
      const nozzleY = canvas.height / 2;
      const mouthH = Math.max(8, p.d_um * 0.65);
      ctx.fillStyle = "#334155";
      ctx.fillRect(0, 40, 72, nozzleY - mouthH / 2 - 40);
      ctx.fillRect(0, nozzleY + mouthH / 2, 72, canvas.height - 40 - (nozzleY + mouthH / 2));
      ctx.fillStyle = "#38bdf8";
      ctx.fillRect(0, nozzleY - mouthH / 2, 72, mouthH);

      // Paper substrate on right
      ctx.fillStyle = "#f8fafc";
      ctx.fillRect(canvas.width - 28, 24, 16, canvas.height - 48);

      // Spawn droplets
      const interval = Math.max(110, 480 - p.u * 15);
      if (ts - lastDropTime > interval) {
        lastDropTime = ts;
        if (p.Z >= 0.7) {
          droplets.push({ x: 76, y: nozzleY, r: Math.max(4, mouthH * 0.45), vx: 1.5 + p.u * 0.28, vy: 0, sat: p.Z > 10 });
          if (p.Z > 10) {
            droplets.push({
              x: 68,
              y: nozzleY + (Math.random() - 0.5) * 4,
              r: Math.max(2, mouthH * 0.18),
              vx: 1.2 + p.u * 0.24,
              vy: (Math.random() - 0.5) * 0.45,
              sat: true,
            });
          }
        }
      }

      droplets = droplets.filter((d) => d.x < canvas.width - 28);
      for (const dr of droplets) {
        dr.x += dr.vx;
        dr.y += dr.vy;
        ctx.beginPath();
        ctx.arc(dr.x, dr.y, dr.r, 0, Math.PI * 2);
        ctx.fillStyle = dr.sat && dr.r < 4 ? "#fbbf24" : "#38bdf8";
        ctx.fill();
      }

      ctx.fillStyle = "#94a3b8";
      ctx.font = "12px sans-serif";
      ctx.fillText(`喷嘴 d=${p.d_um}μm`, 10, 24);
      ctx.fillText("承印物", canvas.width - 48, 18);

      labAnimId = requestAnimationFrame(step);
    };

    updateLabReadout();
    labAnimId = requestAnimationFrame(step);
  }

  // --- Global Search ---
  function runSearch(query) {
    const dd = document.getElementById("searchDropdown");
    const q = query.trim().toLowerCase();
    if (!q) {
      dd.classList.add("hidden");
      return;
    }

    const hits = [];
    for (const b of DATA.books) {
      for (const ch of b.chapters) {
        const idx = ch.plainText.toLowerCase().indexOf(q);
        if (idx !== -1 || ch.title.toLowerCase().includes(q)) {
          const start = Math.max(0, idx - 26);
          const snippet = idx === -1 ? ch.title : ch.plainText.slice(start, start + 88);
          hits.push({ bookId: b.id, bookTitle: b.title, chId: ch.id, chTitle: ch.title, snippet });
        }
        if (hits.length >= 14) break;
      }
      if (hits.length >= 14) break;
    }

    if (!hits.length) {
      dd.innerHTML = `<div class="search-item"><span class="muted">没有找到匹配 “${esc(query)}” 的内容</span></div>`;
    } else {
      dd.innerHTML = hits
        .map((h) => {
          const safeSnip = esc(h.snippet).replace(
            new RegExp(esc(query).replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), "gi"),
            (m) => `<mark>${m}</mark>`
          );
          return `
            <div class="search-item" data-hit="${h.bookId}:${h.chId}">
              <div class="search-item-meta">${esc(h.bookTitle)} · ${esc(h.chTitle)}</div>
              <div class="search-item-snippet">…${safeSnip}…</div>
            </div>
          `;
        })
        .join("");
      dd.querySelectorAll("[data-hit]").forEach((el) => {
        el.addEventListener("click", () => {
          const [bId, cId] = el.dataset.hit.split(":");
          dd.classList.add("hidden");
          openChapter(bId, cId);
        });
      });
    }
    dd.classList.remove("hidden");
  }

  // --- Lightbox & Modal ---
  function openLightbox(src, caption) {
    document.getElementById("lightboxImg").src = src;
    document.getElementById("lightboxCaption").textContent = caption;
    document.getElementById("lightbox").classList.remove("hidden");
  }

  function bindEvents() {
    document.querySelectorAll(".nav-tab").forEach((btn) => {
      btn.addEventListener("click", () => switchTab(btn.dataset.tab));
    });

    document.getElementById("btnSidebarToggle").addEventListener("click", () => {
      if (state.activeTab !== "reader") switchTab("reader");
      document.getElementById("readerSidebar").classList.toggle("open");
    });

    document.getElementById("btnTheme").addEventListener("click", () => {
      state.theme = state.theme === "light" ? "dark" : "light";
      saveState();
      applyTheme();
    });

    document.querySelectorAll("#overviewBookFilter .pill").forEach((p) => {
      p.addEventListener("click", () => {
        state.overviewBook = p.dataset.book;
        saveState();
        renderOverview();
      });
    });

    document.getElementById("btnExpandAllSummaries").addEventListener("click", () => {
      expandAllSummaries = !expandAllSummaries;
      renderOverview();
    });

    document.querySelectorAll(".book-btn").forEach((b) => {
      b.addEventListener("click", () => openChapter(b.dataset.book, "ch01"));
    });

    document.getElementById("chkSkimMode").addEventListener("change", (e) => {
      document.getElementById("chapterContent").classList.toggle("skim-mode", e.target.checked);
    });

    document.querySelectorAll(".font-size-btns .mini-btn").forEach((b) => {
      b.addEventListener("click", () => {
        state.fontSize = b.dataset.size;
        saveState();
        applyFontSize();
      });
    });

    document.getElementById("btnChapterStatus").addEventListener("click", () => {
      const key = `${state.currentBook}:${state.currentChapter}`;
      const cur = getStatus(state.currentBook, state.currentChapter);
      const next = cur === "unread" ? "reading" : cur === "reading" ? "mastered" : "unread";
      state.chapterStatus[key] = next;
      saveState();
      renderReader();
    });

    // Quiz filters
    document.getElementById("quizChapterSelect").addEventListener("change", renderQuiz);
    document.getElementById("quizModeSelect").addEventListener("change", renderQuiz);
    document.getElementById("btnShuffleQuiz").addEventListener("click", () => {
      quizOrderSeed = Math.floor(Math.random() * 90) + 7;
      renderQuiz();
    });
    document.getElementById("btnResetQuiz").addEventListener("click", () => {
      if (confirm("确定清空所有刷题记录吗？")) {
        state.quizAnswers = {};
        saveState();
        renderQuiz();
      }
    });

    // Flashcards
    document.querySelectorAll("#cardDeckFilter .pill").forEach((p) => {
      p.addEventListener("click", () => {
        activeDeck = p.dataset.deck;
        cardIndex = 0;
        renderCards();
      });
    });
    document.getElementById("flashcardStage").addEventListener("click", () => {
      document.getElementById("flashcardInner").classList.toggle("flipped");
    });
    document.getElementById("btnCardPrev").addEventListener("click", () => {
      cardIndex -= 1;
      renderCards();
    });
    document.getElementById("btnCardNext").addEventListener("click", () => {
      cardIndex += 1;
      renderCards();
    });
    const rateCard = (rating) => {
      const deck = getActiveDeckCards();
      const card = deck[cardIndex];
      if (card) {
        state.cardRatings[card.id] = rating;
        saveState();
      }
      cardIndex += 1;
      renderCards();
    };
    document.getElementById("btnRateHard").addEventListener("click", () => rateCard("hard"));
    document.getElementById("btnRateMedium").addEventListener("click", () => rateCard("medium"));
    document.getElementById("btnRateEasy").addEventListener("click", () => rateCard("easy"));

    // Lab sliders & presets
    ["slD", "slU", "slMu", "slSigma", "slRho"].forEach((id) => {
      document.getElementById(id).addEventListener("input", updateLabReadout);
    });
    const presets = {
      normal: [25, 8, 4, 35, 1050],
      clog: [12, 8, 4, 35, 1050],
      viscous: [20, 4, 24, 38, 1100],
      satellite: [35, 20, 1.5, 26, 1050],
    };
    document.querySelectorAll("[data-preset]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const vals = presets[btn.dataset.preset];
        ["slD", "slU", "slMu", "slSigma", "slRho"].forEach((id, i) => {
          document.getElementById(id).value = vals[i];
        });
        updateLabReadout();
      });
    });

    // Global search
    const searchInput = document.getElementById("globalSearch");
    searchInput.addEventListener("input", (e) => runSearch(e.target.value));
    document.addEventListener("click", (e) => {
      if (!e.target.closest(".search-box")) {
        document.getElementById("searchDropdown").classList.add("hidden");
      }
    });
    document.addEventListener("keydown", (e) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        searchInput.focus();
      }
      if (e.key === "Escape") {
        document.getElementById("lightbox").classList.add("hidden");
        document.getElementById("progressModal").classList.add("hidden");
        document.getElementById("searchDropdown").classList.add("hidden");
      }
      if (state.activeTab === "cards" && e.code === "Space" && document.activeElement.tagName !== "INPUT") {
        e.preventDefault();
        document.getElementById("flashcardInner").classList.toggle("flipped");
      }
    });

    // Lightbox close
    document.getElementById("lightboxClose").addEventListener("click", () => {
      document.getElementById("lightbox").classList.add("hidden");
    });
    document.getElementById("lightbox").addEventListener("click", (e) => {
      if (e.target.id === "lightbox") document.getElementById("lightbox").classList.add("hidden");
    });

    // Progress modal
    document.getElementById("btnProgressIO").addEventListener("click", () => {
      document.getElementById("progressTextarea").value = JSON.stringify(state, null, 2);
      document.getElementById("progressModal").classList.remove("hidden");
    });
    document.getElementById("modalClose").addEventListener("click", () => {
      document.getElementById("progressModal").classList.add("hidden");
    });
    document.getElementById("btnCopyProgress").addEventListener("click", () => {
      navigator.clipboard?.writeText(document.getElementById("progressTextarea").value);
    });
    document.getElementById("btnImportProgress").addEventListener("click", () => {
      try {
        const parsed = JSON.parse(document.getElementById("progressTextarea").value);
        state = { ...defaultState, ...parsed };
        saveState();
        applyTheme();
        switchTab(state.activeTab);
        document.getElementById("progressModal").classList.add("hidden");
      } catch {
        alert("JSON 格式有误，请检查后重试。");
      }
    });
  }

  function applyHashRoute() {
    const h = location.hash.replace(/^#/, "");
    if (!h) {
      switchTab(state.activeTab, true);
      return;
    }
    const parts = h.split("/");
    if (parts[0] === "read" && parts[1] && parts[2]) {
      state.currentBook = parts[1];
      state.currentChapter = parts[2];
      switchTab("reader", true);
    } else if (["overview", "reader", "quiz", "cards", "lab"].includes(parts[0])) {
      switchTab(parts[0], true);
    } else {
      switchTab("overview", true);
    }
  }

  applyTheme();
  bindEvents();
  applyHashRoute();
  window.addEventListener("hashchange", applyHashRoute);
})();
