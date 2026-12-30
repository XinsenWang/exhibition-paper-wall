/**
 * Local Workflow Paper Manager Modal
 * - Drag & drop local PDFs -> auto-renders Page 1 WebP + extracts metadata + persists PDF bytes in IndexedDB
 * - Drag & drop papers.json -> replaces/updates exhibition wall immediately
 * - Add / Edit / Reorder / Delete papers + Export papers.json + Reset to workspace papers.json
 */
(function (ns) {
  "use strict";

  class ManagerModalController {
    constructor(elements, callbacks) {
      this.el = elements;
      this.callbacks = callbacks;
      this.catalog = null;
      this.selectedId = null;
      this.pendingPdfBytes = null;
      this.pendingCoverDataUrl = "";
      this._bind();
    }

    _bind() {
      const { el } = this;

      el.closeBtn.addEventListener("click", () => this.close());
      el.backdrop.addEventListener("click", (e) => {
        if (e.target === el.backdrop) this.close();
      });

      el.newPaperBtn.addEventListener("click", () => this._startNewPaper());
      el.exportJsonBtn.addEventListener("click", () => {
        ns.Data.exportCatalogJson(this.catalog);
        this.callbacks.onToast("已导出最新 papers.json 备份");
      });
      el.importJsonBtn.addEventListener("click", () => el.jsonInput.click());
      el.resetJsonBtn.addEventListener("click", async () => {
        ns.Data.clearSavedCatalog();
        const fresh = await ns.Data.fetchBaseJson();
        this.callbacks.onCatalogChange(fresh);
        this.catalog = fresh;
        this.selectedId = fresh.papers[0] ? fresh.papers[0].id : null;
        this._renderList();
        this._populateForm();
        this.callbacks.onToast("已恢复默认 papers.json 数据");
      });

      el.jsonInput.addEventListener("change", async (e) => {
        const file = e.target.files && e.target.files[0];
        if (!file) return;
        await this.importJsonFile(file);
        el.jsonInput.value = "";
      });

      // PDF Dropzone inside Manager
      el.pdfDropzone.addEventListener("click", () => el.pdfInput.click());
      el.pdfInput.addEventListener("change", async (e) => {
        const file = e.target.files && e.target.files[0];
        if (!file) return;
        await this.handlePdfFile(file, false);
        el.pdfInput.value = "";
      });

      ["dragenter", "dragover"].forEach((evt) => {
        el.pdfDropzone.addEventListener(evt, (e) => {
          e.preventDefault();
          el.pdfDropzone.classList.add("is-dragover");
        });
      });
      ["dragleave", "drop"].forEach((evt) => {
        el.pdfDropzone.addEventListener(evt, (e) => {
          e.preventDefault();
          el.pdfDropzone.classList.remove("is-dragover");
        });
      });
      el.pdfDropzone.addEventListener("drop", async (e) => {
        const file = e.dataTransfer && e.dataTransfer.files && e.dataTransfer.files[0];
        if (!file) return;
        if (file.name.toLowerCase().endsWith(".json")) {
          await this.importJsonFile(file);
        } else if (file.name.toLowerCase().endsWith(".pdf")) {
          await this.handlePdfFile(file, false);
        }
      });

      el.form.addEventListener("submit", async (e) => {
        e.preventDefault();
        await this._saveCurrentForm();
      });

      el.deleteBtn.addEventListener("click", async () => {
        if (!this.selectedId) return;
        const idx = this.catalog.papers.findIndex((p) => p.id === this.selectedId);
        if (idx === -1) return;
        const [removed] = this.catalog.papers.splice(idx, 1);
        await ns.Data.deletePdfBytes(removed.id);
        ns.PdfEngine.invalidateCache(removed.id);
        ns.Data.saveCatalog(this.catalog);
        this.callbacks.onCatalogChange(this.catalog);
        this.selectedId = this.catalog.papers[0] ? this.catalog.papers[0].id : null;
        this._renderList();
        this._populateForm();
        this.callbacks.onToast("已从展墙取下该论文");
      });
    }

    open(catalog, startNew) {
      this.catalog = ns.Data.normalizeCatalog(catalog);
      this.pendingPdfBytes = null;
      this.pendingCoverDataUrl = "";
      this.el.backdrop.classList.add("is-open");
      this.el.backdrop.setAttribute("aria-hidden", "false");

      if (startNew || !this.catalog.papers.length) {
        this._startNewPaper();
      } else {
        this.selectedId = this.catalog.papers[0].id;
        this._renderList();
        this._populateForm();
      }
    }

    close() {
      this.el.backdrop.classList.remove("is-open");
      this.el.backdrop.setAttribute("aria-hidden", "true");
    }

    async importJsonFile(file) {
      try {
        const text = await file.text();
        const parsed = ns.Data.normalizeCatalog(JSON.parse(text));
        ns.Data.saveCatalog(parsed);
        this.catalog = parsed;
        this.callbacks.onCatalogChange(parsed);
        this.selectedId = parsed.papers[0] ? parsed.papers[0].id : null;
        this._renderList();
        this._populateForm();
        this.callbacks.onToast(`已导入 ${parsed.papers.length} 篇论文并刷新展墙`);
      } catch (_err) {
        this.callbacks.onToast("JSON 解析失败，请检查文件格式");
      }
    }

    /**
     * Ingest a dropped PDF file: render page 1 via pdf.js, auto-extract metadata,
     * and optionally hang it directly onto the wall (when dropped onto main wall).
     */
    async handlePdfFile(file, autoCommitToWall) {
      this.callbacks.onToast(`正在解析 ${file.name} 并渲染高精度首页…`);
      try {
        const result = await ns.PdfEngine.ingestPdfFile(file);
        const s = result.suggested;

        if (autoCommitToWall) {
          const id = `paper-${s.year}-${Date.now().toString(36).slice(-4)}`;
          await ns.Data.savePdfBytes(id, result.arrayBuffer);
          const newPaper = ns.Data.normalizePaper({
            id,
            title: s.title,
            authors: s.authors,
            journal: "Uploaded PDF Manuscript",
            publisher: s.publisher,
            year: s.year,
            pages: s.pages,
            doi: s.doi,
            keywords: s.keywords,
            abstract: s.abstract,
            firstPageImg: result.firstPageImg,
            hasLocalPdfBlob: true,
            badges: [{ text: "NEW PDF", tone: "sage", position: "top-right" }],
          });
          this.catalog.papers.unshift(newPaper);
          ns.Data.saveCatalog(this.catalog);
          this.callbacks.onCatalogChange(this.catalog);
          this.callbacks.onToast(`已挂上展墙：${newPaper.title.slice(0, 36)}…`);
          return;
        }

        // Fill form in Manager Modal
        this.pendingPdfBytes = result.arrayBuffer;
        this.pendingCoverDataUrl = result.firstPageImg;
        const f = this.el.form;
        if (!f.title.value.trim() || this.selectedId === null) f.title.value = s.title;
        if (!f.authors.value.trim() || this.selectedId === null) f.authors.value = s.authors.join(", ");
        if (!f.year.value.trim() || this.selectedId === null) f.year.value = String(s.year);
        if (!f.doi.value.trim() && s.doi) f.doi.value = s.doi;
        if (!f.publisher.value.trim() && s.publisher) f.publisher.value = s.publisher;
        if (!f.abstract.value.trim() && s.abstract) f.abstract.value = s.abstract;
        if (!f.keywords.value.trim() && s.keywords.length) f.keywords.value = s.keywords.join(", ");
        this.el.pdfStatus.textContent = `已就绪：${file.name}（${result.numPages} 页，首页已渲染为 WebP）`;
        this.callbacks.onToast("PDF 首页渲染完成，点击保存即可挂上展墙");
      } catch (err) {
        this.callbacks.onToast(`PDF 解析失败：${err.message || err}`);
      }
    }

    _startNewPaper() {
      this.selectedId = null;
      this.pendingPdfBytes = null;
      this.pendingCoverDataUrl = "";
      this._renderList();
      this.el.form.reset();
      this.el.form.year.value = String(new Date().getFullYear());
      this.el.form.badgeTone.value = "terracotta";
      this.el.pdfStatus.textContent = "拖拽 PDF 到此处（自动渲染首页并支持全文阅读），或留空使用仿真排版模板";
      this.el.deleteBtn.style.display = "none";
    }

    _renderList() {
      const esc = ns.WallRenderer.escapeHtml;
      this.el.paperList.innerHTML = this.catalog.papers
        .map(
          (p, idx) => `
          <div class="manager-paper-row${p.id === this.selectedId ? " is-selected" : ""}" data-id="${esc(p.id)}">
            <div class="manager-paper-row-info">
              <div class="manager-paper-row-title">${esc(p.title)}</div>
              <div class="manager-paper-row-sub">${esc(p.year)} · ${esc(p.journal)}</div>
            </div>
            <div class="manager-paper-row-actions">
              <button type="button" class="manager-mini-btn" data-move="up" data-idx="${idx}" title="上移">↑</button>
              <button type="button" class="manager-mini-btn" data-move="down" data-idx="${idx}" title="下移">↓</button>
            </div>
          </div>`
        )
        .join("");

      this.el.paperList.querySelectorAll(".manager-paper-row").forEach((row) => {
        row.addEventListener("click", (e) => {
          const moveBtn = e.target.closest("[data-move]");
          if (moveBtn) {
            e.stopPropagation();
            const idx = Number(moveBtn.dataset.idx);
            const dir = moveBtn.dataset.move === "up" ? -1 : 1;
            const target = idx + dir;
            if (target >= 0 && target < this.catalog.papers.length) {
              const arr = this.catalog.papers;
              [arr[idx], arr[target]] = [arr[target], arr[idx]];
              ns.Data.saveCatalog(this.catalog);
              this.callbacks.onCatalogChange(this.catalog);
              this._renderList();
            }
            return;
          }
          this.selectedId = row.dataset.id;
          this.pendingPdfBytes = null;
          this.pendingCoverDataUrl = "";
          this._renderList();
          this._populateForm();
        });
      });
    }

    _populateForm() {
      const f = this.el.form;
      const paper = this.catalog.papers.find((p) => p.id === this.selectedId);
      if (!paper) {
        this._startNewPaper();
        return;
      }

      f.title.value = paper.title;
      f.authors.value = (paper.authors || []).join(", ");
      f.journal.value = paper.journal;
      f.publisher.value = paper.publisher;
      f.year.value = String(paper.year);
      f.volume.value = paper.volume;
      f.partition.value = paper.partition;
      f.impactFactor.value = paper.impactFactor;
      f.doi.value = paper.doi;
      f.badgeText.value = paper.badges[0] ? paper.badges[0].text : "";
      f.badgeTone.value = paper.badges[0] ? paper.badges[0].tone : "terracotta";
      f.keywords.value = (paper.keywords || []).join(", ");
      f.abstract.value = paper.abstract;

      this.el.pdfStatus.textContent = paper.hasLocalPdfBlob
        ? "已关联本地浏览器缓存 PDF（支持多页精读）"
        : paper.pdfUrl
          ? `已关联 PDF：${paper.pdfUrl}`
          : "当前未上传 PDF（展墙将使用高仿真学术排版模板展示）";
      this.el.deleteBtn.style.display = "";
    }

    async _saveCurrentForm() {
      const f = this.el.form;
      const existing = this.catalog.papers.find((p) => p.id === this.selectedId);
      const id = existing ? existing.id : `paper-${f.year.value || "2026"}-${Date.now().toString(36).slice(-4)}`;

      let hasLocalPdfBlob = existing ? existing.hasLocalPdfBlob : false;
      let firstPageImg = existing ? existing.firstPageImg : "";

      if (this.pendingPdfBytes) {
        await ns.Data.savePdfBytes(id, this.pendingPdfBytes);
        ns.PdfEngine.invalidateCache(id);
        hasLocalPdfBlob = true;
      }
      if (this.pendingCoverDataUrl) {
        firstPageImg = this.pendingCoverDataUrl;
      }

      const badgeText = f.badgeText.value.trim();
      const updated = ns.Data.normalizePaper({
        ...(existing || {}),
        id,
        title: f.title.value.trim() || "Untitled Manuscript",
        authors: f.authors.value,
        journal: f.journal.value.trim() || "Preprint",
        publisher: f.publisher.value.trim(),
        year: Number(f.year.value) || new Date().getFullYear(),
        volume: f.volume.value.trim(),
        partition: f.partition.value.trim(),
        impactFactor: f.impactFactor.value.trim(),
        doi: f.doi.value.trim(),
        keywords: f.keywords.value,
        abstract: f.abstract.value.trim(),
        badges: badgeText
          ? [{ text: badgeText, tone: f.badgeTone.value || "terracotta", position: "top-right" }]
          : [],
        hasLocalPdfBlob,
        firstPageImg,
      });

      if (existing) {
        const idx = this.catalog.papers.findIndex((p) => p.id === existing.id);
        this.catalog.papers[idx] = updated;
      } else {
        this.catalog.papers.unshift(updated);
      }

      this.selectedId = updated.id;
      this.pendingPdfBytes = null;
      this.pendingCoverDataUrl = "";
      ns.Data.saveCatalog(this.catalog);
      this.callbacks.onCatalogChange(this.catalog);
      this._renderList();
      this._populateForm();
      this.callbacks.onToast("论文信息已保存并同步至展墙");
    }
  }

  ns.ManagerModal = ManagerModalController;
})(window.PaperWall = window.PaperWall || {});
