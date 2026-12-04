"use strict";

// Several conversations per paper / per project notebook, and suggested
// questions (starters in an empty conversation, follow-ups after an answer).
// The model is stubbed: no network.
describe("AI conversation threads and suggested questions", function () {
	this.timeout(60000);
	var win, doc, ZoteroPane, item, stubs = [], calls, failNext = false;

	const STARTERS = '1. What does the paper claim?\n2. How was it measured?\n3. What is the main limitation?';
	const FOLLOWUPS = '1. Why does the effect hold?\n2. Would it replicate?';

	// Answers by what is being asked for, so one stub serves starters,
	// follow-ups and real turns, and the test can count each kind
	function fakeChat({ messages, onToken }) {
		let system = messages[0]?.content || '';
		if (system.includes('Suggest three short questions')) {
			calls.starters++;
			return Promise.resolve(STARTERS);
		}
		if (system.includes('follow-up')) {
			calls.followups++;
			return Promise.resolve(FOLLOWUPS);
		}
		calls.answers++;
		if (failNext) {
			failNext = false;
			return Promise.reject(new Error('The endpoint is down'));
		}
		let answer = 'The answer is forty-two.';
		onToken?.(answer);
		return Promise.resolve(answer);
	}

	function stubModel() {
		calls = { starters: 0, followups: 0, answers: 0 };
		stubs.push(
			sinon.stub(Ahafrog.AI.Provider, 'isConfigured').resolves(true),
			sinon.stub(Ahafrog.AI.Provider, 'chat').callsFake(fakeChat),
			sinon.stub(Ahafrog.AI.Retrieval, 'decideMode').resolves('stuff'),
			sinon.stub(Ahafrog.AI.Context, 'build').resolves({
				text: '', index: new Map(), tokens: 0, truncated: false, hasPageMarkers: false
			}),
			sinon.stub(Ahafrog.AI.MainFigures, 'ensureForItems').resolves(),
			sinon.stub(Ahafrog.AI.MainFigures, 'buildContext').resolves({
				registerIn() {},
				// The real buildContext always answers with these
				figures: [],
				assetCatalog: [],
				vision: { parts: [], legend: '', hasFigures: false }
			})
		);
	}

	before(async function () {
		win = await loadZoteroPane();
		doc = win.document;
		ZoteroPane = win.ZoteroPane;
		stubModel();
	});

	after(async function () {
		for (let s of stubs) {
			s.restore();
		}
		stubs = [];
		Zotero.Prefs.clear('browser.theme.toolbar-theme', true);
		win.close();
	});

	async function chatFor(it) {
		await ZoteroPane.selectItem(it.id);
		ZoteroPane.itemPane.showAIRail('ai-chat');
		let chat = ZoteroPane.itemPane.querySelector('ai-chat-box');
		await waitForCallback(() => chat._session && chat.item === it, 50, 5);
		return chat;
	}

	function chipTexts(host) {
		return [...host.querySelectorAll('.ai-suggest-chip:not(.ai-suggest-skeleton)')]
			.map(c => c.textContent.trim());
	}

	async function waitForChips(host, kind) {
		await waitForCallback(
			() => host.dataset.kind === kind && chipTexts(host).length,
			50, 100
		);
		return chipTexts(host);
	}

	async function send(box, question) {
		box._input.value = question;
		await box._send();
	}

	function rows(box) {
		return [...box._threadBar.querySelectorAll('.ai-thread-row')];
	}

	describe("in the item-pane chat", function () {
		var chat;

		before(async function () {
			item = await createDataObject('item', { title: 'Threads Paper' });
			chat = await chatFor(item);
		});

		after(async function () {
			await item.eraseTx();
		});

		it("shows starter questions, not a blank, in an empty conversation", async function () {
			assert.lengthOf(chat._session.messages, 0);
			assert.ok(chat.querySelector('.ai-chat-messages .ai-thread-empty'),
				"an empty conversation shows the empty state");
			assert.isFalse(chat._section.empty, "the section must stay openable");
			let starters = await waitForChips(chat._suggest, 'starters');
			assert.deepEqual(starters, [
				'What does the paper claim?',
				'How was it measured?',
				'What is the main limitation?'
			]);
		});

		it("fills the composer from a chip, without sending", async function () {
			let before = calls.answers;
			chat._suggest.querySelector('.ai-suggest-chip').click();
			assert.equal(chat._input.value, 'What does the paper claim?');
			assert.equal(doc.activeElement, chat._input);
			assert.equal(calls.answers, before, "picking a chip must not ask");
			chat._input.value = '';
		});

		it("shows follow-up chips after an answer, cached on the answer", async function () {
			await send(chat, 'First question?');
			assert.lengthOf(chat._session.messages, 2);
			let ups = await waitForChips(chat._suggest, 'followups');
			assert.deepEqual(ups, ['Why does the effect hold?', 'Would it replicate?']);
			let last = chat._session.messages[1];
			assert.deepEqual(last.suggestions, ups);

			chat._suggest.querySelector('.ai-suggest-chip').click();
			assert.equal(chat._input.value, 'Why does the effect hold?');
			chat._input.value = '';
		});

		it("saves the conversation, and its follow-ups, across a re-render", async function () {
			let notes = Ahafrog.AI.Sessions.notesForItem(item);
			assert.lengthOf(notes, 1);
			let followupsAsked = calls.followups;

			// Throw the session away, as switching items does
			let elsewhere = await createDataObject('item');
			await ZoteroPane.selectItem(elsewhere.id);
			chat = await chatFor(item);
			await elsewhere.eraseTx();
			assert.equal(chat._session.note.id, notes[0].id);
			assert.equal(chat._session.messages[0].content, 'First question?');
			assert.deepEqual(
				await waitForChips(chat._suggest, 'followups'),
				['Why does the effect hold?', 'Would it replicate?']
			);
			assert.equal(calls.followups, followupsAsked, "cached follow-ups cost no call");
			assert.equal(rows(chat)[0].querySelector('.ai-thread-title').textContent,
				'First question?', "a conversation is named after its first question");
		});

		it("starts a new conversation and lists both", async function () {
			chat.newConversation();
			assert.lengthOf(chat._session.messages, 0);
			assert.equal(chat.activeKey, 'draft');
			assert.lengthOf(rows(chat), 2, "the draft and the saved one");
			assert.lengthOf(Ahafrog.AI.Sessions.notesForItem(item), 1,
				"nothing is saved before the first question");
			let startersAsked = calls.starters;
			await waitForChips(chat._suggest, 'starters');
			assert.equal(calls.starters, startersAsked, "starters for one paper are asked once");

			await send(chat, 'Second question?');
			let notes = Ahafrog.AI.Sessions.notesForItem(item);
			assert.lengthOf(notes, 2);
			assert.equal(chat.activeKey, String(chat._session.note.id));
			assert.lengthOf(rows(chat), 2);
			assert.equal(chat._threadBar.querySelector('.ai-threads-count').textContent, '2');
		});

		it("switches between conversations from the list", async function () {
			let firstNote = Ahafrog.AI.Sessions.notesForItem(item)
				.find(n => Ahafrog.AI.Chat.threadInfo(n).threadTitle === 'First question?');
			chat._threadBar.querySelector('.ai-threads-toggle').click();
			assert.isFalse(chat._threadBar.querySelector('.ai-threads-list').hidden);
			let row = rows(chat).find(r => r.dataset.key == firstNote.id);
			row.click();
			assert.equal(chat._session.note.id, firstNote.id);
			assert.equal(chat._session.messages[0].content, 'First question?');
			assert.isTrue(chat._threadBar.querySelector('.ai-threads-list').hidden);
			assert.equal(
				chat.querySelector('.ai-message.user')?.textContent.trim().includes('First question?'),
				true
			);
		});

		it("renames a conversation by double-clicking it", async function () {
			chat._threadBar.querySelector('.ai-threads-toggle').click();
			let row = rows(chat).find(r => r.dataset.key == chat._session.note.id);
			let title = row.querySelector('.ai-thread-title');
			title.dispatchEvent(new win.MouseEvent('dblclick', { bubbles: true }));
			let input = row.querySelector('.ai-thread-rename-input');
			assert.ok(input, "double-click opens an inline field");
			input.value = '关于测量的讨论';
			let saved = waitForItemEvent('modify');
			input.dispatchEvent(new win.KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
			await saved;
			await waitForCallback(
				() => Ahafrog.AI.Chat.threadInfo(chat._session.note).title === '关于测量的讨论',
				50, 40
			);
			assert.equal(chat._session.title, '关于测量的讨论');
			// Survives rebuilding the session from the note
			let reopened = Ahafrog.AI.Chat.fromNote(chat._session.note);
			assert.equal(reopened.threadTitle, '关于测量的讨论');
			assert.equal(reopened.messages[0].content, 'First question?',
				"renaming leaves the turns alone");
			await waitForCallback(() => rows(chat).some(
				r => r.querySelector('.ai-thread-title').textContent === '关于测量的讨论'
			), 50, 5);
		});

		it("deletes a conversation after confirming", async function () {
			let target = chat._session.note;
			let row = rows(chat).find(r => r.dataset.key == target.id);
			row.querySelector('.ai-thread-delete').click();
			let dialog;
			await waitForCallback(() => {
				dialog = doc.querySelector('dialog.af-dialog');
				return dialog;
			}, 50, 5);
			await doc.l10n.translateFragment(dialog);
			assert.include(dialog.textContent, '关于测量的讨论');
			let accept = dialog.querySelector('.af-dialog-accept');
			accept.click();
			await waitForCallback(() => target.deleted, 50, 5);
			await waitForCallback(() => chat._session.note && chat._session.note.id !== target.id, 50, 5);
			assert.lengthOf(Ahafrog.AI.Sessions.notesForItem(item), 1);
			assert.lengthOf(rows(chat), 1);
		});

		it("keeps a conversation when the delete is cancelled", async function () {
			let target = chat._session.note;
			let pending = chat.deleteConversation(String(target.id));
			let cancel;
			await waitForCallback(() => {
				cancel = doc.querySelector('dialog.af-dialog .af-dialog-cancel');
				return cancel;
			}, 50, 5);
			cancel.click();
			assert.isFalse(await pending);
			assert.isFalse(target.deleted);
		});

		it("meets a failed answer with the sad frog and a retry", async function () {
			failNext = true;
			let before = chat._session.messages.length;
			await send(chat, 'Will this fail?');
			let status = chat.querySelector('.ai-chat-status');
			assert.isFalse(status.hidden);
			assert.ok(status.querySelector('.ai-failure-frog .af-frog'), "the sad frog");
			assert.include(status.textContent, 'The endpoint is down');
			assert.lengthOf(chat._session.messages, before, "a failed turn leaves no trace");

			status.querySelector('.ai-failure-retry').click();
			await waitForCallback(() => chat._session.messages.length === before + 2
				&& !chat._session.running, 50, 5);
			assert.equal(chat._session.messages[before].content, 'Will this fail?');
			assert.isTrue(status.hidden, "the failure goes once the retry works");
		});

		it("falls back to generic starters when no model is configured", async function () {
			// Before the item exists: creating it selects it, which renders
			Ahafrog.AI.Provider.isConfigured.resolves(false);
			let other = await createDataObject('item', { title: 'Unconfigured Paper' });
			try {
				let box = await chatFor(other);
				await waitForCallback(
					() => box._suggest.dataset.kind === 'starters'
						&& box._suggest.querySelectorAll('.ai-suggest-chip').length === 4,
					50, 40
				);
				let chip = box._suggest.querySelector('.ai-suggest-chip');
				assert.equal(chip.getAttribute('data-l10n-id'), 'ai-suggest-generic-contribution');
			}
			finally {
				Ahafrog.AI.Provider.isConfigured.resolves(true);
				await other.eraseTx();
			}
		});
	});

	describe("in the project notebook", function () {
		var collection, paper, el;

		before(async function () {
			collection = await createDataObject('collection', { name: 'Threads Project' });
			paper = await createDataObject('item', {
				title: 'Notebook Paper', collections: [collection.id]
			});
			await Ahafrog.AI.Notebook.open(collection.id, { win });
			await waitForCallback(() => {
				el = [...doc.querySelectorAll('ai-notebook')]
					.find(c => c.collectionID == collection.id && c._session);
				return el;
			}, 50, 5);
		});

		after(async function () {
			await paper.eraseTx();
			await collection.eraseTx();
		});

		it("shows starters, then follow-ups, and keeps several conversations", async function () {
			assert.ok(el.querySelector('.ai-notebook-messages .ai-thread-empty'));
			await waitForChips(el._suggest, 'starters');

			el._suggest.querySelector('.ai-suggest-chip').click();
			assert.equal(el._input.value, 'What does the paper claim?');
			await el._send();
			await waitForChips(el._suggest, 'followups');

			el.newConversation();
			await waitForCallback(() => rows(el).length === 2, 50, 5);
			el._input.value = 'Another notebook question?';
			await el._send();

			let notes = await Ahafrog.AI.Sessions.notesForCollection(collection.id);
			assert.lengthOf(notes, 2);
			await waitForCallback(() => rows(el).length === 2
				&& !rows(el).some(r => r.dataset.key === 'draft'), 50, 5);

			// Reopening the notebook lands on the newest conversation
			let newest = await Ahafrog.AI.Notebook.findConversationNote(collection.id);
			assert.equal(newest.id, el._session.note.id);

			let older = notes.find(n => n.id !== el._session.note.id);
			await el.openConversation(String(older.id));
			assert.equal(el._session.messages[0].content, 'What does the paper claim?');

			assert.isTrue(await el.deleteConversation(String(older.id), { confirm: false }));
			assert.lengthOf(await Ahafrog.AI.Sessions.notesForCollection(collection.id), 1);
			assert.equal(el._session.messages[0].content, 'Another notebook question?');
		});

		it("lets a source be switched off and on, and remembers it", async function () {
			let second = await createDataObject('item', {
				title: 'Second Notebook Paper', collections: [collection.id]
			});
			try {
				await el._refreshScope();
				let boxes = [...el.querySelectorAll('.ai-notebook-source-include')];
				assert.lengthOf(boxes, 2);
				assert.equal(el._sourceCount.textContent, '2/2');

				let box = boxes.find(b => b.closest('.ai-notebook-source').title === 'Second Notebook Paper');
				box.checked = false;
				box.dispatchEvent(new win.Event('change'));
				await waitForCallback(() => el._session.itemIDs.length === 1, 50, 5);
				assert.deepEqual(el._session.itemIDs, [paper.id]);
				assert.deepEqual(Ahafrog.AI.Notebook.getExcluded(collection.id), [second.id]);
				assert.equal(el._sourceCount.textContent, '1/2');
				assert.ok(el.querySelector('.ai-notebook-source.excluded'));

				// A new conversation starts from the same choice
				el.newConversation();
				assert.deepEqual(el._session.itemIDs, [paper.id]);

				el._sourceAll.click();
				assert.lengthOf(el._session.itemIDs, 2, "'use all' brings it back");
				assert.deepEqual(Ahafrog.AI.Notebook.getExcluded(collection.id), []);
			}
			finally {
				Ahafrog.AI.Notebook.setExcluded(collection.id, []);
				await second.eraseTx();
				await el._refreshScope();
			}
		});

		it("shows the mode as a switch with its trade-off", function () {
			let hint = el.querySelector('.ai-notebook-mode-hint');
			assert.equal(hint.getAttribute('data-l10n-id'), 'ai-thread-notebook-mode-read-hint');
			let segs = el.querySelectorAll('.ai-notebook-seg');
			segs[1].click();
			assert.isTrue(el._askMode.checked);
			assert.equal(hint.getAttribute('data-l10n-id'), 'ai-thread-notebook-mode-search-hint');
			assert.isTrue(segs[1].classList.contains('on'));
			segs[0].click();
			assert.isFalse(el._askMode.checked);
		});

		it("keeps Coding and Studio in a header menu, not the source column", function () {
			let side = el.querySelector('.ai-notebook-sources');
			assert.isNull(side.querySelector('.ai-notebook-open-coding'));
			let menu = el.querySelector('.ai-notebook-header .ai-notebook-menu');
			assert.ok(menu.querySelector('.ai-notebook-open-coding'));
			assert.ok(menu.querySelector('.ai-notebook-open-studio'));
			assert.isTrue(menu.hidden);
			el.querySelector('.ai-notebook-menu-button').click();
			assert.isFalse(menu.hidden);
			el.querySelector('.ai-notebook-menu-button').click();
			assert.isTrue(menu.hidden);
		});

		it("clips nothing at 900px wide", async function () {
			win.resizeTo(900, 760);
			// A fixed tick, not a resize event: an unfocused test window may
			// never fire one
			await Zotero.Promise.delay(600);
			let main = el.querySelector('.ai-notebook-main').getBoundingClientRect();
			let edges = [
				'.ai-notebook-send',
				'.ai-notebook-synthesis-run',
				'.ai-notebook-segmented',
				'.ai-notebook-menu-button'
			];
			for (let sel of edges) {
				let node = el.querySelector(sel);
				if (!node || node.hidden || !node.getClientRects().length) {
					continue;
				}
				let r = node.getBoundingClientRect();
				assert.isAtMost(Math.round(r.right), Math.round(main.right) + 1,
					`${sel} sticks out of the notebook at ${win.innerWidth}px`);
			}
			let card = el.querySelector('.ai-notebook-composer-card');
			assert.isAtMost(card.scrollWidth, card.clientWidth + 1, "composer scrolls sideways");
		});
	});

	// Design review only: AF_SNAPSHOT_DIR=<dir> to write PNGs
	describe("snapshots", function () {
		var outDir, paper;

		before(async function () {
			outDir = Services.env.get('AF_SNAPSHOT_DIR');
			if (!outDir) {
				this.skip();
			}
			await IOUtils.makeDirectory(outDir, { createAncestors: true, ignoreExisting: true });
			win.resizeTo(1280, 820);
			Zotero_Tabs_select(0);
			paper = await createDataObject('item', {
				title: 'Sleep spindles predict insight in a remote-associates task'
			});
			paper.setField('abstractNote', 'We recorded overnight EEG in 48 participants...');
			await paper.saveTx();
		});

		function Zotero_Tabs_select(index) {
			let tabs = win.Zotero_Tabs;
			tabs.select(tabs._tabs[index].id);
		}

		async function shoot(name) {
			await Zotero.Promise.delay(900);
			let canvas = doc.createElementNS('http://www.w3.org/1999/xhtml', 'canvas');
			let w = win.innerWidth;
			let h = win.innerHeight;
			canvas.width = w;
			canvas.height = h;
			let ctx = canvas.getContext('2d');
			ctx.drawWindow(win, 0, 0, w, h, 'rgb(255,255,255)', 0x04 | 0x02);
			let url = canvas.toDataURL('image/png');
			let bytes = Uint8Array.from(atob(url.split(',')[1]), c => c.charCodeAt(0));
			await IOUtils.write(PathUtils.join(outDir, name + '.png'), bytes);
		}

		for (let [scheme, value] of [['light', 1], ['dark', 0]]) {
			it(`captures the notebook (${scheme})`, async function () {
				Zotero.Prefs.set('browser.theme.toolbar-theme', value, true);
				let project = await createDataObject('collection', { name: '睡眠与创造力' });
				for (let t of ['Sleep and creativity: a meta-analysis',
					'REM sleep enhances associative networks',
					'Incubation effects in problem solving']) {
					await createDataObject('item', { title: t, collections: [project.id] });
				}
				await Ahafrog.AI.Notebook.open(project.id, { win });
				let nb;
				await waitForCallback(() => {
					nb = [...doc.querySelectorAll('ai-notebook')]
						.find(c => c.collectionID == project.id && c._session);
					return nb;
				}, 50, 5);
				for (let width of [1440, 900]) {
					win.resizeTo(width, 820);
					await waitForChips(nb._suggest, 'starters');
					await shoot(`notebook-${scheme}-${width}-1-empty`);
				}
				nb._input.value = 'What do these papers agree on?';
				await nb._send();
				await waitForChips(nb._suggest, 'followups');
				nb.newConversation();
				nb._input.value = 'Which paper measured REM?';
				await nb._send();
				await waitForChips(nb._suggest, 'followups');
				for (let width of [1440, 900]) {
					win.resizeTo(width, 820);
					await shoot(`notebook-${scheme}-${width}-2-answered`);
				}
				win.resizeTo(1280, 820);
				Zotero_Tabs_select(0);
			});

			it(`captures the rail (${scheme})`, async function () {
				Zotero.Prefs.set('browser.theme.toolbar-theme', value, true);
				Zotero_Tabs_select(0);
				let chat = await chatFor(paper);
				if (chat._session.messages.length) {
					chat.newConversation();
				}
				await waitForChips(chat._suggest, 'starters');
				await shoot(`threads-${scheme}-1-empty`);

				await send(chat, 'What does the paper claim?');
				await waitForChips(chat._suggest, 'followups');
				chat._threadBar.querySelector('.ai-threads-toggle').click();
				await shoot(`threads-${scheme}-2-answered`);
				chat._threadBar.querySelector('.ai-threads-toggle').click();
			});
		}
	});
});
