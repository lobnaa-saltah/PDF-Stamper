export class SignatureManager {
    constructor() {
        this.state = {
            enabled: true,
            personTitle: 'المستشار القانوني',
            personName: 'م. محمد أحمد',
            timestamp: '',
            signatureDataUrl: null,
            position: { left: 25, top: 650 },
            preset: 'bottom-left',
            size: 'compact'
        };

        this.dom = {
            card: null,
            handle: null,
            titleDisplay: null,
            nameDisplay: null,
            imgDisplay: null,
            placeholderDisplay: null,
            timestampDisplay: null,
            chkEnable: null,
            titleInput: null,
            nameInput: null,
            timestampInput: null,
            btnRefreshTime: null,
            canvas: null,
            canvasHint: null,
            btnClear: null,
            btnSaveAsImg: null,
            btnUpload: null,
            fileInput: null,
            overlayContainer: null
        };

        this.ctx = null;
        this.isDrawing = false;
        this.isDragging = false;
        this.dragOffset = { x: 0, y: 0 };
        this.cachedContainerRect = null;
        this.cachedCardWidth = 200;
        this.cachedCardHeight = 110;

        this.onDragMove = this.onDragMove.bind(this);
        this.onDragEnd = this.onDragEnd.bind(this);
    }

    init() {
        this.loadSavedState();
        this.cacheDomElements();
        if (!this.state.timestamp) {
            this.state.timestamp = this.formatCurrentDateTime();
        }
        this.syncInputsWithState();
        this.bindEvents();
        this.setupCanvas();
        this.applySize();
        this.syncSizeButtonsUI();
        this.updateCardDisplay();
        this.applyPosition();
    }

    loadSavedState() {
        try {
            const saved = localStorage.getItem('signature_state_v2');
            if (saved) {
                const parsed = JSON.parse(saved);
                this.state = Object.assign(this.state, parsed);
            }
        } catch (e) {
            console.warn('Could not load saved signature state:', e);
        }
    }

    persistState() {
        try {
            localStorage.setItem('signature_state_v2', JSON.stringify(this.state));
        } catch (e) {
            console.warn('Could not persist signature state:', e);
        }
    }

    cacheDomElements() {
        this.dom.card = document.getElementById('signatureCard');
        this.dom.handle = document.getElementById('signatureDragHandle');
        this.dom.titleDisplay = document.getElementById('sigPersonTitleDisplay');
        this.dom.nameDisplay = document.getElementById('sigPersonNameDisplay');
        this.dom.imgDisplay = document.getElementById('sigImgDisplay');
        this.dom.placeholderDisplay = document.getElementById('sigPlaceholderDisplay');
        this.dom.timestampDisplay = document.getElementById('sigTimestampDisplay');

        this.dom.chkEnable = document.getElementById('chkEnableSignature');
        this.dom.titleInput = document.getElementById('sigPersonTitleInput');
        this.dom.nameInput = document.getElementById('sigPersonNameInput');
        this.dom.timestampInput = document.getElementById('sigTimestampInput');
        this.dom.btnRefreshTime = document.getElementById('btnRefreshSigTime');

        this.dom.canvas = document.getElementById('signaturePadCanvas');
        this.dom.canvasHint = document.getElementById('canvasSignHint');
        this.dom.btnClear = document.getElementById('btnClearSignature');
        this.dom.btnSaveAsImg = document.getElementById('btnSaveSigAsImg');
        this.dom.btnUpload = document.getElementById('btnUploadSigImg');
        this.dom.fileInput = document.getElementById('sigFileInput');

        this.dom.overlayContainer = document.getElementById('stickerOverlayContainer');
    }

    syncInputsWithState() {
        if (this.dom.chkEnable) this.dom.chkEnable.checked = this.state.enabled;
        if (this.dom.titleInput) this.dom.titleInput.value = this.state.personTitle;
        if (this.dom.nameInput) this.dom.nameInput.value = this.state.personName;
        if (this.dom.timestampInput) this.dom.timestampInput.value = this.state.timestamp;
        this.syncPresetButtonsUI(this.state.preset || 'bottom-left');
    }

    bindEvents() {
        if (this.dom.chkEnable) {
            this.dom.chkEnable.addEventListener('change', (e) => {
                this.state.enabled = e.target.checked;
                this.persistState();
                const container = document.getElementById('signatureControlsBody');
                if (container) {
                    container.style.opacity = this.state.enabled ? '1' : '0.5';
                    container.style.pointerEvents = this.state.enabled ? 'auto' : 'none';
                }
            });
        }

        if (this.dom.titleInput) {
            this.dom.titleInput.addEventListener('input', (e) => {
                this.state.personTitle = e.target.value;
                this.updateCardDisplay();
            });
        }

        if (this.dom.nameInput) {
            this.dom.nameInput.addEventListener('input', (e) => {
                this.state.personName = e.target.value;
                this.updateCardDisplay();
            });
        }

        if (this.dom.timestampInput) {
            this.dom.timestampInput.addEventListener('input', (e) => {
                this.state.timestamp = e.target.value;
                this.updateCardDisplay();
            });
        }

        if (this.dom.btnRefreshTime) {
            this.dom.btnRefreshTime.addEventListener('click', () => {
                this.state.timestamp = this.formatCurrentDateTime();
                if (this.dom.timestampInput) this.dom.timestampInput.value = this.state.timestamp;
                this.updateCardDisplay();
            });
        }

        if (this.dom.btnClear) {
            this.dom.btnClear.addEventListener('click', () => this.clearSignature());
        }

        if (this.dom.btnSaveAsImg) {
            this.dom.btnSaveAsImg.addEventListener('click', () => this.saveSignatureAsImage());
        }

        if (this.dom.btnUpload && this.dom.fileInput) {
            this.dom.btnUpload.addEventListener('click', () => this.dom.fileInput.click());
            this.dom.fileInput.addEventListener('change', (e) => {
                const file = e.target.files && e.target.files[0];
                if (file) {
                    this.uploadSignatureFile(file);
                }
            });
        }

        document.querySelectorAll('[data-sig-size]').forEach(btn => {
            btn.addEventListener('click', (e) => {
                const size = e.currentTarget.getAttribute('data-sig-size');
                this.setSignatureSize(size);
            });
        });

        document.querySelectorAll('[data-sig-preset]').forEach(btn => {
            btn.addEventListener('click', (e) => {
                const preset = e.currentTarget.getAttribute('data-sig-preset');
                this.setPositionPreset(preset);
                this.syncPresetButtonsUI(preset);
            });
        });

        if (this.dom.card) {
            this.dom.card.addEventListener('mousedown', (e) => this.onDragStart(e));
            this.dom.card.addEventListener('touchstart', (e) => this.onDragStart(e), { passive: false });
        }
    }

    onActivated() {
        if (!this.dom.canvas) return;
        const rect = this.dom.canvas.getBoundingClientRect();
        if (rect.width > 0 && rect.height > 0) {
            const dpr = window.devicePixelRatio || 1;
            const targetW = Math.round(rect.width * dpr);
            const targetH = Math.round(rect.height * dpr);
            if (this.dom.canvas.width !== targetW || this.dom.canvas.height !== targetH) {
                this.setupCanvas();
            }
        }
    }

    setupCanvas() {
        const canvas = this.dom.canvas;
        if (!canvas) return;

        const dpr = window.devicePixelRatio || 1;
        const rect = canvas.getBoundingClientRect();
        const w = rect.width || 310;
        const h = rect.height || 110;

        canvas.width = Math.round(w * dpr);
        canvas.height = Math.round(h * dpr);

        this.ctx = canvas.getContext('2d');
        this.ctx.scale(dpr, dpr);
        this.ctx.lineWidth = 2.4;
        this.ctx.lineCap = 'round';
        this.ctx.lineJoin = 'round';
        this.ctx.strokeStyle = '#0f172a';

        if (this.state.signatureDataUrl) {
            this.loadImageOntoCanvas(this.state.signatureDataUrl);
            if (this.dom.canvasHint) this.dom.canvasHint.style.display = 'none';
        }

        canvas.addEventListener('pointerdown', (e) => {
            this.isDrawing = true;
            try { canvas.setPointerCapture(e.pointerId); } catch {}
            const cRect = canvas.getBoundingClientRect();
            const x = e.clientX - cRect.left;
            const y = e.clientY - cRect.top;
            this.ctx.beginPath();
            this.ctx.moveTo(x, y);
            if (this.dom.canvasHint) {
                this.dom.canvasHint.style.display = 'none';
            }
        });

        canvas.addEventListener('pointermove', (e) => {
            if (!this.isDrawing) return;
            const cRect = canvas.getBoundingClientRect();
            const x = e.clientX - cRect.left;
            const y = e.clientY - cRect.top;
            this.ctx.lineTo(x, y);
            this.ctx.stroke();
        });

        const stopDrawing = (e) => {
            if (!this.isDrawing) return;
            this.isDrawing = false;
            try { canvas.releasePointerCapture(e.pointerId); } catch {}
            this.syncSignatureFromCanvas();
        };

        canvas.addEventListener('pointerup', stopDrawing);
        canvas.addEventListener('pointercancel', stopDrawing);
    }

    syncSignatureFromCanvas() {
        if (!this.dom.canvas) return;
        this.state.signatureDataUrl = this.dom.canvas.toDataURL('image/png');
        this.updateCardDisplay();
        this.persistState();
    }

    clearSignature() {
        if (!this.dom.canvas || !this.ctx) return;
        const rect = this.dom.canvas.getBoundingClientRect();
        this.ctx.clearRect(0, 0, rect.width || 310, rect.height || 110);
        this.state.signatureDataUrl = null;
        if (this.dom.canvasHint) {
            this.dom.canvasHint.style.display = 'block';
        }
        if (this.dom.fileInput) {
            this.dom.fileInput.value = '';
        }
        this.updateCardDisplay();
        this.persistState();
    }

    saveSignatureAsImage() {
        if (!this.state.signatureDataUrl) {
            alert('يرجى رسم أو رفع التوقيع أولاً قبل الحفظ.');
            return false;
        }

        const a = document.createElement('a');
        a.href = this.state.signatureDataUrl;
        a.download = `signature_${Date.now()}.png`;
        document.body.appendChild(a);
        a.click();
        document.body.removeChild(a);
        return true;
    }

    uploadSignatureFile(file) {
        if (!file || !file.type.startsWith('image/')) return;
        const reader = new FileReader();
        reader.onload = (e) => {
            const dataUrl = e.target.result;
            this.loadImageOntoCanvas(dataUrl);
            this.state.signatureDataUrl = dataUrl;
            if (this.dom.canvasHint) this.dom.canvasHint.style.display = 'none';
            this.updateCardDisplay();
            this.persistState();
        };
        reader.readAsDataURL(file);
    }

    loadImageOntoCanvas(dataUrl) {
        if (!this.ctx || !this.dom.canvas) return;
        const img = new Image();
        img.onload = () => {
            const rect = this.dom.canvas.getBoundingClientRect();
            const w = rect.width || 310;
            const h = rect.height || 110;
            this.ctx.clearRect(0, 0, w, h);

            const scale = Math.min(w / img.width, h / img.height, 1);
            const drawW = img.width * scale;
            const drawH = img.height * scale;
            const drawX = (w - drawW) / 2;
            const drawY = (h - drawH) / 2;
            this.ctx.drawImage(img, drawX, drawY, drawW, drawH);
        };
        img.src = dataUrl;
    }

    updateCardDisplay() {
        if (this.dom.titleDisplay) {
            this.dom.titleDisplay.textContent = this.state.personTitle || 'المستشار القانوني';
        }
        if (this.dom.nameDisplay) {
            this.dom.nameDisplay.textContent = this.state.personName || '—';
        }
        if (this.dom.timestampDisplay) {
            this.dom.timestampDisplay.textContent = this.state.timestamp || '—';
        }

        if (this.dom.imgDisplay && this.dom.placeholderDisplay) {
            if (this.state.signatureDataUrl) {
                this.dom.imgDisplay.src = this.state.signatureDataUrl;
                this.dom.imgDisplay.style.display = 'block';
                this.dom.placeholderDisplay.style.display = 'none';
            } else {
                this.dom.imgDisplay.src = '';
                this.dom.imgDisplay.style.display = 'none';
                this.dom.placeholderDisplay.style.display = 'block';
            }
        }

        this.persistState();
    }

    formatCurrentDateTime() {
        const now = new Date();
        const d = String(now.getDate()).padStart(2, '0');
        const m = String(now.getMonth() + 1).padStart(2, '0');
        const y = now.getFullYear();

        let hours = now.getHours();
        const minutes = String(now.getMinutes()).padStart(2, '0');
        const ampm = hours >= 12 ? 'م' : 'ص';
        hours = hours % 12;
        hours = hours ? hours : 12;
        const hStr = String(hours).padStart(2, '0');

        return `${d}/${m}/${y} - ${hStr}:${minutes} ${ampm}`;
    }

    applyPosition() {
        if (!this.dom.card) return;
        this.dom.card.style.left = `${this.state.position.left}px`;
        this.dom.card.style.top = `${this.state.position.top}px`;
        this.dom.card.style.bottom = 'auto';
        this.dom.card.style.height = 'auto';
    }

    setSignatureSize(size) {
        this.state.size = size || 'compact';
        this.applySize();
        this.syncSizeButtonsUI();
        this.persistState();
    }

    applySize() {
        if (!this.dom.card) return;
        this.dom.card.classList.remove('size-mini', 'size-compact', 'size-standard');
        if (this.state.size && this.state.size !== 'compact') {
            this.dom.card.classList.add('size-' + this.state.size);
        }
        this.cachedCardWidth = this.dom.card.offsetWidth || (this.state.size === 'mini' ? 175 : this.state.size === 'standard' ? 230 : 200);
        this.cachedCardHeight = this.dom.card.offsetHeight || (this.state.size === 'mini' ? 95 : this.state.size === 'standard' ? 130 : 110);
    }

    syncSizeButtonsUI() {
        const currentSize = this.state.size || 'compact';
        document.querySelectorAll('[data-sig-size]').forEach(b => {
            if (b.getAttribute('data-sig-size') === currentSize) {
                b.classList.add('active');
            } else {
                b.classList.remove('active');
            }
        });
    }

    syncPresetButtonsUI(preset) {
        document.querySelectorAll('[data-sig-preset]').forEach(b => {
            if (b.getAttribute('data-sig-preset') === preset) {
                b.classList.add('active');
            } else {
                b.classList.remove('active');
            }
        });
    }

    setPositionPreset(preset) {
        if (!this.dom.card || !this.dom.overlayContainer) return;
        const containerW = this.dom.overlayContainer.clientWidth || 600;
        const containerH = this.dom.overlayContainer.clientHeight || 800;
        const cardW = this.dom.card.offsetWidth || (this.state.size === 'mini' ? 175 : this.state.size === 'standard' ? 230 : 200);
        const cardH = this.dom.card.offsetHeight || (this.state.size === 'mini' ? 95 : this.state.size === 'standard' ? 130 : 110);
        const pad = 25;

        switch (preset) {
            case 'bottom-left':
                this.state.position = { left: pad, top: Math.max(0, containerH - cardH - pad) };
                break;
            case 'bottom-center':
                this.state.position = {
                    left: Math.max(0, Math.floor((containerW - cardW) / 2)),
                    top: Math.max(0, containerH - cardH - pad)
                };
                break;
            case 'bottom-right':
                this.state.position = {
                    left: Math.max(0, containerW - cardW - pad),
                    top: Math.max(0, containerH - cardH - pad)
                };
                break;
            default:
                this.state.position = { left: pad, top: Math.max(0, containerH - cardH - pad) };
        }
        this.state.preset = preset;
        this.applyPosition();
        this.persistState();
    }

    onDragStart(e) {
        if (e.target.tagName === 'INPUT' || e.target.tagName === 'BUTTON') return;

        let clientX;
        let clientY;
        if (e.type === 'touchstart') {
            const touch = e.touches[0];
            clientX = touch.clientX;
            clientY = touch.clientY;
        } else {
            clientX = e.clientX;
            clientY = e.clientY;
        }

        const rect = this.dom.card.getBoundingClientRect();
        this.dragOffset.x = clientX - rect.left;
        this.dragOffset.y = clientY - rect.top;

        if (this.dom.overlayContainer) {
            this.cachedContainerRect = this.dom.overlayContainer.getBoundingClientRect();
        }
        this.cachedCardWidth = this.dom.card.offsetWidth || (this.state.size === 'mini' ? 175 : this.state.size === 'standard' ? 230 : 200);
        this.cachedCardHeight = this.dom.card.offsetHeight || (this.state.size === 'mini' ? 95 : this.state.size === 'standard' ? 130 : 110);

        this.isDragging = true;
        this.dom.card.classList.add('is-dragging');

        window.addEventListener('mousemove', this.onDragMove);
        window.addEventListener('mouseup', this.onDragEnd);
        window.addEventListener('touchmove', this.onDragMove, { passive: false });
        window.addEventListener('touchend', this.onDragEnd);
    }

    onDragMove(e) {
        if (!this.isDragging || !this.cachedContainerRect) return;
        if (e.cancelable) e.preventDefault();

        const clientX = e.type.startsWith('touch') ? e.touches[0].clientX : e.clientX;
        const clientY = e.type.startsWith('touch') ? e.touches[0].clientY : e.clientY;

        let left = clientX - this.cachedContainerRect.left - this.dragOffset.x;
        let top = clientY - this.cachedContainerRect.top - this.dragOffset.y;

        const maxLeft = Math.max(0, this.cachedContainerRect.width - this.cachedCardWidth);
        const maxTop = Math.max(0, this.cachedContainerRect.height - this.cachedCardHeight);

        left = Math.max(0, Math.min(left, maxLeft));
        top = Math.max(0, Math.min(top, maxTop));

        this.state.position = { left: Math.round(left), top: Math.round(top) };
        this.applyPosition();
    }

    onDragEnd() {
        this.isDragging = false;
        this.cachedContainerRect = null;
        if (this.dom.card) {
            this.dom.card.classList.remove('is-dragging');
        }
        window.removeEventListener('mousemove', this.onDragMove);
        window.removeEventListener('mouseup', this.onDragEnd);
        window.removeEventListener('touchmove', this.onDragMove);
        window.removeEventListener('touchend', this.onDragEnd);
        this.state.preset = null;
        this.syncPresetButtonsUI(null);
        this.persistState();
    }

    updatePageVisibility(currentPage, totalPages) {
        if (!this.dom.card) {
            this.dom.card = document.getElementById('signatureCard');
        }
        if (!this.dom.card) return;

        const isLastPage = (currentPage === totalPages && totalPages > 0);
        if (this.state.enabled && isLastPage) {
            this.dom.card.style.display = 'block';
            // If top is 0 or initial, adjust default bottom position
            if (this.state.position.top <= 20 && this.dom.overlayContainer) {
                this.setPositionPreset(this.state.preset || 'bottom-left');
            }
        } else {
            this.dom.card.style.display = 'none';
        }
    }

    getSignatureElement() {
        return this.dom.card;
    }

    isEnabled() {
        return Boolean(this.state.enabled && this.dom.card);
    }
}

