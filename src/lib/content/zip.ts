// Minimal ZIP writer: store-only (no compression), fixed 1980-01-01 DOS
// timestamps, sorted entry order. Same input always yields the same bytes.

const CRC_TABLE = (() => {
	const table = new Uint32Array(256);
	for (let n = 0; n < 256; n++) {
		let c = n;
		for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
		table[n] = c >>> 0;
	}
	return table;
})();

export function crc32(data: Uint8Array): number {
	let crc = 0xffffffff;
	for (let i = 0; i < data.length; i++) {
		crc = CRC_TABLE[(crc ^ data[i]) & 0xff] ^ (crc >>> 8);
	}
	return (crc ^ 0xffffffff) >>> 0;
}

const DOS_TIME = 0;
const DOS_DATE = ((1980 - 1980) << 9) | (1 << 5) | 1;

function u16(view: DataView, offset: number, value: number): void {
	view.setUint16(offset, value, true);
}

function u32(view: DataView, offset: number, value: number): void {
	view.setUint32(offset, value >>> 0, true);
}

function assertSafeEntryName(name: string): void {
	const unsafe =
		name.includes('\\') ||
		name.startsWith('/') ||
		/^[a-zA-Z]:/.test(name) ||
		name.split('/').includes('..');
	if (unsafe) throw new Error('unsafe zip entry name: ' + name);
}

export function createZipBlob(files: Record<string, string>): Blob {
	const encoder = new TextEncoder();
	const names = Object.keys(files).sort();
	const chunks: Uint8Array[] = [];
	const central: Array<{ name: Uint8Array; crc: number; size: number; offset: number }> = [];
	let offset = 0;
	for (const name of names) {
		assertSafeEntryName(name);
		const nameBytes = encoder.encode(name);
		const data = encoder.encode(files[name]);
		const crc = crc32(data);
		const header = new Uint8Array(30);
		const view = new DataView(header.buffer);
		u32(view, 0, 0x04034b50);
		u16(view, 4, 20);
		u16(view, 6, 0x0800);
		u16(view, 8, 0);
		u16(view, 10, DOS_TIME);
		u16(view, 12, DOS_DATE);
		u32(view, 14, crc);
		u32(view, 18, data.length);
		u32(view, 22, data.length);
		u16(view, 26, nameBytes.length);
		u16(view, 28, 0);
		chunks.push(header, nameBytes, data);
		central.push({ name: nameBytes, crc, size: data.length, offset });
		offset += header.length + nameBytes.length + data.length;
	}
	const centralStart = offset;
	for (const entry of central) {
		const header = new Uint8Array(46);
		const view = new DataView(header.buffer);
		u32(view, 0, 0x02014b50);
		u16(view, 4, 20);
		u16(view, 6, 20);
		u16(view, 8, 0x0800);
		u16(view, 10, 0);
		u16(view, 12, DOS_TIME);
		u16(view, 14, DOS_DATE);
		u32(view, 16, entry.crc);
		u32(view, 20, entry.size);
		u32(view, 24, entry.size);
		u16(view, 28, entry.name.length);
		u32(view, 42, entry.offset);
		chunks.push(header, entry.name);
		offset += header.length + entry.name.length;
	}
	const end = new Uint8Array(22);
	const endView = new DataView(end.buffer);
	u32(endView, 0, 0x06054b50);
	u16(endView, 8, central.length);
	u16(endView, 10, central.length);
	u32(endView, 12, offset - centralStart);
	u32(endView, 16, centralStart);
	chunks.push(end);
	return new Blob(chunks as BlobPart[], { type: 'application/zip' });
}

export function downloadZip(files: Record<string, string>, filename: string): void {
	const blob = createZipBlob(files);
	const url = URL.createObjectURL(blob);
	const anchor = document.createElement('a');
	anchor.href = url;
	anchor.download = filename;
	document.body.appendChild(anchor);
	anchor.click();
	anchor.remove();
	URL.revokeObjectURL(url);
}
