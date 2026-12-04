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
    packages/connector-builtins/src/chembl.ts @ b0e6516.

    ***** END LICENSE BLOCK *****
*/

// Parameter and field names are the databases' own wire format, not ours
/* eslint camelcase: ["error", { "properties": "never" }] */

/**
 * ChEMBL: compounds, their clinical stage, and what they act on.
 *
 * Two directions, because questions come both ways: "how does gefitinib
 * work" starts from a compound, "what drugs target EGFR" from a target.
 */
Ahafrog.AI.Connectors.ChEMBL = new function () {
	const BASE = 'https://www.ebi.ac.uk/chembl/api/data';
	// Mechanism rows per target to read before picking drugs: EGFR alone has
	// ~90, many repeating a molecule, and the approved ones sort first
	const MECHANISM_WINDOW = 40;

	function _url(path, params) {
		let query = Object.entries(params)
			.filter(([, value]) => value !== undefined && value !== null && value !== '')
			.map(([key, value]) => `${key}=${encodeURIComponent(value)}`)
			.join('&');
		return `${BASE}${path}?${query}`;
	}

	/**
	 * ChEMBL's max_phase is a string like "4.0" on molecules and a number on
	 * mechanisms; 4 is approved.
	 */
	function _phase(value) {
		let phase = parseFloat(value);
		if (!Number.isFinite(phase)) {
			return 'preclinical';
		}
		return phase >= 4 ? 'approved' : `phase ${Math.floor(phase)}`;
	}

	function _compoundURL(id) {
		return `https://www.ebi.ac.uk/chembl/explore/compound/${id}`;
	}

	async function _mechanisms(ctx, params) {
		let data = await ctx.getJSON(_url('/mechanism.json', {
			...params, limit: MECHANISM_WINDOW, order_by: '-max_phase'
		}));
		return (data && data.mechanisms) || [];
	}

	Ahafrog.AI.Connectors.register([
		{
			id: 'chembl.compound',
			source: 'ChEMBL',
			description: 'A compound or drug by name: clinical stage, first approval, '
				+ 'formula, and its mechanism of action.',
			params: {
				name: { type: 'string', description: 'compound or drug name, e.g. gefitinib' }
			},
			required: ['name'],
			async run(ctx, args) {
				let search = params => ctx.getJSON(_url('/molecule.json', { ...params, limit: 3 }));
				let data = await search({
					molecule_synonyms__molecule_synonym__icontains: args.name
				});
				if (!data || !(data.molecules || []).length) {
					data = await search({ pref_name__icontains: args.name });
				}
				let molecules = (data && data.molecules) || [];
				if (!molecules.length) {
					return [];
				}
				// Mechanism for the best match only: one more request, and the
				// other matches are usually salts or near-namesakes
				let top = molecules[0];
				let mechanisms = [];
				try {
					mechanisms = await _mechanisms(ctx, {
						molecule_chembl_id: top.molecule_chembl_id
					});
				}
				catch (e) {
					Zotero.debug(`AI: ChEMBL mechanism lookup failed: ${e}`, 2);
				}
				return molecules.map((molecule, i) => {
					let properties = molecule.molecule_properties || {};
					let actions = i == 0
						? [...new Set(mechanisms.map(m => m.mechanism_of_action))]
						: [];
					return {
						id: molecule.molecule_chembl_id,
						title: molecule.pref_name || molecule.molecule_chembl_id,
						summary: [
							molecule.molecule_type,
							_phase(molecule.max_phase),
							molecule.first_approval ? `first approved ${molecule.first_approval}` : '',
							properties.full_molformula,
							actions.length ? `Mechanism: ${actions.join('; ')}` : ''
						].filter(part => part).join('. '),
						url: _compoundURL(molecule.molecule_chembl_id)
					};
				});
			}
		},
		{
			id: 'chembl.target_drugs',
			source: 'ChEMBL',
			description: 'Drugs and clinical candidates acting on a target, most advanced '
				+ 'first, with how each acts (inhibitor, agonist, ...).',
			params: {
				gene_symbol: { type: 'string', description: 'target gene symbol, e.g. EGFR' },
				organism: { type: 'string', description: 'defaults to Homo sapiens' }
			},
			required: ['gene_symbol'],
			async run(ctx, args) {
				let targets = await ctx.getJSON(_url('/target.json', {
					target_components__target_component_synonyms__component_synonym__iexact:
						args.gene_symbol,
					organism: args.organism || 'Homo sapiens',
					target_type: 'SINGLE PROTEIN',
					limit: 1
				}));
				let target = ((targets && targets.targets) || [])[0];
				if (!target) {
					return [];
				}
				let mechanisms = await _mechanisms(ctx, {
					target_chembl_id: target.target_chembl_id
				});
				// One row per drug: a drug with several mechanism rows (salt
				// forms, several indications) is still one answer
				let byMolecule = new Map();
				for (let mechanism of mechanisms) {
					let id = mechanism.parent_molecule_chembl_id || mechanism.molecule_chembl_id;
					if (id && !byMolecule.has(id)) {
						byMolecule.set(id, mechanism);
					}
				}
				let ids = [...byMolecule.keys()].slice(0, 5);
				if (!ids.length) {
					return [];
				}
				let molecules = await ctx.getJSON(_url('/molecule.json', {
					molecule_chembl_id__in: ids.join(','),
					only: 'molecule_chembl_id,pref_name,max_phase,first_approval',
					limit: ids.length
				}));
				let names = new Map(((molecules && molecules.molecules) || [])
					.map(molecule => [molecule.molecule_chembl_id, molecule]));
				return ids.map((id) => {
					let mechanism = byMolecule.get(id);
					let molecule = names.get(id) || {};
					return {
						id,
						title: `${molecule.pref_name || id} -> ${target.pref_name}`,
						summary: [
							mechanism.mechanism_of_action,
							(mechanism.action_type || '').toLowerCase(),
							_phase(molecule.max_phase !== undefined
								? molecule.max_phase
								: mechanism.max_phase),
							molecule.first_approval ? `first approved ${molecule.first_approval}` : ''
						].filter(part => part).join('. '),
						url: _compoundURL(id)
					};
				});
			}
		}
	]);
};
