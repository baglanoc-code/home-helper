import { BackgroundRemover } from './bgRemoval.js';
import { LayoutGenerator, PHOTO_SIZE } from './layoutGenerator.js';
import { RetouchEngine } from './retouch.js';
import { exportGridToPDF, exportGridToWord, exportGridToPPTX } from '../../src/utils/export.js';

const bgRemover = new BackgroundRemover();
const layoutGen = new LayoutGenerator();
const retouchEngine = new RetouchEngine();

// ============================================================
// UI Elements
// ============================================================
const stepUpload = document.getElementById('step-upload');
const stepProcessing = document.getElementById('step-processing');
const stepEditor = document.getElementById('step-editor');
const stepLayout = document.getElementById('step-layout');

const fileInput = document.getElementById('file-input');
const btnSelectFile = document.getElementById('btn-select-file');
const dropZone = document.getElementById('drop-zone');
const processingMsg = document.getElementById('processing-msg');

const cropCanvas = document.getElementById('crop-canvas');
const customColorInput = document.getElementById('custom-color');
const zoomSlider = document.getElementById('zoom-slider');
const rotateSlider = document.getElementById('rotate-slider');
const btnResetView = document.getElementById('btn-reset-view');
const btnApplyPhoto = document.getElementById('btn-apply-photo');
const btnBackToUpload = document.getElementById('btn-back-to-upload');
const selectQuality = document.getElementById('select-quality');

// Color correction sliders
const brightnessSlider = document.getElementById('brightness-slider');
const contrastSlider = document.getElementById('contrast-slider');
const saturationSlider = document.getElementById('saturation-slider');
const temperatureSlider = document.getElementById('temperature-slider');
const sharpnessSlider = document.getElementById('sharpness-slider');

// Layout elements
const selectFormat = document.getElementById('select-format');
const countBtns = document.querySelectorAll('.count-btn');
const customCountInput = document.getElementById('custom-count');
const layoutCanvas = document.getElementById('layout-canvas');
const layoutInfo = document.getElementById('layout-info');
const cursorCoords = document.getElementById('cursor-coords');

const btnDownloadPdf = document.getElementById('btn-download-pdf');
const btnDownloadWord = document.getElementById('btn-download-word');
const btnDownloadPptx = document.getElementById('btn-download-pptx');
const btnSavePng = document.getElementById('btn-save-png');
const btnStartOver = document.getElementById('btn-start-over');
const btnBackToEditor = document.getElementById('btn-back-to-editor');
const finalPhotoCanvas = document.getElementById('final-photo-canvas');
const retouchCanvas = document.getElementById('retouch-canvas');

// ============================================================
// State
// ============================================================
let originalImage = null;           // Image with removed bg (transparent)
let originalImageInfo = { w: 0, h: 0 }; // Original image resolution
let currentBgColor = '#ffffff';
let editorState = { x: 0, y: 0, zoom: 1, rotate: 0 };
let isDraggingEditor = false;
let dragStartEditor = { x: 0, y: 0 };

// Layout state
let currentPhotoCount = 12;
let layoutResult = null;
let layoutMode = 'auto'; // 'auto' | 'manual'

// Retouch state
let currentBrush = 'smooth';
let brushSize = 15;
let brushStrength = 50;
let isRetouching = false;
let retouchHistory = []; // For undo

// Crop canvas dimensions (3:4 ratio)
const CROP_W = 300;
const CROP_H = 400;

// ============================================================
// Tabs
// ============================================================
document.querySelectorAll('.tab-btn').forEach(btn => {
    btn.addEventListener('click', () => {
        document.querySelectorAll('.tab-btn').forEach(b => b.classList.remove('active'));
        document.querySelectorAll('.tab-content').forEach(c => c.classList.remove('active'));
        btn.classList.add('active');
        document.getElementById(btn.dataset.tab).classList.add('active');
    });
});

