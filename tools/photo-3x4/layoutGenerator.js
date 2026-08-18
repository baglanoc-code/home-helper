// A4 dimensions in mm
export const PAGE_SIZES = {
    A4_PORTRAIT: { width: 210, height: 297 },
    A4_LANDSCAPE: { width: 297, height: 210 }
};

export const PHOTO_SIZE = { width: 30, height: 40 };

export class LayoutGenerator {
    constructor() {
        this.format = 'A4_PORTRAIT';
        this.mode = 'AUTO'; // 'AUTO' or 'MANUAL'
        this.margins = { top: 0, right: 0, bottom: 0, left: 0 };
        this.spacing = { horizontal: 0, vertical: 0 };
        this.border = { enabled: false, thickness: 1, color: '#000000' };
        this.manualPositions = []; // Array of {x, y}
    }

    setFormat(format) {
        if (PAGE_SIZES[format]) {
            this.format = format;
        }
    }

    setMode(mode) {
        this.mode = mode;
    }

    setMargins(margins) {
        this.margins = { ...this.margins, ...margins };
    }

    setSpacing(spacing) {
        this.spacing = { ...this.spacing, ...spacing };
    }

    setBorder(border) {
        this.border = { ...this.border, ...border };
    }

    setManualPositions(positions) {
        this.manualPositions = positions;
    }

    getPageDims() {
        return PAGE_SIZES[this.format];
    }

    calculateMaxCapacity() {
        const dims = this.getPageDims();
        const availableWidth = dims.width - this.margins.left - this.margins.right;
        const availableHeight = dims.height - this.margins.top - this.margins.bottom;

        const cols = Math.floor((availableWidth + this.spacing.horizontal) / (PHOTO_SIZE.width + this.spacing.horizontal));
        const rows = Math.floor((availableHeight + this.spacing.vertical) / (PHOTO_SIZE.height + this.spacing.vertical));

        return cols > 0 && rows > 0 ? cols * rows : 0;
    }

    // ONLY FOR AUTO MODE
    optimizeLayout(photoCount) {
        const dims = this.getPageDims();
        const availableWidth = dims.width - this.margins.left - this.margins.right;
        const availableHeight = dims.height - this.margins.top - this.margins.bottom;

        const cols = Math.floor((availableWidth + this.spacing.horizontal) / (PHOTO_SIZE.width + this.spacing.horizontal));
        const rows = Math.floor((availableHeight + this.spacing.vertical) / (PHOTO_SIZE.height + this.spacing.vertical));
        
        let actualCols = cols;
        let actualRows = rows;
        
        if (photoCount < cols * rows) {
            actualCols = Math.min(cols, photoCount);
            actualRows = Math.ceil(photoCount / actualCols);
        }

        const totalGridWidth = actualCols * PHOTO_SIZE.width + (actualCols - 1) * this.spacing.horizontal;
        const totalGridHeight = actualRows * PHOTO_SIZE.height + (actualRows - 1) * this.spacing.vertical;

        // Centering logic
        const startX = this.margins.left + (availableWidth - totalGridWidth) / 2;
        const startY = this.margins.top + (availableHeight - totalGridHeight) / 2;
        
        return { startX, startY, cols: actualCols, rows: actualRows };
    }

    generateLayout(photoCount) {
        const dims = this.getPageDims();
        const pages = [];
        let capacity = 0;

        if (this.mode === 'AUTO') {
            capacity = this.calculateMaxCapacity();
            if (capacity === 0) {
                return { pages: [], pagesRequired: 0, capacity: 0, pageDims: dims, border: this.border };
            }

            const pagesRequired = Math.ceil(photoCount / capacity);
            let remaining = photoCount;

            for (let p = 0; p < pagesRequired; p++) {
                const pagePhotos = [];
                const photosOnPage = Math.min(remaining, capacity);
                
                const { startX, startY, cols } = this.optimizeLayout(photosOnPage);

                for (let i = 0; i < photosOnPage; i++) {
                    const row = Math.floor(i / cols);
                    const col = i % cols;
                    
                    const x = startX + col * (PHOTO_SIZE.width + this.spacing.horizontal);
                    const y = startY + row * (PHOTO_SIZE.height + this.spacing.vertical);
                    
                    pagePhotos.push({ x, y, width: PHOTO_SIZE.width, height: PHOTO_SIZE.height });
                }
                
                pages.push(pagePhotos);
                remaining -= photosOnPage;
            }
        } else {
            // MANUAL MODE
            capacity = this.manualPositions.length;
            const pagePhotos = [];
            for (let i = 0; i < this.manualPositions.length; i++) {
                const pos = this.manualPositions[i];
                pagePhotos.push({ x: pos.x, y: pos.y, width: PHOTO_SIZE.width, height: PHOTO_SIZE.height });
            }
            if (pagePhotos.length > 0) {
                pages.push(pagePhotos);
            }
        }

        return {
            pages,
            pagesRequired: pages.length,
            capacity,
            pageDims: dims,
            border: this.border
        };
    }

