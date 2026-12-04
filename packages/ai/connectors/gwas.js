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

    You should have received a copy of the GNU Affero General Public License
    along with Zotero.  If not, see <http://www.gnu.org/licenses/>.

    Portions adapted from AIPOCH Open-Science (Apache-2.0),
    packages/connector-builtins/src/humangenetics-gwas.ts @ b0e6516.

    ***** END LICENSE BLOCK *****
*/

// Parameter and field names are the databases' own wire format, not ours
/* eslint camelcase: ["error", { "properties": "never" }] */

/**
 * GWAS Catalog: published genome-wide associations between variants and
 * traits, strongest first.
 *
 * Each association carries its PubMed ID, so a record here leads straight
 * back to a paper the user can add to the library.
 */
Ahafrog.AI.Connectors.GWAS = new function () {
	const BASE = 'https://www.ebi.ac.uk/gwas/rest/api/v2';

	/**
	 * The catalogue's p_value underflows to 0 for the strongest hits
	 * (PCSK9 has 3e-1364); mantissa and exponent are exact.
	 */
	this.pValue = function (association) {
		if (Number.isFinite(association.pvalue_mantissa)
				&& Number.isFinite(association.pvalue_exponent)) {
			return `${association.pvalue_mantissa}e${association.pvalue_exponent}`;
		}
		return association.p_value !== undefined ? String(association.p_value) : '';
	};

	function _record(association) {
		let rsIDs = (association.snp_allele || [])
			.map(allele => allele.rs_id)
			.filter(id => id);
		let traits = (association.efo_traits || [])
			.map(trait => trait.efo_trait)
			.filter(trait => trait);
		let effect = association.or_value && association.or_value != '-'
			? `OR ${association.or_value}`
			: (association.beta && association.beta != '-' ? `beta ${association.beta}` : '');
		return {
			id: String(association.association_id),
			title: `${rsIDs.join(', ') || 'variant'} -- `
				+ ((association.reported_trait || []).join(', ') || traits.join(', ')),
			summary: [
				`p = ${this.pValue(association)}`,
				effect,
				(association.mapped_genes || []).length
					? `mapped genes: ${association.mapped_genes.join(', ')}`
					: '',
				association.first_author
					? `${association.first_author}, PMID ${association.pubmed_id}`
					: '',
				association.accession_id
			].filter(part => part).join('. '),
			url: rsIDs.length
				? `https://www.ebi.ac.uk/gwas/variants/${rsIDs[0]}`
				: `https://www.ebi.ac.uk/gwas/studies/${association.accession_id}`
		};
	}

	async function _associations(ctx, param, value) {
		let data = await ctx.getJSON(`${BASE}/associations?${param}=${encodeURIComponent(value)}`
			+ '&size=5&sort=p_value&direction=asc');
		return ((data && data._embedded && data._embedded.associations) || [])
			.map(association => _record.call(this, association));
	}

	/**
	 * Pick the ontology term a plain trait name means.
	 *
	 * The catalogue's trait search is a label substring match, so "coronary"
	 * returns "intermediate coronary syndrome" before anything general. An
	 * exact label wins; otherwise the shortest label containing the query is
	 * the least specific one, which is closest to what was asked.
	 */
	this.pickTrait = function (traits, query) {
		let wanted = String(query).trim().toLowerCase();
		let labelled = traits.filter(trait => trait.efo_trait && trait.efo_id);
		return labelled.find(trait => trait.efo_trait.toLowerCase() == wanted)
			|| labelled
				.filter(trait => trait.efo_trait.toLowerCase().includes(wanted))
				.sort((a, b) => a.efo_trait.length - b.efo_trait.length)[0]
			|| labelled[0]
			|| null;
	};

	Ahafrog.AI.Connectors.register([
		{
			id: 'gwas.gene',
			source: 'GWAS Catalog',
			description: 'Strongest published GWAS associations for variants mapped to a gene.',
			params: {
				gene_symbol: { type: 'string', description: 'HGNC symbol, uppercase, e.g. PCSK9' }
			},
			required: ['gene_symbol'],
			run: (ctx, args) => _associations.call(this, ctx, 'mapped_gene', args.gene_symbol)
		},
		{
			id: 'gwas.trait',
			source: 'GWAS Catalog',
			description: 'Strongest published GWAS associations for a disease or trait.',
			params: {
				trait: { type: 'string', description: 'disease or trait name, e.g. type 2 diabetes' }
			},
			required: ['trait'],
			run: async (ctx, args) => {
				let data = await ctx.getJSON(`${BASE}/efo-traits?trait=`
					+ encodeURIComponent(args.trait) + '&size=50');
				let trait = this.pickTrait(
					(data && data._embedded && data._embedded.efo_traits) || [],
					args.trait
				);
				return trait ? _associations.call(this, ctx, 'efo_id', trait.efo_id) : [];
			}
		}
	]);
};
