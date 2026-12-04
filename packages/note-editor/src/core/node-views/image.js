import { formatCitation } from '../utils';

// 四角手柄的方位 → 拖动方向。图片是居中的，所以左侧手柄向左拖才是变宽。
const RESIZE_CORNERS = [
	{ name: 'top-left', sign: -1 },
	{ name: 'top-right', sign: 1 },
	{ name: 'bottom-left', sign: -1 },
	{ name: 'bottom-right', sign: 1 }
];

const MIN_IMAGE_WIDTH = 40;

class ImageView {
	constructor(node, view, getPos, options) {
		this.node = node;
		this.view = view;
		this.getPos = getPos;
		this.options = options;

		if (node.attrs.attachmentKey) {
			this.listener = (data) => {
				// Note: If image file is modified and dimensions are changed,
				// it will be displayed with invalid aspect ratio
				this.img.onload = (event) => {
					if (node.attrs.width === null || node.attrs.height === null) {
						// Use natural image dimensions if neither width nor height is provided
						let width = event.target.naturalWidth;
						let height = event.target.naturalHeight;
						// Calculate proportional height if width is known
						if (node.attrs.width !== null) {
							width = node.attrs.width;
							height = event.target.naturalHeight * node.attrs.width / event.target.naturalWidth;
						}
						// Calculate proportional width if height is known
						if (node.attrs.height !== null) {
							width = event.target.naturalWidth * node.attrs.height / event.target.naturalHeight;
							height = node.attrs.height;
						}
						if (width > 0 && height > 0) {
							options.onDimensions(node, width, height);
						}
					}
					this.img.parentNode.style.paddingBottom = '';
					this.img.style.display = 'block';
				};
				this.img.src = data.src;
			};

			this.provider = options.provider;
			this.provider.subscribe({
				type: 'image',
				nodeID: node.attrs.nodeID,
				data: {
					attachmentKey: node.attrs.attachmentKey
				},
				listener: this.listener
			});

			let imageBlock = document.createElement('div');
			imageBlock.className = 'regular-image';

			let resizedWrapper = document.createElement('div');
			resizedWrapper.className = 'resized-wrapper';

			if (node.attrs.width !== null && node.attrs.height !== null) {
				resizedWrapper.style.width = node.attrs.width + 'px';
			}

			imageBlock.appendChild(resizedWrapper);

			let img = document.createElement('img');
			img.alt = node.attrs.alt;
			img.style.display = 'none';
			let div = document.createElement('div');
			div.className = 'image' + (node.attrs.annotation ? ' annotation' : '');
			if (node.attrs.width !== null && node.attrs.height !== null) {
				div.style.paddingBottom = node.attrs.height / node.attrs.width * 100 + '%';
			}
			div.appendChild(img);

			resizedWrapper.appendChild(div);
			this.buildResizer(resizedWrapper);

			this.dom = imageBlock;
			this.img = img;
		}
		else if (node.attrs.src && !node.attrs.tempSrc) {
			this.img = null;
			let div = document.createElement('div');
			div.className = 'external-image';

			let resizedWrapper = document.createElement('div');
			resizedWrapper.className = 'resized-wrapper';
			div.appendChild(resizedWrapper);

			let divLeft = document.createElement('div');
			divLeft.className = 'image';
			let divRight = document.createElement('div');
			divRight.className = 'link';

			let img = document.createElement('img');
			// Disable remote image loading
			if (node.attrs.src.startsWith('data:')) {
				img.src = node.attrs.src;
			}
			else {
				img.alt = node.attrs.src;
			}
			divLeft.appendChild(img);

			if (node.attrs.src) {
				let a = document.createElement('a');
				a.href = node.attrs.src;
				a.onclick = (event) => {
					event.preventDefault();
					options.onOpenURL(event.target.href);
				};
				let host = 'unknown';
				try {
					host = (new URL(node.attrs.src)).host;
				}
				catch (e) {

				}
				a.appendChild(document.createTextNode(host));
				divRight.appendChild(a);
			}

			resizedWrapper.appendChild(divLeft);
			resizedWrapper.appendChild(divRight);

			this.dom = div;
		}
		else {
			this.img = null;
			let div = document.createElement('div');
			div.className = 'import-placeholder-image';

			let image = document.createElement('div');
			image.className = 'image';
			div.appendChild(image);
			this.dom = div;
		}

		this.updateCitation();
	}
	
	// T1-04 · 选中图片后的四角缩放手柄。
	//
	// width/height 本来就是 image 节点的既有属性（schema/nodes.js），节点视图也
	// 早就在用它们排版 —— 缺的只是调整它们的界面。所以这里没有任何 schema 变更，
	// 官方 Zotero 打开时看到的仍是同一个带 width/height 的 <img>。
	buildResizer(resizedWrapper) {
		this.resizer = document.createElement('div');
		this.resizer.className = 'image-resizer';
		// 覆盖层本身不吃事件，只有手柄吃 —— 否则点图片就选不中了
		this.resizer.contentEditable = 'false';

		for (let corner of RESIZE_CORNERS) {
			let handle = document.createElement('div');
			handle.className = `image-resize-handle ${corner.name}`;
			handle.addEventListener('mousedown', event => this.startResize(event, corner.sign));
			this.resizer.append(handle);
		}

		resizedWrapper.append(this.resizer);
	}

