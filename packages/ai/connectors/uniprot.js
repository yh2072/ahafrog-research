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
    packages/connector-builtins/src/genes-proteins.ts @ b0e6516.

    ***** END LICENSE BLOCK *****
*/

// Parameter and field names are the databases' own wire format, not ours
/* eslint camelcase: ["error", { "properties": "never" }] */

/**
 * UniProtKB: what a protein is and does.
 *
 * The function comment is the reason to ask UniProt rather than the
 * literature -- a curated paragraph on what the protein does, which the
 * answer can quote.
 */
Ahafrog.AI.Connectors.UniProt = new function () {
	const SEARCH = 'https://rest.uniprot.org/uniprotkb/search';
	const FIELDS = 'accession,id,reviewed,protein_name,gene_names,organism_name,length,cc_function';
	// UniProt query syntax treats these as operators; a model-written name
	// containing one would change the query rather than be searched for
	const QUERY_SYNTAX = /["\\*?:()]/g;

	function _text(value) {
		return String(value || '').replace(QUERY_SYNTAX, ' ').trim();
	}

	function _record(entry) {
		let description = entry.proteinDescription || {};
		let name = (description.recommendedName
			&& description.recommendedName.fullName
			&& description.recommendedName.fullName.value)
			|| ((description.submissionNames || [])[0]
				&& description.submissionNames[0].fullName.value)
			|| entry.uniProtkbId;
		let gene = ((entry.genes || [])[0]
			&& entry.genes[0].geneName
			&& entry.genes[0].geneName.value) || '';
		let organism = (entry.organism && entry.organism.scientificName) || '';
		let fn = (entry.comments || [])
			.filter(comment => comment.commentType == 'FUNCTION')
			.flatMap(comment => (comment.texts || []).map(text => text.value))
			.join(' ');
		let reviewed = entry.entryType == 'UniProtKB reviewed (Swiss-Prot)';
		let length = entry.sequence && entry.sequence.length;
		return {
			id: entry.primaryAccession,
			title: [gene, name].filter(part => part).join(' -- ')
				+ (organism ? ` (${organism})` : ''),
			summary: [
				reviewed ? 'Reviewed (Swiss-Prot)' : 'Unreviewed (TrEMBL)',
				length ? `${length} aa` : '',
				fn
			].filter(part => part).join('. '),
			url: `https://www.uniprot.org/uniprotkb/${entry.primaryAccession}`
		};
	}

	Ahafrog.AI.Connectors.register([
		{
			id: 'uniprot.search',
			source: 'UniProt',
			description: 'Protein entries with their curated function, by gene symbol '
				+ 'or protein name. Reviewed (Swiss-Prot) entries first.',
			params: {
				gene: { type: 'string', description: 'exact gene symbol, e.g. EGFR' },
				protein_name: { type: 'string', description: 'protein name phrase' },
				organism_id: { type: 'integer', description: 'NCBI taxonomy id; human is 9606' }
			},
			requireOne: ['gene', 'protein_name'],
			async run(ctx, args) {
				let clauses = ['active:true'];
				if (args.gene) {
					clauses.push(`gene_exact:"${_text(args.gene)}"`);
				}
				if (args.protein_name) {
					clauses.push(`protein_name:"${_text(args.protein_name)}"`);
				}
				if (args.organism_id) {
					clauses.push(`organism_id:${args.organism_id}`);
				}
				let search = async (query) => {
					let data = await ctx.getJSON(SEARCH + '?query=' + encodeURIComponent(query)
						+ '&fields=' + FIELDS + '&format=json&size=5');
					return (data && data.results) || [];
				};
				// Reviewed only, unless there are none: for a well-studied
				// gene the TrEMBL entries are fragments that say nothing the
				// curated one doesn't. UniProt cannot sort on `reviewed`, and
				// annotation score does not reliably put Swiss-Prot first
				let query = clauses.join(' AND ');
				let results = await search(query + ' AND reviewed:true');
				if (!results.length) {
					results = await search(query);
				}
				return results.map(_record);
			}
		}
	]);
};
