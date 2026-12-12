import type { Lesson } from './types';

const GO_MOD = 'module stepwise-exercise\n\ngo 1.25\n';
const CARGO_TOML =
	'[package]\nname = "stepwise-exercise"\nversion = "0.1.0"\nedition = "2021"\n\n[dependencies]\n';
const PUBSPEC =
	'name: stepwise_exercise\ndescription: Stepwise exercise folder\nenvironment:\n  sdk: ">=3.0.0 <4.0.0"\ndev_dependencies:\n  test: any\n';

function languageFor(trackId: string, lang: string): 'go' | 'rust' | 'dart' {
	if (trackId === 'go' || trackId === 'rust' || trackId === 'dart') return trackId;
	if (lang.startsWith('go')) return 'go';
	if (lang.startsWith('rust')) return 'rust';
	return 'dart';
}

function checkCommandFor(language: 'go' | 'rust' | 'dart'): string {
	if (language === 'go') return 'go test ./...';
	if (language === 'rust') return 'cargo test';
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

function visibleTestPath(language: 'go' | 'rust' | 'dart', path: string): string {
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
	files['README.md'] =
		'# ' + lesson.title + ' — exercise\n\n' +
		'Task: ' + step.task + '\n\n' +
		'Edit the starter file, then run the check command in this folder:\n\n' +
		'    ' + checkCommand + '\n\n' +
		'The visible tests are included. Passing them here is the same check the player runs.\n';
	if (language === 'go') {
		files['go.mod'] = GO_MOD;
		files['main.go'] = step.starter;
	} else if (language === 'rust') {
		files['Cargo.toml'] = CARGO_TOML;
		files['src/lib.rs'] = step.starter; // matches the rust-test profile convention (learner code lives in the library crate)
	} else {
		files['pubspec.yaml'] = PUBSPEC;
		files['main.dart'] = step.starter;
	}
	const visible = step.tests[0]?.files ?? {};
	for (const path of Object.keys(visible).sort()) {
		files[visibleTestPath(language, path)] = visible[path];
	}
	const sorted: Record<string, string> = {};
	for (const key of Object.keys(files).sort()) sorted[key] = files[key];
	return sorted;
}