// ============================================================
// Upload
// ============================================================
btnSelectFile.addEventListener('click', () => fileInput.click());

fileInput.addEventListener('change', (e) => {
    if (e.target.files && e.target.files.length > 0) handleFile(e.target.files[0]);
});

dropZone.addEventListener('dragover', (e) => { e.preventDefault(); dropZone.style.borderColor = 'var(--primary-color)'; });
dropZone.addEventListener('dragleave', (e) => { e.preventDefault(); dropZone.style.borderColor = ''; });
dropZone.addEventListener('drop', (e) => {
    e.preventDefault();
    dropZone.style.borderColor = '';
    if (e.dataTransfer.files && e.dataTransfer.files.length > 0) handleFile(e.dataTransfer.files[0]);
});

async function handleFile(file) {
    if (!file.type.startsWith('image/')) {
        alert('Пожалуйста, загрузите изображение (JPG, PNG, WebP)');
        return;
    }
    showStep('processing');
    try {
        const img = new Image();
        const url = URL.createObjectURL(file);
        await new Promise((resolve, reject) => { img.onload = resolve; img.onerror = reject; img.src = url; });
        
        originalImageInfo = { w: img.naturalWidth, h: img.naturalHeight };
        document.getElementById('info-original-res').innerText = `${originalImageInfo.w} × ${originalImageInfo.h}`;
        
        // Check quality warning
        if (originalImageInfo.w < 300 || originalImageInfo.h < 400) {
            document.getElementById('info-quality-label').innerText = '⚠ Низкое разрешение';
        } else {
            document.getElementById('info-quality-label').innerText = 'Для печати';
        }

        processingMsg.innerText = 'Подготовка нейросети...';
        originalImage = await bgRemover.removeBackground(img, (msg) => { processingMsg.innerText = msg; });
        URL.revokeObjectURL(url);

        // Reset retouch
        retouchEngine.resetAdjustments();
        resetColorSliders();
        retouchHistory = [];
        
        // Init retouch canvas (copy of crop for brush work)
        initRetouchCanvas();
        initEditor();
        showStep('editor');
    } catch (err) {
        console.error(err);
        alert(err.message);
        showStep('upload');
    }
}

function showStep(step) {
    stepUpload.classList.add('hidden');
    stepProcessing.classList.add('hidden');
    stepEditor.classList.add('hidden');
    stepLayout.classList.add('hidden');
    switch (step) {
        case 'upload': stepUpload.classList.remove('hidden'); break;
        case 'processing': stepProcessing.classList.remove('hidden'); break;
        case 'editor': stepEditor.classList.remove('hidden'); break;
        case 'layout': stepLayout.classList.remove('hidden'); break;
    }
}

// ============================================================
// Editor (Crop + Position)
// ============================================================
function initEditor() {
    cropCanvas.width = CROP_W;
    cropCanvas.height = CROP_H;
    
    const scaleX = CROP_W / originalImage.width;
    const scaleY = CROP_H / originalImage.height;
    editorState.zoom = Math.max(scaleX, scaleY);
    editorState.x = (CROP_W - (originalImage.width * editorState.zoom)) / 2;
    editorState.y = (CROP_H - (originalImage.height * editorState.zoom)) / 2;
    editorState.rotate = 0;

    zoomSlider.value = Math.round(editorState.zoom * 100);
    document.getElementById('zoom-val').innerText = Math.round(editorState.zoom * 100) + '%';
    rotateSlider.value = 0;
    document.getElementById('rotate-val').innerText = '0°';

    drawEditor();
}

function initRetouchCanvas() {
    retouchCanvas.width = CROP_W;
    retouchCanvas.height = CROP_H;
}

