export type ChoiceStepLike = {
	choices: string[];
	answerIndex: number;
	whyChosen: string;
	whyOthers: string[];
};

export type ChoiceVerdict = 'correct' | 'incorrect';

export function choiceVerdict(step: ChoiceStepLike, picked: number | undefined): ChoiceVerdict | null {
	if (picked === undefined) return null;
	return picked === step.answerIndex ? 'correct' : 'incorrect';
}

export function choiceFeedback(step: ChoiceStepLike, picked: number | undefined): string {
	const verdict = choiceVerdict(step, picked);
	if (verdict === null) return '';
	if (verdict === 'correct') {
		const prefix = '✓ Correct — ';
		return step.whyChosen ? prefix + step.whyChosen : prefix.trimEnd();
	}
	const prefix = '! Not quite — ';
	let wrongSeen = -1;
	for (let i = 0; i < step.choices.length; i++) {
		if (i === step.answerIndex) continue;
		wrongSeen++;
		if (i === picked) {
			const why = step.whyOthers[wrongSeen] ?? '';
			return why ? prefix + why : prefix.trimEnd();
		}
	}
	return prefix.trimEnd();
}
