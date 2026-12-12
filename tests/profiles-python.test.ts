import { describe, expect, test } from 'bun:test';
import { pickPythonCommand } from '../src/lib/runner/profiles';

const existsFrom = (present: string[]) => (cmd: string) => present.includes(cmd);

describe('pickPythonCommand', () => {
	test('win32 picks python3 first when present', () => {
		expect(pickPythonCommand(existsFrom(['python3', 'python', 'py']), 'win32')).toBe('python3');
	});

	test('win32 picks python when python3 is missing', () => {
		expect(pickPythonCommand(existsFrom(['python', 'py']), 'win32')).toBe('python');
	});

	test('win32 falls back to py', () => {
		expect(pickPythonCommand(existsFrom(['py']), 'win32')).toBe('py');
	});

	test('win32 returns null when none present', () => {
		expect(pickPythonCommand(existsFrom([]), 'win32')).toBeNull();
	});

	test('posix picks python3 only and ignores python', () => {
		expect(pickPythonCommand(existsFrom(['python3']), 'linux')).toBe('python3');
		expect(pickPythonCommand(existsFrom(['python']), 'linux')).toBeNull();
		expect(pickPythonCommand(existsFrom(['python', 'py']), 'darwin')).toBeNull();
	});

	test('posix returns null when python3 is missing', () => {
		expect(pickPythonCommand(existsFrom([]), 'linux')).toBeNull();
	});
});