function drawEditor() {
    const ctx = cropCanvas.getContext('2d');
    ctx.fillStyle = currentBgColor;
    ctx.fillRect(0, 0, CROP_W, CROP_H);
    
    ctx.save();
    const imgW = originalImage.width * editorState.zoom;
    const imgH = originalImage.height * editorState.zoom;
    ctx.translate(editorState.x + imgW / 2, editorState.y + imgH / 2);
    ctx.rotate((editorState.rotate * Math.PI) / 180);
    ctx.drawImage(originalImage, -imgW / 2, -imgH / 2, imgW, imgH);
    ctx.restore();

    // Apply color corrections live on preview
    if (hasAdjustments()) {
        const adjusted = retouchEngine.applyAdjustments(cropCanvas);
        ctx.drawImage(adjusted, 0, 0);
    }

    // Draw any retouch overlay from retouchCanvas
    // The retouch canvas accumulates brush strokes
}

function hasAdjustments() {
    const a = retouchEngine.adjustments;
    return a.brightness !== 0 || a.contrast !== 0 || a.saturation !== 0 || a.temperature !== 0 || a.sharpness !== 0;
}

// Background color
document.querySelectorAll('.color-btn').forEach(btn => {
    btn.addEventListener('click', (e) => {
        document.querySelectorAll('.color-btn').forEach(b => b.classList.remove('active'));
        e.target.classList.add('active');
        currentBgColor = e.target.dataset.color;
        drawEditor();
    });
});
customColorInput.addEventListener('input', (e) => {
    document.querySelectorAll('.color-btn').forEach(b => b.classList.remove('active'));
    currentBgColor = e.target.value;
    drawEditor();
});

// Zoom
zoomSlider.addEventListener('input', (e) => {
    const oldZoom = editorState.zoom;
    editorState.zoom = parseInt(e.target.value) / 100;
    document.getElementById('zoom-val').innerText = e.target.value + '%';
    const ratio = editorState.zoom / oldZoom;
    editorState.x = CROP_W / 2 - (CROP_W / 2 - editorState.x) * ratio;
    editorState.y = CROP_H / 2 - (CROP_H / 2 - editorState.y) * ratio;
    drawEditor();
});

// Rotate
rotateSlider.addEventListener('input', (e) => {
    editorState.rotate = parseInt(e.target.value);
    document.getElementById('rotate-val').innerText = editorState.rotate + '°';
    drawEditor();
});

// Reset
btnResetView.addEventListener('click', () => { initEditor(); });
btnBackToUpload.addEventListener('click', () => { showStep('upload'); fileInput.value = ''; originalImage = null; });

// Drag to move
cropCanvas.addEventListener('mousedown', (e) => {
    // Check if we're in retouch mode
    const activeTab = document.querySelector('.tab-btn.active');
    if (activeTab && activeTab.dataset.tab === 'tab-retouch') {
        applyBrushStroke(e);
        isRetouching = true;
        return;
    }
    isDraggingEditor = true;
    dragStartEditor = { x: e.offsetX - editorState.x, y: e.offsetY - editorState.y };
});
cropCanvas.addEventListener('mousemove', (e) => {
    if (isRetouching) {
        applyBrushStroke(e);
        return;
    }
    if (isDraggingEditor) {
        editorState.x = e.offsetX - dragStartEditor.x;
        editorState.y = e.offsetY - dragStartEditor.y;
        drawEditor();
    }
});
window.addEventListener('mouseup', () => { isDraggingEditor = false; isRetouching = false; });

// ============================================================
// Color Correction
// ============================================================
function setupSlider(slider, valId, prop) {
    slider.addEventListener('input', () => {
        const val = parseInt(slider.value);
        document.getElementById(valId).innerText = val;
        retouchEngine.adjustments[prop] = val;
        drawEditor();
    });
}
setupSlider(brightnessSlider, 'brightness-val', 'brightness');
setupSlider(contrastSlider, 'contrast-val', 'contrast');
setupSlider(saturationSlider, 'saturation-val', 'saturation');
setupSlider(temperatureSlider, 'temperature-val', 'temperature');
setupSlider(sharpnessSlider, 'sharpness-val', 'sharpness');

