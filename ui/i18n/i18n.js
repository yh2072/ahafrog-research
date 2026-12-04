/*
	***** BEGIN LICENSE BLOCK *****

	Copyright © 2026 AhaFrog Research

	This file is part of AhaFrog Research.

	AhaFrog Research is free software: you can redistribute it and/or modify
	it under the terms of the GNU Affero General Public License as published by
	the Free Software Foundation, either version 3 of the License, or
	(at your option) any later version.

	***** END LICENSE BLOCK *****
*/

/**
 * One interface language everywhere.
 *
 * The app's language setting (Settings -> General -> Language, "Automatic"
 * follows the system) is Zotero.locale. Every embedded surface -- Coding,
 * Office, Draw, Canvas, Notes, Design Studio -- takes its language from here
 * rather than choosing its own, so a Chinese app never shows an English
 * toolbar and an English app never shows a Chinese one. Only two languages
 * are carried by the surfaces; any other app locale falls back to English.
 *
 * @namespace
 */
Ahafrog.AF = Ahafrog.AF || {};

Ahafrog.AF.I18n = new function () {
	/**
	 * The language the embedded surfaces speak: 'zh-CN' or 'en-US'.
	 * @return {String}
	 */
	this.surfaceLocale = function () {
		let locale = '';
		try {
			locale = Zotero.locale || '';
		}
		catch (e) {}
		return /^zh/i.test(locale) ? 'zh-CN' : 'en-US';
	};
	
	/**
	 * @return {Boolean}
	 */
	this.isChinese = function () {
		return this.surfaceLocale() == 'zh-CN';
	};
	
	/**
	 * Pick the variant for the surface language from { en, zh }.
	 * @param {{en: *, zh: *}} variants
	 * @return {*}
	 */
	this.pick = function (variants) {
		return this.isChinese() ? variants.zh : variants.en;
	};
};
