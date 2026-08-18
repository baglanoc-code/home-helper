export const ID_RATIO = 1.58634;
const ID_WIDTH_PX = 857;
const ID_HEIGHT_PX = 540;

export class ImageProcessor {
    constructor() {
        this.openCvReady = false;
    }

    setReady() {
        this.openCvReady = true;
    }

    isReady() {
        return this.openCvReady;
    }

    async processImage(imgElement) {
        if (!this.openCvReady) {
            throw new Error('OpenCV is not loaded yet');
        }

        const src = cv.imread(imgElement);
        const gray = new cv.Mat();
        cv.cvtColor(src, gray, cv.COLOR_RGBA2GRAY, 0);

        const blurred = new cv.Mat();
        cv.GaussianBlur(gray, blurred, new cv.Size(5, 5), 0, 0, cv.BORDER_DEFAULT);

        let results = [];
        let cardContours = [];

        // Strategy 1: Canny edge detection (good for photos)
        const edges = new cv.Mat();
        cv.Canny(blurred, edges, 50, 150, 3, false);
        const kernel1 = cv.Mat.ones(5, 5, cv.CV_8U);
        cv.dilate(edges, edges, kernel1, new cv.Point(-1, -1), 1, cv.BORDER_CONSTANT, cv.morphologyDefaultBorderValue());
        cv.erode(edges, edges, kernel1, new cv.Point(-1, -1), 1, cv.BORDER_CONSTANT, cv.morphologyDefaultBorderValue());
        
        cardContours = this.findCardContours(src, edges);

        // Strategy 2: Simple thresholding (good for digital screenshots with white background)
        if (cardContours.length === 0) {
            cv.threshold(blurred, edges, 240, 255, cv.THRESH_BINARY_INV);
            const kernel2 = cv.Mat.ones(15, 15, cv.CV_8U); // larger kernel to fuse card parts
            cv.morphologyEx(edges, edges, cv.MORPH_CLOSE, kernel2);
            cardContours = this.findCardContours(src, edges);
            kernel2.delete();
        }
        
        // Strategy 3: Adaptive thresholding
        if (cardContours.length === 0) {
            cv.adaptiveThreshold(blurred, edges, 255, cv.ADAPTIVE_THRESH_GAUSSIAN_C, cv.THRESH_BINARY_INV, 11, 2);
            cv.morphologyEx(edges, edges, cv.MORPH_CLOSE, kernel1);
            cardContours = this.findCardContours(src, edges);
        }

        // Process found contours
        if (cardContours.length > 0) {
            for (let i = 0; i < cardContours.length; i++) {
                const approx = cardContours[i];
                const warped = this.fourPointTransform(src, approx);
                const finalWarped = this.ensureLandscape(warped);
                
                results.push(this.matToCanvas(finalWarped));
                
                approx.delete();
                warped.delete();
                finalWarped.delete();
            }
        }

        src.delete();
        gray.delete();
        blurred.delete();
        edges.delete();
        kernel1.delete();

        return results;
    }

    findCardContours(src, edges) {
        const contours = new cv.MatVector();
        const hierarchy = new cv.Mat();
        cv.findContours(edges, contours, hierarchy, cv.RETR_EXTERNAL, cv.CHAIN_APPROX_SIMPLE);

        const sortableContours = [];
        for (let i = 0; i < contours.size(); ++i) {
            const cnt = contours.get(i);
            const area = cv.contourArea(cnt);
            sortableContours.push({ cnt: cnt, area: area, index: i });
        }
        sortableContours.sort((a, b) => b.area - a.area);

        const minArea = src.cols * src.rows * 0.05;
        let foundContours = [];

        for (let i = 0; i < sortableContours.length; i++) {
            const cnt = sortableContours[i].cnt;
            if (sortableContours[i].area < minArea) continue;

            let rect = cv.minAreaRect(cnt);
            let w = rect.size.width;
            let h = rect.size.height;
            let ratio = Math.max(w, h) / Math.min(w, h);

            if (ratio > 1.3 && ratio < 1.9) {
                const approx = new cv.Mat();
                const epsilon = 0.02 * cv.arcLength(cnt, true);
                cv.approxPolyDP(cnt, approx, epsilon, true);

                if (approx.rows === 4) {
                    foundContours.push(approx.clone());
                } else {
                    // Fallback to orthogonal bounding rect
                    let bRect = cv.boundingRect(cnt);
                    let bRatio = Math.max(bRect.width, bRect.height) / Math.min(bRect.width, bRect.height);
                    
                    if (bRatio > 1.3 && bRatio < 1.9) {
                        let boxMat = cv.matFromArray(4, 1, cv.CV_32SC2, [
                            bRect.x, bRect.y,
                            bRect.x + bRect.width, bRect.y,
                            bRect.x + bRect.width, bRect.y + bRect.height,
                            bRect.x, bRect.y + bRect.height
                        ]);
                        foundContours.push(boxMat);
                    }
                }
                approx.delete();
            }

            if (foundContours.length === 2) break;
        }

        for (let item of sortableContours) {
            item.cnt.delete();
        }
        contours.delete();
        hierarchy.delete();

        return foundContours;
    }

