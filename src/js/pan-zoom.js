/**
 * Gallery Pan & Zoom Engine
 * - Zoom slider (60% panoramic overview to 140% close-up inspection)
 * - Panoramic Horizontal Exhibition Mode: drag canvas to stroll the wall + Ctrl/Wheel smooth zoom
 */
(function (ns) {
  "use strict";

  class PanZoomController {
    constructor(viewportEl, canvasEl, onScaleChange) {
      this.viewport = viewportEl;
      this.canvas = canvasEl;
      this.onScaleChange = onScaleChange || (() => {});
      this.scale = 1.0;
      this.tx = 0;
      this.ty = 0;
      this.panoramic = false;
      this.isDragging = false;
      this.dragStart = { x: 0, y: 0, tx: 0, ty: 0 };
      this.didDrag = false;

      this._bind();
    }

    _bind() {
      this.viewport.addEventListener("pointerdown", (e) => {
        if (!this.panoramic) return;
        if (e.button !== 0) return;
        if (e.target.closest("button, a, input, select")) return;
        this.isDragging = true;
        this.didDrag = false;
        this.dragStart = { x: e.clientX, y: e.clientY, tx: this.tx, ty: this.ty };
        this.viewport.classList.add("is-dragging");
      });

      window.addEventListener("pointermove", (e) => {
        if (!this.isDragging) return;
        const dx = e.clientX - this.dragStart.x;
        const dy = e.clientY - this.dragStart.y;
        if (Math.abs(dx) > 4 || Math.abs(dy) > 4) this.didDrag = true;
        this.tx = Math.min(80, this.dragStart.tx + dx);
        this.ty = Math.min(80, this.dragStart.ty + dy);
        this._applyTransform();
      });

      window.addEventListener("pointerup", () => {
        if (!this.isDragging) return;
        this.isDragging = false;
        this.viewport.classList.remove("is-dragging");
      });

      // Ctrl + Wheel zoom across gallery wall
      this.viewport.addEventListener(
        "wheel",
        (e) => {
          if (document.body.classList.contains("is-reader-open")) return;
          if (e.ctrlKey || e.metaKey) {
            e.preventDefault();
            const delta = e.deltaY < 0 ? 0.08 : -0.08;
            this.setScale(this.scale + delta);
          } else if (this.panoramic) {
            e.preventDefault();
            this.tx = Math.min(80, this.tx - e.deltaX - (e.shiftKey ? e.deltaY : e.deltaY * 0.7));
            this._applyTransform();
          }
        },
        { passive: false }
      );
    }

    setPanoramic(enabled) {
      this.panoramic = Boolean(enabled);
      this.viewport.classList.toggle("is-panoramic", this.panoramic);
      this.tx = 0;
      this.ty = 0;
      this._applyTransform();
    }

    setScale(nextScale) {
      const clamped = Math.max(0.6, Math.min(1.4, Number(nextScale.toFixed(2))));
      this.scale = clamped;
      if (!this.panoramic) {
        this.tx = 0;
        this.ty = 0;
      }
      this._applyTransform();
      this.onScaleChange(this.scale);
    }

    reset() {
      this.tx = 0;
      this.ty = 0;
      this.setScale(1.0);
    }

    _applyTransform() {
      if (this.panoramic) {
        this.canvas.style.transform = `translate3d(${this.tx}px, ${this.ty}px, 0) scale(${this.scale})`;
        this.canvas.style.width = "";
      } else {
        if (Math.abs(this.scale - 1.0) < 0.005) {
          this.canvas.style.transform = "";
          this.canvas.style.width = "";
        } else {
          this.canvas.style.transform = `scale(${this.scale})`;
          this.canvas.style.width = `${(100 / this.scale).toFixed(3)}%`;
        }
      }
    }
  }

  ns.PanZoom = PanZoomController;
})(window.PaperWall = window.PaperWall || {});
