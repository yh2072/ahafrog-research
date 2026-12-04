/*
	***** BEGIN LICENSE BLOCK *****

	Copyright © 2026 Ahafrog

	This file is part of Zotero.

	Zotero is free software: you can redistribute it and/or modify
	it under the terms of the GNU Affero General Public License as published by
	the Free Software Foundation, either version 3 of the License, or
	(at your option) any later version.

	Zotero is distributed in the hope that it will be useful,
	but WITHOUT ANY WARRANTY; without even the implied warranty of
	MERCHANTABILITY or FITNESS FOR A PARTICULAR PURPOSE.  See the
	GNU Affero General Public License for more details.

	You should have received a copy of the GNU Affero General Public License
	along with Zotero.  If not, see <http://www.gnu.org/licenses/>.

	***** END LICENSE BLOCK *****
*/

/**
 * AI on a canvas, as proposals the user accepts one by one. Nothing is put
 * on the board before that, and accepting adds exactly that one thing.
 *
 *   - 总结所选: the selected notes summarised into one new note;
 *   - 分组: the board's notes clustered; each cluster is a proposed group;
 *   - 连线: proposed links (connectors with a label) between related notes;
 *   - 文献思维导图: a mind map of the project's papers, one branch per
 *     proposal, each branch note carrying its citations;
 *   - 研究问题: research questions from the board (or the project's papers),
 *     each a proposed note.
 *
 * The host's ai.ts makes what is accepted (and refuses when a note it refers
 * to was deleted since -- a conflict the panel shows).
 *
 * @namespace
 */
