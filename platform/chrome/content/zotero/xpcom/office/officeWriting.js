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
 * AI 创作 and 与文档对话: writing whole sections from academic scenarios,
 * and asking questions of the document and the project's papers.
 *
 * Generated text never lands in the document directly: it becomes a
 * pending insertion the user accepts or rejects (Ahafrog.Office.Review).
 * Citations the model makes ([n] into the project's papers) become real
 * citations inside that insertion.
 *
 * The user's own instructions and favourites live in a pref
 * (ahafrog.office.aiInstructions), so they follow them across documents.
 *
 * @namespace
 */
Ahafrog.Office.Writing = new function () {
	let t = (id, args) => Ahafrog.Office.Review.t(id, args);
	let make = (...args) => Ahafrog.Office.Review.make(...args);
	const PREF = 'ahafrog.office.aiInstructions';

	/**
	 * Academic scenarios. `papers`: ground it in the project's papers and
	 * let it cite them.
	 */
	this.SCENARIOS = [
		{ id: 'abstract', prompt: 'Write an abstract of 150-250 words for this paper: background, aim, method, main results and conclusion.' },
		{ id: 'introduction', papers: true, prompt: 'Write an introduction: the context, what the literature has established, the gap, and this work\'s aim and contribution.' },
		{ id: 'review', papers: true, prompt: 'Write a literature review that synthesises the papers by theme rather than paper by paper: compare findings, note agreements, contradictions and gaps.' },
		{ id: 'methods', prompt: 'Write a methods section: design, participants or data, materials, procedure and analysis. Where a detail is unknown, write a bracketed placeholder for the author to fill in.' },
		{ id: 'results', prompt: 'Write a results section that reports findings neutrally, in the order of the research questions. Never invent numbers: use bracketed placeholders where values are needed.' },
		{ id: 'discussion', papers: true, prompt: 'Write a discussion: interpret the findings, relate them to prior work, state limitations and implications.' },
		{ id: 'conclusion', prompt: 'Write a conclusion: the answer to the research question, the contribution, and future work, without new claims.' },
		{ id: 'outline', prompt: 'Write a paper outline: numbered section and subsection headings, each with a one-line note on its content. One item per line.' },
		{ id: 'proposal', papers: true, prompt: 'Write a thesis proposal (开题报告): background and significance, literature review, research content and questions, methods and technical route, schedule, expected outcomes.' },
		{
			id: 'grant',
			children: [
				{ id: 'grant-nsfc-basis', papers: true, prompt: 'Write the 立项依据 section of an NSFC (国家自然科学基金) application: significance, state of research at home and abroad, and the scientific problem.' },
				{ id: 'grant-nsfc-content', prompt: 'Write the 研究内容、研究目标及拟解决的关键科学问题 section of an NSFC application.' },
				{ id: 'grant-nsfc-plan', prompt: 'Write the 拟采取的研究方案及可行性分析 section of an NSFC application: methods, technical route, experimental plan and feasibility.' },
				{ id: 'grant-nsfc-innovation', prompt: 'Write the 本项目的特色与创新之处 section of an NSFC application.' },
				{ id: 'grant-nsf-summary', prompt: 'Write an NSF Project Summary with the three required parts: Overview, Intellectual Merit, Broader Impacts.' },
				{ id: 'grant-nsf-description', papers: true, prompt: 'Write an NSF Project Description: objectives, background, research plan, broader impacts, and results from prior support placeholder.' },
			],
		},
		{ id: 'response', prompt: 'Write a point-by-point response to reviewers. The reviewer comments are in the selection or the requirements; quote each comment, then respond politely and specifically, saying what was changed.' },
		{ id: 'cover-letter', prompt: 'Write a cover letter to a journal editor for this manuscript: what it is, why it fits the journal, the main contribution, and the standard declarations.' },
		{ id: 'talk', prompt: 'Write a conference talk script for this work, about 8-10 minutes, in spoken style with slide cues in brackets.' },
		{ id: 'lab-meeting', prompt: 'Write a lab group meeting report (组会汇报): progress since last time, results, problems, next steps, questions for the group.' },
	];

	function allScenarios() {
		let out = [];
		for (let s of Ahafrog.Office.Writing.SCENARIOS) {
			if (s.children) {
				out.push(...s.children);
			}
			else {
				out.push(s);
			}
		}
		return out;
	}

	this.scenario = function (id) {
		return allScenarios().find(s => s.id == id) || null;
	};

	/**
	 * Words the host shows itself: the empty-page hint and its context menu.
	 */
	this.hostStrings = function () {
		let out = { hint: t('office-ai-hint'), 'cite-open': t('office-cite-open') };
		for (let action of ['create', 'rewrite3', 'polish', 'proofread', 'suggest-citations', 'insert-citation']) {
			out[action == 'rewrite3' ? 'rewrite' : action] = t('office-ai-action-' + action);
		}
		return out;
	};

	// -- The user's instructions and favourites --

	this.loadInstructions = function () {
		try {
			let data = JSON.parse(Zotero.Prefs.get(PREF) || '{}');
			return {
				custom: Array.isArray(data.custom) ? data.custom : [],
				favorites: Array.isArray(data.favorites) ? data.favorites : [],
			};
		}
		catch (e) {
			return { custom: [], favorites: [] };
		}
	};

	this.saveInstructions = function (data) {
		Zotero.Prefs.set(PREF, JSON.stringify({ custom: data.custom, favorites: data.favorites }));
	};

	this.addInstruction = function (title, prompt) {
		let data = this.loadInstructions();
		let entry = { id: 'custom-' + Date.now().toString(36) + Math.random().toString(36).slice(2, 5), title, prompt };
		data.custom.push(entry);
		this.saveInstructions(data);
		return entry;
	};

	this.toggleFavorite = function (id) {
		let data = this.loadInstructions();
		data.favorites = data.favorites.includes(id)
			? data.favorites.filter(f => f != id)
			: [...data.favorites, id];
		this.saveInstructions(data);
		return data.favorites.includes(id);
	};

	this.moveInstruction = function (id, delta) {
		let data = this.loadInstructions();
		let i = data.custom.findIndex(c => c.id == id);
		let j = i + delta;
		if (i < 0 || j < 0 || j >= data.custom.length) {
			return;
		}
		[data.custom[i], data.custom[j]] = [data.custom[j], data.custom[i]];
		this.saveInstructions(data);
	};

	this.removeInstruction = function (id) {
		let data = this.loadInstructions();
		data.custom = data.custom.filter(c => c.id != id);
		data.favorites = data.favorites.filter(f => f != id);
		this.saveInstructions(data);
	};

	function labelOf(id) {
		let custom = Ahafrog.Office.Writing.loadInstructions().custom.find(c => c.id == id);
		return custom ? custom.title : t('office-ai-scenario-' + id);
	}

	// -- Generating --

	/**
	 * Replace the model's [n] markers with citations of the numbered papers.
	 *
	 * The model's n is the paper's place in the list it was given, not its
	 * number in the document: the citations are formatted together, after
	 * the ones the document already has (prior), so a numeric style numbers
	 * each paper by where the document first cites it and the same paper
	 * keeps its number.
	 *
	 * @param {Object[]} [prior] - Ahafrog.Office.Cite.documentClusters()
	 * @return {Promise<Object>} { text, cites }
	 */
	this.resolveCitations = async function (text, papers, styleID, prior = []) {
		// In a note style the citation is a footnote, so what lands in the
		// drafted sentence is its mark (review.ts insertBody)
		let footnote = await Ahafrog.Office.Cite.isNoteStyle(styleID);
		let found = [];
		let re = /\[(\d+(?:\s*[,，;；–-]\s*\d+)*)\]/g;
		let m;
		while ((m = re.exec(text))) {
			let numbers = [];
			for (let part of m[1].split(/\s*[,，;；]\s*/)) {
				let range = part.split(/\s*[–-]\s*/).map(Number);
				if (range.length == 2) {
					for (let n = range[0]; n <= range[1] && n - range[0] < 20; n++) {
						numbers.push(n);
					}
				}
				else {
					numbers.push(range[0]);
				}
			}
			let items = [...new Set(numbers)].map(n => papers[n - 1]?.item).filter(Boolean);
			if (items.length) {
				found.push({ index: m.index, length: m[0].length, items });
			}
		}
		let texts = (await Ahafrog.Office.Cite.formatCitations([...prior, ...found], styleID))
			.slice(prior.length);
		let cites = [];
		let out = '';
		let last = 0;
		for (let [i, { index, length, items }] of found.entries()) {
			let citation = texts[i];
			out += text.slice(last, index);
			cites.push({
				start: out.length,
				end: out.length + citation.length,
				itemKeys: items.map(item => item.key),
				libraryID: items[0].libraryID,
				...(footnote ? { footnote: true } : {}),
			});
			out += citation;
			last = index + length;
		}
		out += text.slice(last);
		return { text: out, cites };
	};

	function paperListing(papers) {
		return papers.map((p, i) => {
			let lines = [`[${i + 1}] ${p.item.getDisplayTitle()} (${p.item.firstCreator || ''}, ${p.year})`];
			if (p.abstract) {
				lines.push('Abstract: ' + p.abstract.slice(0, 500));
			}
			if (p.passage) {
				lines.push('Passage: ' + p.passage.slice(0, 400));
			}
			return lines.join('\n');
		}).join('\n\n');
	}

	/**
	 * Write a section for a scenario (or the user's own instruction) and
	 * propose it at the caret.
	 *
	 * @param {Object} options
	 * @param {String} [options.scenario] - a scenario or custom instruction id
	 * @param {String} [options.requirement] - what the user typed
	 * @return {Promise<Object>} the pending revision
	 */
	this.generate = async function (instance, { scenario, requirement = '' } = {}) {
		if (!await Ahafrog.AI.Provider.isConfigured()) {
			throw Ahafrog.Office.AI.userError('office-ai-not-configured');
		}
		let spec = scenario ? this.scenario(scenario) : null;
		let custom = scenario && !spec ? this.loadInstructions().custom.find(c => c.id == scenario) : null;
		let task = spec?.prompt || custom?.prompt || '';
		if (!task && !requirement.trim()) {
			throw Ahafrog.Office.AI.userError('office-ai-create-empty');
		}
		let at = await Ahafrog.Office.AI.insertionPoint(instance);
		instance.reviewPanel.busy();
		let docText = await Ahafrog.Office.AI.documentText(instance, 6000);
		let sel = await instance.call('selection');
		let selected = sel && !sel.collapsed ? sel.text : '';
		let papers = [];
		if (spec?.papers || /文献|literature|cite|引用/i.test(requirement)) {
			papers = await Ahafrog.Office.Cite.rankPapers(instance, [requirement, docText, task].join(' '), 15);
		}
		let language = /[一-鿿]/.test(docText + requirement + selected) ? 'Chinese' : 'English';
		let system = 'You are an academic writing assistant for a researcher. ' + (task || 'Write what the author asks for.')
			+ ` Write in ${language}. Plain text without markdown: one line per paragraph, headings on their own line. `
			+ 'Do not invent data, results or references. '
			+ (papers.length
				? 'Ground claims about prior work in the numbered papers and cite them as [n] (several as [1, 3]). Cite nothing else.'
				: 'Do not add citations.');
		let user = [
			requirement ? 'Requirements: ' + requirement : '',
			selected ? 'Selected text:\n' + selected : '',
			docText ? 'The document so far:\n' + docText : '',
			papers.length ? 'Project papers:\n' + paperListing(papers) : '',
		].filter(Boolean).join('\n\n');
		let reply = await Ahafrog.Office.AI._complete(system, user, { maxTokens: 3000, temperature: 0.6 });
		instance.reviewPanel.showWork(null);
		let text = Ahafrog.Office.AI.cleanText(reply);
		if (!text) {
			throw Ahafrog.Office.AI.userError('office-ai-failed');
		}
		let resolved = papers.length
			? await this.resolveCitations(text, papers, Ahafrog.Office.Cite.styleID(instance),
				await Ahafrog.Office.Cite.documentClusters(instance))
			: { text, cites: [] };
		return Ahafrog.Office.AI.proposeInsertion(instance, resolved.text, {
			kind: 'create',
			reason: spec || custom ? labelOf(scenario) : requirement.slice(0, 60),
			cites: resolved.cites.length ? resolved.cites : null,
			at,
		});
	};

	// -- The AI 创作 box --

	/**
	 * The writing box: a requirement field, the scenarios, the user's
	 * favourites and instructions. ⌘J or Control twice opens it.
	 *
	 * @return {Promise<Object|null>} the pending revision, or null
	 */
	this.showCreate = function (instance) {
		let panel = instance.reviewPanel;
		let doc = panel.doc;
		let box = make(doc, 'div', 'office-ai-create');
		let head = make(doc, 'div', 'office-ai-create-head');
		head.append(make(doc, 'span', 'office-ai-choices-title', t('office-ai-action-create')));
		box.append(head);
		let input = make(doc, 'textarea', 'office-ai-create-input');
		input.rows = 3;
		input.placeholder = t('office-ai-create-placeholder');
		box.append(input);
		let chosen = null;
		let chips = [];
		let pick = (id, chip) => {
			chosen = chosen == id ? null : id;
			chips.forEach(c => c.classList.toggle('selected', c.dataset.id == chosen));
			if (chip && chosen) {
				input.focus();
			}
		};
		let chip = (id, label, { more = false } = {}) => {
			let c = make(doc, 'button', 'office-ai-chip', label + (more ? ' ›' : ''));
			c.type = 'button';
			c.dataset.id = id;
			chips.push(c);
			return c;
		};

		let section = (title) => {
			let s = make(doc, 'div', 'office-ai-chip-section');
			if (title) {
				s.append(make(doc, 'div', 'office-ai-chip-title', title));
			}
			let row = make(doc, 'div', 'office-ai-chips');
			s.append(row);
			box.append(s);
			return row;
		};

		let { custom, favorites } = this.loadInstructions();
		if (favorites.length) {
			let row = section(t('office-ai-favorites'));
			for (let id of favorites) {
				let c = chip(id, labelOf(id));
				c.addEventListener('click', () => pick(id, c));
				row.append(c);
			}
		}
		let row = section(t('office-ai-scenarios'));
		let sub = make(doc, 'div', 'office-ai-chips office-ai-subchips');
		sub.hidden = true;
		for (let s of this.SCENARIOS) {
			if (s.children) {
				let c = chip(s.id, t('office-ai-scenario-' + s.id), { more: true });
				c.addEventListener('click', () => {
					sub.hidden = !sub.hidden;
					c.classList.toggle('open', !sub.hidden);
				});
				row.append(c);
				for (let child of s.children) {
					let cc = chip(child.id, t('office-ai-scenario-' + child.id));
					cc.addEventListener('click', () => pick(child.id, cc));
					sub.append(cc);
				}
				continue;
			}
			let c = chip(s.id, t('office-ai-scenario-' + s.id));
			c.addEventListener('click', () => pick(s.id, c));
			row.append(c);
		}
		row.parentNode.append(sub);
		if (custom.length) {
			let mine = section(t('office-ai-my-instructions'));
			for (let entry of custom) {
				let c = chip(entry.id, entry.title);
				c.addEventListener('click', () => pick(entry.id, c));
				mine.append(c);
			}
		}

		let buttons = make(doc, 'div', 'office-review-buttons');
		let go = make(doc, 'button', 'af-btn office-ai-create-go', t('office-ai-create-go'));
		let manage = make(doc, 'button', 'af-btn af-btn-bare office-ai-manage', t('office-ai-manage'));
		let cancel = make(doc, 'button', 'af-btn af-btn-bare office-ai-choices-cancel', t('office-ai-cancel'));
		buttons.append(go, manage, cancel);
		box.append(buttons);

		return new Promise((resolve) => {
			go.addEventListener('click', async () => {
				try {
					resolve(await this.generate(instance, { scenario: chosen, requirement: input.value.trim() }));
				}
				catch (e) {
					Zotero.logError(e);
					panel.showWork(null);
					Ahafrog.AF.Mascot?.toast(instance._window, { mood: 'sad', message: e.userMessage || t('office-ai-failed') });
					resolve(null);
				}
			});
			input.addEventListener('keydown', (e) => {
				if (e.key == 'Enter' && (e.metaKey || e.ctrlKey)) {
					e.preventDefault();
					go.click();
				}
			});
			manage.addEventListener('click', () => {
				this.showManage(instance);
				resolve(null);
			});
			cancel.addEventListener('click', () => {
				panel.showWork(null);
				resolve(null);
			});
			panel.showWork(box);
			input.focus();
		});
	};

	/**
	 * 管理指令: the user's own instructions (add, edit, reorder, remove) and
	 * which instructions are favourites.
	 */
	this.showManage = function (instance) {
		let panel = instance.reviewPanel;
		let doc = panel.doc;
		let box = make(doc, 'div', 'office-ai-manage-box');
		let render = () => {
			box.replaceChildren();
			box.append(make(doc, 'div', 'office-ai-choices-title', t('office-ai-manage')));
			let { custom, favorites } = this.loadInstructions();
			let star = (id) => {
				let b = make(doc, 'button', 'office-ai-star' + (favorites.includes(id) ? ' on' : ''), favorites.includes(id) ? '★' : '☆');
				b.title = t('office-ai-favorite');
				b.addEventListener('click', () => {
					this.toggleFavorite(id);
					render();
				});
				return b;
			};
			for (let entry of custom) {
				let row = make(doc, 'div', 'office-ai-manage-row');
				let title = make(doc, 'input', 'office-ai-manage-title');
				title.value = entry.title;
				title.placeholder = t('office-ai-instruction-title');
				let prompt = make(doc, 'textarea', 'office-ai-manage-prompt');
				prompt.value = entry.prompt;
				prompt.rows = 2;
				prompt.placeholder = t('office-ai-instruction-prompt');
				let commit = () => {
					let data = this.loadInstructions();
					let target = data.custom.find(c => c.id == entry.id);
					if (target) {
						target.title = title.value.trim() || target.title;
						target.prompt = prompt.value;
						this.saveInstructions(data);
					}
				};
				title.addEventListener('change', commit);
				prompt.addEventListener('change', commit);
				let tools = make(doc, 'div', 'office-ai-manage-tools');
				let up = make(doc, 'button', 'af-btn af-btn-bare', '↑');
				up.addEventListener('click', () => {
					commit();
					this.moveInstruction(entry.id, -1);
					render();
				});
				let down = make(doc, 'button', 'af-btn af-btn-bare', '↓');
				down.addEventListener('click', () => {
					commit();
					this.moveInstruction(entry.id, 1);
					render();
				});
				let remove = make(doc, 'button', 'af-btn af-btn-bare office-ai-remove', t('office-ai-remove'));
				remove.addEventListener('click', () => {
					this.removeInstruction(entry.id);
					render();
				});
				tools.append(star(entry.id), up, down, remove);
				row.append(title, prompt, tools);
				box.append(row);
			}
			let add = make(doc, 'button', 'af-btn af-btn-bare office-ai-add-instruction', '+ ' + t('office-ai-new-instruction'));
			add.addEventListener('click', () => {
				this.addInstruction(t('office-ai-new-instruction'), '');
				render();
			});
			box.append(add);
			box.append(make(doc, 'div', 'office-ai-chip-title', t('office-ai-scenarios')));
			let list = make(doc, 'div', 'office-ai-manage-builtins');
			for (let s of allScenarios()) {
				let row = make(doc, 'div', 'office-ai-manage-builtin');
				row.append(star(s.id), make(doc, 'span', '', t('office-ai-scenario-' + s.id)));
				list.append(row);
			}
			box.append(list);
			let done = make(doc, 'button', 'af-btn office-ai-manage-done', t('office-cite-done'));
			done.addEventListener('click', () => this.showCreate(instance));
			box.append(done);
		};
		render();
		panel.showWork(box);
	};

	// -- 与文档对话 --

	/**
	 * Answer a question from the document and the project's papers. The
	 * conversation is kept in the document (review part), so it is there
	 * next time.
	 */
	this.ask = async function (instance, question) {
		if (!await Ahafrog.AI.Provider.isConfigured()) {
			throw Ahafrog.Office.AI.userError('office-ai-not-configured');
		}
		let model = instance.review;
		let docText = await Ahafrog.Office.AI.documentText(instance, 8000);
		let papers = await Ahafrog.Office.Cite.rankPapers(instance, question + ' ' + docText.slice(0, 2000), 8);
		let system = 'You answer the author\'s questions about their own document and the papers in their '
			+ 'research project. Base answers on them; say so when they do not contain the answer. '
			+ (papers.length ? 'When you use a paper, cite it as [n]. ' : '')
			+ 'Answer in the language of the question. Plain text.\n\nThe document:\n' + (docText || '(empty)')
			+ (papers.length ? '\n\nProject papers:\n' + paperListing(papers) : '');
		let history = model.chat.slice(-8).map(turn => ({ role: turn.role, content: turn.content }));
		let reply = await Ahafrog.AI.Provider.chat({
			messages: [{ role: 'system', content: system }, ...history, { role: 'user', content: question }],
			maxTokens: 1500,
			surface: 'office',
		});
		let answer = Ahafrog.AI.Chat?.stripThinking ? Ahafrog.AI.Chat.stripThinking(reply) : String(reply || '');
		let at = new Date().toISOString();
		model.chat.push({ role: 'user', content: question, at });
		model.chat.push({
			role: 'assistant',
			content: answer,
			at,
			papers: papers.map(p => ({ key: p.item.key, libraryID: p.item.libraryID })),
		});
		await model.save();
		return answer;
	};

	this.showChat = function (instance) {
		let panel = instance.reviewPanel;
		let doc = panel.doc;
		let box = make(doc, 'div', 'office-ai-chat');
		let head = make(doc, 'div', 'office-ai-create-head');
		head.append(make(doc, 'span', 'office-ai-choices-title', t('office-ai-action-chat')));
		let close = make(doc, 'button', 'af-btn af-btn-bare office-ai-choices-cancel', t('office-cite-done'));
		close.addEventListener('click', () => panel.showWork(null));
		head.append(close);
		let log = make(doc, 'div', 'office-ai-chat-log');
		let form = make(doc, 'form', 'office-ai-chat-form');
		let input = make(doc, 'textarea', 'office-ai-chat-input');
		input.rows = 2;
		input.placeholder = t('office-ai-chat-placeholder');
		let send = make(doc, 'button', 'af-btn office-ai-chat-send', t('office-ai-chat-send'));
		send.type = 'submit';
		form.append(input, send);
		box.append(head, log, form);

		let paint = () => {
			log.replaceChildren();
			let turns = instance.review.chat;
			if (!turns.length) {
				log.append(make(doc, 'div', 'office-review-empty', t('office-ai-chat-empty')));
			}
			for (let turn of turns.slice(-40)) {
				let bubble = make(doc, 'div', 'office-ai-chat-turn');
				bubble.dataset.role = turn.role;
				bubble.append(make(doc, 'div', 'office-ai-chat-text', turn.content));
				if (turn.role == 'assistant') {
					let insert = make(doc, 'button', 'af-btn af-btn-bare office-ai-insert', t('office-ai-insert-pending'));
					insert.addEventListener('click', async () => {
						insert.disabled = true;
						let papers = (turn.papers || []).map(p => ({
							item: Zotero.Items.getByLibraryAndKey(p.libraryID, p.key),
						})).filter(p => p.item);
						let text = Ahafrog.Office.AI.cleanText(turn.content);
						let resolved = papers.length
							? await this.resolveCitations(text, papers, Ahafrog.Office.Cite.styleID(instance),
								await Ahafrog.Office.Cite.documentClusters(instance))
							: { text, cites: [] };
						await Ahafrog.Office.AI.proposeInsertion(instance, resolved.text, {
							kind: 'chat',
							cites: resolved.cites.length ? resolved.cites : null,
						});
					});
					bubble.append(insert);
				}
				log.append(bubble);
			}
			log.scrollTop = log.scrollHeight;
		};
		form.addEventListener('submit', async (e) => {
			e.preventDefault();
			let question = input.value.trim();
			if (!question) {
				return;
			}
			input.value = '';
			send.disabled = true;
			let pending = make(doc, 'div', 'office-ai-chat-turn office-review-busy');
			pending.dataset.role = 'assistant';
			let frog = Ahafrog.AF.Mascot?.create(doc, 'aha');
			if (frog) {
				pending.append(frog);
			}
			pending.append(make(doc, 'div', 'office-review-busy-text', t('office-ai-thinking')));
			log.append(pending);
			try {
				await this.ask(instance, question);
			}
			catch (err) {
				Zotero.logError(err);
				Ahafrog.AF.Mascot?.toast(instance._window, { mood: 'sad', message: err.userMessage || t('office-ai-failed') });
			}
			send.disabled = false;
			paint();
		});
		input.addEventListener('keydown', (e) => {
			if (e.key == 'Enter' && !e.shiftKey) {
				e.preventDefault();
				form.requestSubmit();
			}
		});
		paint();
		panel.showWork(box);
		input.focus();
		return box;
	};
};
