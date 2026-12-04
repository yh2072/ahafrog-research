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
    packages/connector-builtins/src/genomes-ensembl.ts @ b0e6516.

    ***** END LICENSE BLOCK *****
*/

// Parameter and field names are the databases' own wire format, not ours
/* eslint camelcase: ["error", { "properties": "never" }] */

/**
 * Ensembl: where a gene or variant sits in the genome, and what a variant
 * does.
 */
Ahafrog.AI.Connectors.Ensembl = new function () {
	const BASE = 'https://rest.ensembl.org';
	// Ensembl picks its reply format from content-type, and answers in HTML
	// without it
	const JSON_FORMAT = 'content-type=application/json';

	function _species(value) {
		let species = String(value || 'homo_sapiens').trim().toLowerCase();
		return species.replace(/\s+/g, '_');
	}

	Ahafrog.AI.Connectors.register([
		{
			id: 'ensembl.gene',
			source: 'Ensembl',
			description: 'A gene by symbol: Ensembl ID, description, biotype and '
				+ 'genomic location on the current assembly.',
			params: {
				symbol: { type: 'string', description: 'gene symbol, e.g. BRAF' },
				species: { type: 'string', description: 'defaults to homo_sapiens' }
			},
			required: ['symbol'],
			async run(ctx, args) {
				let species = _species(args.species);
				// An unknown symbol is a 400 here, not a 404
				let gene = await ctx.getJSON(`${BASE}/lookup/symbol/${species}/`
					+ `${encodeURIComponent(args.symbol)}?${JSON_FORMAT}`, { missingOK: [400, 404] });
				if (!gene || !gene.id) {
					return [];
				}
				let speciesPath = species.charAt(0).toUpperCase() + species.slice(1);
				return [{
					id: gene.id,
					title: `${gene.display_name || args.symbol} (${gene.id})`,
					summary: [
						String(gene.description || '').replace(/\s*\[Source:[^\]]*\]/, ''),
						gene.biotype ? gene.biotype.replace(/_/g, ' ') : '',
						`chr${gene.seq_region_name}:${gene.start}-${gene.end}`
							+ ` (${gene.strand < 0 ? '-' : '+'} strand, ${gene.assembly_name})`
					].filter(part => part).join('. '),
					url: `https://www.ensembl.org/${speciesPath}/Gene/Summary?g=${gene.id}`
				}];
			}
		},
		{
			id: 'ensembl.variant',
			source: 'Ensembl',
			description: 'A human variant by rsID: location, alleles, most severe '
				+ 'consequence, minor allele frequency and clinical significance.',
			params: {
				rs_id: { type: 'string', description: 'dbSNP id, e.g. rs7412' }
			},
			required: ['rs_id'],
			async run(ctx, args) {
				let id = String(args.rs_id).trim();
				if (!/^rs\d+$/i.test(id)) {
					return [];
				}
				let variant = await ctx.getJSON(`${BASE}/variation/human/${id}?${JSON_FORMAT}`,
					{ missingOK: [400, 404] });
				if (!variant || !variant.name) {
					return [];
				}
				let mapping = (variant.mappings || [])[0] || {};
				return [{
					id: variant.name,
					title: `${variant.name}`
						+ (mapping.location ? ` (chr${mapping.location}, ${mapping.allele_string})` : ''),
					summary: [
						(variant.most_severe_consequence || '').replace(/_/g, ' '),
						variant.MAF !== null && variant.MAF !== undefined
							? `MAF ${variant.MAF} (${variant.minor_allele})`
							: '',
						(variant.clinical_significance || []).length
							? `clinical significance: ${variant.clinical_significance.join(', ')}`
							: ''
					].filter(part => part).join('. '),
					url: `https://www.ensembl.org/Homo_sapiens/Variation/Explore?v=${variant.name}`
				}];
			}
		}
	]);
};
