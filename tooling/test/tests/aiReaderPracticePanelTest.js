"use strict";

// The practice panel's layout and its drag handle, measured in the real
// window. The model is stubbed: no network.
describe("Ahafrog.AI.ReaderPractice panel", function () {
	var win, item, attachment, stubs = [], panel;

	const MCQ = {
		type: 'mcq',
		question: '根据论文，大型语言模型的训练范式主要分为哪两类？',
		options: [
			'传统微调范式和提示范式',
			'编码器范式和解码器范式',
			'监督学习范式和无监督学习范式',
			'预训练范式和强化学习范式，这一条故意写得很长，好让它在窄面板里折成两行，看选项框是否跟着长高'
		],
		answer: 0,
		explanation: ''
	};

	async function openPanel(exercises = [MCQ]) {
		stubs.push(
			sinon.stub(Ahafrog.AI.ReaderPractice, 'sourceText').resolves('some text'),
			sinon.stub(Ahafrog.AI.ReaderPractice, 'generate').resolves({ title: 't', exercises })
		);
		panel = await Ahafrog.AI.ReaderPractice.open({
			reader: { _window: win, itemID: attachment.id },
			scope: 'passage',
			annotation: { text: 'some text', pageLabel: '1' }
		});
		// Let layout settle
		await Zotero.Promise.delay(50);
		return panel;
	}

	const rect = el => el.getBoundingClientRect();

	before(async function () {
		win = await loadZoteroPane();
	});

	after(function () {
		win.close();
	});

	beforeEach(async function () {
		item = await createDataObject('item');
		attachment = await importFileAttachment('test.pdf', { parentID: item.id });
	});

	afterEach(async function () {
		// The panel remembers where it was dragged to; that must not carry into
		// the next test, or into whatever else runs in this process
		panel?._resetPosition();
		panel?.close();
		panel = null;
		stubs.forEach(s => s.restore());
		stubs = [];
		await item.eraseTx();
	});

	describe("multiple-choice options", function () {
		it("keeps each option's number and text inside its own box", async function () {
			await openPanel();
			let buttons = [...panel.root.querySelectorAll('.af-practice-choice')];
			assert.lengthOf(buttons, 4);
			for (let button of buttons) {
				let box = rect(button);
				assert.isAbove(box.height, 0);
				for (let part of button.querySelectorAll('.af-practice-key, span:last-child')) {
					let r = rect(part);
					assert.isAtLeast(r.top, box.top - 0.5, `${part.className || 'label'} starts inside its option`);
					assert.isAtMost(r.bottom, box.bottom + 0.5, `${part.className || 'label'} ends inside its option`);
				}
			}
		});

		it("does not let one option overlap the next", async function () {
			await openPanel();
			let buttons = [...panel.root.querySelectorAll('.af-practice-choice')];
			for (let i = 1; i < buttons.length; i++) {
				assert.isAtMost(rect(buttons[i - 1]).bottom, rect(buttons[i]).top + 0.5,
					`option ${i} sits below option ${i - 1}`);
			}
		});

		it("grows an option to fit its text when it wraps", async function () {
			await openPanel();
			let buttons = [...panel.root.querySelectorAll('.af-practice-choice')];
			assert.isAbove(rect(buttons[3]).height, rect(buttons[0]).height,
				'the long option is taller than a one-line one');
		});

		it("keeps the prompt clear of the first option", async function () {
			await openPanel();
			let prompt = panel.root.querySelector('.af-practice-prompt');
			let first = panel.root.querySelector('.af-practice-choice');
			assert.isAtMost(rect(prompt).bottom, rect(first).top + 0.5);
		});
	});

	describe("dragging", function () {
		function press(target, x, y) {
			target.dispatchEvent(new win.PointerEvent('pointerdown', {
				bubbles: true, cancelable: true, button: 0, pointerId: 7, clientX: x, clientY: y
			}));
		}
		function move(x, y) {
			win.document.dispatchEvent(new win.PointerEvent('pointermove', {
				bubbles: true, pointerId: 7, clientX: x, clientY: y
			}));
		}
		function release(x, y) {
			win.document.dispatchEvent(new win.PointerEvent('pointerup', {
				bubbles: true, pointerId: 7, clientX: x, clientY: y
			}));
		}

		it("moves with the pointer when the header is dragged", async function () {
			await openPanel();
			let head = panel.root.querySelector('.af-practice-head');
			let before = rect(panel.root);
			let grab = rect(head);
			let x = grab.left + 20, y = grab.top + 8;

			press(head, x, y);
			move(x - 120, y + 60);
			release(x - 120, y + 60);

			let after = rect(panel.root);
			assert.closeTo(after.left, before.left - 120, 1.5);
			assert.closeTo(after.top, before.top + 60, 1.5);
		});

		it("does not start a drag from the close button", async function () {
			await openPanel();
			let close = panel.root.querySelector('.af-practice-close');
			let before = rect(panel.root);
			let r = rect(close);
			press(close, r.left + 2, r.top + 2);
			move(r.left - 200, r.top + 100);
			release(r.left - 200, r.top + 100);
			assert.closeTo(rect(panel.root).left, before.left, 1);
		});

		it("cannot be dragged out of the window", async function () {
			await openPanel();
			let head = panel.root.querySelector('.af-practice-head');
			let grab = rect(head);
			press(head, grab.left + 20, grab.top + 8);
			move(-5000, -5000);
			release(-5000, -5000);
			let r = rect(panel.root);
			assert.isAtLeast(r.top, 0, 'the header stays reachable');
			assert.isAbove(r.right, 60, 'some of it stays on screen at the left');

			press(head, rect(head).left + 20, rect(head).top + 8);
			move(99999, 99999);
			release(99999, 99999);
			r = rect(panel.root);
			assert.isBelow(r.left, win.innerWidth - 40, 'some of it stays on screen at the right');
			assert.isBelow(r.top, win.innerHeight - 20, 'the header stays above the bottom edge');
		});

		it("goes back to its corner on a double-click of the header", async function () {
			await openPanel();
			panel._resetPosition();
			let head = panel.root.querySelector('.af-practice-head');
			let home = rect(panel.root);
			let grab = rect(head);
			press(head, grab.left + 20, grab.top + 8);
			move(grab.left - 150, grab.top + 90);
			release(grab.left - 150, grab.top + 90);
			assert.isAbove(Math.abs(rect(panel.root).left - home.left), 20, 'it moved');

			head.dispatchEvent(new win.MouseEvent('dblclick', { bubbles: true, cancelable: true }));
			assert.closeTo(rect(panel.root).left, home.left, 1.5);
			assert.closeTo(rect(panel.root).top, home.top, 1.5);
		});

		it("opens the next round where the last one was left", async function () {
			await openPanel();
			let head = panel.root.querySelector('.af-practice-head');
			let grab = rect(head);
			press(head, grab.left + 20, grab.top + 8);
			move(grab.left - 100, grab.top + 80);
			release(grab.left - 100, grab.top + 80);
			let moved = rect(panel.root);

			panel.close();
			stubs.forEach(s => s.restore());
			stubs = [];
			await openPanel();
			let again = rect(panel.root);
			assert.closeTo(again.left, moved.left, 1.5);
			assert.closeTo(again.top, moved.top, 1.5);
		});
	});
});