    snapToGrid(val, step) {
        return Math.round(val / step) * step;
    }

    drawPreview(canvas, layoutResult, photoImgElement, pixelsPerMm = 4, gridOptions = { showGrid: false, step: 10, showRulers: false }) {
        const ctx = canvas.getContext('2d');
        const dims = layoutResult.pageDims;
        
        canvas.width = dims.width * pixelsPerMm;
        canvas.height = dims.height * pixelsPerMm;

        // Draw background
        ctx.fillStyle = '#ffffff';
        ctx.fillRect(0, 0, canvas.width, canvas.height);

        // Draw grid overlay
        if (gridOptions.showGrid) {
            ctx.strokeStyle = '#e0e0e0';
            ctx.lineWidth = 1;
            const stepPx = gridOptions.step * pixelsPerMm;
            
            ctx.beginPath();
            for (let x = 0; x <= canvas.width; x += stepPx) {
                ctx.moveTo(x, 0);
                ctx.lineTo(x, canvas.height);
            }
            for (let y = 0; y <= canvas.height; y += stepPx) {
                ctx.moveTo(0, y);
                ctx.lineTo(canvas.width, y);
            }
            ctx.stroke();
        }

        // Draw photos on the first page
        if (layoutResult.pages.length > 0) {
            const page = layoutResult.pages[0];
            for (const pos of page) {
                const pxX = pos.x * pixelsPerMm;
                const pxY = pos.y * pixelsPerMm;
                const pxW = pos.width * pixelsPerMm;
                const pxH = pos.height * pixelsPerMm;

                if (photoImgElement) {
                    ctx.drawImage(photoImgElement, pxX, pxY, pxW, pxH);
                } else {
                    ctx.fillStyle = '#cccccc';
                    ctx.fillRect(pxX, pxY, pxW, pxH);
                }

                // Draw border/outline if enabled
                if (layoutResult.border.enabled) {
                    const bThickPx = layoutResult.border.thickness * pixelsPerMm;
                    ctx.strokeStyle = layoutResult.border.color;
                    ctx.lineWidth = bThickPx;
                    
                    // Draw border INSIDE the photo area
                    ctx.strokeRect(
                        pxX + bThickPx / 2, 
                        pxY + bThickPx / 2, 
                        pxW - bThickPx, 
                        pxH - bThickPx
                    );
                }
            }
        }

        // Draw rulers
        if (gridOptions.showRulers) {
            ctx.fillStyle = '#f0f0f0';
            const rulerSizePx = 5 * pixelsPerMm;
            
            // Top ruler
            ctx.fillRect(0, 0, canvas.width, rulerSizePx);
            // Left ruler
            ctx.fillRect(0, 0, rulerSizePx, canvas.height);

            ctx.fillStyle = '#000000';
            ctx.font = `${2 * pixelsPerMm}px Arial`;
            ctx.textAlign = 'center';
            ctx.textBaseline = 'top';

            // Draw horizontal ruler marks
            for (let x = 10; x < dims.width; x += 10) {
                const pxX = x * pixelsPerMm;
                ctx.beginPath();
                ctx.moveTo(pxX, 0);
                ctx.lineTo(pxX, rulerSizePx);
                ctx.stroke();
                ctx.fillText(x.toString(), pxX, rulerSizePx + 2);
            }

            // Draw vertical ruler marks
            ctx.textAlign = 'left';
            ctx.textBaseline = 'middle';
            for (let y = 10; y < dims.height; y += 10) {
                const pxY = y * pixelsPerMm;
                ctx.beginPath();
                ctx.moveTo(0, pxY);
                ctx.lineTo(rulerSizePx, pxY);
                ctx.stroke();
                ctx.fillText(y.toString(), rulerSizePx + 2, pxY);
            }
        }
    }
}
