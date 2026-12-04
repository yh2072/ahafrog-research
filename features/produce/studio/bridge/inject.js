/*
	把桥脚本注入 artifact 文档字符串。

	注入发生在 Store.save() 写文件之前，因此注入结果是被持久化的那一份 --
	桥脚本随 artifact 一起存活，重新打开时无需再处理。这也是桥不能携带实例号的原因，
	见设计文档第 3 节"为什么不带 instanceID"。

	三段式落点逻辑取自 Open Design (Apache-2.0)
	apps/web/src/runtime/srcdoc.ts:967-1014, 2679-2688。许可正本见
	chrome/content/zotero/studio/assets/LICENSE-open-design。
*/

Ahafrog.Studio = Ahafrog.Studio || {};

Ahafrog.Studio.Bridge = new function () {
	// 各座桥把自己挂到本对象上，名字即 inject() 的入参
	/*
		CSP -- 设计文档第 6 节。职责被明确限定为**阻断远程加载**，不阻断脚本执行：
		tweaks 面板与 deck 翻页都依赖 artifact 自带的内联脚本，'unsafe-inline'
		是功能前提（第 9 节第 4 条已决策接受）。

		CSP 让出的那部分防线由别处顶上 -- 选择器重算、属性白名单与值校验。
		注意 CSP 从来不是特权边界：artifact 拿到内容 principal 靠的是从
		zotero://attachment/ 加载，不是靠这里。
	*/
	const CSP_META = '<meta http-equiv="Content-Security-Policy" content="'
		+ "default-src 'none'; "
		+ "script-src 'unsafe-inline'; "
		+ "style-src 'unsafe-inline'; "
		+ "img-src data:; "
		+ "font-src data:; "
		+ "form-action 'none'"
		+ '"/>';

	/**
	 * @param {String} html -- 模型生成的完整文档
	 * @param {String[]} bridgeNames -- 本对象上的桥名
	 * @return {String}
	 */
	this.inject = function (html, bridgeNames) {
		// CSP 必须是 <head> 里的第一个东西 -- 它对自身之前已解析的内容无效
		let out = injectAfterHeadOpen(html, CSP_META);
		for (let name of bridgeNames) {
			let bridge = this[name];
			if (!bridge) {
				throw new Error(`Unknown studio bridge: ${name}`);
			}
			if (bridge.style) {
				out = injectBeforeHeadEnd(out, bridge.style);
			}
			if (bridge.script) {
				// 落点由桥自己声明。tweaks 必须在 <head> 里 -- 它要在 body 解析前
				// 同步设属性防首屏闪烁；selection 必须在 </body> 之前 -- 它要走查
				// 已经存在的 DOM。
				out = bridge.placement === 'body-end'
					? injectBeforeBodyEnd(out, bridge.script)
					: injectBeforeHeadEnd(out, bridge.script);
			}
		}
		return out;
	};

	// 上游 srcdoc.ts:967
	function injectAfterHeadOpen(doc, payload) {
		let m = doc.match(/<head[^>]*>/i);
		if (!m) {
			return payload + doc;
		}
		let at = m.index + m[0].length;
		return doc.slice(0, at) + payload + doc.slice(at);
	}

	// 上游 srcdoc.ts:972
	function injectBeforeHeadEnd(doc, payload) {
		let i = doc.search(/<\/head>/i);
		if (i === -1) {
			return injectAfterHeadOpen(doc, payload);
		}
		return doc.slice(0, i) + payload + doc.slice(i);
	}

	// 上游 srcdoc.ts:996。取最后一个 </body> -- 文档真正的收尾在末尾,
	// 靠前的出现(内联脚本里的字符串字面量、模型生成的示例代码)都是假的,
	// 插错位置会把后续内容截断成正文
	function injectBeforeBodyEnd(doc, payload) {
		let re = /<\/body>/gi;
		let last = -1;
		let m;
		while ((m = re.exec(doc)) !== null) {
			last = m.index;
		}
		if (last === -1) {
			return doc + payload;
		}
		return doc.slice(0, last) + payload + doc.slice(last);
	}
};
