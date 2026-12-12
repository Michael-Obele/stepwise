// The landing demo snippet, shared by DemoCard (client) and the root/about
// server loads that tokenize it. Keep the language in sync with DEMO_LANG.
export const DEMO_CODE = [
	'package main',
	'',
	'import "fmt"',
	'',
	'func main() {',
	'\tlessons := 3',
	'\tfmt.Println(lessons + 1)',
	'}'
].join('\n');

export const DEMO_LANG = 'go';
