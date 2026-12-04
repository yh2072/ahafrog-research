import { NodeSelection, Plugin, TextSelection } from 'prosemirror-state';
import { dropPoint } from 'prosemirror-transform';
import { throttle } from '../utils';
import { Slice, Fragment } from 'prosemirror-model';

class Drag {
	constructor(view, options) {
		this.view = view;
		this.node = null;
		this.dragHandleNode = null;
		this.hoverRectNode = null;
		this.relativeContainer = null;
		this.mouseIsDown = false;

		this.handlers = ['mousemove'].map((name) => {
			let handler = (e) => {
				return this[name](e);
			};
			view.dom.addEventListener(name, handler);
			return { name: name, handler: handler };
		});

		window.addEventListener('mouseup', () => {
			this.mouseIsDown = false;
		})

		this.updateDragHandle = throttle(() => {
			let parentRect = this.view.dom.getBoundingClientRect();

			if (!this.node) {
				if (this.dragHandleNode) {
					this.dragHandleNode.style.display = 'none';
				}
				this.hideHoverRect();
				return;
			}
			let rect = this.node.getBoundingClientRect();

			let top = rect.top - parentRect.top;

			if (!this.dragHandleNode) {
				let relativeContainer = document.querySelector('.relative-container');
				if (!relativeContainer) return;
				this.relativeContainer = relativeContainer;

				this.dragHandleNode = document.createElement('div');
				this.dragHandleNode.className = 'drag-handle';
				this.dragHandleNode.draggable = true;

				// 圆点用真实元素画，不用背景图 SVG --
				// 背景图里的颜色是写死的，跟不了 Zotero 的深浅主题。
				let grabber = document.createElement('div');
				grabber.className = 'drag-handle-grabber';
				for (let i = 0; i < 6; i++) {
					grabber.append(document.createElement('span'));
				}
				this.dragHandleNode.append(grabber);

				// 悬停时把目标块整块点亮。列表里"手柄指的是哪一项"本来很含糊，
				// 有了这块底色就不用猜了。
				this.hoverRectNode = document.createElement('div');
				this.hoverRectNode.className = 'drag-hover-rect';
				relativeContainer.append(this.hoverRectNode);

				this.dragHandleNode.addEventListener('mouseenter', () => {
					this.updateHoverRect();
				});

				this.dragHandleNode.addEventListener('mouseleave', () => {
					this.hideHoverRect();
				});

				this.dragHandleNode.addEventListener('mousedown', (event) => {
					this.mouseIsDown = true;
				});

				this.dragHandleNode.addEventListener('dragstart', (event) => {
					// 拖起来之后跟随的是落点指示线，底色留着只会干扰
					this.hideHoverRect();
					let pos = this.view.posAtDOM(this.node, 0) - 1;
					let node = this.view.state.tr.doc.nodeAt(pos);
					let $from = this.view.state.tr.doc.resolve(pos);

					this.view.dispatch(this.view.state.tr.setSelection(new NodeSelection($from)));

					let slice = new Slice(new Fragment([node]), 0, 0);
					let ref = this.view.serializeForClipboard(slice);
					var dom = ref.dom;
					var text = ref.text;
					event.dataTransfer.setDragImage(new Image(), 0, 0);
					event.dataTransfer.clearData();
					event.dataTransfer.setData('text/html', dom.innerHTML);
					event.dataTransfer.effectAllowed = 'copyMove';
					event.dataTransfer.setData('text/plain', text);

					this.view.dragging = { slice, move: true };
				});

				this.dragHandleNode.addEventListener('dragend', (event) => {
					this.mouseIsDown = false;
					let { to } = this.view.state.selection;
					this.view.dispatch(this.view.state.tr.setSelection(TextSelection.create(this.view.state.tr.doc, to - 1)));
					this.dragHandleNode.style.display = 'none';
					// Work around Firefox bug causing caret disappearance
					// https://github.com/ProseMirror/prosemirror/issues/1113
					setTimeout(() => {
						this.view.dom.blur();
						this.view.dom.focus()
					},0);
				});

				relativeContainer.append(this.dragHandleNode);
			}

			let rtl = this.node.closest('[dir="rtl"]');

			let padding = rect.left - parentRect.left - 4;
			if (rtl) {
				padding = parentRect.right - rect.right - 4;
			}

			if (this.node.nodeName === 'LI') {
				padding -= 22;
			}

			// The final offset is calculated in CSS for dynamic line lengths
			this.dragHandleNode.style.setProperty('--drag-handle-default-inline-offset', `${padding - 22}px`);

			// flex 而不是 block -- 圆点靠 .drag-handle 的 flex 居中对齐
			this.dragHandleNode.style.display = 'flex';
			// Vertically center on the first line of the block (AFFiNE feel)
			this.dragHandleNode.style.top = (top + Math.min(4, rect.height / 2 - 12)) + 'px';
		}, 32);
	}

	destroy() {
		// 原来这里写的是 this.editorView（不存在）且解构了 forEach 的参数，
		// 等于什么都没解绑。既然现在还多挂了两个 DOM 节点，顺手修掉，
		// 否则每次换条目都会往 relative-container 里堆一个手柄。
		for (let { name, handler } of this.handlers) {
			this.view.dom.removeEventListener(name, handler);
		}
		this.dragHandleNode?.remove();
		this.hoverRectNode?.remove();
		this.dragHandleNode = null;
		this.hoverRectNode = null;
	}

	// 悬停高亮的几何量相对 .relative-container 算 --
	// 它才是这个绝对定位元素的包含块，用 view.dom 在居中排版下会横向偏。
	updateHoverRect() {
		if (!this.hoverRectNode || !this.node || this.mouseIsDown) {
			return;
		}
		let containerRect = this.relativeContainer.getBoundingClientRect();
		let rect = this.node.getBoundingClientRect();

		this.hoverRectNode.style.top = rect.top - containerRect.top + 'px';
		this.hoverRectNode.style.left = rect.left - containerRect.left + 'px';
		this.hoverRectNode.style.width = rect.width + 'px';
		this.hoverRectNode.style.height = rect.height + 'px';
		this.hoverRectNode.style.display = 'block';
	}

	hideHoverRect() {
		if (this.hoverRectNode) {
			this.hoverRectNode.style.display = 'none';
		}
	}


	mousemove(event) {
		if (this.mouseIsDown) {
			return;
		}

		// When dragging outside of iframe DropCursorView.prototype.dragleave throws
		// "TypeError: Argument 1 of Node.contains does not implement interface Node."
		let topNode = null;

		let node = event.target;

		if (node.nodeType !== Node.ELEMENT_NODE || !this.view.dom.contains(node)) {
			return;
		}

		while (node && node.parentNode !== this.view.dom && node.nodeName !== 'LI') {
			node = node.parentNode;
		}

		if (node) {
			if (['UL', 'OL'].includes(node.nodeName)) {
				node = node.firstElementChild;
			}


			if (node.nodeName === 'LI') {
				let node2 = node;

				while (node2 && node2 !== this.view.dom) {
					if (!['LI', 'OL', 'UL', 'P'].includes(node2.nodeName)) {
						node = null;
						break;
					}
					node2 = node2.parentNode;
				}
			}
		}


		this.node = node;

		this.updateDragHandle();
	}
}

export function drag(options = {}) {
	return new Plugin({
		view(view) {
			return new Drag(view, options);
		}
	});
}
