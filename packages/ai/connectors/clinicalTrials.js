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
    packages/connector-builtins/src/clinical-trials.ts @ b0e6516.

    ***** END LICENSE BLOCK *****
*/

/**
 * ClinicalTrials.gov: registered trials, which run years ahead of the papers
 * that report them.
 */
Ahafrog.AI.Connectors.ClinicalTrials = new function () {
	const STUDIES = 'https://clinicaltrials.gov/api/v2/studies';
	// The v2 API returns only these pieces of each record, keeping the reply
	// small; it accepts piece names in place of full field paths
	const FIELDS = [
		'NCTId',
		'BriefTitle',
		'OverallStatus',
		'Phase',
		'Condition',
		'InterventionName',
		'LeadSponsorName',
		'StartDate',
		'EnrollmentCount'
	].join('|');
	const STATUSES = [
		'NOT_YET_RECRUITING',
		'RECRUITING',
		'ENROLLING_BY_INVITATION',
		'ACTIVE_NOT_RECRUITING',
		'COMPLETED',
		'SUSPENDED',
		'TERMINATED',
		'WITHDRAWN'
	];

	function _record(study) {
		let p = study.protocolSection || {};
		let id = (p.identificationModule || {}).nctId;
		let status = p.statusModule || {};
		let design = p.designModule || {};
		let interventions = ((p.armsInterventionsModule || {}).interventions || [])
			.map(intervention => intervention.name)
			.filter(name => name);
		return {
			id,
			title: (p.identificationModule || {}).briefTitle || id,
			summary: [
				(status.overallStatus || '').toLowerCase().replace(/_/g, ' '),
				(design.phases || []).join('/').toLowerCase().replace(/_/g, ' '),
				((p.conditionsModule || {}).conditions || []).join(', '),
				interventions.length ? `Interventions: ${interventions.join(', ')}` : '',
				(p.sponsorCollaboratorsModule || {}).leadSponsor
					? `Sponsor: ${p.sponsorCollaboratorsModule.leadSponsor.name}`
					: '',
				status.startDateStruct ? `started ${status.startDateStruct.date}` : '',
				design.enrollmentInfo ? `${design.enrollmentInfo.count} participants` : ''
			].filter(part => part).join('. '),
			url: `https://clinicaltrials.gov/study/${id}`
		};
	}

	Ahafrog.AI.Connectors.register([
		{
			id: 'clinicaltrials.search',
			source: 'ClinicalTrials.gov',
			description: 'Registered clinical trials by condition and/or intervention, '
				+ 'with status, phase, sponsor and size.',
			params: {
				condition: { type: 'string', description: 'disease or condition' },
				intervention: { type: 'string', description: 'drug, device or procedure' },
				status: { type: 'string', enum: STATUSES, description: 'overall status' }
			},
			requireOne: ['condition', 'intervention'],
			async run(ctx, args) {
				let params = { pageSize: '5', fields: FIELDS };
				if (args.condition) {
					params['query.cond'] = args.condition;
				}
				if (args.intervention) {
					params['query.intr'] = args.intervention;
				}
				if (args.status) {
					params['filter.overallStatus'] = args.status;
				}
				let data = await ctx.getJSON(`${STUDIES}?${new URLSearchParams(params)}`);
				return ((data && data.studies) || []).map(_record);
			}
		}
	]);
};
