// What an empty line in a note says while the caret is on it.
//
// The engine's own placeholder is "Type '/' for commands" on every empty
// line, in English whatever the app's language. That says nothing about the
// one command a blank note is most often opened for -- 问问文库 (Ask your
// library), which writes a cited answer from the project's papers into the
// note -- and a user looking at an empty note had no way to know it exists.
// So the note's first and only line says so; any other empty line keeps the
// short form, since repeating the long one on every new line is noise.
//
// Pure: the host passes what it knows (block type, whether this is the only
// line, the language), which keeps it testable without the engine.

const HEADINGS: Record<string, string> = {
	h1: 'Heading 1',
	h2: 'Heading 2',
	h3: 'Heading 3',
	h4: 'Heading 4',
	h5: 'Heading 5',
	h6: 'Heading 6',
	quote: '',
};

const WORDS = {
	en: {
		commands: "Type '/' for commands",
		empty: "Type '/' for commands -- 'Ask your library' answers from this project's papers, with citations",
	},
	zh: {
		commands: '输入 / 打开命令',
		empty: '输入 / 打开命令；选「问问文库」，从本项目的论文中回答并标注出处',
	},
};

/**
 * @param type - the paragraph's type (text, h1..h6, quote)
 * @param onlyLine - the note has no other block: it is empty
 * @param zh - the app is in Chinese
 */
export function placeholderFor(type: string, onlyLine: boolean, zh: boolean): string {
	if (type !== 'text') {
		return HEADINGS[type] ?? '';
	}
	let words = zh ? WORDS.zh : WORDS.en;
	return onlyLine ? words.empty : words.commands;
}

/**
 * Whether a paragraph is the only block in its note: the shape of an empty
 * note (page > note > one paragraph).
 */
export function isOnlyLine(model: any): boolean {
	let parent = model?.parent;
	if (!parent || parent.flavour !== 'affine:note' || parent.children?.length !== 1) {
		return false;
	}
	// A second note (a canvas-style page) means the page is not empty either
	let notes = (parent.parent?.children || []).filter((m: any) => m.flavour === 'affine:note');
	return notes.length <= 1;
}