Ahafrog.Canvas.AI = new function () {
	let t = (id, args) => Ahafrog.AF.Proposals.t(id, args);

	function complete(system, user, options = {}) {
		return Ahafrog.Office.AI._complete(system, user, Object.assign({ surface: 'canvas' }, options));
	}

	function language(text) {
		return /[一-鿿]/.test(text || '') || /^zh/i.test(Zotero.locale || '') ? 'Chinese' : 'English';
	}

	async function ensureModel() {
		if (!await Ahafrog.AI.Provider.isConfigured()) {
			throw Ahafrog.Office.AI.userError('office-ai-not-configured');
		}
	}

	this.createPanel = function (instance, parent) {
		let panel = new Ahafrog.AF.Proposals.Panel(parent, {
			title: t('canvas-ai-panel-title'),
			empty: t('canvas-ai-empty'),
			className: 'af-canvas-proposals',
			apply: p => this.apply(instance, p),
			onSelect: (p) => {
				let ids = p.data?.ids || [p.data?.from, p.data?.to].filter(Boolean);
				if (ids.length) {
					instance.call('select', { ids }).catch(() => {});
				}
			},
		});
		panel.setTools(this.ACTIONS.map(id => ({
			id,
			label: t('canvas-ai-action-' + id),
			primary: id == 'summarize',
			run: () => this.run(instance, id),
		})));
		return panel;
	};

	this.ACTIONS = ['summarize', 'cluster', 'links', 'mindmap', 'questions'];

	this.apply = async function (instance, p) {
		let d = p.data || {};
		let result;
		if (p.kind == 'canvas-note') {
			result = await instance.call('addNote', { text: d.text, x: d.x, y: d.y, background: d.background });
		}
		else if (p.kind == 'canvas-group') {
			result = await instance.call('group', { ids: d.ids, title: d.title });
		}
		else if (p.kind == 'canvas-link') {
			result = await instance.call('connect', { from: d.from, to: d.to, label: d.label });
		}
		else if (p.kind == 'canvas-branch') {
			return this._applyBranch(instance, p);
		}
		else {
			return false;
		}
		return !!result?.ok;
	};

	/**
	 * A mind-map branch: its centre note is made with the first branch the
	 * user accepts, and reused by the others from the same map.
	 */
	this._applyBranch = async function (instance, p) {
		let d = p.data;
		let board = await instance.call('describe');
		let present = new Set(board.nodes.map(n => n.id));
		let sibling = instance.ai.items.find(q => q.data?.pass == d.pass && q.data.rootId && present.has(q.data.rootId));
		let rootId = sibling?.data.rootId;
		if (!rootId) {
			let root = await instance.call('addNote', {
				text: d.center, x: d.origin.x - 160, y: d.origin.y - 50, width: 320, background: d.rootColor,
			});
			if (!root?.ok) {
				return false;
			}
			rootId = root.id;
		}
		d.rootId = rootId;
		let note = await instance.call('addNote', { text: d.text, x: d.x, y: d.y, width: 300, background: d.background });
		if (!note?.ok) {
			return false;
		}
		await instance.call('connect', { from: rootId, to: note.id });
		return true;
	};

	this.run = async function (instance, action) {
		try {
			switch (action) {
				case 'summarize':
					return await this.summarize(instance);
				case 'cluster':
					return await this.cluster(instance);
				case 'links':
					return await this.links(instance);
				case 'mindmap':
					return await this.mindmap(instance);
				case 'questions':
					return await this.questions(instance);
			}
		}
		catch (e) {
			Zotero.logError(e);
			instance.ai?.showWork(null);
			Ahafrog.AF.Mascot?.toast(instance._window, {
				mood: 'sad',
				message: e.userMessage || t('office-ai-failed'),
				duration: 5000,
			});
		}
		return null;
	};

	/**
	 * Notes as the model sees them: numbered, so it never has to copy ids.
	 */
	function listing(nodes) {
		return nodes.map((n, i) => `[${i + 1}] ${n.text.replace(/\s+/g, ' ').slice(0, 500)}`).join('\n');
	}

	function byNumber(nodes, n) {
		return nodes[Number(n) - 1] || null;
	}

	this.summarize = async function (instance) {
		let board = await instance.call('describe');
		let picked = board.nodes.filter(n => n.selected && n.text.trim());
		if (!picked.length) {
			throw Ahafrog.Office.AI.userError('canvas-ai-select-notes');
		}
		await ensureModel();
		instance.ai.busy();
		let reply = await complete(
			'You summarise research notes into one short note: a title line, then 3-6 bullet lines '
				+ 'starting with "- ". Only what the notes say. Plain text, in '
				+ language(picked.map(n => n.text).join(' ')) + '.',
			listing(picked),
			{ maxTokens: 900, temperature: 0.3 }
		);
		let text = Ahafrog.Office.AI.cleanText(reply);
		if (!text) {
			throw Ahafrog.Office.AI.userError('office-ai-failed');
		}
		// Beside the selection, to its right
		let boxes = picked.map(n => n.box).filter(Boolean);
		let x = boxes.length ? Math.max(...boxes.map(b => b.x + b.w)) + 80 : undefined;
		let y = boxes.length ? Math.min(...boxes.map(b => b.y)) : undefined;
		return instance.ai.propose([{
			kind: 'canvas-note',
			label: t('canvas-ai-kind-summary'),
			text,
			data: { text, x, y, background: 'Yellow' },
		}]);
	};

	this.cluster = async function (instance) {
		let board = await instance.call('describe');
		let nodes = board.nodes.filter(n => n.text.trim());
		let selected = nodes.filter(n => n.selected);
		if (selected.length >= 3) {
			nodes = selected;
		}
		if (nodes.length < 3) {
			throw Ahafrog.Office.AI.userError('canvas-ai-need-notes');
		}
		await ensureModel();
		instance.ai.busy();
		let reply = await complete(
			'You group sticky notes by theme. Reply with JSON only: [{"title": "short theme name", '
				+ '"notes": [note numbers]}]. 2-6 groups, every group at least 2 notes, a note in at most one '
				+ 'group, leave out notes that fit nowhere. Titles in ' + language(nodes.map(n => n.text).join(' ')) + '.',
			listing(nodes),
			{ maxTokens: 1200, temperature: 0.2 }
		);
		let groups = Ahafrog.Office.AI.parseJSON(reply);
		let used = new Set();
		let proposals = [];
		for (let g of Array.isArray(groups) ? groups : []) {
			let members = (Array.isArray(g?.notes) ? g.notes : []).map(n => byNumber(nodes, n))
				.filter(n => n && !used.has(n.id));
			if (members.length < 2) {
				continue;
			}
			members.forEach(n => used.add(n.id));
			proposals.push({
				kind: 'canvas-group',
				label: t('canvas-ai-kind-group'),
				title: String(g.title || '').slice(0, 60),
				text: members.map(n => '• ' + n.text.split('\n')[0].slice(0, 60)).join('\n'),
				data: { ids: members.map(n => n.id), title: String(g.title || '').slice(0, 60) },
			});
		}
		instance.ai.showWork(null);
		if (!proposals.length) {
			throw Ahafrog.Office.AI.userError('office-ai-nothing-found');
		}
		return instance.ai.propose(proposals);
	};

	this.links = async function (instance) {
		let board = await instance.call('describe');
		let nodes = board.nodes.filter(n => n.text.trim());
		if (nodes.length < 2) {
			throw Ahafrog.Office.AI.userError('canvas-ai-need-notes');
		}
		await ensureModel();
		instance.ai.busy();
		let reply = await complete(
			'You find meaningful relations between research notes (supports, contradicts, causes, example of, '
				+ 'method for, builds on...). Reply with JSON only: [{"from": n, "to": n, "label": "2-4 words"}]. '
				+ 'At most 8 links, only clear ones. Labels in ' + language(nodes.map(n => n.text).join(' ')) + '.',
			listing(nodes),
			{ maxTokens: 1200, temperature: 0.2 }
		);
		let links = Ahafrog.Office.AI.parseJSON(reply);
		let seen = new Set();
		let proposals = [];
		for (let link of Array.isArray(links) ? links : []) {
			let from = byNumber(nodes, link?.from);
			let to = byNumber(nodes, link?.to);
			let key = from && to ? [from.id, to.id].sort().join('|') : null;
			if (!key || from.id == to.id || seen.has(key)) {
				continue;
			}
			seen.add(key);
			let label = String(link.label || '').slice(0, 40);
			proposals.push({
				kind: 'canvas-link',
				label: t('canvas-ai-kind-link'),
				title: label,
				text: `${from.text.split('\n')[0].slice(0, 40)} → ${to.text.split('\n')[0].slice(0, 40)}`,
				data: { from: from.id, to: to.id, label },
			});
		}
		instance.ai.showWork(null);
		if (!proposals.length) {
			throw Ahafrog.Office.AI.userError('office-ai-nothing-found');
		}
		return instance.ai.propose(proposals);
	};

	/**
	 * The papers of the canvas's project, ranked for a topic.
	 */
	async function projectPapers(instance, topic) {
		let collection = instance.collection
			|| (instance.item ? Zotero.Collections.get(instance.item.getCollections?.()[0]) : null);
		if (!collection) {
			throw Ahafrog.Office.AI.userError('canvas-ai-no-project');
		}
		let papers = await Ahafrog.Office.Cite.rankPapers({ collection }, topic || collection.name, 12);
		if (!papers.length) {
			throw Ahafrog.Office.AI.userError('canvas-ai-no-papers');
		}
		return { collection, papers };
	}

	this.mindmap = async function (instance) {
		let { collection, papers } = await projectPapers(instance, '');
		await ensureModel();
		instance.ai.busy();
		let reply = await complete(
			'You build a mind map of a set of research papers for the researcher reading them. Reply with JSON '
				+ 'only: {"center": "the shared topic", "branches": [{"title": "theme", "points": [{"text": '
				+ '"a finding or method, one line", "papers": [paper numbers]}]}]}. 3-6 branches, 2-4 points each, '
				+ 'every point backed by the papers given; never invent. In ' + language(collection.name) + '.',
			Ahafrog.Office.Slides.paperListing(papers),
			{ maxTokens: 2500, temperature: 0.3 }
		);
		let map = Ahafrog.Office.AI.parseJSON(reply);
		let branches = Array.isArray(map?.branches) ? map.branches.filter(b => b?.title) : [];
		if (!branches.length) {
			throw Ahafrog.Office.AI.userError('office-ai-failed');
		}
		let board = await instance.call('describe');
		let boxes = board.nodes.map(n => n.box).filter(Boolean);
		// A clear patch of board below everything there
		let origin = {
			x: boxes.length ? Math.min(...boxes.map(b => b.x)) + 600 : 700,
			y: boxes.length ? Math.max(...boxes.map(b => b.y + b.h)) + 520 : 500,
		};
		let pass = Ahafrog.AF.Proposals.newID();
		let colours = ['Blue', 'Green', 'Purple', 'Orange', 'Red', 'Magenta'];
		let cite = (numbers) => {
			let refs = (Array.isArray(numbers) ? numbers : []).map(n => papers[Number(n) - 1]).filter(Boolean);
			return refs.map(p => `${p.item.firstCreator || p.item.getDisplayTitle().slice(0, 30)}, ${p.year}`).join('; ');
		};
		let proposals = branches.map((b, i) => {
			let angle = (2 * Math.PI * i) / branches.length - Math.PI / 2;
			let points = (Array.isArray(b.points) ? b.points : []).filter(pt => pt?.text);
			let text = '# ' + String(b.title).trim() + '\n'
				+ points.map((pt) => {
					let c = cite(pt.papers);
					return '- ' + String(pt.text).trim() + (c ? ` (${c})` : '');
				}).join('\n');
			return {
				kind: 'canvas-branch',
				label: t('canvas-ai-kind-branch'),
				title: String(b.title).trim(),
				group: String(map.center || collection.name),
				text: text.replace(/^# /, ''),
				data: {
					pass,
					center: String(map.center || collection.name),
					origin,
					rootColor: 'Yellow',
					text,
					x: origin.x + Math.cos(angle) * 520 - 150,
					y: origin.y + Math.sin(angle) * 360 - 60,
					background: colours[i % colours.length],
					cites: points.flatMap(pt => (pt.papers || []).map(n => papers[Number(n) - 1]?.item.key)).filter(Boolean),
				},
			};
		});
		return instance.ai.propose(proposals);
	};

	this.questions = async function (instance) {
		let board = await instance.call('describe');
		let nodes = board.nodes.filter(n => n.text.trim());
		let source = '';
		if (nodes.length) {
			source = 'Notes on the board:\n' + listing(nodes.slice(0, 40));
		}
		else {
			let { papers } = await projectPapers(instance, '');
			source = 'Papers of the project:\n' + Ahafrog.Office.Slides.paperListing(papers);
		}
		await ensureModel();
		instance.ai.busy();
		let reply = await complete(
			'You propose research questions a researcher could pursue next, each specific and testable, '
				+ 'grounded in what is given (gaps, contradictions, untested conditions). Reply with JSON only: '
				+ '[{"question": "...", "why": "one line"}], 3-6 entries, in ' + language(source) + '.',
			source,
			{ maxTokens: 1500, temperature: 0.6 }
		);
		let list = Ahafrog.Office.AI.parseJSON(reply);
		let proposals = (Array.isArray(list) ? list : []).filter(q => q?.question).map((q) => {
			let text = '# ' + String(q.question).trim() + (q.why ? '\n' + String(q.why).trim() : '');
			return {
				kind: 'canvas-note',
				label: t('canvas-ai-kind-question'),
				title: String(q.question).trim().slice(0, 80),
				text: q.why ? String(q.why) : '',
				data: { text, background: 'Purple' },
			};
		});
		instance.ai.showWork(null);
		if (!proposals.length) {
			throw Ahafrog.Office.AI.userError('office-ai-nothing-found');
		}
		return instance.ai.propose(proposals);
	};
};
