/*
	生成链路：技能 + 可选设计系统 + 可选 HTML 框架 + 种子包 + 约束 → provider。
*/

Zotero.AI = Zotero.AI || {};
Zotero.AI.Studio = Zotero.AI.Studio || {};

Zotero.AI.Studio.Generate = new function () {
  const SKILLS_BASE = 'chrome://zotero/content/studio/assets/skills/';
  const DEFAULT_SKILL = 'deck-swiss-international';
  const MAX_TOKENS = 16000;

  this.readSkill = function (name) {
    let skill = name || DEFAULT_SKILL;
    if (!/^[a-z0-9][a-z0-9-]*$/i.test(skill)) {
      throw new Error(`Invalid skill name: ${skill}`);
    }
    return Zotero.File.getResourceAsync(SKILLS_BASE + skill + '/SKILL.md');
  };

  this.DEFAULT_SKILL = DEFAULT_SKILL;
  this.DEFAULT_OUTPUT_KIND = 'deck';

  /**
   * @param {Object} options
   * @param {String} options.skillBody
   * @param {String} [options.designSystemBody]
   * @param {String} [options.frameworkBody] -- HTML shell from references/open-design-content/templates
   * @param {String} [options.outputKind]
   * @param {Object} options.pack
   * @param {Object[]} options.constraints
   */
  this.buildPrompt = function ({
    skillBody,
    designSystemBody,
    frameworkBody,
    craftBody,
    promptTemplateBody,
    outputKind,
    pack,
    constraints,
    figCtx
  }) {
    let system = skillBody + '\n\n';
    if (outputKind) {
      system += `Output kind: ${outputKind}.\n\n`;
    }
    if (craftBody && String(craftBody).trim()) {
      system += '<craft>\n' +
      String(craftBody).trim() +
      '\n</craft>\n\n';
    }
    if (designSystemBody && String(designSystemBody).trim()) {
      system += '<design-system>\n' +
      String(designSystemBody).trim() +
      '\n</design-system>\n\n';
    }
    if (frameworkBody && String(frameworkBody).trim()) {
      system += 'Use the following HTML framework as the structural base. ' +
      'Fill SLOT comments and slide bodies; preserve the framework ' +
      'script/CSS contracts unless the skill explicitly overrides them.\n' +
      '<html-framework>\n' +
      String(frameworkBody).trim() +
      '\n</html-framework>\n\n';
    }
    if (outputKind === 'deck') {
      system += 'Deck typography and chrome: follow the skill over craft-pack ' +
      'type-scale caps. Do NOT add in-slide page counters (№N/N) — ' +
      'the framework owns #deck-cur / #deck-total outside .deck-stage. ' +
      'Size type in px, %, or cqi relative to the 1920×1080 stage — ' +
      'never raw vw against the iframe viewport. Do not use Tailwind ' +
      'classes or CDNs. Put the 16-column grid only inside .slide, ' +
      'never on .deck-stage.\n\n';
    }
    if (promptTemplateBody && String(promptTemplateBody).trim()) {
      system += '<prompt-template>\n' +
      String(promptTemplateBody).trim() +
      '\n</prompt-template>\n\n';
    }
    system += 'Output a single complete HTML document and nothing else. ' +
    'Stamp every meaningful element with a stable data-od-id ' +
    'attribute, and keep those ids identical across regenerations ' +
    'of the same element -- user comments are anchored to them and ' +
    'are lost when an id changes.';

    let hasFigures = !!figCtx?.vision?.hasFigures;
    if (hasFigures) {
      let assetsSection = Zotero.AI.Prompts.figureAssetsSection(figCtx.assetCatalog);
      if (assetsSection) {
        system += '\n\n' + assetsSection;
      }
    }
    let sourcesText = '<sources>\n' + JSON.stringify(pack, null, '\t') + '\n</sources>';
    let sourcesContent = hasFigures ?
    [
    { type: 'text', text: figCtx.vision.legend + '\n\n' + sourcesText },
    ...figCtx.vision.parts] :

    sourcesText;

    let messages = [
    { role: 'system', content: system },
    { role: 'user', content: sourcesContent }];


    let anchored = constraints.filter((c) => c.anchor);
    let global = constraints.filter((c) => !c.anchor);

    if (global.length) {
      messages.push({
        role: 'user',
        content: '<constraints>\n' +
        global.map((c) => '- ' + c.text).join('\n') +
        '\n</constraints>\nEvery constraint above must hold in the output.'
      });
    }

    if (anchored.length) {
      messages.push({ role: 'user', content: renderAnchored(anchored) });
    }

    return messages;
  };

  const HARD_SCOPE = 'Hard scope: change ONLY the elements identified below by ' +
  'selector. Do NOT modify sibling sub-pages, parent layout, global CSS, ' +
  'design tokens, or unrelated rules even if you notice issues there -- ' +
  'surface those as a follow-up note in your reply instead of editing them. ' +
  "If the user's request cannot be satisfied without touching outside this " +
  'scope, ask the user before proceeding.';

  function renderAnchored(anchored) {
    let lines = ['<attached-preview-comments>', HARD_SCOPE];
    anchored.forEach((c, i) => {
      lines.push(
        '',
        `${i + 1}. ${c.anchor.elementId}`,
        `selector: ${c.anchor.selector}`,
        `label: ${c.anchor.label || '(unlabeled)'}`,
        `slide: ${c.anchor.slideIndex === null ? '(n/a)' : c.anchor.slideIndex}`,
        `kind: ${c.kind}`,
        `comment: ${c.text}`
      );
    });
    lines.push('</attached-preview-comments>');
    return lines.join('\n');
  }

  this.run = async function ({
    skillBody,
    designSystemBody,
    frameworkBody,
    craftBody,
    promptTemplateBody,
    outputKind,
    pack,
    constraints,
    figCtx,
    signal,
    onToken
  }) {
    let text = await Zotero.AI.Provider.chat({
      messages: this.buildPrompt({
        skillBody,
        designSystemBody,
        frameworkBody,
        craftBody,
        promptTemplateBody,
        outputKind,
        pack,
        constraints,
        figCtx
      }),
      maxTokens: MAX_TOKENS,
      signal,
      onToken
    });
    return stripFence(text);
  };

  this.stripFence = stripFence;

	// A prompt for an image model is a paragraph, not a document. Room for a
	// detailed one, not room to drift into an essay
	const IMAGE_PROMPT_MAX_TOKENS = 900;

	/**
	 * Studio 的 image 模式:让语言模型写提示词,再交给图像模型画。
	 *
	 * An image skill (conference-poster, imagegen, ...) does not describe a
	 * document -- it describes how to assemble a tight, structured prompt from
	 * the brief and then dispatch it. Those are two different models, so they
	 * are two calls: this one writes the prompt, runImage() draws it.
	 *
	 * @param {Object} options
	 * @param {String} options.skillBody
	 * @param {String} [options.promptTemplateBody]
	 * @param {String} [options.craftBody]
	 * @param {Object} options.pack
	 * @param {Object[]} [options.constraints]
	 * @return {Object[]} chat messages
	 */
	this.buildImagePrompt = function ({
		skillBody,
		promptTemplateBody,
		craftBody,
		pack,
		constraints
	}) {
		let system = String(skillBody || '') + '\n\n';
		if (craftBody && String(craftBody).trim()) {
			system += '<craft>\n' + String(craftBody).trim() + '\n</craft>\n\n';
		}
		if (promptTemplateBody && String(promptTemplateBody).trim()) {
			system += '<prompt-template>\n'
				+ String(promptTemplateBody).trim()
				+ '\n</prompt-template>\n\n';
		}
		system += 'You are writing the prompt for an image model. Not the image, '
			+ 'and not a document about it. Output the prompt itself: one or two '
			+ 'paragraphs of plain text, no preamble, no markdown, no headings, no '
			+ 'quotation marks around it and nothing after it. Cover what the skill '
			+ 'asks for and in its order -- subject and composition, lighting and '
			+ 'mood, palette and texture, then what to avoid.\n\n';
		// The same rule Draw.AI applies to a generated figure: a picture in a
		// paper is read as a claim, and a number inside a generated one is a
		// number nobody measured
		system += 'Never ask for a number, a statistic, a p-value, a sample size, '
			+ 'an axis scale or a citation to appear in the image, even when the '
			+ 'sources give you one. A generated figure carrying a measurement is a '
			+ 'fabricated measurement. Ask instead for labelled, empty zones and '
			+ 'visible placeholders where a real value belongs, and never for a data '
			+ 'plot -- bars, scatter, curves on axes -- which has to be drawn from '
			+ 'the numbers by code that can be read and rerun.';

		let messages = [
			{ role: 'system', content: system },
			{
				role: 'user',
				content: '<sources>\n' + JSON.stringify(pack, null, '\t') + '\n</sources>'
			}
		];

		let texts = (constraints || []).map(c => c.text).filter(Boolean);
		if (texts.length) {
			messages.push({
				role: 'user',
				content: '<constraints>\n'
					+ texts.map(t => '- ' + t).join('\n')
					+ '\n</constraints>\nEvery constraint above must hold in the image.'
			});
		}
		return messages;
	};

	/**
	 * Write the prompt, draw the image, and hand back the artifact document.
	 *
	 * The return value is HTML like every other output kind, so the preview,
	 * the store, the comment anchors and the export path need to know nothing
	 * about images. onToken receives the prompt as the language model writes
	 * it -- there is no stream to show while the image itself renders, and
	 * watching the prompt being written is the honest version of progress.
	 *
	 * @return {Promise<String>} a complete HTML document holding the image
	 */
	this.runImage = async function ({
		skillBody,
		promptTemplateBody,
		craftBody,
		pack,
		constraints,
		title,
		size,
		signal,
		onToken
	}) {
		// Checked before the prompt call, not after: being told there is no
		// image model only once the slow half is done is the worst order
		let config = await Zotero.AI.Images.getConfig();
		if (!config.ready) {
			throw new Zotero.AI.Images.Error(
				config.reason === 'no-model'
					? 'No image model is set. Give one the Images use in '
						+ 'Settings → AI → Models.'
					: 'No endpoint for image requests. Set one in Settings → AI.',
				{ reason: config.reason });
		}
		let written = await Zotero.AI.Provider.chat({
			messages: this.buildImagePrompt({
				skillBody,
				promptTemplateBody,
				craftBody,
				pack,
				constraints
			}),
			maxTokens: IMAGE_PROMPT_MAX_TOKENS,
			surface: 'studio',
			signal,
			onToken
		});
		let prompt = stripFence(written).trim();
		if (!prompt) {
			throw new Error('The model wrote no image prompt.');
		}
		// size stays undefined when the caller names none, so the size set in
		// Settings decides. A default of our own here would quietly shadow it
		let images = await Zotero.AI.Images.generate({ prompt, size, signal });
		return this.imageDocument({ title, prompt, images });
	};

	/**
	 * One image (or a few) as a complete HTML document.
	 *
	 * The prompt travels with the picture, in the caption and in a data
	 * attribute: an artifact whose provenance lives only in a chat log is one
	 * nobody can check or redo.
	 *
	 * @param {Object} options
	 * @param {String} [options.title]
	 * @param {String} options.prompt
	 * @param {Object[]} options.images - [{ mimeType, data }] or [{ url }]
	 * @return {String}
	 */
	this.imageDocument = function ({ title, prompt, images }) {
		let name = String(title || 'Image');
		let figures = (images || []).map((image, i) => {
			let src = image.url
				|| `data:${image.mimeType || 'image/png'};base64,${image.data}`;
			let id = `studio-image-${i + 1}`;
			return '<figure data-od-id="' + id + '">\n'
				+ '<img data-od-id="' + id + '-img" src="' + esc(src) + '" alt="'
				+ esc(name) + '">\n'
				+ '<figcaption data-od-id="' + id + '-prompt" data-image-prompt="'
				+ esc(prompt) + '">' + esc(prompt) + '</figcaption>\n'
				+ '</figure>';
		}).join('\n');

		return '<!DOCTYPE html>\n'
			+ '<html lang="en">\n<head>\n<meta charset="utf-8">\n'
			+ '<title>' + esc(name) + '</title>\n<style>\n'
			+ 'body { margin: 0; padding: 24px; background: #f6f6f7; '
			+ 'font: 14px/1.5 system-ui, sans-serif; color: #1e2430; }\n'
			+ 'figure { margin: 0 auto 24px; max-width: 1100px; }\n'
			+ 'img { display: block; width: 100%; height: auto; border-radius: 4px; '
			+ 'box-shadow: 0 1px 4px rgba(0, 0, 0, .18); }\n'
			// The prompt is reference material, not part of the picture:
			// present, quiet, and never mistaken for the image's own caption
			+ 'figcaption { margin-top: 10px; color: #4a5363; font-size: 12px; }\n'
			+ '</style>\n</head>\n<body>\n' + figures + '\n</body>\n</html>';
	};

	function esc(text) {
		return String(text === undefined || text === null ? '' : text)
			.replace(/&/g, '&amp;')
			.replace(/</g, '&lt;')
			.replace(/>/g, '&gt;')
			.replace(/"/g, '&quot;');
	}

  /**
   * 流是否在 </html> 之前断掉 -- 命中 max_tokens 的典型形态。
   */
  this.isTruncated = function (text) {
    return !/<\/html\s*>\s*$/i.test(String(text || '').trim());
  };

  this.buildRepairPrompt = function ({ html, errors, outputKind }) {
    let system = 'You repair a single HTML document that failed automated ' +
    'checks. Return the corrected COMPLETE HTML document and nothing ' +
    'else. Keep every data-od-id attribute unchanged. Fix ONLY what ' +
    'the listed problems require; keep all other content identical.';
    if (outputKind === 'deck') {
      system += ' The document is a slide deck: keep #deck-stage, ' +
      'section.slide slides with the first slide active, no ' +
      'Tailwind CDN, and do not redefine .deck-stage geometry.';
    }
    return [
    { role: 'system', content: system },
    {
      role: 'user',
      content: '<problems>\n' +
      errors.map((e) => '- ' + e).join('\n') +
      '\n</problems>\n\n<document>\n' + html + '\n</document>'
    }];

  };

  this.repair = async function ({ html, errors, outputKind, signal, onToken }) {
    let text = await Zotero.AI.Provider.chat({
      messages: this.buildRepairPrompt({ html, errors, outputKind }),
      maxTokens: MAX_TOKENS,
      signal,
      onToken
    });
    return stripFence(text);
  };

  this.liveElementIds = function (html) {
    let ids = [];
    let re = /\sdata-od-id\s*=\s*"([^"]*)"/g;
    let m;
    while ((m = re.exec(html)) !== null) {
      ids.push(m[1]);
    }
    return ids;
  };

  function stripFence(text) {
    let m = text.match(/^\s*```(?:[a-z]*)?\s*\n([\s\S]*?)\n\s*```\s*$/i);
    return m ? m[1] : text.trim();
  }
}();
