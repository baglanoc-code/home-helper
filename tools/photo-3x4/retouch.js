/**
 * RetouchEngine
 * Обработка фотографий с помощью Canvas 2D API (без внешних библиотек).
 */
export class RetouchEngine {
    constructor() {
        this.adjustments = {
            brightness: 0,
            contrast: 0,
            saturation: 0,
            temperature: 0,
            sharpness: 0
        };
    }

    resetAdjustments() {
        this.adjustments = {
            brightness: 0,
            contrast: 0,
            saturation: 0,
            temperature: 0,
            sharpness: 0
        };
    }

    applyAdjustments(sourceCanvas) {
        const width = sourceCanvas.width;
        const height = sourceCanvas.height;
        const resultCanvas = document.createElement('canvas');
        resultCanvas.width = width;
        resultCanvas.height = height;
        const ctx = resultCanvas.getContext('2d');
        ctx.drawImage(sourceCanvas, 0, 0);

        const imageData = ctx.getImageData(0, 0, width, height);
        const data = imageData.data;

        // Прекомпиляция значений
        const brightness = this.adjustments.brightness; // -100 to 100
        const contrast = this.adjustments.contrast; // -100 to 100
        const contrastFactor = (259 * (contrast + 255)) / (255 * (259 - contrast));
        const saturation = this.adjustments.saturation; // -100 to 100
        const temperature = this.adjustments.temperature; // -100 to 100

        // Применяем яркость, контраст, насыщенность и температуру
        for (let i = 0; i < data.length; i += 4) {
            let r = data[i];
            let g = data[i + 1];
            let b = data[i + 2];

            // 1. Яркость
            if (brightness !== 0) {
                r += brightness;
                g += brightness;
                b += brightness;
            }

            // 2. Контраст
            if (contrast !== 0) {
                r = contrastFactor * (r - 128) + 128;
                g = contrastFactor * (g - 128) + 128;
                b = contrastFactor * (b - 128) + 128;
            }

            // 3. Температура (теплый/холодный)
            if (temperature !== 0) {
                r += temperature;
                b -= temperature;
            }

            // 4. Насыщенность
            if (saturation !== 0) {
                const lum = 0.299 * r + 0.587 * g + 0.114 * b;
                const alpha = (saturation + 100) / 100;
                r = lum + (r - lum) * alpha;
                g = lum + (g - lum) * alpha;
                b = lum + (b - lum) * alpha;
            }

            // Clamp 0-255
            data[i] = Math.max(0, Math.min(255, r));
            data[i + 1] = Math.max(0, Math.min(255, g));
            data[i + 2] = Math.max(0, Math.min(255, b));
        }

        ctx.putImageData(imageData, 0, 0);

        // 5. Резкость (Unsharp Mask via Convolution)
        if (this.adjustments.sharpness > 0) {
            this._applySharpness(ctx, width, height, this.adjustments.sharpness);
        }

        return resultCanvas;
    }

    _applySharpness(ctx, width, height, amount) {
        const imageData = ctx.getImageData(0, 0, width, height);
        const data = imageData.data;
        const outData = new Uint8ClampedArray(data);
        
        // Нормализация резкости (0-100)
        const strength = amount / 100;
        
        // 3x3 Convolution kernel для Unsharp Mask
        const weights = [
             0, -1,  0,
            -1,  4 + (1/strength), -1,
             0, -1,  0
        ];
        
        const weightSum = weights[4] - 4; // Сумма элементов
        const side = 3;
        const halfSide = 1;

        // Применение свертки
        for (let y = 0; y < height; y++) {
            for (let x = 0; x < width; x++) {
                const dstOff = (y * width + x) * 4;
                let r = 0, g = 0, b = 0;

                for (let cy = 0; cy < side; cy++) {
                    for (let cx = 0; cx < side; cx++) {
                        const scy = Math.min(Math.max(y + cy - halfSide, 0), height - 1);
                        const scx = Math.min(Math.max(x + cx - halfSide, 0), width - 1);
                        const srcOff = (scy * width + scx) * 4;
                        const wt = weights[cy * side + cx];

                        r += data[srcOff] * wt;
                        g += data[srcOff + 1] * wt;
                        b += data[srcOff + 2] * wt;
                    }
                }

                outData[dstOff] = r / weightSum;
                outData[dstOff + 1] = g / weightSum;
                outData[dstOff + 2] = b / weightSum;
            }
        }
        
        const resultImageData = new ImageData(outData, width, height);
        ctx.putImageData(resultImageData, 0, 0);
    }