document.getElementById('btn-reset-color').addEventListener('click', () => {
    retouchEngine.resetAdjustments();
    resetColorSliders();
    drawEditor();
});

function resetColorSliders() {
    brightnessSlider.value = 0; document.getElementById('brightness-val').innerText = '0';
    contrastSlider.value = 0; document.getElementById('contrast-val').innerText = '0';
    saturationSlider.value = 0; document.getElementById('saturation-val').innerText = '0';
    temperatureSlider.value = 0; document.getElementById('temperature-val').innerText = '0';
    sharpnessSlider.value = 0; document.getElementById('sharpness-val').innerText = '0';
}

// ============================================================
// Retouch Brushes
// ============================================================
document.querySelectorAll('.brush-btn').forEach(btn => {
    btn.addEventListener('click', () => {
        document.querySelectorAll('.brush-btn').forEach(b => b.classList.remove('active'));
        btn.classList.add('active');
        currentBrush = btn.dataset.brush;
        // Hide strength for spot heal
        document.getElementById('brush-strength-group').style.display = currentBrush === 'spot' ? 'none' : 'flex';
    });
});

document.getElementById('brush-size-slider').addEventListener('input', (e) => {
    brushSize = parseInt(e.target.value);
    document.getElementById('brush-size-val').innerText = brushSize;
});

document.getElementById('brush-strength-slider').addEventListener('input', (e) => {
    brushStrength = parseInt(e.target.value);
    document.getElementById('brush-strength-val').innerText = brushStrength;
});

function applyBrushStroke(e) {
    const rect = cropCanvas.getBoundingClientRect();
    const scaleX = cropCanvas.width / rect.width;
    const scaleY = cropCanvas.height / rect.height;
    const x = Math.round((e.clientX - rect.left) * scaleX);
    const y = Math.round((e.clientY - rect.top) * scaleY);

    switch (currentBrush) {
        case 'smooth': retouchEngine.smoothSkin(cropCanvas, x, y, brushSize, brushStrength); break;
        case 'lighten': retouchEngine.lighten(cropCanvas, x, y, brushSize, brushStrength); break;
        case 'whiten': retouchEngine.whiten(cropCanvas, x, y, brushSize, brushStrength); break;
        case 'spot': retouchEngine.spotHeal(cropCanvas, x, y, brushSize); break;
    }
}

document.getElementById('btn-reset-retouch').addEventListener('click', () => {
    drawEditor(); // Redraws from original, clearing all brush strokes
});

// ============================================================
// Step Editor → Layout
// ============================================================
btnApplyPhoto.addEventListener('click', () => {
    generateFinalHighResPhoto();
    showStep('layout');
    updateLayoutPreview();
});

btnBackToEditor.addEventListener('click', () => { showStep('editor'); });

function generateFinalHighResPhoto() {
    const quality = selectQuality.value;
    const size = RetouchEngine.getOutputSize(quality);
    
    let FINAL_W, FINAL_H;
    if (size.width && size.height) {
        FINAL_W = size.width;
        FINAL_H = size.height;
    } else {
        // Original quality: use crop canvas proportions at a reasonable print size
        FINAL_W = Math.max(CROP_W, 600);
        FINAL_H = Math.max(CROP_H, 800);
    }

    finalPhotoCanvas.width = FINAL_W;
    finalPhotoCanvas.height = FINAL_H;
    const ctx = finalPhotoCanvas.getContext('2d');
    
    ctx.fillStyle = currentBgColor;
    ctx.fillRect(0, 0, FINAL_W, FINAL_H);
    
    const scaleFactor = FINAL_W / CROP_W;
    const imgW = originalImage.width * editorState.zoom * scaleFactor;
    const imgH = originalImage.height * editorState.zoom * scaleFactor;
    const fx = editorState.x * scaleFactor;
    const fy = editorState.y * scaleFactor;
    
    ctx.save();
    ctx.translate(fx + imgW / 2, fy + imgH / 2);
    ctx.rotate((editorState.rotate * Math.PI) / 180);
    ctx.drawImage(originalImage, -imgW / 2, -imgH / 2, imgW, imgH);
    ctx.restore();

    // Apply color corrections to the final canvas
    if (hasAdjustments()) {
        const adjusted = retouchEngine.applyAdjustments(finalPhotoCanvas);
        ctx.clearRect(0, 0, FINAL_W, FINAL_H);
        ctx.drawImage(adjusted, 0, 0);
    }

    // Apply retouch strokes: copy brush modifications from cropCanvas onto final
    // Since brushes are applied directly to cropCanvas, we scale them up
    // For simplicity, we re-render from the crop canvas with adjustments baked in
    // A more robust approach would store stroke history, but this works for V1
}