	startResize(event, sign) {
		if (!this.view.editable) {
			return;
		}
		// 不让 ProseMirror 把这次 mousedown 当成选区操作
		event.preventDefault();
		event.stopPropagation();

		let wrapper = this.dom.querySelector('.resized-wrapper');
		let startX = event.clientX;
		let startWidth = wrapper.getBoundingClientRect().width;
		// 可用宽度就是 .regular-image 这个块的宽度：图片不该被拖出正文栏
		let maxWidth = this.dom.clientWidth || startWidth;

		let onMove = (moveEvent) => {
			let width = startWidth + sign * (moveEvent.clientX - startX);
			width = Math.max(MIN_IMAGE_WIDTH, Math.min(width, maxWidth));
			// 只动 DOM，不发事务 —— 拖动过程中每帧一个事务会把撤销栈冲垮
			wrapper.style.width = width + 'px';
		};

		let onUp = () => {
			window.removeEventListener('mousemove', onMove);
			window.removeEventListener('mouseup', onUp);
			this.commitResize(wrapper.getBoundingClientRect().width);
		};

		window.addEventListener('mousemove', onMove);
		window.addEventListener('mouseup', onUp);
	}

	// 松手时才写一次事务，于是整段拖动在撤销历史里就是一步。
	commitResize(width) {
		let ratio = this.aspectRatio();
		if (!ratio || typeof this.getPos !== 'function') {
			return;
		}
		let pos = this.getPos();
		if (pos === undefined) {
			return;
		}
		width = Math.round(width);
		if (width === this.node.attrs.width) {
			return;
		}
		let { state, dispatch } = this.view;
		// 展开原有 attrs：annotation / attachmentKey / nodeID 一个都不能丢
		dispatch(state.tr.setNodeMarkup(pos, null, {
			...this.node.attrs,
			width,
			height: Math.round(width * ratio)
		}));
	}

	// 高宽比优先取属性；新插入的图片属性还是 null，就退回图片的自然尺寸。
	aspectRatio() {
		let { width, height } = this.node.attrs;
		if (width > 0 && height > 0) {
			return height / width;
		}
		if (this.img && this.img.naturalWidth > 0) {
			return this.img.naturalHeight / this.img.naturalWidth;
		}
		return null;
	}

	updateCitation() {
		let formattedCitation = '';
		if (this.node.attrs.annotation && this.node.attrs.annotation.citationItem) {
			try {
				let citationItem = JSON.parse(JSON.stringify(this.node.attrs.annotation.citationItem));
				let citation = {
					citationItems: [citationItem],
					properties: {}
				};

				this.options.metadata.fillCitationItemsWithData(citation.citationItems);
				let missingItemData = citation.citationItems.find(x => !x.itemData);
				if (!missingItemData) {
					formattedCitation = formatCitation(citation);
				}
			}
			catch (e) {
				console.log(e);
			}
		}

		if (formattedCitation) {
			this.dom.title = formattedCitation;
		} else {
			this.dom.removeAttribute('title');
		}
	}
	
	update(node) {
		if (node.type !== this.node.type) {
			return false;
		}

		if (node.attrs.version !== this.node.attrs.version ||
			node.attrs.attachmentKey !== this.node.attrs.attachmentKey ||
			node.attrs.src !== this.node.attrs.src ||
			node.attrs.nodeID !== this.node.attrs.nodeID) {
			return false;
		}

		// Make sure the newly created image uses correct dimensions
		if (node.attrs.attachmentKey && (node.attrs.width !== this.node.attrs.width || node.attrs.height !== this.node.attrs.height)) {
			let resizedWrapper = this.dom.querySelector('.resized-wrapper');
			if (resizedWrapper) {
				if (node.attrs.width !== null) {
					resizedWrapper.style.width = node.attrs.width + 'px';
				}
				else {
					resizedWrapper.style.width = '';
				}
			}
		}

		this.node = node;
		this.updateCitation();
		return true;
	}

	selectNode() {
		this.dom.classList.add('selected');
		// 只读时不显示手柄 —— 摆出一个拖不动的把手比没有把手更让人困惑。
		// 放在 selectNode 而不是构造函数里，是因为 editable 会在生命周期中变化。
		this.dom.classList.toggle('resizable', this.view.editable);
	}

	deselectNode() {
		this.dom.classList.remove('selected');
	}

	// 手柄上的事件全部归节点视图自己处理，不要让 ProseMirror 也解读一遍
	// （否则 mousedown 会被当成选区操作，拖动第一下就跳走）。
	stopEvent(event) {
		return !!(event.target?.closest?.('.image-resizer'));
	}

	destroy() {
		if (this.provider) {
			this.provider.unsubscribe(this.listener);
		}
	}
}

export default function (options) {
	return function (node, view, getPos) {
		return new ImageView(node, view, getPos, options);
	};
}
