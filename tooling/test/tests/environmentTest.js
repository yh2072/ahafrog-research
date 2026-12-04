"use strict";

// An app started from inside a Claude Code session inherits that session's
// environment and would hand it to everything it spawns
// (packages/ahafrog/environment.js).
describe("Ahafrog.Environment", function () {
	const PROBE = 'AHAFROG_ENV_TEST_PROBE';

	function subprocess() {
		return ChromeUtils.importESModule(
			'resource://gre/modules/Subprocess.sys.mjs').Subprocess;
	}

	afterEach(function () {
		Services.env.set(PROBE, '');
	});

	describe("which names it claims", function () {
		it("should claim the flag and the whole family, and nothing else", function () {
			let names = Ahafrog.Environment.sessionVarNames({
				CLAUDECODE: '1',
				CLAUDE_CODE_ENTRYPOINT: 'cli',
				CLAUDE_CODE_MESSAGING_TOKEN: 'secret',
				CLAUDE_CODE_USER_EMAIL: 'someone@example.com',
				// Not a session variable: the researcher's own, and clearing
				// it would break whatever they set it for
				CLAUDE_API_KEY: 'k',
				ANTHROPIC_API_KEY: 'k',
				PATH: '/usr/bin',
				HOME: '/home/x'
			});
			assert.sameMembers(names, [
				'CLAUDECODE',
				'CLAUDE_CODE_ENTRYPOINT',
				'CLAUDE_CODE_MESSAGING_TOKEN',
				'CLAUDE_CODE_USER_EMAIL'
			]);
		});

		it("should not fall over on nothing", function () {
			assert.deepEqual(Ahafrog.Environment.sessionVarNames(null), []);
			assert.deepEqual(Ahafrog.Environment.sessionVarNames({}), []);
		});
	});

	describe("what it can do to this process", function () {
		// This is the reason the Coding launch removes the names a second
		// time rather than trusting the scrub. nsIEnvironment has no way to
		// take a name out of the environment -- set(name, '') is as far as it
		// goes -- so whether the name survives is the platform's answer, not
		// ours, and the rest of the design rests on it. Asserted here so that
		// if a future platform does remove it, somebody is told.
		it("should empty a variable, and record whether the name survives", function () {
			Services.env.set(PROBE, 'something');
			assert.equal(subprocess().getEnvironment()[PROBE], 'something');

			Services.env.set(PROBE, '');
			let after = subprocess().getEnvironment();
			assert.notOk(after[PROBE], 'the value must be gone either way');
			// Record the platform's behaviour rather than assert a guess
			let kept = PROBE in after;
			Zotero.debug('Ahafrog.Environment: nsIEnvironment.set(name, "") '
				+ (kept ? 'empties the name, keeping it' : 'removes the name'));
		});

		it("should leave this process carrying no session value", function () {
			// scrub() ran when the module loaded; nothing since should have
			// put one back
			let env = subprocess().getEnvironment();
			let carrying = Ahafrog.Environment.sessionVarNames(env)
				.filter(name => env[name]);
			assert.deepEqual(carrying, [],
				'still carrying: ' + carrying.join(', '));
		});

		it("should be safe to run again", function () {
			assert.doesNotThrow(() => Ahafrog.Environment.scrub());
			let env = subprocess().getEnvironment();
			assert.deepEqual(
				Ahafrog.Environment.sessionVarNames(env).filter(n => env[n]), []);
		});
	});

	describe("what it hands a child", function () {
		it("should remove every name it claims, not just empty it", function () {
			Services.env.set('CLAUDE_CODE_TEST_ONLY', 'x');
			try {
				let removals = Ahafrog.Environment.removals();
				assert.property(removals, 'CLAUDE_CODE_TEST_ONLY');
				// null, not '' -- Subprocess removes a name whose value is
				// === null, and only removal satisfies a nested-session check
				assert.isNull(removals.CLAUDE_CODE_TEST_ONLY);
				for (let name of Object.keys(removals)) {
					assert.isNull(removals[name], name);
					assert.match(name, /^CLAUDE_?CODE/, name);
				}
			}
			finally {
				Services.env.set('CLAUDE_CODE_TEST_ONLY', '');
			}
		});

		it("should put those removals in what the Coding shell is started with", function () {
			Services.env.set('CLAUDE_CODE_TEST_ONLY', 'x');
			try {
				let env = Ahafrog.AI.Coding.Launch.childEnvironment();
				assert.isNull(env.CLAUDE_CODE_TEST_ONLY,
					'the shell would have inherited it');
				// The settings that were already there are still there
				assert.equal(env.VSCODE_SKIP_PRELAUNCH, '1');
				assert.isNull(env.ELECTRON_RUN_AS_NODE);
			}
			finally {
				Services.env.set('CLAUDE_CODE_TEST_ONLY', '');
			}
		});
	});
});