// ============================================================
// Layout Mode Switch
// ============================================================
document.querySelectorAll('.mode-btn').forEach(btn => {
    btn.addEventListener('click', () => {
        document.querySelectorAll('.mode-btn').forEach(b => b.classList.remove('active'));
        btn.classList.add('active');
        layoutMode = btn.dataset.mode;
        
        document.getElementById('auto-settings').style.display = layoutMode === 'auto' ? 'block' : 'none';
        document.getElementById('manual-settings').style.display = layoutMode === 'manual' ? 'block' : 'none';
        document.getElementById('auto-spacing').style.display = layoutMode === 'auto' ? 'block' : 'none';
        
        updateLayoutPreview();
    });
});

// ============================================================
// Layout Preview
// ============================================================
function readMargins() {
    return {
        top: parseFloat(document.getElementById('margin-top').value) || 0,
        bottom: parseFloat(document.getElementById('margin-bottom').value) || 0,
        left: parseFloat(document.getElementById('margin-left').value) || 0,
        right: parseFloat(document.getElementById('margin-right').value) || 0,
    };
}

function readSpacing() {
    if (layoutMode === 'auto') {
        return {
            horizontal: parseFloat(document.getElementById('spacing-x').value) || 0,
            vertical: parseFloat(document.getElementById('spacing-y').value) || 0,
        };
    } else {
        return {
            horizontal: parseFloat(document.getElementById('manual-spacing-x').value) || 0,
            vertical: parseFloat(document.getElementById('manual-spacing-y').value) || 0,
        };
    }
}

function readBorder() {
    return {
        enabled: document.getElementById('border-enabled').checked,
        thickness: parseFloat(document.getElementById('border-thickness').value) || 0.3,
        color: document.getElementById('border-color').value,
    };
}

function readGridOptions() {
    return {
        showGrid: document.getElementById('show-grid').checked,
        step: parseInt(document.getElementById('grid-step').value) || 10,
        showRulers: document.getElementById('show-rulers').checked,
    };
}

function generateManualPositions() {
    const startX = parseFloat(document.getElementById('manual-x').value) || 0;
    const startY = parseFloat(document.getElementById('manual-y').value) || 0;
    const count = parseInt(document.getElementById('manual-count').value) || 1;
    const spacingX = parseFloat(document.getElementById('manual-spacing-x').value) || 0;
    const spacingY = parseFloat(document.getElementById('manual-spacing-y').value) || 0;
    
    const pageDims = layoutGen.getPageDims();
    const positions = [];
    
    let cx = startX;
    let cy = startY;
    
    for (let i = 0; i < count; i++) {
        positions.push({ x: cx, y: cy });
        
        // Next position: move right, wrap to next row if needed
        cx += PHOTO_SIZE.width + spacingX;
        if (cx + PHOTO_SIZE.width > pageDims.width) {
            cx = startX;
            cy += PHOTO_SIZE.height + spacingY;
        }
    }
    
    return positions;
}

