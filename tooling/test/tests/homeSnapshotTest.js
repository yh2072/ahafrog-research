"use strict";

// Visual snapshots of the Home project hub, for layout review.
//
// Not an assertion suite: it seeds one realistic project (two dozen papers,
// nested subprojects, a few works of every kind), renders Home in light and
// dark at two widths, and writes PNGs with Gecko's drawWindow(). Skipped
// unless AF_SNAPSHOT_DIR is set:
//
//   AF_SNAPSHOT_DIR=/tmp/shots CI=1 ZOTERO_TEST=1 tooling/test/runtests.sh -b homeSnapshot
describe("Home snapshots", function () {
	this.timeout(180000);
	var win, outDir, project;

	before(async function () {
		outDir = Services.env.get('AF_SNAPSHOT_DIR');
		if (!outDir) {
			this.skip();
		}
		await IOUtils.makeDirectory(outDir, { createAncestors: true, ignoreExisting: true });
		win = await loadZoteroPane();
	});

	after(async function () {
		Zotero.Prefs.clear('browser.theme.toolbar-theme', true);
		if (win) {
			await Zotero.SyncedSettings.set(
				Zotero.Libraries.userLibraryID, 'ahafrogProjects', {}
			);
			Zotero.Prefs.clear('ahafrog.workspaceRoot');
			Ahafrog.Projects.setCurrent(null);
			win.close();
		}
	});

	async function shoot(name) {
		await Zotero.Promise.delay(900);
		let canvas = win.document.createElementNS('http://www.w3.org/1999/xhtml', 'canvas');
		let w = win.innerWidth;
		let h = win.innerHeight;
		canvas.width = w;
		canvas.height = h;
		let ctx = canvas.getContext('2d');
		ctx.drawWindow(win, 0, 0, w, h, 'rgb(255,255,255)', 0x04 | 0x02);
		let url = canvas.toDataURL('image/png');
		let bytes = Uint8Array.from(atob(url.split(',')[1]), c => c.charCodeAt(0));
		await IOUtils.write(PathUtils.join(outDir, name + '.png'), bytes);
		// Overflow check: the page must never scroll sideways
		let home = win.document.querySelector('ahafrog-home');
		let over = [...home.querySelectorAll('*')].filter((el) => {
			let r = el.getBoundingClientRect();
			return r.width && r.right > win.innerWidth + 1;
		}).map(el => el.className).slice(0, 5);
		dump(`[homeSnapshot] ${name}: ${w}x${h} screen ${win.screen.availWidth}x${win.screen.availHeight}`
			+ ` overflow=${JSON.stringify(over)}\n`);
	}

	async function write(path, text) {
		await IOUtils.makeDirectory(PathUtils.parent(path), { createAncestors: true, ignoreExisting: true });
		await IOUtils.writeUTF8(path, text);
	}

	async function seed() {
		let root = await getTempDirectory();
		await Ahafrog.Projects.setRoot(root);
		let make = async (name, parent) => {
			let c = await createDataObject('collection', parent ? { name, parentID: parent.id } : { name });
			await Ahafrog.Projects.ensure(c);
			return c;
		};
		let main = await make('A research project');
		let subs = [];
		for (let name of ['第一章 文献综述：睡眠、记忆巩固与创造性问题解决', '第二章 实验设计', '第三章 数据分析',
			'会议投稿 CogSci 2027', '组会材料']) {
			subs.push(await make(name, main));
		}
		await make('预实验（2026 春季）', subs[1]);
		await make('正式实验', subs[1]);
		let other = await make('Coursework');
		await make('Course A', other);
		await make('Course B', other);
		await make('Reading');
		await createDataObject('collection', { name: 'Unfiled imports' });
		await createDataObject('collection', { name: '旧的文献库分类' });

		let titles = ['Sleep and creativity: a meta-analysis', 'REM sleep enhances associative networks',
			'Incubation effects in problem solving', 'Default mode network and divergent thinking',
			'Memory consolidation during slow-wave sleep', 'Targeted memory reactivation in humans',
			'The remote associates test revisited', 'Insight and the aha experience',
			'Hypnagogia and creative ideation', 'A theory of creative cognition'];
		for (let i = 0; i < 24; i++) {
			await createDataObject('item', { title: titles[i % titles.length] + (i >= 10 ? ` (${i})` : ''),
				collections: [main.id] });
		}
		for (let i = 0; i < 6; i++) {
			await createDataObject('item', { title: 'Sub paper ' + i, collections: [subs[i % 3].id] });
		}

		let folder = Ahafrog.Projects.folderFor(main);
		await Ahafrog.Canvas.Files.create(main, '研究框架');
		await Ahafrog.Canvas.Files.create(main, '头脑风暴：睡眠与顿悟之间的所有可能机制');
		await write(PathUtils.join(folder, 'draw', '实验流程图.svg'), '<svg xmlns="http://www.w3.org/2000/svg"/>');
		await write(PathUtils.join(folder, 'draw', 'Poster figure 2.svg'), '<svg xmlns="http://www.w3.org/2000/svg"/>');
		await write(PathUtils.join(folder, 'office', '论文初稿 v3.docx'), 'x');
		await write(PathUtils.join(folder, 'office', '被试信息表.xlsx'), 'x');
		await write(PathUtils.join(folder, 'office', '组会汇报 10月.pptx'), 'x');
		await write(PathUtils.join(folder, 'latex', 'cogsci-paper', 'main.tex'), '\\documentclass{article}');
		await write(PathUtils.join(folder, 'studio', 'conference-poster.html'), '<html></html>');
		await write(PathUtils.join(folder, 'code', 'analysis.py'), 'print(1)');
		await write(PathUtils.join(folder, 'data', 'survey_responses_2026.csv'), 'a,b');
		for (let [i, t] of ['<h1>阅读笔记：REM 与联想</h1>', '<h1>Meeting notes 10/21</h1>',
			'<h1>实验二的刺激材料想法</h1>'].entries()) {
			let note = new Zotero.Item('note');
			note.setNote(t + '<p>body ' + i + '</p>');
			note.addToCollection(main.id);
			await note.saveTx();
		}
		Ahafrog.Projects.setCurrent(main);
		return main;
	}

	async function size(w, h) {
		win.resizeTo(w, h);
		for (let i = 0; i < 30 && win.outerWidth != w; i++) {
			await Zotero.Promise.delay(100);
		}
	}

	// One test for both schemes: the harness resets state between tests, and
	// the seeded workspace must survive from the light pass into the dark one
	it("captures Home in light and dark", async function () {
		project = await seed();
		for (let [scheme, value] of [['light', 1], ['dark', 0]]) {
			Zotero.Prefs.set('browser.theme.toolbar-theme', value, true);
			Ahafrog.Projects.setCurrent(project);
			Ahafrog.Home.open({ win });
			let home = win.document.querySelector('ahafrog-home');
			home._setView?.('work');
			for (let w of [1000, 1600]) {
				await size(w, 900);
				home.render();
				await Zotero.Promise.delay(1500);
				await shoot(`home-${scheme}-${w}`);
			}
			home._setView('plan');
			await Zotero.Promise.delay(1200);
			await shoot(`home-${scheme}-plan`);
			home._setView('work');

			// A project with nothing made in it yet
			let empty = Zotero.Collections.getByLibrary(Zotero.Libraries.userLibraryID)
				.find(c => c.name == 'Reading');
			Ahafrog.Projects.setCurrent(empty);
			home.render();
			await Zotero.Promise.delay(1500);
			await shoot(`home-${scheme}-empty`);

			// The library window beside it, the bar Home is held to
			win.Zotero_Tabs.select('zotero-pane');
			await win.ZoteroPane.collectionsView.selectCollection(project.id);
			await shoot(`library-${scheme}-1600`);
		}
	});
});
