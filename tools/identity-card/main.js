import { ImageProcessor } from './imageProcessor.js';
import { exportToPDF, exportToWord } from '../../src/utils/export.js';
import * as pdfjsLib from 'pdfjs-dist';

// Configure pdfjs worker
pdfjsLib.GlobalWorkerOptions.workerSrc = `https://cdnjs.cloudflare.com/ajax/libs/pdf.js/${pdfjsLib.version}/pdf.worker.min.mjs`;

const processor = new ImageProcessor();

let frontCanvasElem = null;
let backCanvasElem = null;
let originalImgElement = null;
let originalPdfCanvas = null; // Store pdf rendered canvas

// UI Elements
const uploadSection = document.getElementById('upload-section');
const processingSection = document.getElementById('processing-section');
const resultSection = document.getElementById('result-section');
const dropZone = document.getElementById('drop-zone');
const fileInput = document.getElementById('file-input');
const originalCanvas = document.getElementById('original-canvas');

const frontCardWrapper = document.getElementById('front-card-wrapper');
const frontCanvas = document.getElementById('front-canvas');
const backCardWrapper = document.getElementById('back-card-wrapper');
const backCanvas = document.getElementById('back-canvas');

const btnDownloadPdf = document.getElementById('btn-download-pdf');
const btnDownloadWord = document.getElementById('btn-download-word');
const btnReset = document.getElementById('btn-reset');
const btnManualCrop = document.getElementById('btn-manual-crop');

const opencvStatus = document.getElementById('opencv-status');

// Global callback for OpenCV script
window.handleCvReady = () => {
    processor.setReady();
    if (opencvStatus) {
        opencvStatus.innerText = "Готово к работе!";
    }
    console.log('OpenCV.js is ready');
};

if (window.cvIsReady) {
    window.handleCvReady();
}

// --- Event Listeners ---
dropZone.addEventListener('dragover', (e) => {
    e.preventDefault();
    dropZone.classList.add('dragover');
});

dropZone.addEventListener('dragleave', (e) => {
    e.preventDefault();
    dropZone.classList.remove('dragover');
});

dropZone.addEventListener('drop', (e) => {
    e.preventDefault();
    dropZone.classList.remove('dragover');
    if (e.dataTransfer.files && e.dataTransfer.files.length > 0) {
        handleFile(e.dataTransfer.files[0]);
    }
});

fileInput.addEventListener('change', (e) => {
    if (e.target.files && e.target.files.length > 0) {
        handleFile(e.target.files[0]);
    }
});

btnReset.addEventListener('click', () => {
    uploadSection.classList.remove('hidden');
    resultSection.classList.add('hidden');
    processingSection.classList.add('hidden');
    fileInput.value = '';
    frontCanvasElem = null;
    backCanvasElem = null;
    originalPdfCanvas = null;
});

btnDownloadPdf.addEventListener('click', () => {
    if (frontCanvasElem || backCanvasElem) {
        exportToPDF(frontCanvasElem, backCanvasElem);
    }
});

btnDownloadWord.addEventListener('click', () => {
    if (frontCanvasElem || backCanvasElem) {
        exportToWord(frontCanvasElem, backCanvasElem);
    }
});

// --- Core Logic ---

async function handleFile(file) {
    if (!file.type.match('image.*') && file.type !== 'application/pdf') {
        alert('Пожалуйста, загрузите изображение (JPG, PNG, WebP) или PDF-документ');
        return;
    }

    uploadSection.classList.add('hidden');
    processingSection.classList.remove('hidden');

    try {
        if (file.type === 'application/pdf') {
            await processPdfFile(file);
        } else {
            await processImageFile(file);
        }
    } catch (err) {
        console.error(err);
        alert('Произошла ошибка при обработке файла: ' + err.message);
        processingSection.classList.add('hidden');
        uploadSection.classList.remove('hidden');
    }
}

async function processPdfFile(file) {
    const arrayBuffer = await file.arrayBuffer();
    const loadingTask = pdfjsLib.getDocument({ data: arrayBuffer });
    const pdf = await loadingTask.promise;
    
    // Process only first page
    const page = await pdf.getPage(1);
    const viewport = page.getViewport({ scale: 2.0 }); // Render at 2x scale for quality
    
    const canvas = document.createElement('canvas');
    const ctx = canvas.getContext('2d');
    canvas.width = viewport.width;
    canvas.height = viewport.height;
    
    await page.render({
        canvasContext: ctx,
        viewport: viewport
    }).promise;
    
    originalPdfCanvas = canvas;
    await processReadyCanvas(canvas);
}