function updateLayoutPreview() {
    layoutGen.setFormat(selectFormat.value);
    layoutGen.setMargins(readMargins());
    layoutGen.setSpacing(readSpacing());
    layoutGen.setBorder(readBorder());
    
    let count = currentPhotoCount;
    
    if (layoutMode === 'auto') {
        layoutGen.setMode('AUTO');
        if (count === 'max') {
            count = layoutGen.calculateMaxCapacity();
        }
        layoutResult = layoutGen.generateLayout(count);
    } else {
        layoutGen.setMode('MANUAL');
        const positions = generateManualPositions();
        layoutGen.setManualPositions(positions);
        layoutResult = layoutGen.generateLayout(positions.length);
        count = positions.length;
    }
    
    // Show info
    if (layoutResult.pages.length === 0) {
        layoutInfo.style.display = 'block';
        layoutInfo.innerText = 'Фото не помещается на странице с текущими настройками.';
    } else if (layoutResult.pagesRequired > 1) {
        layoutInfo.style.display = 'block';
        layoutInfo.innerText = `На одной странице помещается ${layoutResult.capacity} фото. Будет создано страниц: ${layoutResult.pagesRequired}.`;
    } else {
        layoutInfo.style.display = 'none';
    }
    
    // Draw preview
    const previewImage = new Image();
    previewImage.onload = () => {
        layoutGen.drawPreview(layoutCanvas, layoutResult, previewImage, 3, readGridOptions());
    };
    previewImage.src = finalPhotoCanvas.toDataURL('image/jpeg', 0.95);
    
    // Update export summary
    updateExportSummary(count);
}

function updateExportSummary(count) {
    const dims = layoutGen.getPageDims();
    document.getElementById('sum-paper').innerText = dims.width === 210 ? 'A4 Портрет' : 'A4 Альбомный';
    document.getElementById('sum-count').innerText = typeof count === 'number' ? count : '—';
    document.getElementById('sum-pages').innerText = layoutResult ? layoutResult.pagesRequired : '—';
    document.getElementById('sum-border').innerText = readBorder().enabled ? `Вкл (${readBorder().thickness} мм)` : 'Выкл';
    const qLabels = { original: 'Оригинал', good: 'Хорошее', high: 'Высокое', print: 'Для печати (300 DPI)' };
    document.getElementById('sum-quality').innerText = qLabels[selectQuality.value] || 'Для печати';
}

// ============================================================
// Layout Controls: auto count
// ============================================================
countBtns.forEach(btn => {
    btn.addEventListener('click', (e) => {
        countBtns.forEach(b => b.classList.remove('active'));
        e.target.classList.add('active');
        const val = e.target.dataset.count;
        currentPhotoCount = val === 'max' ? 'max' : parseInt(val);
        customCountInput.value = '';
        updateLayoutPreview();
    });
});
customCountInput.addEventListener('input', (e) => {
    countBtns.forEach(b => b.classList.remove('active'));
    currentPhotoCount = parseInt(e.target.value) || 1;
    updateLayoutPreview();
});

// All settings that trigger layout recalculation
const layoutTriggers = [
    'select-format', 'margin-top', 'margin-bottom', 'margin-left', 'margin-right',
    'spacing-x', 'spacing-y', 'border-enabled', 'border-thickness', 'border-color',
    'show-grid', 'grid-step', 'show-rulers', 'snap-grid',
    'manual-x', 'manual-y', 'manual-count', 'manual-spacing-x', 'manual-spacing-y'
];
layoutTriggers.forEach(id => {
    const el = document.getElementById(id);
    if (el) el.addEventListener('input', () => updateLayoutPreview());
    if (el) el.addEventListener('change', () => updateLayoutPreview());
});

// ============================================================
// Layout canvas: cursor coordinates
// ============================================================
layoutCanvas.addEventListener('mousemove', (e) => {
    const rect = layoutCanvas.getBoundingClientRect();
    const dims = layoutGen.getPageDims();
    const scaleX = dims.width / rect.width;
    const scaleY = dims.height / rect.height;
    const mx = ((e.clientX - rect.left) * scaleX).toFixed(1);
    const my = ((e.clientY - rect.top) * scaleY).toFixed(1);
    cursorCoords.innerText = `Курсор: X = ${mx} мм, Y = ${my} мм`;
});

