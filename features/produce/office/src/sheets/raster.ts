// An SVG as pixels.
//
// Neither .xlsx nor .docx can hold an SVG where a picture goes -- ExcelJS
// writes images, and Word wants a raster or EMF -- and the document editor
// inserts images as data URLs. So the one conversion both sides need lives
// here rather than twice.

/** Drawn at 2x by default: a chart that lands in a manuscript gets read closely. */
export async function svgToPng(svg: string, width: number, height: number, scale = 2): Promise<Blob> {
	let w = Math.max(1, Math.round(width));
	let h = Math.max(1, Math.round(height));
	let k = Math.min(4, Math.max(1, scale));
	let url = URL.createObjectURL(new Blob([svg], { type: 'image/svg+xml;charset=utf-8' }));
	try {
		let img = new Image();
		await new Promise((resolve, reject) => {
			img.onload = () => resolve(null);
			img.onerror = () => reject(new Error('the picture could not be drawn'));
			img.src = url;
		});
		let canvas = document.createElement('canvas');
		canvas.width = w * k;
		canvas.height = h * k;
		let ctx = canvas.getContext('2d');
		if (!ctx) {
			throw new Error('the picture could not be drawn');
		}
		// White, not transparent: a transparent PNG in Word sits on whatever
		// is behind it, which in a printed draft is nothing
		ctx.fillStyle = '#FFFFFF';
		ctx.fillRect(0, 0, canvas.width, canvas.height);
		ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
		let blob: Blob | null = await new Promise(resolve => canvas.toBlob(resolve, 'image/png'));
		if (!blob) {
			throw new Error('the picture could not be drawn');
		}
		return blob;
	}
	finally {
		URL.revokeObjectURL(url);
	}
}

export async function svgToPngBytes(svg: string, width: number, height: number, scale = 2): Promise<number[]> {
	let blob = await svgToPng(svg, width, height, scale);
	return Array.from(new Uint8Array(await blob.arrayBuffer()));
}

/** What the document editor's insertImage wants. */
export async function svgToPngDataURL(svg: string, width: number, height: number, scale = 2): Promise<string> {
	let blob = await svgToPng(svg, width, height, scale);
	return await new Promise((resolve, reject) => {
		let reader = new FileReader();
		reader.onload = () => resolve(String(reader.result));
		reader.onerror = () => reject(new Error('the picture could not be read back'));
		reader.readAsDataURL(blob);
	});
}
