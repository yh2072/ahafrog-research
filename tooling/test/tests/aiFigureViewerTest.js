"use strict";

describe("ai-figure-viewer", function () {
	var win, doc, viewer, ensure;

	const WALKTHROUGH = {
		summary: 'A bar chart of accuracy over time.',
		steps: [
			{
				title: 'Axes', detail: 'Time on x, accuracy on y.',
				x: 10, y: 20, bbox: [0, 0, 50, 50],
				anchor: { en: 'We plot accuracy against training time.' }
			},
			{
				title: 'The jump', detail: 'Accuracy rises sharply at step 3.',
				x: 60, y: 40, bbox: null, anchor: null
			}
		]
	};

	before(async function () {
		win = await loadZoteroPane();
		doc = win.document;
	});

	after(function () {
		win.close();
	});

	beforeEach(function () {
		viewer = doc.createXULElement('ai-figure-viewer');
		doc.documentElement.append(viewer);
	});

	afterEach(function () {
		if (ensure) {
			ensure.restore();
			ensure = null;
		}
		// Guarded: a test that never stubbed these has nothing to restore
		for (let fn of [
			Ahafrog.AI.MainFigures.readManifest,
			Ahafrog.AI.MainFigures.loadFigure
		]) {
			if (fn && fn.restore) {
				fn.restore();
			}
		}
		viewer.remove();
	});

	function stubFigure(walkthrough = WALKTHROUGH, dataURL = 'data:image/png;base64,iVBORw0KGgo=') {
		ensure = sinon.stub(Ahafrog.AI.FigureExplain, 'ensure').resolves(walkthrough);
		sinon.stub(Ahafrog.AI.MainFigures, 'readManifest').resolves({
			figures: [{ id: 'fig1', number: 1, page: 1, file: 'mains/fig1.png' }]
		});
		sinon.stub(Ahafrog.AI.MainFigures, 'loadFigure').resolves({
			id: 'fig1', number: 1, page: 1, box: [0, 0, 10, 10], conf: 0.9,
			dataURL
		});
	}

	it("is a registered element", function () {
		assert.isFunction(viewer.open);
	});

	it("draws one pin per step", async function () {
		stubFigure();
		await viewer.open({ key: 'ABCD1234' }, 'fig1');
		assert.lengthOf(viewer.querySelectorAll('.ai-figure-pin'), 2);
	});

	it("positions a pin at the step's percentage of the crop", async function () {
		stubFigure();
		await viewer.open({ key: 'ABCD1234' }, 'fig1');
		let pin = viewer.querySelectorAll('.ai-figure-pin')[0];
		assert.equal(pin.style.left, '10%');
		assert.equal(pin.style.top, '20%');
	});

	it("selects a step when its pin is clicked", async function () {
		stubFigure();
		await viewer.open({ key: 'ABCD1234' }, 'fig1');
		viewer.querySelectorAll('.ai-figure-pin')[1].click();
		assert.equal(viewer.activeStep, 1);
	});

	it("shows the anchor sentence for a step that has one", async function () {
		stubFigure();
		await viewer.open({ key: 'ABCD1234' }, 'fig1');
		let rows = viewer.querySelectorAll('.ai-figure-step');
		assert.include(rows[0].textContent, 'We plot accuracy against training time.');
	});

	// A step whose quote could not be verified must show nothing at all rather
	// than an empty quote box, which would read as a missing sentence.
	it("shows no anchor row for a step whose anchor was dropped", async function () {
		stubFigure();
		await viewer.open({ key: 'ABCD1234' }, 'fig1');
		let rows = viewer.querySelectorAll('.ai-figure-step');
		assert.isNull(rows[1].querySelector('.ai-figure-anchor'));
	});

	it("shows the summary", async function () {
		stubFigure();
		await viewer.open({ key: 'ABCD1234' }, 'fig1');
		assert.include(
			viewer.querySelector('.ai-figure-summary').textContent,
			'A bar chart'
		);
	});

	it("says so instead of looking idle when generation fails", async function () {
		ensure = sinon.stub(Ahafrog.AI.FigureExplain, 'ensure')
			.rejects(new Error('vision down'));
		sinon.stub(Ahafrog.AI.MainFigures, 'readManifest').resolves({
			figures: [{ id: 'fig1', number: 1, page: 1, file: 'mains/fig1.png' }]
		});
		sinon.stub(Ahafrog.AI.MainFigures, 'loadFigure').resolves({
			id: 'fig1', number: 1, dataURL: 'data:image/png;base64,iVBORw0KGgo='
		});

		await viewer.open({ key: 'ABCD1234' }, 'fig1');
		assert.isNotNull(viewer.querySelector('.ai-figure-error'));
	});

	describe("popover", function () {
		function popover() {
			return viewer.querySelector('.ai-figure-popover');
		}

		function pressKey(key) {
			doc.dispatchEvent(new win.KeyboardEvent('keydown', { key, bubbles: true }));
		}

		it("is closed until a pin is clicked", async function () {
			stubFigure();
			await viewer.open({ key: 'ABCD1234' }, 'fig1');
			assert.isTrue(popover().hidden);
		});

		it("opens beside a clicked pin with that step's explanation", async function () {
			stubFigure();
			await viewer.open({ key: 'ABCD1234' }, 'fig1');
			viewer.querySelectorAll('.ai-figure-pin')[0].click();
			assert.isFalse(popover().hidden);
			assert.equal(popover().querySelector('.ai-figure-popover-number').textContent, '1');
			assert.equal(popover().querySelector('.ai-figure-popover-title').textContent, 'Axes');
			assert.include(popover().textContent, 'Time on x, accuracy on y.');
			assert.include(popover().textContent, 'We plot accuracy against training time.');
		});

		it("hides the quote for a step whose anchor was dropped", async function () {
			stubFigure();
			await viewer.open({ key: 'ABCD1234' }, 'fig1');
			viewer.querySelectorAll('.ai-figure-pin')[1].click();
			assert.isTrue(popover().querySelector('.ai-figure-popover-anchor').hidden);
		});

		it("shows one step at a time", async function () {
			stubFigure();
			await viewer.open({ key: 'ABCD1234' }, 'fig1');
			let pins = viewer.querySelectorAll('.ai-figure-pin');
			pins[0].click();
			pins[1].click();
			assert.lengthOf(viewer.querySelectorAll('.ai-figure-popover:not([hidden])'), 1);
			assert.equal(popover().querySelector('.ai-figure-popover-title').textContent, 'The jump');
			assert.lengthOf(viewer.querySelectorAll('.ai-figure-pin.selected'), 1);
			assert.isTrue(pins[1].classList.contains('selected'));
		});

		it("closes when its pin is clicked again", async function () {
			stubFigure();
			await viewer.open({ key: 'ABCD1234' }, 'fig1');
			let pin = viewer.querySelectorAll('.ai-figure-pin')[0];
			pin.click();
			pin.click();
			assert.isTrue(popover().hidden);
			assert.equal(viewer.activeStep, -1);
		});

		it("closes on a click outside it, but not on a click inside it", async function () {
			stubFigure();
			await viewer.open({ key: 'ABCD1234' }, 'fig1');
			viewer.querySelectorAll('.ai-figure-pin')[0].click();
			popover().querySelector('.ai-figure-popover-detail').click();
			assert.isFalse(popover().hidden);
			viewer.querySelector('.ai-figure-stage').click();
			assert.isTrue(popover().hidden);
		});

		it("closes on Escape, and only a second Escape closes the viewer", async function () {
			stubFigure();
			await viewer.open({ key: 'ABCD1234' }, 'fig1');
			viewer.querySelectorAll('.ai-figure-pin')[0].click();
			pressKey('Escape');
			assert.isTrue(popover().hidden);
			assert.isFalse(viewer.hidden);
			pressKey('Escape');
			assert.isTrue(viewer.hidden);
		});

		it("steps forward and back, wrapping round", async function () {
			stubFigure();
			await viewer.open({ key: 'ABCD1234' }, 'fig1');
			viewer.querySelectorAll('.ai-figure-pin')[0].click();
			popover().querySelector('.ai-figure-popover-next').click();
			assert.equal(viewer.activeStep, 1);
			pressKey('ArrowRight');
			assert.equal(viewer.activeStep, 0);
			pressKey('ArrowLeft');
			assert.equal(viewer.activeStep, 1);
		});

		// A pin in the far corner must not push its popover off the stage,
		// where overflow: hidden would cut it off
		it("stays inside the stage for a pin at the edge", async function () {
			stubFigure({
				summary: 'Corners.',
				steps: [
					{ title: 'Bottom right', detail: 'A long explanation. '.repeat(12), x: 99, y: 99, bbox: null, anchor: null },
					{ title: 'Top left', detail: 'Another.', x: 1, y: 1, bbox: null, anchor: null }
				]
			});
			await viewer.open({ key: 'ABCD1234' }, 'fig1');
			let stage = viewer.querySelector('.ai-figure-stage').getBoundingClientRect();
			for (let pin of viewer.querySelectorAll('.ai-figure-pin')) {
				pin.click();
				let left = parseFloat(popover().style.left);
				let top = parseFloat(popover().style.top);
				assert.isAtLeast(left, 0);
				assert.isAtLeast(top, 0);
				assert.isAtMost(left + popover().offsetWidth, stage.width);
				assert.isAtMost(top + popover().offsetHeight, stage.height);
			}
		});
	});

	describe("click to zoom", function () {
		// Click the crop at a fraction of its width and height
		function clickFigure(fx, fy) {
			let stage = viewer.querySelector('.ai-figure-stage');
			let r = stage.getBoundingClientRect();
			let { s, x, y } = viewer._view;
			let { w, h } = viewer._size();
			viewer.querySelector('.ai-figure-canvas').dispatchEvent(new win.MouseEvent('click', {
				bubbles: true,
				clientX: r.left + x + fx * w * s,
				clientY: r.top + y + fy * h * s
			}));
		}

		// A figure of a real size: a 1px one is already past the zoom cap
		// when fitted, and has nowhere to zoom to
		async function openFitted() {
			let canvas = doc.createElementNS('http://www.w3.org/1999/xhtml', 'canvas');
			canvas.width = 400;
			canvas.height = 300;
			stubFigure(WALKTHROUGH, canvas.toDataURL('image/png'));
			await viewer.open({ key: 'ABCD1234' }, 'fig1');
			await viewer.querySelector('.ai-figure-image').decode();
			viewer.fit(false);
		}

		it("zooms in on one click, centred on the point clicked", async function () {
			await openFitted();
			let fitted = viewer._view.s;
			clickFigure(0.25, 0.75);
			assert.isTrue(viewer.isZoomed());
			assert.isAbove(viewer._view.s, fitted);
			// The clicked point is now in the middle of the stage
			let r = viewer.querySelector('.ai-figure-stage').getBoundingClientRect();
			let { s, x } = viewer._view;
			assert.approximately(x + 0.25 * viewer._size().w * s, r.width / 2, 1);
		});

		it("zooms back out to the whole figure on the next click", async function () {
			await openFitted();
			let fitted = viewer._view.s;
			clickFigure(0.5, 0.5);
			clickFigure(0.5, 0.5);
			assert.isFalse(viewer.isZoomed());
			assert.approximately(viewer._view.s, fitted, 0.001);
		});

		it("keeps the zoom bar's level in step", async function () {
			await openFitted();
			clickFigure(0.5, 0.5);
			let level = viewer.querySelector('.ai-figure-zoom-level').textContent;
			assert.equal(level, Math.round(viewer._view.s * 100) + '%');
		});

		it("zooms out on a click after zooming in with the zoom bar", async function () {
			await openFitted();
			viewer.querySelector('.ai-figure-zoom-in').click();
			assert.isTrue(viewer.isZoomed());
			clickFigure(0.5, 0.5);
			assert.isFalse(viewer.isZoomed());
		});

		it("does not zoom when a pin is clicked", async function () {
			await openFitted();
			let before = { ...viewer._view };
			viewer.querySelectorAll('.ai-figure-pin')[1].click();
			assert.isFalse(viewer.querySelector('.ai-figure-popover').hidden);
			assert.equal(viewer._view.s, before.s);
		});

		it("only closes the popover when one is open", async function () {
			await openFitted();
			viewer.querySelectorAll('.ai-figure-pin')[1].click();
			let s = viewer._view.s;
			clickFigure(0.5, 0.5);
			assert.isTrue(viewer.querySelector('.ai-figure-popover').hidden);
			assert.equal(viewer._view.s, s);
		});

		it("does not zoom at the end of a drag", async function () {
			await openFitted();
			viewer._panned = true;
			clickFigure(0.5, 0.5);
			assert.isFalse(viewer.isZoomed());
		});

		it("does nothing for a click beside the figure", async function () {
			await openFitted();
			clickFigure(-0.5, 0.5);
			assert.isFalse(viewer.isZoomed());
		});
	});

	describe("pins switch", function () {
		it("hides the pins and the open popover, and a step brings them back", async function () {
			stubFigure();
			await viewer.open({ key: 'ABCD1234' }, 'fig1');
			let canvas = viewer.querySelector('.ai-figure-canvas');
			viewer.querySelectorAll('.ai-figure-pin')[0].click();
			viewer.querySelector('.ai-figure-pins-toggle').click();
			assert.isTrue(canvas.classList.contains('pins-hidden'));
			assert.isTrue(viewer.querySelector('.ai-figure-popover').hidden);
			viewer.querySelector('.ai-figure-steps-toggle').click();
			viewer.querySelectorAll('.ai-figure-step')[0].click();
			assert.isFalse(canvas.classList.contains('pins-hidden'));
		});

		it("dims the other pins while one step is open", async function () {
			stubFigure();
			await viewer.open({ key: 'ABCD1234' }, 'fig1');
			let pins = viewer.querySelectorAll('.ai-figure-pin');
			pins[0].click();
			assert.isFalse(pins[0].classList.contains('dimmed'));
			assert.isTrue(pins[1].classList.contains('dimmed'));
		});
	});

	describe("step list", function () {
		it("is off by default, and the toggle shows it", async function () {
			stubFigure();
			await viewer.open({ key: 'ABCD1234' }, 'fig1');
			let side = viewer.querySelector('.ai-figure-side');
			let toggle = viewer.querySelector('.ai-figure-steps-toggle');
			assert.isTrue(side.hidden);
			assert.isFalse(toggle.hidden);
			toggle.click();
			assert.isFalse(side.hidden);
			assert.equal(toggle.getAttribute('aria-pressed'), 'true');
			toggle.click();
			assert.isTrue(side.hidden);
		});

		it("opens the popover for a row that is clicked", async function () {
			stubFigure();
			await viewer.open({ key: 'ABCD1234' }, 'fig1');
			viewer.querySelector('.ai-figure-steps-toggle').click();
			viewer.querySelectorAll('.ai-figure-step')[1].click();
			assert.equal(viewer.activeStep, 1);
			assert.isFalse(viewer.querySelector('.ai-figure-popover').hidden);
		});
	});

	it("closes", async function () {
		stubFigure();
		await viewer.open({ key: 'ABCD1234' }, 'fig1');
		assert.isFalse(viewer.hidden);
		viewer.close();
		assert.isTrue(viewer.hidden);
	});
});

describe("Figure viewer while reading", function () {
	it("shows the walking frog beside the status line, and a sad one on failure", async function () {
		let win = await loadZoteroPane();
		let viewer = win.document.createXULElement('ai-figure-viewer');
		win.document.documentElement.append(viewer);
		viewer._setStatus('ai-figure-generating');
		let frog = viewer.querySelector('.ai-figure-status-frog .af-frog');
		assert.ok(frog);
		assert.equal(frog.dataset.mood, 'walk_right');
		assert.equal(viewer._statusText.getAttribute('data-l10n-id'), 'ai-figure-generating');
		viewer._setStatus('ai-figure-failed', 'ai-figure-error', 'sad');
		assert.equal(viewer.querySelector('.ai-figure-status-frog .af-frog').dataset.mood, 'sad');
		viewer._setStatus(null);
		assert.isTrue(viewer._status.hidden);
		assert.notOk(viewer.querySelector('.af-frog'));
		viewer.remove();
		win.close();
	});
});
