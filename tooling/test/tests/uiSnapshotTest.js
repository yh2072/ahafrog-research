"use strict";

// Visual snapshots of the main surfaces, for design review.
//
// Not an assertion suite: it renders each surface in light and dark and
// writes PNGs with Gecko's own drawWindow(), which needs no OS screen-capture
// permission. Skipped unless AF_SNAPSHOT_DIR is set:
//
//   AF_SNAPSHOT_DIR=/tmp/shots CI=1 ZOTERO_TEST=1 tooling/test/runtests.sh -b uiSnapshot
describe("UI snapshots", function () {
	this.timeout(120000);
	var win, outDir;

	before(async function () {
		outDir = Services.env.get('AF_SNAPSHOT_DIR');
		if (!outDir) {
			this.skip();
		}
		await IOUtils.makeDirectory(outDir, { createAncestors: true, ignoreExisting: true });
		win = await loadZoteroPane();
		win.resizeTo(1440, 900);
		await Zotero.Promise.delay(500);
	});

	after(function () {
		Zotero.Prefs.clear('browser.theme.toolbar-theme', true);
		win?.close();
	});

	async function shoot(name) {
		await Zotero.Promise.delay(900);
		let canvas = win.document.createElementNS('http://www.w3.org/1999/xhtml', 'canvas');
		let w = win.innerWidth;
		let h = win.innerHeight;
		canvas.width = w;
		canvas.height = h;
		let ctx = canvas.getContext('2d');
		// DRAWWINDOW_DRAW_VIEW (0x04) so remote/iframe content is included
		ctx.drawWindow(win, 0, 0, w, h, 'rgb(255,255,255)', 0x04 | 0x02);
		let url = canvas.toDataURL('image/png');
		let bytes = Uint8Array.from(atob(url.split(',')[1]), c => c.charCodeAt(0));
		await IOUtils.write(PathUtils.join(outDir, name + '.png'), bytes);
	}

	async function seed() {
		let root = await getTempDirectory();
		await Ahafrog.Projects.setRoot(root);
		let thesis = await createDataObject('collection', { name: '示例项目：睡眠研究' });
		await Ahafrog.Projects.ensure(thesis);
		let ch = await createDataObject('collection', { name: '第二章 实验设计', parentID: thesis.id });
		await Ahafrog.Projects.ensure(ch);
		let other = await createDataObject('collection', { name: 'fMRI 数据分析' });
		await Ahafrog.Projects.ensure(other);
		for (let t of ['Sleep and creativity: a meta-analysis', 'REM sleep enhances associative networks',
			'Incubation effects in problem solving', 'Default mode network and divergent thinking']) {
			await createDataObject('item', { title: t, collections: [thesis.id] });
		}
		await Ahafrog.Canvas.Files.create(thesis, '研究框架');
		await Ahafrog.Canvas.Files.create(thesis, '头脑风暴');
		Ahafrog.Projects.setCurrent(thesis);
		return thesis;
	}

	for (let [scheme, value] of [['light', 1], ['dark', 0]]) {
		it(`captures the main surfaces (${scheme})`, async function () {
			Zotero.Prefs.set('browser.theme.toolbar-theme', value, true);
			if (!Ahafrog.Projects.getCurrent()) {
				await seed();
			}
			Ahafrog.Home.open({ win });
			win.document.querySelector('ahafrog-home')?.render();
			await shoot(`${scheme}-1-home`);

			let current = Ahafrog.Projects.getCurrent();
			let plan = await Ahafrog.Planner.load(current);
			if (!plan.tasks.length) {
				await Ahafrog.Planner.addTask(current, { title: '整理睡眠与创造力的文献' });
				await Ahafrog.Planner.addTask(current, { title: '设计实验二的刺激材料', status: 'doing' });
				await Ahafrog.Planner.addTask(current, { title: '完成伦理审批', status: 'done' });
				await Ahafrog.Planner.addMilestone(current, { title: '组会汇报', date: '2026-11-03' });
				await Ahafrog.Planner.addMilestone(current, { title: '投稿 CogSci', date: '2027-02-01' });
			}
			let homeEl = win.document.querySelector('ahafrog-home');
			homeEl._setView('plan');
			await Zotero.Promise.delay(800);
			await shoot(`${scheme}-1b-planner`);
			homeEl._setView('work');

			win.Zotero_Tabs.select('zotero-pane');
			await win.ZoteroPane.collectionsView.selectCollection(Ahafrog.Projects.getCurrent().id);
			win.ZoteroPane.itemsView.selection.clearSelection();
			await shoot(`${scheme}-2-library`);

			let office = await Ahafrog.Office.create(Ahafrog.Projects.getCurrent(), 'sheet', '数据表 ' + scheme, win);
			await Zotero.Promise.delay(4000);
			await shoot(`${scheme}-3-sheet`);
			win.Zotero_Tabs.close(office.tabID);

			let doc = await Ahafrog.Office.create(Ahafrog.Projects.getCurrent(), 'doc', '论文草稿 ' + scheme, win);
			await Zotero.Promise.delay(4000);
			await shoot(`${scheme}-4-doc`);
			win.Zotero_Tabs.close(doc.tabID);

			let canvasFile = (await Ahafrog.Canvas.Files.list(Ahafrog.Projects.getCurrent()))[0].path;
			let canvas = await Ahafrog.Canvas.open({ file: canvasFile, collection: Ahafrog.Projects.getCurrent(), window: win });
			await Zotero.Promise.delay(4000);
			await shoot(`${scheme}-5-canvas`);
			win.Zotero_Tabs.close(canvas.tabID);

			let prefs = await Zotero.Utilities.Internal.openPreferences('zotero-prefpane-general');
			await Zotero.Promise.delay(2000);
			let pw = Services.wm.getMostRecentWindow('zotero:pref');
			if (pw) {
				let c = pw.document.createElementNS('http://www.w3.org/1999/xhtml', 'canvas');
				c.width = pw.innerWidth;
				c.height = pw.innerHeight;
				c.getContext('2d').drawWindow(pw, 0, 0, c.width, c.height, 'rgb(255,255,255)');
				let bytes = Uint8Array.from(atob(c.toDataURL('image/png').split(',')[1]), ch => ch.charCodeAt(0));
				await IOUtils.write(PathUtils.join(outDir, `${scheme}-6-prefs.png`), bytes);
				pw.close();
			}
		});
	}
});
