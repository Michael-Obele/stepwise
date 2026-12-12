import type { Lesson } from './types';
import { isFilesEdit } from './types';

const GO_MOD = 'module stepwise-exercise\n\ngo 1.25\n';
const CARGO_TOML =
	'[package]\nname = "stepwise-exercise"\nversion = "0.1.0"\nedition = "2021"\n\n[dependencies]\n';
const PUBSPEC =
	'name: stepwise_exercise\ndescription: Stepwise exercise folder\nenvironment:\n  sdk: ">=3.0.0 <4.0.0"\ndev_dependencies:\n  test: any\n';

function languageFor(trackId: string, lang: string): 'go' | 'rust' | 'dart' | 'python' {
	if (trackId === 'go' || trackId === 'rust' || trackId === 'dart' || trackId === 'python') return trackId;
	if (lang.startsWith('go')) return 'go';
	if (lang.startsWith('rust')) return 'rust';
	if (lang.startsWith('python')) return 'python';
	return 'dart';
}

function checkCommandFor(language: 'go' | 'rust' | 'dart' | 'python'): string {
	if (language === 'go') return 'go test ./...';
	if (language === 'rust') return 'cargo test';
	if (language === 'python') return 'python3 -m unittest discover -s . -p "test_*.py" -v';
	return 'dart test';
}

function isUnsafeEntryPath(path: string): boolean {
	return (
		path.includes('\\') ||
		path.startsWith('/') ||
		/^[a-zA-Z]:/.test(path) ||
		path.split('/').includes('..')
	);
}

function visibleTestPath(language: 'go' | 'rust' | 'dart' | 'python', path: string): string {
	if (isUnsafeEntryPath(path)) {
		throw new Error('unsafe test file path in exercise folder: ' + path);
	}
	let clean = path;
	while (clean.startsWith('../') || clean.startsWith('/') || clean === '..') {
		if (clean.startsWith('../')) clean = clean.slice(3);
		else if (clean === '..') clean = '';
		else clean = clean.slice(1);
	}
	clean = clean.replace(/^\.\//, '');
	if (!clean) clean = 'testfile';
	if (language === 'rust') return clean.startsWith('tests/') ? clean : 'tests/' + clean;
	if (language === 'dart') return clean.startsWith('test/') ? clean : 'test/' + clean;
	return clean;
}

/**
 * Build the exercise folder files for one edit step as Record<path, content>.
 * Pure and deterministic: same inputs always produce byte-identical output
 * (keys are returned in sorted order).
 */
export function buildExerciseFolder(
	trackId: string,
	lesson: Lesson,
	stepIndex: number,
): Record<string, string> {
	const step = lesson.steps[stepIndex];
	if (!step || step.type !== 'edit') {
		throw new Error('buildExerciseFolder needs an edit step at index ' + stepIndex);
	}
	const language = languageFor(trackId, step.lang);
	const checkCommand = checkCommandFor(language);
	const files: Record<string, string> = {};
	const filesMode = isFilesEdit(step);
	files['README.md'] =
		'# ' + lesson.title + ' — exercise\n\n' +
		'Task: ' + step.task + '\n\n' +
		'Edit the starter ' + (filesMode ? 'files' : 'file') + ', then run the check command in this folder:\n\n' +
		'    ' + checkCommand + '\n\n' +
		'The visible tests are included. Passing them here is the same check the player runs.\n';
	if (filesMode) {
		// Project-scale lessons: starterFiles are copied through verbatim (paths
		// guarded like test paths). The language scaffold below still lands (a Go
		// go.mod beside starterFiles, a Cargo.toml for Rust), so the native check
		// command in this folder works with no companion change.
		for (const path of Object.keys(step.starterFiles).sort()) {
			if (isUnsafeEntryPath(path)) throw new Error('unsafe starter file path in exercise folder: ' + path);
			files[path] = step.starterFiles[path];
		}
	}
	// Scaffold defaults land only when the starter has no file at that path:
	// starter wins (matching the profiles overlay order), so a starterFiles
	// go.mod/Cargo.toml/pubspec.yaml/main.py is never overwritten here.
	if (language === 'go') {
		if (!('go.mod' in files)) files['go.mod'] = GO_MOD;
		if (!filesMode && !('main.go' in files)) files['main.go'] = step.starter;
	} else if (language === 'rust') {
		if (!('Cargo.toml' in files)) files['Cargo.toml'] = CARGO_TOML;
		if (!filesMode && !('src/lib.rs' in files)) files['src/lib.rs'] = step.starter; // matches the rust-test profile convention (learner code lives in the library crate)
	} else if (language === 'python') {
		// No scaffold file for Python: learner code is main.py, copied above
		// from starterFiles in files mode, or from the legacy starter here.
		if (!filesMode && !('main.py' in files)) files['main.py'] = step.starter;
	} else {
		if (!('pubspec.yaml' in files)) files['pubspec.yaml'] = PUBSPEC;
		if (!filesMode && !('main.dart' in files)) files['main.dart'] = step.starter;
	}
	const visible = step.tests[0]?.files ?? {};
	for (const path of Object.keys(visible).sort()) {
		files[visibleTestPath(language, path)] = visible[path];
	}
	const sorted: Record<string, string> = {};
	for (const key of Object.keys(files).sort()) sorted[key] = files[key];
	return sorted;
}