    _getCircularBounds(x, y, radius, width, height) {
        const xMin = Math.max(0, Math.floor(x - radius));
        const xMax = Math.min(width - 1, Math.ceil(x + radius));
        const yMin = Math.max(0, Math.floor(y - radius));
        const yMax = Math.min(height - 1, Math.ceil(y + radius));
        return { xMin, xMax, yMin, yMax };
    }

    _getDistance(x1, y1, x2, y2) {
        return Math.sqrt((x1 - x2) ** 2 + (y1 - y2) ** 2);
    }

    // Brush Tools
    
    smoothSkin(canvas, x, y, radius, strength) {
        const ctx = canvas.getContext('2d');
        const width = canvas.width;
        const height = canvas.height;
        const bounds = this._getCircularBounds(x, y, radius, width, height);
        
        const imgData = ctx.getImageData(0, 0, width, height);
        const data = imgData.data;
        const copyData = new Uint8ClampedArray(data); // Копия для блура

        // Радиус блура зависит от радиуса кисти и силы (strength)
        const blurRadius = Math.max(1, Math.ceil(radius * (strength / 200)));
        
        for (let py = bounds.yMin; py <= bounds.yMax; py++) {
            for (let px = bounds.xMin; px <= bounds.xMax; px++) {
                const dist = this._getDistance(x, y, px, py);
                if (dist > radius) continue;

                const feather = 1 - (dist / radius); // Мягкие края
                const applyStrength = (strength / 100) * feather;

                // Box blur
                let r = 0, g = 0, b = 0, count = 0;
                for (let cy = -blurRadius; cy <= blurRadius; cy++) {
                    for (let cx = -blurRadius; cx <= blurRadius; cx++) {
                        const scy = Math.min(Math.max(py + cy, 0), height - 1);
                        const scx = Math.min(Math.max(px + cx, 0), width - 1);
                        const srcOff = (scy * width + scx) * 4;
                        r += copyData[srcOff];
                        g += copyData[srcOff + 1];
                        b += copyData[srcOff + 2];
                        count++;
                    }
                }

                const dstOff = (py * width + px) * 4;
                data[dstOff] = data[dstOff] * (1 - applyStrength) + (r / count) * applyStrength;
                data[dstOff + 1] = data[dstOff + 1] * (1 - applyStrength) + (g / count) * applyStrength;
                data[dstOff + 2] = data[dstOff + 2] * (1 - applyStrength) + (b / count) * applyStrength;
            }
        }
        
        ctx.putImageData(imgData, 0, 0);
    }

    lighten(canvas, x, y, radius, strength) {
        const ctx = canvas.getContext('2d');
        const width = canvas.width;
        const height = canvas.height;
        const bounds = this._getCircularBounds(x, y, radius, width, height);
        
        const imgData = ctx.getImageData(0, 0, width, height);
        const data = imgData.data;

        for (let py = bounds.yMin; py <= bounds.yMax; py++) {
            for (let px = bounds.xMin; px <= bounds.xMax; px++) {
                const dist = this._getDistance(x, y, px, py);
                if (dist > radius) continue;

                const feather = 1 - (dist / radius);
                const boost = strength * feather; // Увеличиваем яркость

                const idx = (py * width + px) * 4;
                data[idx] = Math.min(255, data[idx] + boost);
                data[idx + 1] = Math.min(255, data[idx + 1] + boost);
                data[idx + 2] = Math.min(255, data[idx + 2] + boost);
            }
        }
        ctx.putImageData(imgData, 0, 0);
    }

