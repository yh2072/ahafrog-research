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

	***** END LICENSE BLOCK *****
*/

/**
 * Read Aloud voices from Microsoft Edge's online TTS, through the edge-tts
 * command-line tool (https://github.com/rany2/edge-tts).
 *
 * The reader's Read Aloud already knows how to play voices that arrive one
 * segment at a time from somewhere else -- that is how Zotero's own cloud
 * voices work (RemoteReadAloudController: per-sentence fetch, prefetch of the
 * next few, sentence highlight, page follow, time-stretched speed). The reader
 * is prebuilt and cannot be rebuilt in this checkout, so instead of a new
 * provider inside it, Zotero.Reader's remote interface serves these voices as
 * the "standard" tier and hands each segment to this module.
 *
 * Every segment is synthesized into its own mp3 in a dedicated subdirectory
 * of Zotero's temp directory, read back, and deleted right away -- the reader
 * keeps the decoded audio in memory, so the file is gone before the sentence
 * is even spoken. What can be left behind is only what was still being
 * written when Read Aloud stopped: a session's stop() kills its running
 * edge-tts processes and removes their files, and the whole directory is
 * removed at startup (after a crash) and at shutdown.
 *
 * @namespace
 */
Ahafrog.ReadAloudEdge = new function () {
	const DIR_NAME = 'read-aloud-edge';
	const SYNTH_TIMEOUT_MS = 60 * 1000;
	// Bumped if what a voice produces changes; the reader keys nothing on it
	// for these voices, but the tier config requires one
	const CACHE_VERSION = 1;

	// Curated from `edge-tts --list-voices`; the first voice of a locale is
	// its default. Labels are the voices' own names, so they read the same in
	// either interface language.
	const VOICES = [
		['zh-CN', 'zh-CN-XiaoxiaoNeural', '晓晓'],
		['zh-CN', 'zh-CN-YunxiNeural', '云希'],
		['zh-CN', 'zh-CN-XiaoyiNeural', '晓伊'],
		['zh-CN', 'zh-CN-YunjianNeural', '云健'],
		['zh-CN', 'zh-CN-YunyangNeural', '云扬'],
		['zh-CN', 'zh-CN-YunxiaNeural', '云夏'],
		['zh-TW', 'zh-TW-HsiaoChenNeural', '曉臻'],
		['zh-TW', 'zh-TW-YunJheNeural', '雲哲'],
		['zh-TW', 'zh-TW-HsiaoYuNeural', '曉雨'],
		['zh-HK', 'zh-HK-HiuMaanNeural', '曉曼'],
		['zh-HK', 'zh-HK-WanLungNeural', '雲龍'],
		['en-US', 'en-US-AvaMultilingualNeural', 'Ava'],
		['en-US', 'en-US-AndrewMultilingualNeural', 'Andrew'],
		['en-US', 'en-US-EmmaMultilingualNeural', 'Emma'],
		['en-US', 'en-US-BrianMultilingualNeural', 'Brian'],
		['en-US', 'en-US-JennyNeural', 'Jenny'],
		['en-US', 'en-US-AriaNeural', 'Aria'],
		['en-US', 'en-US-GuyNeural', 'Guy'],
		['en-US', 'en-US-ChristopherNeural', 'Christopher'],
		['en-GB', 'en-GB-SoniaNeural', 'Sonia'],
		['en-GB', 'en-GB-RyanNeural', 'Ryan'],
		['en-GB', 'en-GB-LibbyNeural', 'Libby'],
		['en-AU', 'en-AU-NatashaNeural', 'Natasha'],
		['en-AU', 'en-AU-WilliamMultilingualNeural', 'William'],
		['ja-JP', 'ja-JP-NanamiNeural', '七海'],
		['ja-JP', 'ja-JP-KeitaNeural', '圭太'],
		['ko-KR', 'ko-KR-SunHiNeural', '선히'],
		['ko-KR', 'ko-KR-InJoonNeural', '인준'],
		['de-DE', 'de-DE-KatjaNeural', 'Katja'],
		['de-DE', 'de-DE-ConradNeural', 'Conrad'],
		['fr-FR', 'fr-FR-DeniseNeural', 'Denise'],
		['fr-FR', 'fr-FR-HenriNeural', 'Henri'],
		['es-ES', 'es-ES-ElviraNeural', 'Elvira'],
		['es-ES', 'es-ES-AlvaroNeural', 'Álvaro'],
	];

	// What a voice says when it is picked in the voice menu
	const SAMPLE_TEXT = {
		zh: name => `你好，我是${name}。我会为你朗读这篇文献。`,
		en: name => `Hi, I'm ${name}. I'll read this paper aloud for you.`,
		ja: name => `こんにちは、${name}です。この論文を読み上げます。`,
		ko: name => `안녕하세요, ${name}입니다. 이 논문을 읽어 드릴게요.`,
		de: name => `Hallo, ich bin ${name}. Ich lese dir diesen Artikel vor.`,
		fr: name => `Bonjour, je suis ${name}. Je vais vous lire cet article.`,
		es: name => `Hola, soy ${name}. Voy a leerte este artículo.`,
	};

	// Synthesizes stdin's text with edge-tts's Python API, writing the mp3 to
	// argv[2] and the spoken words as [offset, duration, text] JSON to stdout
	// (offsets in 100 ns ticks). The CLI can't report word boundaries -- its
	// subtitles are by sentence since 7.0 -- so this is what gives the reader
	// word-level highlighting. 6.x has no boundary option and always sends
	// word boundaries.
	const WORDS_SCRIPT = `
import sys, json, asyncio, edge_tts
voice, out = sys.argv[1], sys.argv[2]
text = sys.stdin.buffer.read().decode('utf-8')
try:
    c = edge_tts.Communicate(text, voice, boundary='WordBoundary')
except TypeError:
    c = edge_tts.Communicate(text, voice)
async def main():
    words = []
    with open(out, 'wb') as f:
        async for chunk in c.stream():
            if chunk['type'] == 'audio':
                f.write(chunk['data'])
            elif chunk['type'] == 'WordBoundary':
                words.append([chunk['offset'], chunk['duration'], chunk['text']])
    sys.stdout.write(json.dumps(words, ensure_ascii=False))
asyncio.run(main())
`;

	// Where edge-tts usually lands on a Mac or Linux box. An app started
	// from the Dock gets a bare PATH, so pip's, Homebrew's and conda's bin
	// directories are added by hand.
	const EXTRA_BIN_DIRS = [
		'~/.local/bin',
		'/opt/homebrew/bin',
		'/usr/local/bin',
		'~/miniforge3/bin',
		'~/miniconda3/bin',
		'~/anaconda3/bin',
		'/opt/miniconda3/bin',
		'/opt/anaconda3/bin',
		'~/.pyenv/shims',
	];

	let _dir = null;
	let _commandPromise = null;
	let _sessions = new Set();
	let _nextSessionID = 1;

	this.init = function () {
		// Anything here is from a run that never got to clean up
		this.purgeAll();
		Zotero.addShutdownListener(async () => {
			for (let session of _sessions) {
				session.killAll();
			}
			await this.purgeAll();
		});
	};

	this.isEdgeVoice = function (voiceID) {
		return VOICES.some(([, id]) => id === voiceID);
	};

	/**
	 * The voices as one tier of the reader's voices response (format=2, as
	 * served by the Zotero API's read-aloud endpoint)
	 */
	this.getVoicesTier = function () {
		let voices = {};
		let locales = {};
		for (let [locale, id, label] of VOICES) {
			voices[id] = { label };
			if (!locales[locale]) {
				locales[locale] = { default: [], other: [] };
			}
			locales[locale].default.push(id);
		}
		return {
			// No credits: the reader then shows no remaining-time row
			creditsPerMinute: 0,
			segmentGranularity: 'sentence',
			sentenceDelay: 0,
			cacheVersion: CACHE_VERSION,
			voices,
			locales,
		};
	};

	this.getSampleText = function (voiceID) {
		let voice = VOICES.find(([, id]) => id === voiceID);
		if (!voice) {
			return null;
		}
		let [locale, , label] = voice;
		let make = SAMPLE_TEXT[locale.split('-')[0]] || SAMPLE_TEXT.en;
		return make(label);
	};

	this.createSession = function () {
		let session = new EdgeSession(_nextSessionID++);
		_sessions.add(session);
		return session;
	};

	this.getDirectory = function () {
		if (!_dir) {
			_dir = PathUtils.join(Zotero.getTempDirectory().path, DIR_NAME);
		}
		return _dir;
	};

	this.purgeAll = async function () {
		try {
			await IOUtils.remove(this.getDirectory(), { recursive: true, ignoreAbsent: true });
		}
		catch (e) {
			Zotero.logError(e);
		}
	};

	/**
	 * How to run edge-tts on this machine, or null if it isn't installed.
	 * A found command is remembered; a miss isn't, so installing edge-tts
	 * and pressing Retry works without restarting.
	 *
	 * python is the interpreter edge-tts is installed in, when known; it's
	 * what word timings need (WORDS_SCRIPT).
	 *
	 * @return {Promise<{ command: String, args: String[], python: String | null } | null>}
	 */
	this.findCommand = function () {
		if (!_commandPromise) {
			_commandPromise = _findCommand().then((found) => {
				if (!found) {
					_commandPromise = null;
				}
				else {
					Zotero.debug(`ReadAloudEdge: using ${found.command} ${found.args.join(' ')}`
						+ (found.python ? ` (word timings via ${found.python})` : ' (no word timings)'));
				}
				return found;
			});
		}
		return _commandPromise;
	};

	this.forgetCommand = function () {
		_commandPromise = null;
	};

	async function _findCommand() {
		let { Subprocess } = ChromeUtils.importESModule('resource://gre/modules/Subprocess.sys.mjs');

		// An explicit path wins (no default in prefs.js: set it in the
		// Config Editor only if detection fails)
		let custom = Zotero.Prefs.get('reader.readAloud.edgeTTSPath');
		if (custom && await IOUtils.exists(custom)) {
			return { command: custom, args: [], python: await _getScriptInterpreter(custom) };
		}

		let environment = { PATH: _getSearchPath() };
		try {
			let command = await Subprocess.pathSearch('edge-tts', environment);
			return { command, args: [], python: await _getScriptInterpreter(command) };
		}
		catch {}

		// Installed as a module only (e.g. pip install --user without the
		// scripts directory on PATH)
		for (let name of ['python3', 'python']) {
			let python;
			try {
				python = await Subprocess.pathSearch(name, environment);
			}
			catch {
				continue;
			}
			try {
				let proc = await Subprocess.call({
					command: python,
					arguments: ['-c', 'import edge_tts'],
					stdout: 'pipe',
					stderr: 'pipe',
				});
				let { exitCode } = await proc.wait();
				if (exitCode === 0) {
					return { command: python, args: ['-m', 'edge_tts'], python };
				}
			}
			catch (e) {
				Zotero.debug(`ReadAloudEdge: ${python} check failed: ${e}`);
			}
		}
		return null;
	}

	/**
	 * The Python a pip-installed edge-tts script runs with, from its #! line
	 */
	async function _getScriptInterpreter(script) {
		try {
			let head = (await IOUtils.readUTF8(script)).slice(0, 512);
			let match = head.match(/^#!\s*(\S*python[\d.]*)\s*$/m);
			if (match && head.startsWith('#!') && await IOUtils.exists(match[1])) {
				return match[1];
			}
		}
		catch {
			// A binary launcher (e.g. pipx on Windows) -- no word timings
		}
		return null;
	}

	/**
	 * Find each spoken word in the segment text, in order, so the reader can
	 * highlight it. Words the service normalized beyond recognition (numbers
	 * read out, symbols) are skipped rather than guessed.
	 *
	 * @return {{ start: Number, end: Number, charStart: Number, charEnd: Number }[]}
	 */
	function _wordsToTimestamps(words, text) {
		const TICKS_PER_SECOND = 1e7;
		let lowerText = text.toLowerCase();
		let timestamps = [];
		let cursor = 0;
		for (let [offset, duration, word] of words) {
			if (!word) {
				continue;
			}
			let index = text.indexOf(word, cursor);
			if (index === -1) {
				index = lowerText.indexOf(word.toLowerCase(), cursor);
			}
			if (index === -1) {
				continue;
			}
			cursor = index + word.length;
			timestamps.push({
				start: offset / TICKS_PER_SECOND,
				end: (offset + duration) / TICKS_PER_SECOND,
				charStart: index,
				charEnd: cursor,
			});
		}
		return timestamps;
	}

	function _getSearchPath() {
		let separator = Zotero.isWin ? ';' : ':';
		let dirs = (Services.env.get('PATH') || '').split(separator).filter(Boolean);
		if (!Zotero.isWin) {
			let home = Services.dirsvc.get('Home', Ci.nsIFile).path;
			for (let dir of EXTRA_BIN_DIRS) {
				dir = dir.replace(/^~/, home);
				if (!dirs.includes(dir)) {
					dirs.push(dir);
				}
			}
		}
		return dirs.join(separator);
	}

	/**
	 * Map a failed run to one of the reader's Read Aloud error states. The
	 * reader shows reader-read-aloud-error-<state> from reader.ftl.
	 */
	function _classifyFailure(stderr) {
		// Microsoft rotates the token old releases send, and the service
		// then refuses the handshake
		if (/\b403\b|WSServerHandshakeError/.test(stderr)) {
			return 'edge-tts-outdated';
		}
		if (/ClientConnectorError|getaddrinfo|Cannot connect|TimeoutError|nodename nor servname|Network is unreachable/i.test(stderr)) {
			return 'network';
		}
		return 'edge-tts-failed';
	}

	/**
	 * One reader's synthesis jobs. Files are named <session>-<n>.mp3 so a
	 * stop can find exactly its own.
	 */
	class EdgeSession {
		constructor(id) {
			this.id = id;
			this._seq = 0;
			// Bumped by stop(); a job started before the bump discards its
			// result instead of handing back audio nobody asked for anymore
			this._generation = 0;
			this._procs = new Set();
			this._closed = false;
		}

		/**
		 * @param {String} text
		 * @param {String} voiceID - An Edge voice ID, e.g. zh-CN-XiaoxiaoNeural
		 * @return {Promise<{ audio?: Uint8Array, timestamps?: Object[], error?: String }>}
		 */
		async synthesize(text, voiceID) {
			if (this._closed) {
				return {};
			}
			let generation = this._generation;
			let found = await Ahafrog.ReadAloudEdge.findCommand();
			if (!found) {
				return { error: 'edge-tts-missing' };
			}

			let dir = Ahafrog.ReadAloudEdge.getDirectory();
			await IOUtils.makeDirectory(dir, { ignoreExisting: true });
			let path = PathUtils.join(dir, `${this.id}-${++this._seq}.mp3`);

			let { Subprocess } = ChromeUtils.importESModule('resource://gre/modules/Subprocess.sys.mjs');
			let withWords = !!found.python;
			let proc;
			try {
				proc = await Subprocess.call({
					command: withWords ? found.python : found.command,
					arguments: withWords
						? ['-c', WORDS_SCRIPT, voiceID, path]
						: [
							...found.args,
							'--voice',
							voiceID,
							// = so text starting with a hyphen isn't read as a flag
							'--text=' + text,
							'--write-media',
							path,
						],
					environment: { PYTHONIOENCODING: 'utf-8' },
					environmentAppend: true,
					stdin: withWords ? 'pipe' : undefined,
					stdout: 'pipe',
					stderr: 'pipe',
				});
				if (withWords) {
					// The text goes in on stdin: no argv length or quoting limits
					proc.stdin.write(text);
					proc.stdin.close();
				}
			}
			catch (e) {
				// The remembered command went away (uninstalled, venv removed)
				Zotero.logError(e);
				Ahafrog.ReadAloudEdge.forgetCommand();
				return { error: 'edge-tts-missing' };
			}

			this._procs.add(proc);
			// Stopped while edge-tts was starting up
			if (generation !== this._generation || this._closed) {
				proc.kill();
			}
			let timeout = setTimeout(() => proc.kill(), SYNTH_TIMEOUT_MS);
			try {
				let [stdout, stderr, { exitCode }] = await Promise.all([
					drain(proc.stdout),
					drain(proc.stderr),
					proc.wait(),
				]);
				if (generation !== this._generation || this._closed) {
					return {};
				}
				if (exitCode !== 0) {
					Zotero.debug(`ReadAloudEdge: edge-tts exited with ${exitCode}:\n${stderr}`, 1);
					return { error: _classifyFailure(stderr) };
				}
				let audio = await IOUtils.read(path);
				if (!audio.byteLength) {
					return { error: 'edge-tts-failed' };
				}
				let timestamps;
				if (withWords) {
					try {
						timestamps = _wordsToTimestamps(JSON.parse(stdout), text);
					}
					catch (e) {
						// The audio is still good; it just plays without word highlights
						Zotero.logError(e);
					}
				}
				return { audio, timestamps };
			}
			catch (e) {
				Zotero.logError(e);
				return { error: 'edge-tts-failed' };
			}
			finally {
				clearTimeout(timeout);
				this._procs.delete(proc);
				// The reader decodes the audio into memory, so the file is
				// done with as soon as it's been read
				await IOUtils.remove(path, { ignoreAbsent: true }).catch(e => Zotero.logError(e));
			}
		}

		killAll() {
			for (let proc of this._procs) {
				try {
					proc.kill();
				}
				catch {}
			}
			this._procs.clear();
		}

		/**
		 * Abandon every running job and delete whatever files they left.
		 * The session stays usable -- Read Aloud can be turned on again.
		 */
		async stop() {
			this._generation++;
			this.killAll();
			let dir = Ahafrog.ReadAloudEdge.getDirectory();
			try {
				if (!await IOUtils.exists(dir)) {
					return;
				}
				let prefix = PathUtils.join(dir, `${this.id}-`);
				for (let child of await IOUtils.getChildren(dir)) {
					if (child.startsWith(prefix)) {
						await IOUtils.remove(child, { ignoreAbsent: true });
					}
				}
			}
			catch (e) {
				Zotero.logError(e);
			}
		}

		async close() {
			this._closed = true;
			_sessions.delete(this);
			await this.stop();
		}
	}

	async function drain(pipe) {
		let result = '';
		let str;
		while ((str = await pipe.readString())) {
			result += str;
		}
		return result;
	}
};
