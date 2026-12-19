import type { ImportSummary } from '#lib/content/pack';

function lessonWord(count: number): string {
	return count === 1 ? 'lesson' : 'lessons';
}

function moduleWord(count: number): string {
	return count === 1 ? 'module' : 'modules';
}

export function totalLessons(summary: ImportSummary): number {
	return summary.modules.reduce((sum, mod) => sum + mod.lessonCount, 0);
}

function moduleList(summary: ImportSummary): string {
	return summary.modules
		.map((mod) => '“' + mod.title + '” (' + mod.lessonCount + ' ' + lessonWord(mod.lessonCount) + ')')
		.join(', ');
}

function singleModule(summary: ImportSummary): string {
	const mod = summary.modules[0];
	if (!mod) return summary.trackTitle + ' · ' + totalLessons(summary) + ' ' + lessonWord(totalLessons(summary));
	return mod.title + ' · ' + mod.lessonCount + ' ' + lessonWord(mod.lessonCount);
}

export function formatImportSummary(summary: ImportSummary): string {
	const total = totalLessons(summary);
	if (summary.kind === 'new-track') {
		return (
			'New track: ' +
			summary.trackTitle +
			' · ' +
			summary.modules.length +
			' ' +
			moduleWord(summary.modules.length) +
			' · ' +
			total +
			' ' +
			lessonWord(total)
		);
	}
	if (summary.kind === 'new-module') {
		if (summary.modules.length === 1) {
			const mod = summary.modules[0];
			if (mod) {
				return (
					summary.trackTitle +
					' · new module “' +
					mod.title +
					'” · ' +
					mod.lessonCount +
					' ' +
					lessonWord(mod.lessonCount)
				);
			}
		}
		return summary.trackTitle + ' · new modules: ' + moduleList(summary);
	}
	if (summary.kind === 'update-lessons') {
		return summary.trackTitle + ' · update ' + singleModule(summary);
	}
	if (summary.modules.length === 1) {
		return summary.trackTitle + ' · update ' + singleModule(summary);
	}
	return summary.trackTitle + ' · update: ' + moduleList(summary);
}

export function formatImportSuccess(summary: ImportSummary): string {
	const total = totalLessons(summary);
	if (summary.kind === 'update-lessons' || summary.kind === 'update-module') {
		return 'Updated ' + total + ' ' + lessonWord(total) + ' in ' + summary.trackTitle + '.';
	}
	if (summary.kind === 'new-track') {
		return 'Added ' + total + ' ' + lessonWord(total) + ' in new track ' + summary.trackTitle + '.';
	}
	return 'Added ' + total + ' ' + lessonWord(total) + ' to ' + summary.trackTitle + '.';
}