    fourPointTransform(src, approx) {
        // approx is a Mat of size 4x1, type CV_32SC2
        let pts = [];
        for (let i = 0; i < 4; i++) {
            pts.push({
                x: approx.data32S[i * 2],
                y: approx.data32S[i * 2 + 1]
            });
        }
        
        // Order points: top-left, top-right, bottom-right, bottom-left
        pts = this.orderPoints(pts);

        let srcTri = cv.matFromArray(4, 1, cv.CV_32FC2, [
            pts[0].x, pts[0].y,
            pts[1].x, pts[1].y,
            pts[2].x, pts[2].y,
            pts[3].x, pts[3].y
        ]);

        // Calculate width and height
        let widthA = Math.sqrt(Math.pow(pts[2].x - pts[3].x, 2) + Math.pow(pts[2].y - pts[3].y, 2));
        let widthB = Math.sqrt(Math.pow(pts[1].x - pts[0].x, 2) + Math.pow(pts[1].y - pts[0].y, 2));
        let maxWidth = Math.max(Math.floor(widthA), Math.floor(widthB));

        let heightA = Math.sqrt(Math.pow(pts[1].x - pts[2].x, 2) + Math.pow(pts[1].y - pts[2].y, 2));
        let heightB = Math.sqrt(Math.pow(pts[0].x - pts[3].x, 2) + Math.pow(pts[0].y - pts[3].y, 2));
        let maxHeight = Math.max(Math.floor(heightA), Math.floor(heightB));

        let dstTri = cv.matFromArray(4, 1, cv.CV_32FC2, [
            0, 0,
            maxWidth - 1, 0,
            maxWidth - 1, maxHeight - 1,
            0, maxHeight - 1
        ]);

        let M = cv.getPerspectiveTransform(srcTri, dstTri);
        let warped = new cv.Mat();
        let dsize = new cv.Size(maxWidth, maxHeight);
        cv.warpPerspective(src, warped, M, dsize, cv.INTER_LINEAR, cv.BORDER_CONSTANT, new cv.Scalar());

        srcTri.delete();
        dstTri.delete();
        M.delete();

        return warped;
    }

    orderPoints(pts) {
        // Order: top-left, top-right, bottom-right, bottom-left
        pts.sort((a, b) => a.x - b.x);
        let leftMost = [pts[0], pts[1]];
        let rightMost = [pts[2], pts[3]];

        leftMost.sort((a, b) => a.y - b.y);
        let tl = leftMost[0];
        let bl = leftMost[1];

        rightMost.sort((a, b) => a.y - b.y);
        let tr = rightMost[0];
        let br = rightMost[1];

        return [tl, tr, br, bl];
    }

    ensureLandscape(mat) {
        if (mat.rows > mat.cols) {
            let rotated = new cv.Mat();
            cv.rotate(mat, rotated, cv.ROTATE_90_CLOCKWISE);
            return rotated;
        } else {
            return mat.clone();
        }
    }
    
    matToCanvas(mat) {
        // Resize to standard resolution for consistent printing (ID_WIDTH_PX x ID_HEIGHT_PX)
        const resized = new cv.Mat();
        cv.resize(mat, resized, new cv.Size(ID_WIDTH_PX, ID_HEIGHT_PX), 0, 0, cv.INTER_CUBIC);
        
        const canvas = document.createElement('canvas');
        cv.imshow(canvas, resized);
        resized.delete();
        return canvas;
    }

    manualCrop(imgElement, points) {
        const src = cv.imread(imgElement);
        
        let srcTri = cv.matFromArray(4, 1, cv.CV_32FC2, [
            points[0].x, points[0].y,
            points[1].x, points[1].y,
            points[2].x, points[2].y,
            points[3].x, points[3].y
        ]);
        
        let dstTri = cv.matFromArray(4, 1, cv.CV_32FC2, [
            0, 0,
            ID_WIDTH_PX - 1, 0,
            ID_WIDTH_PX - 1, ID_HEIGHT_PX - 1,
            0, ID_HEIGHT_PX - 1
        ]);
        
        let M = cv.getPerspectiveTransform(srcTri, dstTri);
        let warped = new cv.Mat();
        let dsize = new cv.Size(ID_WIDTH_PX, ID_HEIGHT_PX);
        cv.warpPerspective(src, warped, M, dsize, cv.INTER_LINEAR, cv.BORDER_CONSTANT, new cv.Scalar());
        
        const canvas = document.createElement('canvas');
        cv.imshow(canvas, warped);
        
        src.delete();
        srcTri.delete();
        dstTri.delete();
        M.delete();
        warped.delete();
        
        return canvas;
    }
}
