"use strict";
describe("Canvas toolbar", function () {
	this.timeout(180000);
	it("should open every tool's menu from upstream's own tool art", async function () {
		Zotero.Prefs.set('browser.theme.toolbar-theme', 1, true);
		let win = await loadZoteroPane();
		win.resizeTo(1440, 900);
		await Ahafrog.Projects.setRoot(await getTempDirectory());
		let c = await createDataObject('collection', { name: 'Probe' });
		let file = await Ahafrog.Canvas.Files.create(c, 'Probe');
		let inst = await Ahafrog.Canvas.open({ file, collection: c, window: win });
		await Zotero.Promise.delay(5000);
		let cw = inst._iframe.contentWindow;
		let doc = cw.document;
		let deep = (root, sel, out = []) => {
			for (let el of root.querySelectorAll('*')) {
				if (el.matches(sel)) out.push(el);
				if (el.shadowRoot) deep(el.shadowRoot, sel, out);
			}
			return out;
		};

		let out = [];
		let tags = ['edgeless-note-senior-button', 'edgeless-pen-tool-button', 'edgeless-eraser-tool-button',
			'edgeless-shape-tool-button', 'edgeless-mindmap-tool-button', 'edgeless-template-button'];
		let visibleMenus = () => new Set(deep(doc, '*').filter((p) => {
			if (!/menu|panel|popper/i.test(p.localName + ' ' + (typeof p.className == 'string' ? p.className : ''))) return false;
			let pr = p.getBoundingClientRect();
			return pr.width > 30 && pr.height > 30 && cw.getComputedStyle(p).visibility != 'hidden';
		}));
		let atPoint = (x, y) => {
			let el = doc.elementFromPoint(x, y);
			while (el?.shadowRoot) {
				let inner = el.shadowRoot.elementFromPoint(x, y);
				if (!inner || inner === el) break;
				el = inner;
			}
			return el;
		};
		for (let tag of tags) {
			let el = deep(doc, tag)[0];
			if (!el) { out.push(tag + ': not on the toolbar'); continue; }
			let r = el.getBoundingClientRect();
			let x = r.x + r.width / 2, y = r.y + r.height / 2;
			let before = visibleMenus();
			let target = atPoint(x, y);
			let opts = { bubbles: true, composed: true, cancelable: true, clientX: x, clientY: y, pointerId: 1, button: 0, isPrimary: true, view: cw };
			target.dispatchEvent(new cw.PointerEvent('pointerdown', opts));
			target.dispatchEvent(new cw.MouseEvent('mousedown', opts));
			target.dispatchEvent(new cw.PointerEvent('pointerup', opts));
			target.dispatchEvent(new cw.MouseEvent('mouseup', opts));
			target.dispatchEvent(new cw.MouseEvent('click', opts));
			await Zotero.Promise.delay(900);
			let added = [...visibleMenus()].filter(m => !before.has(m));
			// Upstream marks the tool in use on its inner button
			let inner = el.shadowRoot?.querySelector('edgeless-toolbar-button');
			let active = !!(inner && (inner.hasAttribute('active') || inner.active
				|| inner.shadowRoot?.querySelector('.active, [active]')));
			out.push(`${tag}: hit=${target.localName}.${typeof target.className == 'string' ? target.className.split(' ')[0] : ''} active=${active} menus=${added.map(m => m.localName + '(' + Math.round(m.getBoundingClientRect().width) + 'x' + Math.round(m.getBoundingClientRect().height) + ')').join(',')}`);
			doc.dispatchEvent(new cw.KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
			await Zotero.Promise.delay(300);
		}
		// Upstream's own tools and art, every one taking the click
		let line = tag => out.find(l => l.startsWith(tag + ':'));
		for (let tag of ['edgeless-note-senior-button', 'edgeless-pen-tool-button',
			'edgeless-eraser-tool-button', 'edgeless-shape-tool-button', 'edgeless-mindmap-tool-button']) {
			assert.match(line(tag), /active=true|menus=\S+/, tag + ' takes the click');
		}
		for (let tag of ['edgeless-note-senior-button', 'edgeless-pen-tool-button',
			'edgeless-shape-tool-button', 'edgeless-mindmap-tool-button']) {
			assert.match(line(tag), /menus=\S+/, tag + ' opens its menu');
		}
		// Back, with the academic set (canvas/src/academic-templates.ts)
		assert.match(line('edgeless-template-button'), /menus=edgeless-templates-panel/, 'the Template tool opens its panel');
		win.Zotero_Tabs.close(inst.tabID);
		await c.eraseTx();
		Zotero.Prefs.clear('browser.theme.toolbar-theme', true);
		win.close();
	});
});