    whiten(canvas, x, y, radius, strength) {
        const ctx = canvas.getContext('2d');
        const width = canvas.width;
        const height = canvas.height;
        const bounds = this._getCircularBounds(x, y, radius, width, height);
        
        const imgData = ctx.getImageData(0, 0, width, height);
        const data = imgData.data;

        for (let py = bounds.yMin; py <= bounds.yMax; py++) {
            for (let px = bounds.xMin; px <= bounds.xMax; px++) {
                const dist = this._getDistance(x, y, px, py);
                if (dist > radius) continue;

                const feather = 1 - (dist / radius);
                const effectStrength = (strength / 100) * feather;

                const idx = (py * width + px) * 4;
                let r = data[idx];
                let g = data[idx + 1];
                let b = data[idx + 2];

                // Яркость пикселя
                const lum = 0.299 * r + 0.587 * g + 0.114 * b;
                
                // Десатурация в сторону серого (яркости)
                r = r * (1 - effectStrength) + lum * effectStrength;
                g = g * (1 - effectStrength) + lum * effectStrength;
                b = b * (1 - effectStrength) + lum * effectStrength;
                
                // Осветление
                const boost = effectStrength * 20; 
                
                data[idx] = Math.min(255, r + boost);
                data[idx + 1] = Math.min(255, g + boost);
                data[idx + 2] = Math.min(255, b + boost);
            }
        }
        ctx.putImageData(imgData, 0, 0);
    }

    spotHeal(canvas, x, y, radius) {
        const ctx = canvas.getContext('2d');
        const width = canvas.width;
        const height = canvas.height;
        
        // Собираем пиксели из кольца вокруг целевой области (radius .. radius * 1.5)
        const outerRadius = radius * 1.5;
        const bounds = this._getCircularBounds(x, y, outerRadius, width, height);
        
        const imgData = ctx.getImageData(0, 0, width, height);
        const data = imgData.data;
        const copyData = new Uint8ClampedArray(data);

        let rSum = 0, gSum = 0, bSum = 0, count = 0;
        
        for (let py = bounds.yMin; py <= bounds.yMax; py++) {
            for (let px = bounds.xMin; px <= bounds.xMax; px++) {
                const dist = this._getDistance(x, y, px, py);
                if (dist > radius && dist <= outerRadius) {
                    const idx = (py * width + px) * 4;
                    rSum += copyData[idx];
                    gSum += copyData[idx + 1];
                    bSum += copyData[idx + 2];
                    count++;
                }
            }
        }
        
        if (count === 0) return; // На границе изображения может не быть пикселей

        // Усредняем цвета доноров
        const rAvg = rSum / count;
        const gAvg = gSum / count;
        const bAvg = bSum / count;

        // Заполняем целевую область усредненным цветом, смешивая с мягким краем
        const innerBounds = this._getCircularBounds(x, y, radius, width, height);
        for (let py = innerBounds.yMin; py <= innerBounds.yMax; py++) {
            for (let px = innerBounds.xMin; px <= innerBounds.xMax; px++) {
                const dist = this._getDistance(x, y, px, py);
                if (dist <= radius) {
                    const feather = Math.pow(1 - (dist / radius), 0.5); // более плавный градиент
                    const idx = (py * width + px) * 4;
                    
                    data[idx] = data[idx] * (1 - feather) + rAvg * feather;
                    data[idx + 1] = data[idx + 1] * (1 - feather) + gAvg * feather;
                    data[idx + 2] = data[idx + 2] * (1 - feather) + bAvg * feather;
                }
            }
        }
        ctx.putImageData(imgData, 0, 0);
    }

    static getOutputSize(quality) {
        switch (quality) {
            case 'good':
                return { width: 300, height: 400 };
            case 'high':
                return { width: 450, height: 600 };
            case 'print':
                return { width: 354, height: 472 }; // 300 DPI для 30x40mm
            case 'original':
            default:
                return { width: null, height: null };
        }
    }
}
