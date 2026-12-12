import { describe, expect, test } from 'bun:test';
import { createZipBlob, crc32 } from '../src/lib/content/zip';

interface CentralEntry {
	name: string;
	method: number;
	crc: number;
	size: number;
}

function centralEntries(bytes: Uint8Array): CentralEntry[] {
	const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
	// Find the End Of Central Directory record (signature 0x06054b50).
	let eocd = -1;
	for (let i = bytes.length - 22; i >= 0; i--) {
		if (view.getUint32(i, true) === 0x06054b50) {
			eocd = i;
			break;
		}
	}
	if (eocd < 0) throw new Error('no end-of-central-directory record');
	const count = view.getUint16(eocd + 10, true);
	let offset = view.getUint32(eocd + 16, true);
	const entries: CentralEntry[] = [];
	for (let n = 0; n < count; n++) {
		if (view.getUint32(offset, true) !== 0x02014b50) {
			throw new Error('bad central directory signature at ' + offset);
		}
		const method = view.getUint16(offset + 10, true);
		const crc = view.getUint32(offset + 16, true);
		const size = view.getUint32(offset + 20, true);
		const nameLen = view.getUint16(offset + 28, true);
		const extraLen = view.getUint16(offset + 30, true);
		const commentLen = view.getUint16(offset + 32, true);
		const name = new TextDecoder().decode(
			bytes.subarray(offset + 46, offset + 46 + nameLen),
		);
		entries.push({ name, method, crc, size });
		offset += 46 + nameLen + extraLen + commentLen;
	}
	return entries;
}

describe('createZipBlob', () => {
	for (const name of ['../evil.txt', '/abs.txt', 'C:\\evil', 'a\\b']) {
		test('rejects unsafe entry name ' + name, () => {
			expect(() => createZipBlob({ [name]: 'x' })).toThrow('unsafe zip entry name: ' + name);
		});
	}

	test('valid entries produce a zip with matching central-directory names', async () => {
		const blob = createZipBlob({ 'b.txt': 'two', 'a/main.txt': 'one\n' });
		const bytes = new Uint8Array(await blob.arrayBuffer());
		// Local file header signature PK\x03\x04.
		expect(bytes[0]).toBe(0x50);
		expect(bytes[1]).toBe(0x4b);
		expect(bytes[2]).toBe(0x03);
		expect(bytes[3]).toBe(0x04);

		const entries = centralEntries(bytes);
		expect(entries.map((e) => e.name)).toEqual(['a/main.txt', 'b.txt']);
		// Store-only: method 0 for every entry.
		expect(entries.every((e) => e.method === 0)).toBe(true);
		const main = entries[0];
		expect(main?.size).toBe(4);
		expect(main?.crc).toBe(crc32(new TextEncoder().encode('one\n')));
	});
});
