"use strict";

describe("Ahafrog.AI.Connectors", function () {
	var stubs = [];

	afterEach(function () {
		stubs.forEach(s => s.restore());
		stubs = [];
	});

	function stub(object, method, behaviour) {
		let s = sinon.stub(object, method);
		behaviour(s);
		stubs.push(s);
		return s;
	}

	/**
	 * Answer Zotero.HTTP.request by URL. Each route is [RegExp, body], where
	 * body is an object (sent as JSON) or an Error to throw.
	 */
	function serve(routes) {
		return stub(Zotero.HTTP, 'request', s => s.callsFake(async (method, url) => {
			for (let [pattern, body] of routes) {
				if (pattern.test(url)) {
					if (body instanceof Error) {
						throw body;
					}
					return { responseText: JSON.stringify(body) };
				}
			}
			throw new Error(`unexpected request: ${url}`);
		}));
	}

	function statusError(status) {
		return new Zotero.HTTP.UnexpectedStatusException(
			{ status, statusText: '', responseText: '', getAllResponseHeaders: () => '' },
			'https://example.org',
			`HTTP ${status}`
		);
	}

	describe("registered tools", function () {
		it("include the five databases", function () {
			let sources = new Set(Ahafrog.AI.Connectors.list().map(tool => tool.source));
			for (let source of ['UniProt', 'ChEMBL', 'ClinicalTrials.gov', 'GWAS Catalog', 'Ensembl']) {
				assert.isTrue(sources.has(source), source);
			}
		});

		it("are described for the planner with their parameters", function () {
			let text = Ahafrog.AI.Connectors.describe();
			assert.include(text, 'uniprot.search [UniProt]');
			assert.include(text, 'gene_symbol (string, required)');
			assert.include(text, 'at least one of: gene, protein_name');
		});
	});

	describe("checkArgs", function () {
		let tool = () => Ahafrog.AI.Connectors.get('uniprot.search');

		it("accepts arguments that match the spec", function () {
			assert.isNull(Ahafrog.AI.Connectors.checkArgs(tool(), { gene: 'EGFR', organism_id: 9606 }));
		});

		it("refuses an argument the tool does not have", function () {
			assert.include(Ahafrog.AI.Connectors.checkArgs(tool(), { gene: 'EGFR', limit: 5 }), 'limit');
		});

		it("refuses a number written as text", function () {
			assert.include(
				Ahafrog.AI.Connectors.checkArgs(tool(), { gene: 'EGFR', organism_id: '9606' }),
				'integer'
			);
		});

		it("requires one of the alternatives", function () {
			assert.include(Ahafrog.AI.Connectors.checkArgs(tool(), { organism_id: 9606 }), 'one of');
		});

		it("checks enums", function () {
			let trials = Ahafrog.AI.Connectors.get('clinicaltrials.search');
			assert.isNotNull(Ahafrog.AI.Connectors.checkArgs(trials, {
				condition: 'asthma', status: 'recruiting'
			}));
		});
	});

	describe("parsePlan", function () {
		it("reads an array wrapped in a code fence", function () {
			let calls = Ahafrog.AI.Connectors.parsePlan(
				'```json\n[{"tool": "chembl.target_drugs", "args": {"gene_symbol": "EGFR"}}]\n```'
			);
			assert.deepEqual(calls, [{ tool: 'chembl.target_drugs', args: { gene_symbol: 'EGFR' } }]);
		});

		it("drops a call to an unknown tool or with bad arguments, keeping the rest", function () {
			let calls = Ahafrog.AI.Connectors.parsePlan(JSON.stringify([
				{ tool: 'pubchem.search', args: { name: 'x' } },
				{ tool: 'ensembl.gene', args: {} },
				{ tool: 'ensembl.gene', args: { symbol: 'BRAF' } }
			]));
			assert.deepEqual(calls.map(c => c.tool), ['ensembl.gene']);
		});

		it("drops duplicates and caps the number of calls", function () {
			let call = { tool: 'gwas.gene', args: { gene_symbol: 'PCSK9' } };
			let calls = Ahafrog.AI.Connectors.parsePlan(JSON.stringify([
				call,
				call,
				{ tool: 'gwas.gene', args: { gene_symbol: 'APOE' } },
				{ tool: 'gwas.gene', args: { gene_symbol: 'LDLR' } },
				{ tool: 'gwas.gene', args: { gene_symbol: 'APOB' } }
			]));
			assert.lengthOf(calls, 3);
			assert.equal(calls[1].args.gene_symbol, 'APOE');
		});

		it("returns no calls for prose or an empty array", function () {
			assert.deepEqual(Ahafrog.AI.Connectors.parsePlan('No lookups needed.'), []);
			assert.deepEqual(Ahafrog.AI.Connectors.parsePlan('[]'), []);
		});
	});

	describe("call", function () {
		it("refuses bad arguments before any request", async function () {
			let request = serve([]);
			let error;
			try {
				await Ahafrog.AI.Connectors.call('ensembl.gene', {});
			}
			catch (e) {
				error = e;
			}
			assert.include(String(error), 'symbol');
			assert.isFalse(request.called);
		});

		it("cancels an in-flight request when the caller aborts", async function () {
			let cancelled = false;
			stub(Zotero.HTTP, 'request', s => s.callsFake((method, url, options) => {
				return new Promise((resolve, reject) => {
					options.cancellerReceiver(() => {
						cancelled = true;
						reject(new Zotero.HTTP.CancelledException());
					});
				});
			}));
			let controller = new AbortController();
			let call = Ahafrog.AI.Connectors.call('ensembl.gene', { symbol: 'BRAF' }, {
				signal: controller.signal
			});
			controller.abort();
			let error;
			try {
				await call;
			}
			catch (e) {
				error = e;
			}
			assert.isTrue(cancelled);
			assert.instanceOf(error, Zotero.HTTP.CancelledException);
		});

		it("does not retry a 429 inside Zotero.HTTP", async function () {
			let request = serve([[/ensembl/, statusError(429)]]);
			try {
				await Ahafrog.AI.Connectors.call('ensembl.gene', { symbol: 'BRAF' });
			}
			catch {}
			assert.isTrue(request.firstCall.args[2].noRetryOnThrottle);
		});
	});

	describe("consult", function () {
		// Off in the test profile (runtests.sh), and reset to that after every
		// test; these are the tests of it
		beforeEach(function () {
			Zotero.Prefs.set('ai.connectors.enabled', true);
		});

		it("asks nothing, not even the planner, when switched off", async function () {
			Zotero.Prefs.set('ai.connectors.enabled', false);
			let plan = sinon.spy(Ahafrog.AI.Connectors, 'plan');
			try {
				assert.deepEqual(await Ahafrog.AI.Connectors.consult('What does BRAF do?'), []);
				assert.isFalse(plan.called);
			}
			finally {
				plan.restore();
			}
		});

		it("keeps the records of databases that answered when another fails", async function () {
			stub(Ahafrog.AI.Provider, 'chat', s => s.resolves(JSON.stringify([
				{ tool: 'ensembl.gene', args: { symbol: 'BRAF' } },
				{ tool: 'uniprot.search', args: { gene: 'BRAF' } }
			])));
			serve([
				[/rest\.ensembl\.org/, {
					id: 'ENSG00000157764', display_name: 'BRAF', description: 'B-Raf',
					biotype: 'protein_coding', seq_region_name: '7', start: 1, end: 2,
					strand: -1, assembly_name: 'GRCh38'
				}],
				[/uniprot/, new Error('offline')]
			]);

			let records = await Ahafrog.AI.Connectors.consult('What does BRAF do?');
			assert.deepEqual(records.map(r => r.source), ['Ensembl']);
		});

		it("returns no records when planning fails", async function () {
			stub(Ahafrog.AI.Provider, 'chat', s => s.rejects(new Error('no key')));
			assert.deepEqual(await Ahafrog.AI.Connectors.consult('anything'), []);
		});
	});

	describe("UniProt", function () {
		let entry = {
			primaryAccession: 'P00533',
			uniProtkbId: 'EGFR_HUMAN',
			entryType: 'UniProtKB reviewed (Swiss-Prot)',
			proteinDescription: {
				recommendedName: { fullName: { value: 'Epidermal growth factor receptor' } }
			},
			genes: [{ geneName: { value: 'EGFR' } }],
			organism: { scientificName: 'Homo sapiens' },
			sequence: { length: 1210 },
			comments: [{ commentType: 'FUNCTION', texts: [{ value: 'Receptor tyrosine kinase.' }] }]
		};

		it("shapes an entry into a record with its function", async function () {
			serve([[/reviewed%3Atrue/, { results: [entry] }]]);
			let [record] = await Ahafrog.AI.Connectors.call('uniprot.search', { gene: 'EGFR' });
			assert.equal(record.id, 'P00533');
			assert.equal(record.title, 'EGFR -- Epidermal growth factor receptor (Homo sapiens)');
			assert.include(record.summary, 'Receptor tyrosine kinase.');
			assert.equal(record.url, 'https://www.uniprot.org/uniprotkb/P00533');
		});

		it("falls back to unreviewed entries when there is no reviewed one", async function () {
			let request = serve([
				[/reviewed%3Atrue/, { results: [] }],
				[/uniprotkb\/search/, { results: [{ ...entry, entryType: 'UniProtKB unreviewed (TrEMBL)' }] }]
			]);
			let records = await Ahafrog.AI.Connectors.call('uniprot.search', { gene: 'EGFR' });
			assert.equal(request.callCount, 2);
			assert.include(records[0].summary, 'Unreviewed');
		});

		it("keeps query syntax in a name from becoming an operator", async function () {
			let request = serve([[/uniprot/, { results: [] }]]);
			await Ahafrog.AI.Connectors.call('uniprot.search', { protein_name: 'kinase" OR "x' });
			let query = decodeURIComponent(request.firstCall.args[1].match(/query=([^&]*)/)[1]);
			assert.notInclude(query, '" OR "');
		});
	});

	describe("ChEMBL", function () {
		it("finds the drugs on a target, one row per drug, with names", async function () {
			serve([
				[/target\.json/, { targets: [{ target_chembl_id: 'CHEMBL203', pref_name: 'EGFR' }] }],
				[/mechanism\.json/, { mechanisms: [
					{ molecule_chembl_id: 'CHEMBL939', mechanism_of_action: 'EGFR inhibitor',
						action_type: 'INHIBITOR', max_phase: 4 },
					{ molecule_chembl_id: 'CHEMBL939', mechanism_of_action: 'EGFR inhibitor',
						action_type: 'INHIBITOR', max_phase: 4 }
				] }],
				[/molecule\.json/, { molecules: [
					{ molecule_chembl_id: 'CHEMBL939', pref_name: 'GEFITINIB', max_phase: '4.0',
						first_approval: 2003 }
				] }]
			]);
			let records = await Ahafrog.AI.Connectors.call('chembl.target_drugs', { gene_symbol: 'EGFR' });
			assert.lengthOf(records, 1);
			assert.equal(records[0].title, 'GEFITINIB -> EGFR');
			assert.include(records[0].summary, 'approved');
			assert.include(records[0].summary, 'first approved 2003');
		});

		it("adds the mechanism to the best compound match", async function () {
			serve([
				[/molecule\.json/, { molecules: [
					{ molecule_chembl_id: 'CHEMBL939', pref_name: 'GEFITINIB', max_phase: '4.0',
						molecule_type: 'Small molecule', molecule_properties: { full_molformula: 'C22H24ClFN4O3' } }
				] }],
				[/mechanism\.json/, { mechanisms: [
					{ mechanism_of_action: 'Epidermal growth factor receptor erbB1 inhibitor' }
				] }]
			]);
			let [record] = await Ahafrog.AI.Connectors.call('chembl.compound', { name: 'gefitinib' });
			assert.include(record.summary, 'Mechanism: Epidermal growth factor receptor erbB1 inhibitor');
		});
	});

	describe("ClinicalTrials.gov", function () {
		it("shapes a study into a record", async function () {
			serve([[/clinicaltrials\.gov/, { studies: [{ protocolSection: {
				identificationModule: { nctId: 'NCT07073365', briefTitle: 'BOOST Trial' },
				statusModule: { overallStatus: 'RECRUITING', startDateStruct: { date: '2025-07-01' } },
				designModule: { phases: ['PHASE2'], enrollmentInfo: { count: 70 } },
				conditionsModule: { conditions: ['NSCLC'] },
				armsInterventionsModule: { interventions: [{ name: 'Osimertinib' }] },
				sponsorCollaboratorsModule: { leadSponsor: { name: 'A Hospital' } }
			} }] }]]);
			let [record] = await Ahafrog.AI.Connectors.call('clinicaltrials.search', {
				condition: 'lung cancer'
			});
			assert.equal(record.url, 'https://clinicaltrials.gov/study/NCT07073365');
			assert.include(record.summary, 'recruiting. phase2. NSCLC');
			assert.include(record.summary, '70 participants');
		});
	});

	describe("GWAS Catalog", function () {
		it("keeps an underflowed p-value exact", function () {
			assert.equal(Ahafrog.AI.Connectors.GWAS.pValue({
				p_value: 0, pvalue_mantissa: 3, pvalue_exponent: -1364
			}), '3e-1364');
		});

		it("picks an exact trait label, else the least specific match", function () {
			let traits = [
				{ efo_id: 'A', efo_trait: 'intermediate coronary syndrome' },
				{ efo_id: 'B', efo_trait: 'coronary artery disease' },
				{ efo_id: 'C', efo_trait: 'coronary atherosclerosis' }
			];
			assert.equal(Ahafrog.AI.Connectors.GWAS.pickTrait(traits, 'Coronary artery disease').efo_id, 'B');
			assert.equal(Ahafrog.AI.Connectors.GWAS.pickTrait(traits, 'coronary').efo_id, 'B');
		});

		it("shapes an association with its paper", async function () {
			serve([[/associations/, { _embedded: { associations: [{
				association_id: 101326235, p_value: 0, pvalue_mantissa: 3, pvalue_exponent: -1364,
				beta: '-', or_value: null, mapped_genes: ['PCSK9'],
				reported_trait: ['LDL cholesterol levels'], snp_allele: [{ rs_id: 'rs11591147' }],
				first_author: 'Graham SE', pubmed_id: '34887591', accession_id: 'GCST90239655'
			}] } }]]);
			let [record] = await Ahafrog.AI.Connectors.call('gwas.gene', { gene_symbol: 'PCSK9' });
			assert.equal(record.title, 'rs11591147 -- LDL cholesterol levels');
			assert.include(record.summary, 'p = 3e-1364');
			assert.include(record.summary, 'PMID 34887591');
			assert.notInclude(record.summary, 'beta -');
		});
	});

	describe("Ensembl", function () {
		it("treats an unknown symbol as no record, not a failure", async function () {
			serve([[/ensembl/, statusError(400)]]);
			assert.deepEqual(await Ahafrog.AI.Connectors.call('ensembl.gene', { symbol: 'NOTAGENE' }), []);
		});

		it("shapes a variant", async function () {
			serve([[/variation\/human\/rs7412/, {
				name: 'rs7412', most_severe_consequence: 'missense_variant', MAF: null,
				clinical_significance: ['pathogenic'],
				mappings: [{ location: '19:44908822-44908822', allele_string: 'C/T' }]
			}]]);
			let [record] = await Ahafrog.AI.Connectors.call('ensembl.variant', { rs_id: 'rs7412' });
			assert.equal(record.title, 'rs7412 (chr19:44908822-44908822, C/T)');
			assert.equal(record.summary, 'missense variant. clinical significance: pathogenic');
		});
	});
});