function processImageFile(file) {
    return new Promise((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = (event) => {
            const img = new Image();
            img.onload = async () => {
                const canvas = document.createElement('canvas');
                canvas.width = img.width;
                canvas.height = img.height;
                const ctx = canvas.getContext('2d');
                ctx.drawImage(img, 0, 0);
                
                try {
                    await processReadyCanvas(canvas);
                    resolve();
                } catch(e) {
                    reject(e);
                }
            };
            img.onerror = () => reject(new Error("Не удалось загрузить изображение"));
            img.src = event.target.result;
        };
        reader.onerror = () => reject(new Error("Не удалось прочитать файл"));
        reader.readAsDataURL(file);
    });
}

async function processReadyCanvas(sourceCanvas) {
    // Draw original
    const ctx = originalCanvas.getContext('2d');
    
    // Scale down if it's too large to prevent canvas issues
    let drawWidth = sourceCanvas.width;
    let drawHeight = sourceCanvas.height;
    const maxDim = 1500;
    if (drawWidth > maxDim || drawHeight > maxDim) {
        const ratio = Math.min(maxDim / drawWidth, maxDim / drawHeight);
        drawWidth = Math.round(drawWidth * ratio);
        drawHeight = Math.round(drawHeight * ratio);
    }

    originalCanvas.width = drawWidth;
    originalCanvas.height = drawHeight;
    ctx.drawImage(sourceCanvas, 0, 0, sourceCanvas.width, sourceCanvas.height, 0, 0, drawWidth, drawHeight);

    // Wait for OpenCV if it's not ready yet
    let waitCount = 0;
    while (!processor.isReady() && waitCount < 150) {
        await new Promise(r => setTimeout(r, 100));
        waitCount++;
    }

    if (!processor.isReady()) {
        throw new Error("OpenCV не загрузился. Проверьте интернет-соединение.");
    }

    const results = await processor.processImage(originalCanvas);
    
    processingSection.classList.add('hidden');
    resultSection.classList.remove('hidden');

    if (results.length > 0) {
        frontCanvasElem = results[0];
        frontCardWrapper.style.display = 'block';
        const fCtx = frontCanvas.getContext('2d');
        frontCanvas.width = frontCanvasElem.width;
        frontCanvas.height = frontCanvasElem.height;
        fCtx.drawImage(frontCanvasElem, 0, 0);

        if (results.length > 1) {
            backCanvasElem = results[1];
            backCardWrapper.style.display = 'block';
            const bCtx = backCanvas.getContext('2d');
            backCanvas.width = backCanvasElem.width;
            backCanvas.height = backCanvasElem.height;
            bCtx.drawImage(backCanvasElem, 0, 0);
        } else {
            backCardWrapper.style.display = 'none';
            backCanvasElem = null;
        }
    } else {
        alert('Не удалось автоматически определить границы удостоверения. Пожалуйста, используйте ручную корректировку.');
        frontCardWrapper.style.display = 'none';
        backCardWrapper.style.display = 'none';
        frontCanvasElem = null;
        backCanvasElem = null;
    }
}

// --- Draggable Manual Crop Logic ---
const manualCropSection = document.getElementById('manual-crop-section');
const cropCanvas = document.getElementById('crop-canvas');
const btnApplyCrop = document.getElementById('btn-apply-crop');
const btnCancelCrop = document.getElementById('btn-cancel-crop');

let cropPoints = [];
let draggingPointIndex = -1;
const POINT_RADIUS = 10;

btnManualCrop.addEventListener('click', () => {
    resultSection.classList.add('hidden');
    manualCropSection.classList.remove('hidden');
    
    cropCanvas.width = originalCanvas.width;
    cropCanvas.height = originalCanvas.height;
    
    // Initial rectangle in the center
    const w = cropCanvas.width;
    const h = cropCanvas.height;
    const margin = Math.min(w, h) * 0.1;
    
    cropPoints = [
        { x: margin, y: margin },
        { x: w - margin, y: margin },
        { x: w - margin, y: h - margin },
        { x: margin, y: h - margin }
    ];
    
    btnApplyCrop.disabled = false;
    drawCropState();
});

