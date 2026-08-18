let removeBackgroundModule = null;

export class BackgroundRemover {
    constructor() {
        this.isLoaded = false;
        this.isProcessing = false;
    }

    async loadModel(onProgress) {
        if (this.isLoaded) return;
        
        try {
            // Lazy load the library
            if (!removeBackgroundModule) {
                const imgly = await import('@imgly/background-removal');
                removeBackgroundModule = imgly.default || imgly.removeBackground;
            }
            this.isLoaded = true;
        } catch (error) {
            console.error("Error loading background removal model:", error);
            throw new Error("Не удалось загрузить модуль удаления фона. Проверьте интернет-соединение.");
        }
    }

    async removeBackground(imageElement, onProgress) {
        if (!this.isLoaded) {
            await this.loadModel(onProgress);
        }

        this.isProcessing = true;
        try {
            // Configuration for imgly
            const config = {
                progress: (key, current, total) => {
                    if (onProgress) {
                        const percent = Math.round((current / total) * 100);
                        onProgress(`Загрузка нейросети... ${percent}%`);
                    }
                },
                // Use standard model
                model: 'isnet'
            };

            if (onProgress) onProgress("Удаление фона...");
            
            // Generate a blob from the image
            const blob = await this.imageToBlob(imageElement);
            
            // Remove background
            const imageBlob = await removeBackgroundModule(blob, config);
            
            // Create a new image from the result blob
            const url = URL.createObjectURL(imageBlob);
            const img = new Image();
            
            return new Promise((resolve, reject) => {
                img.onload = () => {
                    URL.revokeObjectURL(url);
                    this.isProcessing = false;
                    resolve(img);
                };
                img.onerror = () => {
                    this.isProcessing = false;
                    reject(new Error("Не удалось загрузить обработанное изображение."));
                };
                img.src = url;
            });
            
        } catch (error) {
            this.isProcessing = false;
            console.error("Background removal failed:", error);
            throw new Error("Ошибка при удалении фона: " + error.message);
        }
    }

    imageToBlob(imgElement) {
        return new Promise((resolve) => {
            const canvas = document.createElement('canvas');
            canvas.width = imgElement.naturalWidth || imgElement.width;
            canvas.height = imgElement.naturalHeight || imgElement.height;
            const ctx = canvas.getContext('2d');
            ctx.drawImage(imgElement, 0, 0);
            canvas.toBlob(resolve, 'image/png');
        });
    }
}