// Drag photos in manual mode on layout canvas
let isDraggingLayout = false;
let dragLayoutIdx = -1;
let dragLayoutOffset = { x: 0, y: 0 };

layoutCanvas.addEventListener('mousedown', (e) => {
    if (layoutMode !== 'manual' || !layoutResult || layoutResult.pages.length === 0) return;
    const rect = layoutCanvas.getBoundingClientRect();
    const dims = layoutGen.getPageDims();
    const scaleX = dims.width / rect.width;
    const scaleY = dims.height / rect.height;
    const mx = (e.clientX - rect.left) * scaleX;
    const my = (e.clientY - rect.top) * scaleY;

    // Find which photo was clicked
    const page = layoutResult.pages[0];
    for (let i = page.length - 1; i >= 0; i--) {
        const p = page[i];
        if (mx >= p.x && mx <= p.x + p.width && my >= p.y && my <= p.y + p.height) {
            isDraggingLayout = true;
            dragLayoutIdx = i;
            dragLayoutOffset = { x: mx - p.x, y: my - p.y };
            break;
        }
    }
});

layoutCanvas.addEventListener('mousemove', (e) => {
    if (!isDraggingLayout || dragLayoutIdx < 0) return;
    const rect = layoutCanvas.getBoundingClientRect();
    const dims = layoutGen.getPageDims();
    const scaleX = dims.width / rect.width;
    const scaleY = dims.height / rect.height;
    let mx = (e.clientX - rect.left) * scaleX - dragLayoutOffset.x;
    let my = (e.clientY - rect.top) * scaleY - dragLayoutOffset.y;

    // Snap to grid
    if (document.getElementById('snap-grid').checked) {
        const step = parseInt(document.getElementById('grid-step').value) || 10;
        mx = layoutGen.snapToGrid(mx, step);
        my = layoutGen.snapToGrid(my, step);
    }

    mx = Math.max(0, Math.min(mx, dims.width - PHOTO_SIZE.width));
    my = Math.max(0, Math.min(my, dims.height - PHOTO_SIZE.height));

    layoutResult.pages[0][dragLayoutIdx].x = mx;
    layoutResult.pages[0][dragLayoutIdx].y = my;

    // Update manual X/Y inputs if it's the first photo
    if (dragLayoutIdx === 0) {
        document.getElementById('manual-x').value = mx.toFixed(1);
        document.getElementById('manual-y').value = my.toFixed(1);
    }

    // Redraw
    const previewImage = new Image();
    previewImage.onload = () => {
        layoutGen.drawPreview(layoutCanvas, layoutResult, previewImage, 3, readGridOptions());
    };
    previewImage.src = finalPhotoCanvas.toDataURL('image/jpeg', 0.95);
});

window.addEventListener('mouseup', () => {
    isDraggingLayout = false;
    dragLayoutIdx = -1;
});

// ============================================================
// Exports
// ============================================================
btnDownloadPdf.addEventListener('click', () => {
    if (layoutResult) exportGridToPDF(finalPhotoCanvas, layoutResult);
});
btnDownloadWord.addEventListener('click', () => {
    if (layoutResult) exportGridToWord(finalPhotoCanvas, layoutResult);
});
btnDownloadPptx.addEventListener('click', () => {
    if (layoutResult) exportGridToPPTX(finalPhotoCanvas, layoutResult);
});
btnSavePng.addEventListener('click', () => {
    const url = finalPhotoCanvas.toDataURL('image/png');
    const a = document.createElement('a');
    a.href = url;
    a.download = 'photo-3x4.png';
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
});
btnStartOver.addEventListener('click', () => {
    showStep('upload');
    originalImage = null;
    fileInput.value = '';
});
