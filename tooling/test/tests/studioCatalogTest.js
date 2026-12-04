"use strict";

describe("Ahafrog.AI.Studio.Catalog", function () {
	var Cat;

	before(function () {
		Cat = Ahafrog.AI.Studio.Catalog;
		Cat._reset();
	});

	it("should list vendored skills from the manifest", async function () {
		let skills = await Cat.listSkills();
		assert.isAtLeast(skills.length, 100);
		assert.ok(skills.find(s => s.id === 'deck-swiss-international'));
	});

	// Listing a skill is a promise to generate from it. The manifest is a
	// catalogue of what the import saw, not of what ships, and it carried 162
	// skills while 21 were on disk -- so picking one of the other 141 failed
	// with "File read operation failed" the moment it was used. Unlike a
	// missing DESIGN.md, which catalog.js swallows into an empty string,
	// readSkill throws. Nothing noticed, because nothing read them.
	it("should have a body for every skill it offers", async function () {
		let skills = await Cat.listSkills();
		let empty = [];
		for (let skill of skills) {
			let body;
			try {
				body = await Cat.readSkill(skill.id);
			}
			catch (e) {
				empty.push(`${skill.id} (${e.message || e})`);
				continue;
			}
			if (!body || body.length < 50) {
				empty.push(`${skill.id} (${body ? body.length + ' chars' : 'empty'})`);
			}
		}
		assert.deepEqual(empty, [], 'offered with nothing to read -- run npm run sync-studio-assets');
	});

	it("should filter skills by mode", async function () {
		let decks = await Cat.listSkills({ mode: 'deck' });
		assert.isAbove(decks.length, 0);
		assert.isTrue(decks.every(s => s.mode === 'deck'));
	});

	it("should list output modes", async function () {
		let modes = await Cat.listModes();
		assert.include(modes, 'deck');
		assert.include(modes, 'video');
	});

	it("should read deck-framework HTML", async function () {
		let html = await Cat.readTemplate('deck-framework');
		assert.include(html, '--deck-scale');
		assert.include(html.toLowerCase(), '<!doctype html>');
	});

	it("should ship a framework-compatible Swiss example", async function () {
		let html = await Zotero.File.getResourceAsync(
			'chrome://zotero/content/studio/assets/skills/deck-swiss-international/example.html'
		);
		assert.include(html, 'deck-stage');
		assert.match(html, /class="slide active/);
		assert.notInclude(html, 'cdn.tailwindcss');
	});

	it("should list vendored design systems", async function () {
		let systems = await Cat.listDesignSystems();
		assert.isAtLeast(systems.length, 100);
		assert.ok(systems.find(d => d.id === 'apple' || d.id === 'kami' || d.id === 'default'));
	});

	// Every one of them, not a sample: readDesignSystem turns a missing file
	// into an empty string, so one good body says nothing about the other 149
	it("should read a DESIGN.md body for every system that claims one", async function () {
		let systems = await Cat.listDesignSystems();
		let withMd = systems.filter(d => d.hasDesignMd);
		assert.isAtLeast(withMd.length, 1, "expected at least one DESIGN.md");
		let empty = [];
		for (let system of withMd) {
			let body = await Cat.readDesignSystem(system.id);
			if (!body || body.length < 50) {
				empty.push(system.id);
			}
		}
		assert.deepEqual(empty, [], 'claims a DESIGN.md with nothing behind it');
	});

	it("should reject a path-escaping design system id", async function () {
		let err;
		try {
			await Cat.readDesignSystem('../etc/passwd');
		}
		catch (e) {
			err = e;
		}
		assert.ok(err);
		assert.match(err.message, /Invalid design system/);
	});

	it("should list vendored craft rules", async function () {
		let craft = await Cat.listCraft();
		assert.isAtLeast(craft.length, 10);
		assert.ok(craft.find(c => c.id === 'anti-ai-slop'));
		assert.ok(craft.find(c => c.id === 'animation-discipline'));
	});

	it("should resolve the core craft pack", async function () {
		let ids = await Cat.resolveCraftIds('core');
		assert.include(ids, 'anti-ai-slop');
		assert.include(ids, 'typography');
		assert.include(ids, 'color');
		assert.include(ids, 'animation-discipline');
		assert.deepEqual(await Cat.resolveCraftIds('none'), []);
	});

	it("should read a craft body", async function () {
		let body = await Cat.readCraft('typography');
		assert.include(body, 'Typography');
		assert.isAbove(body.length, 50);
	});

	it("should list prompt-templates by kind", async function () {
		let images = await Cat.listPromptTemplates({ kind: 'image' });
		let videos = await Cat.listPromptTemplates({ kind: 'video' });
		assert.isAbove(images.length, 0);
		assert.isAbove(videos.length, 0);
		assert.isTrue(images.every(p => p.kind === 'image'));
	});

	it("should read a prompt-template prompt field", async function () {
		let list = await Cat.listPromptTemplates({ kind: 'image' });
		let body = await Cat.readPromptTemplate(list[0].id);
		assert.isString(body);
		assert.isAbove(body.length, 20);
		assert.notInclude(body, '"previewImageUrl"');
	});
});
