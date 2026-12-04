/*
	Studio left chat rail -- OD shell (Wave E).

	Talks only to Session / Collectors / StudioInstance message APIs.
	Mode / export / slide chrome is relocated into the right viewer toolbar
	via mountChrome(); inspect floats over the preview canvas.
*/

"use strict";

{
	class StudioPane extends XULElementBase {
		content = MozXULElement.parseXULToFragment(`
			<html:div class="studio-pane">
				<html:div class="studio-pane-header">
					<html:span class="studio-pane-title" data-l10n-id="studio-workspace-title"></html:span>
				</html:div>
				<html:details class="studio-pane-advanced">
					<html:summary data-l10n-id="studio-pane-settings"></html:summary>
				<html:div class="studio-pane-catalog">
					<html:label class="studio-kind-label" data-l10n-id="studio-kind-label"></html:label>
					<html:select class="studio-kind-select"></html:select>
					<html:label class="studio-skill-label" data-l10n-id="studio-skill-label"></html:label>
					<html:select class="studio-skill-select"></html:select>
					<html:label class="studio-framework-label" data-l10n-id="studio-framework-label"></html:label>
					<html:select class="studio-framework-select"></html:select>
					<html:label class="studio-craft-label" data-l10n-id="studio-craft-label"></html:label>
					<html:select class="studio-craft-select"></html:select>
					<html:label class="studio-prompt-label" data-l10n-id="studio-prompt-label"></html:label>
					<html:select class="studio-prompt-select"></html:select>
					<html:label class="studio-ds-label" data-l10n-id="studio-ds-label"></html:label>
					<html:select class="studio-ds-select"></html:select>
				</html:div>
				</html:details>
				<html:div class="studio-pane-toolbar">
					<html:button class="studio-mode-comment" data-l10n-id="studio-mode-comment"></html:button>
					<html:button class="studio-mode-inspect" data-l10n-id="studio-mode-inspect"></html:button>
					<html:button class="studio-tweaks" data-l10n-id="studio-tweaks" disabled="true"></html:button>
				</html:div>
				<html:div class="studio-pane-export">
					<html:button class="studio-edit-slides" data-l10n-id="studio-edit-slides"></html:button>
					<html:button class="studio-export-pptx" data-l10n-id="studio-export-pptx"></html:button>
					<html:button class="studio-export-html" data-l10n-id="studio-export-html"></html:button>
					<html:button class="studio-send-canvas" data-l10n-id="studio-send-canvas-page"></html:button>
				</html:div>
				<html:div class="studio-pane-slides">
					<html:button class="studio-slide-prev" data-l10n-id="studio-slide-prev" disabled="true"></html:button>
					<html:span class="studio-slide-state">—</html:span>
					<html:button class="studio-slide-next" data-l10n-id="studio-slide-next" disabled="true"></html:button>
				</html:div>
				<html:div class="studio-pane-chat">
					<html:div class="studio-chat-empty" data-l10n-id="studio-chat-empty"></html:div>
					<html:div class="studio-chat-log" role="log" aria-live="polite"></html:div>
					<html:textarea class="studio-chat-input" rows="3"
						data-l10n-id="studio-chat-input"
						data-l10n-attrs="placeholder"></html:textarea>
					<html:div class="studio-chat-actions">
						<html:button class="studio-chat-send" data-l10n-id="studio-chat-send"></html:button>
						<html:button class="studio-regenerate" data-l10n-id="studio-regenerate"></html:button>
						<html:button class="studio-chat-cancel" data-l10n-id="studio-chat-cancel" hidden="hidden"></html:button>
					</html:div>
				</html:div>
				<html:div class="studio-pane-status" hidden="hidden"></html:div>
				<html:div class="studio-pane-composer" hidden="hidden">
					<html:div class="studio-composer-label"></html:div>
					<html:textarea class="studio-composer-input" rows="3"
						data-l10n-id="studio-composer-input"
						data-l10n-attrs="placeholder"></html:textarea>
					<html:button class="studio-composer-submit" data-l10n-id="studio-composer-submit"></html:button>
				</html:div>
				<html:div class="studio-pane-inspect" hidden="hidden">
					<html:div class="studio-inspect-label"></html:div>
					<html:label class="studio-inspect-font-size-label" data-l10n-id="studio-inspect-font-size"></html:label>
					<html:input class="studio-inspect-font-size" type="text"/>
					<html:label class="studio-inspect-line-height-label" data-l10n-id="studio-inspect-line-height"></html:label>
					<html:input class="studio-inspect-line-height" type="text"/>
					<html:label class="studio-inspect-color-label" data-l10n-id="studio-inspect-color"></html:label>
					<html:input class="studio-inspect-color" type="text"/>
					<html:button class="studio-inspect-commit" data-l10n-id="studio-inspect-commit"></html:button>
				</html:div>
				<html:details class="studio-pane-constraints" hidden="hidden">
					<html:summary>
						<html:span class="studio-constraints-summary"
							data-l10n-id="studio-constraints-summary"
							data-l10n-args='{"count": 0}'></html:span>
					</html:summary>
					<html:div class="studio-pane-list"></html:div>
				</html:details>
			</html:div>
		`);

		_session = null;
		_instance = null;
		_mode = null; // 'comment' | 'inspect' | null
		_target = null;
		_tweaksVisible = false;
		_constraints = [];
		_exporting = false;
		_busy = false;

		init() {
			this._els = {
				kindSelect: this.querySelector('.studio-kind-select'),
				skillSelect: this.querySelector('.studio-skill-select'),
				frameworkSelect: this.querySelector('.studio-framework-select'),
				craftSelect: this.querySelector('.studio-craft-select'),
				promptSelect: this.querySelector('.studio-prompt-select'),
				dsSelect: this.querySelector('.studio-ds-select'),
				commentBtn: this.querySelector('.studio-mode-comment'),
				inspectBtn: this.querySelector('.studio-mode-inspect'),
				tweaksBtn: this.querySelector('.studio-tweaks'),
				editSlides: this.querySelector('.studio-edit-slides'),
				exportPptx: this.querySelector('.studio-export-pptx'),
				exportHtml: this.querySelector('.studio-export-html'),
				sendCanvas: this.querySelector('.studio-send-canvas'),
				prevBtn: this.querySelector('.studio-slide-prev'),
				nextBtn: this.querySelector('.studio-slide-next'),
				slideState: this.querySelector('.studio-slide-state'),
				chatEmpty: this.querySelector('.studio-chat-empty'),
				chatLog: this.querySelector('.studio-chat-log'),
				chatInput: this.querySelector('.studio-chat-input'),
				chatSend: this.querySelector('.studio-chat-send'),
				regenerate: this.querySelector('.studio-regenerate'),
				cancel: this.querySelector('.studio-chat-cancel'),
				status: this.querySelector('.studio-pane-status'),
				composer: this.querySelector('.studio-pane-composer'),
				composerLabel: this.querySelector('.studio-composer-label'),
				composerInput: this.querySelector('.studio-composer-input'),
				composerSubmit: this.querySelector('.studio-composer-submit'),
				inspect: this.querySelector('.studio-pane-inspect'),
				inspectLabel: this.querySelector('.studio-inspect-label'),
				fontSize: this.querySelector('.studio-inspect-font-size'),
				lineHeight: this.querySelector('.studio-inspect-line-height'),
				color: this.querySelector('.studio-inspect-color'),
				inspectCommit: this.querySelector('.studio-inspect-commit'),
				constraintsDetails: this.querySelector('.studio-pane-constraints'),
				constraintsSummary: this.querySelector('.studio-constraints-summary'),
				list: this.querySelector('.studio-pane-list')
			};

			this._els.commentBtn.addEventListener('click', () => this._toggleMode('comment'));
			this._els.inspectBtn.addEventListener('click', () => this._toggleMode('inspect'));
			this._els.tweaksBtn.addEventListener('click', () => this._toggleTweaks());
			this._els.prevBtn.addEventListener('click', () => this._slide('prev'));
			this._els.nextBtn.addEventListener('click', () => this._slide('next'));
			this._els.chatSend.addEventListener('click', () => this._sendChat());
			this._els.chatInput.addEventListener('keydown', (e) => {
				if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) {
					e.preventDefault();
					this._sendChat();
				}
			});
			this._els.regenerate.addEventListener('click', () => this._regenerate());
			this._els.cancel.addEventListener('click', () => this._cancel());
			this._els.composerSubmit.addEventListener('click', () => this._submitComment());
			this._els.inspectCommit.addEventListener('click', () => this._commitInspect());
			this._els.kindSelect.addEventListener('change', () => this._onKindChange());
			this._els.skillSelect.addEventListener('change', () => this._onSkillChange());
			this._els.frameworkSelect.addEventListener('change', () => this._onFrameworkChange());
			this._els.craftSelect.addEventListener('change', () => this._onCraftChange());
			this._els.promptSelect.addEventListener('change', () => this._onPromptChange());
			this._els.dsSelect.addEventListener('change', () => this._onDesignSystemChange());
			this._els.editSlides.addEventListener('click', () => this._editAsSlides());
			this._els.exportPptx.addEventListener('click', () => this._exportPPTX());
			this._els.exportHtml.addEventListener('click', () => this._exportHTML());
			this._els.sendCanvas.addEventListener('click', () => this._sendToCanvas());

			for (let input of [this._els.fontSize, this._els.lineHeight, this._els.color]) {
				input.addEventListener('input', () => this._previewInspect());
			}

			this._renderList();
			this._populateCatalog();
		}

		async _populateCatalog() {
			try {
				let modes = await Ahafrog.AI.Studio.Catalog.listModes();
				let systems = await Ahafrog.AI.Studio.Catalog.listDesignSystems();
				let kindSel = this._els.kindSelect;
				let dsSel = this._els.dsSelect;
				let craftSel = this._els.craftSelect;
				kindSel.replaceChildren();
				dsSel.replaceChildren();
				craftSel.replaceChildren();

				for (let mode of modes) {
					let opt = document.createElement('option');
					opt.value = mode;
					opt.textContent = mode;
					kindSel.appendChild(opt);
				}

				for (let [value, label] of [
					['none', 'none'],
					['core', 'core'],
					['all', 'all']
				]) {
					let opt = document.createElement('option');
					opt.value = value;
					opt.textContent = label;
					craftSel.appendChild(opt);
				}

				let none = document.createElement('option');
				none.value = '';
				none.textContent = '—';
				dsSel.appendChild(none);
				for (let d of systems) {
					let opt = document.createElement('option');
					opt.value = d.id;
					opt.textContent = d.title || d.id;
					dsSel.appendChild(opt);
				}

				let kind = this._session?.outputKind
					|| Ahafrog.AI.Studio.Generate.DEFAULT_OUTPUT_KIND;
				kindSel.value = kind;
				craftSel.value = this._session?.craftPack || 'core';
				if (this._session?.designSystem) {
					dsSel.value = this._session.designSystem;
				}
				await this._refillSkillsAndFrameworks(kind);
			}
			catch (e) {
				Zotero.logError(e);
			}
		}

		async _refillSkillsAndFrameworks(kind) {
			let skills = await Ahafrog.AI.Studio.Catalog.listSkills({ mode: kind });
			let frameworks = await Ahafrog.AI.Studio.Catalog.listTemplates({ mode: kind });
			let skillSel = this._els.skillSelect;
			let fwSel = this._els.frameworkSelect;
			let promptSel = this._els.promptSelect;
			skillSel.replaceChildren();
			fwSel.replaceChildren();
			promptSel.replaceChildren();

			let fwNone = document.createElement('option');
			fwNone.value = '';
			fwNone.textContent = '—';
			fwSel.appendChild(fwNone);

			let promptNone = document.createElement('option');
			promptNone.value = '';
			promptNone.textContent = '—';
			promptSel.appendChild(promptNone);

			for (let s of skills) {
				let opt = document.createElement('option');
				opt.value = s.id;
				opt.textContent = Ahafrog.AI.Studio.Catalog.labelFor(s);
				skillSel.appendChild(opt);
			}
			for (let t of frameworks) {
				let opt = document.createElement('option');
				opt.value = t.id;
				opt.textContent = Ahafrog.AI.Studio.Catalog.labelFor(t) || t.id;
				fwSel.appendChild(opt);
			}

			let usesPrompts = Ahafrog.AI.Studio.Catalog.usesPromptTemplates(kind);
			promptSel.disabled = !usesPrompts;
			if (usesPrompts) {
				let prompts = await Ahafrog.AI.Studio.Catalog.listPromptTemplates({ kind });
				for (let p of prompts) {
					let opt = document.createElement('option');
					opt.value = p.id;
					opt.textContent = p.id;
					promptSel.appendChild(opt);
				}
			}

			let currentSkill = this._session?.skill
				|| Ahafrog.AI.Studio.Generate.DEFAULT_SKILL;
			if ([...skillSel.options].some(o => o.value === currentSkill)) {
				skillSel.value = currentSkill;
			}
			else if (skillSel.options.length) {
				skillSel.selectedIndex = 0;
			}

			let fw = this._session?.framework
				|| Ahafrog.AI.Studio.Catalog.defaultTemplateId(kind)
				|| '';
			fwSel.value = fw;
			promptSel.value = usesPrompts
				? (this._session?.promptTemplate || '')
				: '';
		}

		async _onKindChange() {
			if (!this._session) {
				return;
			}
			await this._session.setOutputKind(this._els.kindSelect.value);
			await this._refillSkillsAndFrameworks(this._session.outputKind);
			this._els.skillSelect.value = this._session.skill;
			this._els.frameworkSelect.value = this._session.framework || '';
			this._els.promptSelect.value = this._session.promptTemplate || '';
			this._setStatus('产出类型已切换（下次重新生成生效）');
		}

		async _onSkillChange() {
			if (!this._session) {
				return;
			}
			await this._session.setSkill(this._els.skillSelect.value);
			this._els.kindSelect.value = this._session.outputKind;
			await this._refillSkillsAndFrameworks(this._session.outputKind);
			this._els.skillSelect.value = this._session.skill;
			this._setStatus('技能已切换（下次重新生成生效）');
		}

		async _onFrameworkChange() {
			if (!this._session) {
				return;
			}
			await this._session.setFramework(this._els.frameworkSelect.value || null);
			this._setStatus('HTML 框架已切换（下次重新生成生效）');
		}

		async _onCraftChange() {
			if (!this._session) {
				return;
			}
			await this._session.setCraftPack(this._els.craftSelect.value || 'none');
			this._setStatus('Craft 规则包已切换（下次重新生成生效）');
		}

		async _onPromptChange() {
			if (!this._session) {
				return;
			}
			await this._session.setPromptTemplate(this._els.promptSelect.value || null);
			this._setStatus('提示词模板已切换（下次重新生成生效）');
		}

		async _onDesignSystemChange() {
			if (!this._session) {
				return;
			}
			await this._session.setDesignSystem(this._els.dsSelect.value || null);
			this._setStatus('设计系统已切换（下次重新生成生效）');
		}

		bindSession(session) {
			this._session = session;
			if (this._els?.skillSelect) {
				this._populateCatalog();
			}
			if (session && Array.isArray(session.chatLog)) {
				this.renderChat(session.chatLog);
			}
			if (session) {
				session.onSlideProgress = (n) => {
					if (this._busy) {
						this._setStatus(`已生成 ${n} 页…`);
					}
				};
			}
		}

		bindInstance(instance) {
			this._instance = instance;
			if (!instance) {
				return;
			}
			instance.onMessage('od:comment-target', (msg) => this._onTarget(msg));
			instance.onMessage('od:tweaks-available', (msg) => {
				this._els.tweaksBtn.disabled = !msg.available;
			});
			instance.onMessage('od:slide-state', (msg) => this._onSlideState(msg));
		}

		/**
		 * Relocate mode/export/slide chrome into the right viewer toolbar,
		 * and inspect into a float host over the canvas (OD FileViewer pattern).
		 */
		mountChrome({ toolbarHost, floatHost } = {}) {
			let root = this.querySelector('.studio-pane');
			if (!root) {
				return;
			}
			if (toolbarHost) {
				for (let sel of [
					'.studio-pane-toolbar',
					'.studio-pane-slides',
					'.studio-pane-export'
				]) {
					let node = root.querySelector(sel);
					if (node) {
						toolbarHost.appendChild(node);
					}
				}
			}
			if (floatHost) {
				let inspect = root.querySelector('.studio-pane-inspect');
				if (inspect) {
					floatHost.appendChild(inspect);
				}
			}
			this._toolbarHost = toolbarHost || null;
			this._floatHost = floatHost || null;
		}

		setConstraints(list) {
			this._constraints = list || [];
			this._renderList();
		}

		_appendChatLine(role, text) {
			if (!this._els?.chatLog || !text) {
				return;
			}
			if (this._els.chatEmpty) {
				this._els.chatEmpty.hidden = true;
			}
			let row = document.createElement('div');
			row.className = 'studio-chat-line is-' + role;
			row.textContent = text;
			this._els.chatLog.appendChild(row);
			this._els.chatLog.scrollTop = this._els.chatLog.scrollHeight;
		}

		renderChat(log) {
			if (!this._els?.chatLog) {
				return;
			}
			this._els.chatLog.replaceChildren();
			let entries = log || [];
			if (this._els.chatEmpty) {
				this._els.chatEmpty.hidden = entries.length > 0;
			}
			for (let entry of entries) {
				if (entry.role === 'user') {
					this._appendChatLine('user', entry.text);
				}
				else {
					this._appendChatLine('system', this._formatChatEvent(entry));
				}
			}
		}

		_formatChatEvent(entry) {
			switch (entry.event) {
				case 'patched':
					return `已修改第 ${(entry.slides || []).map(i => i + 1).join('、')} 页`;
				case 'regenerated':
					return '已重新生成';
				case 'recorded':
					return `已记录：${entry.text}`;
				case 'cancelled':
					return '已取消';
				default:
					return entry.text || '';
			}
		}

		_setStatus(text, isError) {
			let el = this._els.status;
			if (!text) {
				el.hidden = true;
				el.textContent = '';
				return;
			}
			el.hidden = false;
			el.textContent = text;
			el.classList.toggle('is-error', !!isError);
		}

		_toggleMode(mode) {
			if (!this._instance) {
				return;
			}
			let next = this._mode === mode ? null : mode;
			this._mode = next;
			this._els.commentBtn.classList.toggle('is-active', next === 'comment');
			this._els.inspectBtn.classList.toggle('is-active', next === 'inspect');
			this._els.composer.hidden = true;
			this._els.inspect.hidden = true;
			this._target = null;

			let root = this.querySelector('.studio-pane');
			if (root) {
				root.classList.toggle('is-comment-mode', next === 'comment');
				root.classList.toggle('is-inspect-mode', next === 'inspect');
			}
			if (next === 'comment') {
				this._setStatus('圈选预览中的元素以评论');
			}
			else if (next === 'inspect') {
				this._setStatus('点击预览中的元素以手改样式');
			}
			else {
				this._setStatus('');
			}

			this._instance.postToArtifact({
				type: 'od:comment-mode',
				enabled: next === 'comment',
				mode: 'picker'
			});
			this._instance.postToArtifact({
				type: 'od:inspect-mode',
				enabled: next === 'inspect'
			});
		}

		_onTarget(msg) {
			this._target = msg;
			if (this._mode === 'comment') {
				this._els.composer.hidden = false;
				this._els.composerLabel.textContent = msg.label || msg.elementId;
				this._els.composerInput.value = '';
				this._els.composerInput.focus();
			}
			else if (this._mode === 'inspect') {
				this._els.inspect.hidden = false;
				this._els.inspectLabel.textContent = msg.label || msg.elementId;
				let style = msg.style || {};
				this._els.fontSize.value = style.fontSize || '';
				this._els.lineHeight.value = style.lineHeight || '';
				this._els.color.value = style.color || '';
			}
		}

		async _submitComment() {
			if (!this._session || !this._target || this._busy) {
				return;
			}
			let note = this._els.composerInput.value.trim();
			if (!note) {
				return;
			}
			let c = Ahafrog.AI.Studio.Collectors.fromComment(this._target, note);
			this._els.composerInput.value = '';
			this._setBusy(true);
			this._setStatus(`已记录：${c.text}，应用中…`);
			try {
				let result = await this._session.applyAnchored(c);
				this._reportEditResult(result);
			}
			catch (e) {
				if (e.name === 'AbortError') {
					this._setStatus('已取消');
				}
				else {
					Zotero.logError(e);
					this._setStatus(String(e.message || e), true);
				}
			}
			finally {
				this._setBusy(false);
			}
		}

		_previewInspect() {
			if (!this._instance || !this._target) {
				return;
			}
			let props = [
				['font-size', this._els.fontSize.value],
				['line-height', this._els.lineHeight.value],
				['color', this._els.color.value]
			];
			for (let [prop, value] of props) {
				if (!value || /[;{}<>\n\r]/.test(value)) {
					continue;
				}
				this._instance.postToArtifact({
					type: 'od:inspect-set',
					elementId: this._target.elementId,
					selector: this._target.selector,
					prop,
					value
				});
			}
		}

		async _commitInspect() {
			if (!this._session || !this._target || this._busy) {
				return;
			}
			let commits = [
				['fontSize', this._els.fontSize.value],
				['lineHeight', this._els.lineHeight.value],
				['color', this._els.color.value]
			].filter(([, value]) => value && !/[;{}<>\n\r]/.test(value));
			if (!commits.length) {
				return;
			}
			let added = [];
			for (let [prop, value] of commits) {
				let c = Ahafrog.AI.Studio.Collectors.fromStyleEdit(this._target, prop, value);
				await this._session.addConstraint(c);
				await this._session.logChat({ role: 'system', event: 'recorded', text: c.text });
				added.push(c);
			}
			let idx = this._target.slideIndex;
			if (idx === undefined || idx === null) {
				this._setStatus('已记录（下次重新生成生效）');
				return;
			}
			this._setBusy(true);
			this._setStatus('应用样式修改…');
			try {
				await this._session.patchSlides([idx], {
					instruction: added.map(c => c.text).join('；')
				});
				await this._session.logChat({ role: 'system', event: 'patched', slides: [idx] });
				this._reportEditResult({ mode: 'patch', slides: [idx] });
			}
			catch (e) {
				if (e.name === 'AbortError') {
					this._setStatus('已取消');
				}
				else {
					Zotero.logError(e);
					this._setStatus(String(e.message || e), true);
				}
			}
			finally {
				this._setBusy(false);
			}
		}

		async _sendChat() {
			if (!this._session || this._busy) {
				return;
			}
			let text = this._els.chatInput.value.trim();
			if (!text) {
				return;
			}
			this._els.chatInput.value = '';
			this._setBusy(true);
			this._setStatus('判断修改范围…');
			try {
				let result = await this._session.edit({
					text,
					onToken: this._makeTokenStatus('生成中')
				});
				this._reportEditResult(result);
			}
			catch (e) {
				if (e.name === 'AbortError') {
					this._setStatus('已取消');
				}
				else {
					Zotero.logError(e);
					this._setStatus(String(e.message || e), true);
				}
			}
			finally {
				this._setBusy(false);
			}
		}

		_cancel() {
			if (this._session) {
				this._session.abort();
			}
		}

		_makeTokenStatus(label) {
			let chars = 0;
			let last = 0;
			return (delta) => {
				chars += (delta || '').length;
				let now = Date.now();
				if (now - last < 250) {
					return;
				}
				last = now;
				this._setStatus(`${label}…（已收到 ${chars} 字符）`);
			};
		}

		_reportEditResult(result) {
			if (result.mode === 'patch') {
				let pageList = result.slides.map(i => i + 1).join('、');
				this._setStatus(`已修改第 ${pageList} 页`);
			}
			else if (result.mode === 'full') {
				this._setStatus('已重新生成');
			}
			else {
				this._setStatus('已记录（下次重新生成生效）');
			}
		}

		_setBusy(busy) {
			this._busy = busy;
			this._els.chatSend.disabled = busy;
			this._els.regenerate.disabled = busy;
			this._els.chatSend.hidden = busy;
			this._els.regenerate.hidden = busy;
			this._els.cancel.hidden = !busy;
			if (this._els.chatInput) {
				this._els.chatInput.disabled = busy;
			}
		}

		async _regenerate() {
			if (!this._session || this._busy) {
				return;
			}
			this._setBusy(true);
			this._setStatus('重新生成中…');
			let streamChars = 0;
			let lastStatusAt = 0;
			try {
				await this._session.regenerate({
					onToken: (delta) => {
						streamChars += (delta || '').length;
						let now = Date.now();
						if (now - lastStatusAt < 250) {
							return;
						}
						lastStatusAt = now;
						this._setStatus(`重新生成中…（已收到 ${streamChars} 字符）`);
					}
				});
				this._setStatus('已重新生成');
				await this._session.logChat({ role: 'system', event: 'regenerated' });
			}
			catch (e) {
				if (e.name === 'AbortError') {
					this._setStatus('已取消');
				}
				else {
					Zotero.logError(e);
					this._setStatus(String(e.message || e), true);
				}
			}
			finally {
				this._setBusy(false);
			}
		}

		_setExportEnabled(enabled) {
			this._els.editSlides.disabled = !enabled;
			this._els.exportPptx.disabled = !enabled;
			this._els.exportHtml.disabled = !enabled;
			this._els.sendCanvas.disabled = !enabled;
		}

		async _exportPPTX() {
			if (!this._session || this._exporting) {
				return;
			}
			this._exporting = true;
			this._setExportEnabled(false);
			this._setStatus('导出 PPTX…');
			try {
				await Ahafrog.AI.Studio.Export.exportPPTX({
					session: this._session,
					window: this.ownerGlobal,
					onProgress: ({ index, total }) => {
						this._setStatus(`导出 PPTX ${index + 1} / ${total}`);
					}
				});
				this._setStatus('PPTX 已导出');
			}
			catch (e) {
				Zotero.logError(e);
				this._setStatus(String(e.message || e), true);
			}
			finally {
				this._exporting = false;
				this._setExportEnabled(true);
			}
		}

		// The design as an editable deck: text stays text, in the project's
		// slides editor (studio/export.js exportEditable)
		async _editAsSlides() {
			if (!this._session || this._exporting) {
				return;
			}
			this._exporting = true;
			this._setExportEnabled(false);
			let ftl = id => Zotero.ftl?.formatValueSync(id) || id;
			this._setStatus(ftl('studio-edit-slides-busy'));
			try {
				await Ahafrog.AI.Studio.Export.exportEditable({
					session: this._session,
					window: this.ownerGlobal,
					onProgress: ({ index, total }) => {
						this._setStatus(`${ftl('studio-edit-slides-busy')} ${index + 1} / ${total}`);
					}
				});
				this._setStatus(ftl('studio-edit-slides-done'));
			}
			catch (e) {
				Zotero.logError(e);
				this._setStatus(e.userMessage || String(e.message || e), true);
			}
			finally {
				this._exporting = false;
				this._setExportEnabled(true);
			}
		}

		async _exportHTML() {
			if (!this._session || this._exporting) {
				return;
			}
			this._exporting = true;
			this._setExportEnabled(false);
			this._setStatus('导出 HTML…');
			try {
				await Ahafrog.AI.Studio.Export.exportHTML({
					session: this._session,
					window: this.ownerGlobal
				});
				this._setStatus('HTML 已导出');
			}
			catch (e) {
				Zotero.logError(e);
				this._setStatus(String(e.message || e), true);
			}
			finally {
				this._exporting = false;
				this._setExportEnabled(true);
			}
		}

		async _sendToCanvas() {
			if (!this._session?.item || !this._session.parentItemID) {
				this._setStatus('No Studio artifact to send', true);
				return;
			}
			try {
				let parent = Zotero.Items.get(this._session.parentItemID);
				if (!parent) {
					throw new Error('Parent item not found');
				}
				this._setStatus(await document.l10n.formatValue('studio-send-canvas-sending'));
				await Ahafrog.AI.Artifacts.Adapters.Canvas.sendStudioToPage(
					parent,
					this._session.item,
					{ window: this.ownerGlobal }
				);
				this._setStatus(await document.l10n.formatValue('studio-send-canvas-done'));
			}
			catch (e) {
				Zotero.logError(e);
				this._setStatus(String(e.message || e), true);
			}
		}

		_toggleTweaks() {
			if (!this._instance || this._els.tweaksBtn.disabled) {
				return;
			}
			this._tweaksVisible = !this._tweaksVisible;
			this._instance.postToArtifact({
				type: 'od:tweaks-panel-visible',
				visible: this._tweaksVisible
			});
		}

		_slide(action) {
			if (!this._instance) {
				return;
			}
			this._instance.postToArtifact({ type: 'od:slide', action });
		}

		_onSlideState(msg) {
			if (this._session) {
				this._session.activeSlideIndex = msg.active || 0;
			}
			let count = msg.count || 0;
			let active = (msg.active || 0) + 1;
			this._els.slideState.textContent = count
				? `${active} / ${count}`
				: '—';
			let multi = count > 1;
			this._els.prevBtn.disabled = !multi;
			this._els.nextBtn.disabled = !multi;
		}

		_renderList() {
			let list = this._els.list;
			list.replaceChildren();
			for (let c of this._constraints) {
				let row = document.createElement('div');
				row.className = 'studio-constraint-row';
				if (c.orphaned) {
					row.classList.add('is-orphaned');
				}

				let badge = document.createElement('span');
				badge.className = 'studio-constraint-origin';
				badge.textContent = c.orphaned
					? '原指向的元素已不存在'
					: (c.origin === 'audit' ? '体检发现' : (c.origin || c.kind));
				row.appendChild(badge);

				let input = document.createElement('textarea');
				input.className = 'studio-constraint-text';
				input.rows = 2;
				input.value = c.text;
				input.addEventListener('change', async () => {
					if (this._session) {
						await this._session.updateConstraintText(c.id, input.value);
					}
				});
				row.appendChild(input);

				let del = document.createElement('button');
				del.className = 'studio-constraint-delete';
				del.textContent = '×';
				del.addEventListener('click', async () => {
					if (this._session) {
						await this._session.removeConstraint(c.id);
					}
				});
				row.appendChild(del);

				list.appendChild(row);
			}
			let count = this._constraints.length;
			if (this._els.constraintsDetails) {
				this._els.constraintsDetails.hidden = count === 0;
			}
			if (this._els.constraintsSummary && document.l10n) {
				document.l10n.setAttributes(
					this._els.constraintsSummary,
					'studio-constraints-summary',
					{ count }
				);
			}
		}
	}

	customElements.define('studio-pane', StudioPane);
}
