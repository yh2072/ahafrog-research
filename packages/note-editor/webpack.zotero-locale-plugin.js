let https = require('https');
let fs = require('fs');
let path = require('path');

const OUTPUT_PATH = path.resolve(__dirname, './locales');
const SIGNATURE_PATH = path.join(OUTPUT_PATH, '.signature');

// Static flag to ensure the plugin executes only once
let pluginActivated = false;

class ZoteroLocalePlugin {
	constructor(options) {
		this.files = options.files;
		this.locales = options.locales;
		this.commitHash = options.commitHash;
		// When set, locale files are read from this directory instead of being downloaded
		// from zotero/zotero at `commitHash`. Points at the containing checkout's
		// chrome/locale, so strings added for new editor features actually reach the
		// build -- and so the build doesn't depend on network access.
		this.localePath = options.localePath ? path.resolve(__dirname, options.localePath) : null;
	}

	getRepoURL() {
		return `https://raw.githubusercontent.com/zotero/zotero/${this.commitHash}/chrome/locale`;
	}

	async downloadFile(url, outputPath) {
		return new Promise((resolve, reject) => {
			let file = fs.createWriteStream(outputPath);
			https.get(url, (response) => {
				if (response.statusCode === 200) {
					response.pipe(file);
					file.on('finish', () => {
						file.close(resolve);
					});
				}
				else {
					reject(new Error(`Failed to download file (${response.statusCode}): ${url}`));
				}
			}).on('error', (err) => {
				fs.unlink(outputPath, () => reject(err));
			});
		});
	}

	// Identifies the current locale sources, so the cache below invalidates when they
	// change. In local mode that has to track file edits, not a commit hash.
	getSignature() {
		if (!this.localePath) {
			return this.commitHash;
		}
		let parts = [];
		for (let locale of this.locales) {
			for (let file of this.files) {
				let stats = fs.statSync(path.join(this.localePath, locale, 'zotero', file));
				parts.push(`${locale}/${file}:${stats.mtimeMs}:${stats.size}`);
			}
		}
		return `local:${parts.join('|')}`;
	}

	copyLocalFiles() {
		for (let locale of this.locales) {
			for (let file of this.files) {
				let source = path.join(this.localePath, locale, 'zotero', file);
				let localeDir = path.join(OUTPUT_PATH, locale);
				let outputFile = path.join(localeDir, file);
				fs.mkdirSync(localeDir, { recursive: true });
				console.log(`Copying ${source} -> ${outputFile}`);
				fs.copyFileSync(source, outputFile);
			}
		}
	}

	// Refreshes locale files if the sources have changed.
	async processFiles() {
		// Load the previous signature from the plain text .signature file
		let lastSignature = null;
		try {
			if (fs.existsSync(SIGNATURE_PATH)) {
				lastSignature = fs.readFileSync(SIGNATURE_PATH, 'utf8').trim(); // Read as plain text
			}
		}
		catch (err) {
			console.error('Error reading .signature file:', err);
		}

		let signature = this.getSignature();

		// If the sources have changed
		if (lastSignature !== signature) {
			console.log('Locale sources changed. Clearing and refreshing locale files...');

			// Remove and recreate the output directory
			try {
				if (fs.existsSync(OUTPUT_PATH)) {
					fs.rmSync(OUTPUT_PATH, { recursive: true, force: true });
					console.log(`Deleted existing locale directory: ${OUTPUT_PATH}`);
				}
				fs.mkdirSync(OUTPUT_PATH, { recursive: true });
				console.log(`Recreated locale directory: ${OUTPUT_PATH}`);
			}
			catch (err) {
				console.error('Error while resetting locale directory:', err);
				return;
			}

			if (this.localePath) {
				this.copyLocalFiles();
			}
			else {
				let repoUrl = this.getRepoURL();

				for (let locale of this.locales) {
					for (let file of this.files) {
						let url = `${repoUrl}/${locale}/zotero/${file}`;
						let localeDir = path.join(OUTPUT_PATH, locale);
						let outputFile = path.join(localeDir, file);

						// Ensure the directory exists
						fs.mkdirSync(localeDir, { recursive: true });

						// Download the file
						try {
							console.log(`Downloading ${url} -> ${outputFile}`);
							await this.downloadFile(url, outputFile);
						}
						catch (error) {
							console.error(`Failed to download ${url}:`, error.message);
							throw error;
						}
					}
				}
			}

			// Save the new signature in the .signature file as plain text
			try {
				fs.writeFileSync(SIGNATURE_PATH, signature, 'utf8');
				console.log(`Updated signature saved to ${SIGNATURE_PATH}`);
			}
			catch (err) {
				console.error('Error writing to .signature file:', err);
			}
		}
		else {
			console.log('No changes detected in locale sources. Skipping refresh.');
		}
	}

	apply(compiler) {
		// Prevent plugin from running multiple times
		if (pluginActivated) {
			return;
		}
		// Mark plugin as activated
		pluginActivated = true;
		// Hook into Webpack's lifecycle
		compiler.hooks.beforeRun.tapPromise('ZoteroLocalePlugin', async () => {
			console.log('ZoteroLocalePlugin is running...');
			await this.processFiles();
		});
	}
}

module.exports = ZoteroLocalePlugin;