function drawCropState() {
    const ctx = cropCanvas.getContext('2d');
    
    // Redraw original image
    ctx.clearRect(0, 0, cropCanvas.width, cropCanvas.height);
    ctx.drawImage(originalCanvas, 0, 0);
    
    // Dark overlay outside the crop area
    ctx.fillStyle = 'rgba(0,0,0,0.5)';
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.lineTo(cropCanvas.width, 0);
    ctx.lineTo(cropCanvas.width, cropCanvas.height);
    ctx.lineTo(0, cropCanvas.height);
    ctx.lineTo(0, 0);
    
    ctx.moveTo(cropPoints[0].x, cropPoints[0].y);
    ctx.lineTo(cropPoints[3].x, cropPoints[3].y);
    ctx.lineTo(cropPoints[2].x, cropPoints[2].y);
    ctx.lineTo(cropPoints[1].x, cropPoints[1].y);
    ctx.lineTo(cropPoints[0].x, cropPoints[0].y);
    ctx.fill('evenodd');
    
    // Draw edges
    ctx.strokeStyle = '#ff0000';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(cropPoints[0].x, cropPoints[0].y);
    ctx.lineTo(cropPoints[1].x, cropPoints[1].y);
    ctx.lineTo(cropPoints[2].x, cropPoints[2].y);
    ctx.lineTo(cropPoints[3].x, cropPoints[3].y);
    ctx.closePath();
    ctx.stroke();
    
    // Draw corner points
    ctx.fillStyle = '#ff0000';
    for (let p of cropPoints) {
        ctx.beginPath();
        ctx.arc(p.x, p.y, POINT_RADIUS, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
    }
}

function getMousePos(e) {
    const rect = cropCanvas.getBoundingClientRect();
    const scaleX = cropCanvas.width / rect.width;
    const scaleY = cropCanvas.height / rect.height;
    return {
        x: (e.clientX - rect.left) * scaleX,
        y: (e.clientY - rect.top) * scaleY
    };
}

cropCanvas.addEventListener('mousedown', (e) => {
    const pos = getMousePos(e);
    for (let i = 0; i < cropPoints.length; i++) {
        const dx = cropPoints[i].x - pos.x;
        const dy = cropPoints[i].y - pos.y;
        if (Math.sqrt(dx * dx + dy * dy) < POINT_RADIUS * 2) {
            draggingPointIndex = i;
            break;
        }
    }
});

cropCanvas.addEventListener('mousemove', (e) => {
    if (draggingPointIndex >= 0) {
        const pos = getMousePos(e);
        cropPoints[draggingPointIndex].x = pos.x;
        cropPoints[draggingPointIndex].y = pos.y;
        drawCropState();
    }
});

const stopDragging = () => {
    draggingPointIndex = -1;
};

cropCanvas.addEventListener('mouseup', stopDragging);
cropCanvas.addEventListener('mouseleave', stopDragging);

btnCancelCrop.addEventListener('click', () => {
    manualCropSection.classList.add('hidden');
    resultSection.classList.remove('hidden');
});

btnApplyCrop.addEventListener('click', () => {
    try {
        const resultCanvas = processor.manualCrop(originalCanvas, cropPoints);
        
        // Replace front canvas or back depending on what's available
        if (!frontCanvasElem) {
            frontCanvasElem = resultCanvas;
            frontCardWrapper.style.display = 'block';
            const fCtx = frontCanvas.getContext('2d');
            frontCanvas.width = frontCanvasElem.width;
            frontCanvas.height = frontCanvasElem.height;
            fCtx.drawImage(frontCanvasElem, 0, 0);
        } else {
            backCanvasElem = resultCanvas;
            backCardWrapper.style.display = 'block';
            const bCtx = backCanvas.getContext('2d');
            backCanvas.width = backCanvasElem.width;
            backCanvas.height = backCanvasElem.height;
            bCtx.drawImage(backCanvasElem, 0, 0);
        }
        
        manualCropSection.classList.add('hidden');
        resultSection.classList.remove('hidden');
    } catch(e) {
        console.error(e);
        alert('Ошибка ручной обрезки');
    }
});
