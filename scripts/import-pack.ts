import { mkdir, readFile, realpath, writeFile } from 'node:fs/promises';
import { dirname, join, resolve } from 'node:path';
import { parsePack } from '../src/lib/content/pack';
import { writeTargetEscapesRoot } from '../src/lib/content/pathSafety';

const args = process.argv.slice(2).filter((a) => a !== '--');
const packPath = args[0];
const contentRoot = args[1] ?? './content';

function fail(message: string): never {
	console.error('content:import: ' + message);
	process.exit(1);
}

if (!packPath) {
	fail('usage: bun run content:import <pack.json> [contentRoot] (contentRoot defaults to ./content)');
}

let text: string;
try {
	text = await readFile(packPath, 'utf8');
} catch (err) {
	fail('cannot read pack file "' + packPath + '": ' + (err instanceof Error ? err.message : String(err)));
}

const result = parsePack(text);
if (!result.ok) {
	fail(result.error);
}

const targetDir = resolve(contentRoot);
for (const file of result.files) {
	const target = join(targetDir, file.path);
	try {
		await mkdir(dirname(target), { recursive: true });
		const rootReal = await realpath(targetDir);
		// F3: refuse when the parent realpath escapes the content root, the
		// target file is a symlink, or its final realpath escapes the root.
		if (await writeTargetEscapesRoot(rootReal, target)) {
			fail('cannot write "' + target + '": target is a symlink or path escapes the content root through a symlink');
		}
		await writeFile(target, file.content, 'utf8');
	} catch (err) {
		fail('cannot write "' + target + '": ' + (err instanceof Error ? err.message : String(err)));
	}
	console.log(file.path);
}
console.log('targetDir: ' + targetDir);
console.log('Wrote ' + result.files.length + ' files to ' + targetDir);
