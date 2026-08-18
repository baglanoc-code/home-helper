import { jsPDF } from 'jspdf';
import { Document, Packer, Paragraph, ImageRun, TextRun, AlignmentType, TextWrappingType, TextWrappingSide } from 'docx';
import pptxgen from 'pptxgenjs';

const ID_WIDTH_MM = 85.72;
const ID_HEIGHT_MM = 54.03;

// 1 cm = 37.79527559055118 pixels in Word at 96 DPI
const DOCX_WIDTH_PX = Math.round(8.572 * 37.79527559055118);
const DOCX_HEIGHT_PX = Math.round(5.403 * 37.79527559055118);

function canvasToDataURL(canvas) {
    return canvas.toDataURL('image/jpeg', 1.0);
}

async function canvasToArrayBuffer(canvas) {
    return new Promise((resolve) => {
        canvas.toBlob((blob) => {
            const reader = new FileReader();
            reader.onloadend = () => {
                resolve(reader.result);
            };
            reader.readAsArrayBuffer(blob);
        }, 'image/jpeg', 1.0);
    });
}

export async function exportToPDF(frontCanvas, backCanvas) {
    const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
    let currentY = 20;
    if (frontCanvas && backCanvas) {
        const totalWidth = ID_WIDTH_MM * 2 + 10;
        const startX = (210 - totalWidth) / 2;
        doc.addImage(canvasToDataURL(frontCanvas), 'JPEG', startX, currentY, ID_WIDTH_MM, ID_HEIGHT_MM);
        doc.addImage(canvasToDataURL(backCanvas), 'JPEG', startX + ID_WIDTH_MM + 10, currentY, ID_WIDTH_MM, ID_HEIGHT_MM);
    } else if (frontCanvas) {
        const marginX = (210 - ID_WIDTH_MM) / 2;
        doc.addImage(canvasToDataURL(frontCanvas), 'JPEG', marginX, currentY, ID_WIDTH_MM, ID_HEIGHT_MM);
    } else if (backCanvas) {
        const marginX = (210 - ID_WIDTH_MM) / 2;
        doc.addImage(canvasToDataURL(backCanvas), 'JPEG', marginX, currentY, ID_WIDTH_MM, ID_HEIGHT_MM);
    }
    doc.save('id-card-print.pdf');
}

export async function exportToWord(frontCanvas, backCanvas) {
    const runs = [];
    if (frontCanvas) {
        const frontBuffer = await canvasToArrayBuffer(frontCanvas);
        runs.push(new ImageRun({ data: frontBuffer, transformation: { width: DOCX_WIDTH_PX, height: DOCX_HEIGHT_PX } }));
    }
    if (frontCanvas && backCanvas) { runs.push(new TextRun({ text: "    " })); }
    if (backCanvas) {
        const backBuffer = await canvasToArrayBuffer(backCanvas);
        runs.push(new ImageRun({ data: backBuffer, transformation: { width: DOCX_WIDTH_PX, height: DOCX_HEIGHT_PX } }));
    }
    const doc = new Document({ sections: [{ properties: {}, children: [ new Paragraph({ alignment: AlignmentType.CENTER, children: runs }) ] }] });
    const blob = await Packer.toBlob(doc);
    const url = window.URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url; a.download = 'id-card-print.docx';
    document.body.appendChild(a); a.click();
    window.URL.revokeObjectURL(url); document.body.removeChild(a);
}

// --- New Grid Export Functions for 3x4 Photos ---

export async function exportGridToPDF(photoCanvas, layoutResult) {
    if (!layoutResult || layoutResult.pages.length === 0) return;

    const { pages, pageDims, border } = layoutResult;
    const format = (pageDims.width === 210) ? 'portrait' : 'landscape';
    
    const doc = new jsPDF({
        orientation: format,
        unit: 'mm',
        format: 'a4'
    });

    const photoData = canvasToDataURL(photoCanvas);

    for (let i = 0; i < pages.length; i++) {
        if (i > 0) doc.addPage();
        const pagePositions = pages[i];
        
        for (let pos of pagePositions) {
            doc.addImage(photoData, 'JPEG', pos.x, pos.y, pos.width, pos.height);
            
            if (border && border.enabled) {
                doc.setDrawColor(border.color);
                doc.setLineWidth(border.thickness);
                const halfThick = border.thickness / 2;
                doc.rect(
                    pos.x + halfThick,
                    pos.y + halfThick,
                    pos.width - border.thickness,
                    pos.height - border.thickness
                );
            }
        }
    }

    doc.save('photos-3x4.pdf');
}

export async function exportGridToPPTX(photoCanvas, layoutResult) {
    if (!layoutResult || layoutResult.pages.length === 0) return;

    const pptx = new pptxgen();
    
    const { pages, pageDims, border } = layoutResult;
    
    // Convert mm to inches for PPTX
    const widthIn = pageDims.width / 25.4;
    const heightIn = pageDims.height / 25.4;
    
    pptx.defineLayout({ name: 'A4', width: widthIn, height: heightIn });
    pptx.layout = 'A4';

    const photoData = canvasToDataURL(photoCanvas);

    for (let i = 0; i < pages.length; i++) {
        const slide = pptx.addSlide();
        const pagePositions = pages[i];
        
        for (let pos of pagePositions) {
            const imageOpts = {
                data: photoData,
                x: pos.x / 25.4,
                y: pos.y / 25.4,
                w: pos.width / 25.4,
                h: pos.height / 25.4
            };

            if (border && border.enabled) {
                // border thickness is mm, convert to pt
                imageOpts.line = { 
                    color: border.color.replace('#', ''),
                    width: border.thickness * 2.83465
                };
            }
            
            slide.addImage(imageOpts);
        }
    }

    await pptx.writeFile({ fileName: 'photos-3x4.pptx' });
}

export async function exportGridToWord(photoCanvas, layoutResult) {
    if (!layoutResult || layoutResult.pages.length === 0) return;
    
    const { pages, pageDims } = layoutResult;
    const photoBuffer = await canvasToArrayBuffer(photoCanvas);
    
    const sections = [];
    
    for (let i = 0; i < pages.length; i++) {
        const pagePositions = pages[i];
        const runs = [];
        
        for (let pos of pagePositions) {
            const photoPxW = Math.round((pos.width / 10) * 37.79527559055118);
            const photoPxH = Math.round((pos.height / 10) * 37.79527559055118);
            
            runs.push(
                new ImageRun({
                    data: photoBuffer,
                    transformation: { width: photoPxW, height: photoPxH },
                    floating: {
                        horizontalPosition: { offset: Math.round(pos.x * 36000) },
                        verticalPosition: { offset: Math.round(pos.y * 36000) },
                        wrap: {
                            type: TextWrappingType.NONE,
                            side: TextWrappingSide.BOTH
                        }
                    }
                })
            );
        }
        
        sections.push({
            properties: {
                page: {
                    size: {
                        width: Math.round((pageDims.width / 25.4) * 1440),
                        height: Math.round((pageDims.height / 25.4) * 1440)
                    },
                    margin: { top: 0, bottom: 0, left: 0, right: 0 }
                }
            },
            children: [
                new Paragraph({ children: runs })
            ]
        });
    }

    const doc = new Document({ sections });
    const blob = await Packer.toBlob(doc);
    
    const url = window.URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'photos-3x4.docx';
    document.body.appendChild(a);
    a.click();
    window.URL.revokeObjectURL(url);
    document.body.removeChild(a);
}
