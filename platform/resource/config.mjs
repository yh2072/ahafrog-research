export var ZOTERO_CONFIG = {
	// The app's own identity. Changing this is what makes installed plugins
	// resolve against this app instead of Zotero's: see APP_ID in
	// dist/app/config.sh, which dist/app/scripts/fetch_xulrunner patches into
	// the runtime's add-on manager, and which keeps accepting plugins that
	// target zotero@zotero.org so the Zotero plugin ecosystem still installs.
	GUID: 'research@ahafrog.com',
	ID: 'zotero', // used for db filename, etc.
	// What the app calls itself in the sentences a person reads: "Welcome to
	// X", "X must be restarted", "your X data directory". Every remaining use
	// of CLIENT_NAME is one of those -- nothing negotiates on it, and the data
	// directory moved to DATA_DIR_NAME below, so this is now purely a name.
	//
	// It said 'Zotero' until this commit, which meant the app introduced
	// itself to its user as Zotero. AGPL-3.0 grants the code; it grants
	// nothing about the name, which is Zotero's trademark. Factual references
	// to upstream stay and should: the About box says this is built on Zotero,
	// "Zotero RDF" is a file format, and the connector really is theirs.
	CLIENT_NAME: 'AhaFrog-Research',
	// The default data directory, ~/<DATA_DIR_NAME>. Split out of CLIENT_NAME
	// because the two wants are opposite ones: the connector strings should say
	// Zotero, and the directory must NOT, or a stranger who installs this and
	// already has Zotero gets an app that opens their real library and
	// migrates its schema out from under the client that owns it.
	//
	// Changing this does not move an existing directory. Anyone already on
	// ~/Zotero keeps it by pointing Settings -> Advanced at it, or by starting
	// with `-datadir /path`. Adopting it automatically was considered and
	// rejected: the only available marker (ahafrog-ledger.sqlite) is written
	// lazily, so it is absent for a fork user who never opened an AI feature
	// and the guess would have to be made on a plain Zotero library.
	DATA_DIR_NAME: 'AhaFrog-Research',
	// What the product calls itself to a person. This is the brand; every
	// user-visible string should interpolate DISPLAY_NAME (via
	// Zotero.displayName) rather than hardcoding either name.
	DISPLAY_NAME: 'AhaFrog-Research',
	DOMAIN_NAME: 'research.ahafrog.com',
	PRODUCER: 'AhaFrog',
	PRODUCER_URL: 'https://research.ahafrog.com/',

	// -- The data namespace, which is NOT a server ------------------------
	//
	// Object URIs are built from this: http://zotero.org/users/local/<key>/items/<key>.
	// Nothing is ever fetched from it -- it is an identifier namespace, the
	// same role an XML namespace plays -- and it is written into the database:
	// every row of itemRelations and collectionRelations stores a URI with
	// this prefix, which is how related items, merged items (dc:replaces) and
	// sync identity are expressed. Rewriting it would orphan all of them, and
	// Zotero.URI (uri.js) hardcodes the same literal as `defaultPrefix`
	// independently of this constant, so changing only this would also make
	// the two disagree. It is deliberately left alone while every actual
	// endpoint below moved to research.ahafrog.com. Changing it is a database
	// migration, not a configuration change.
	BASE_URI: 'http://zotero.org/',

	// -- Endpoints this app contacts --------------------------------------
	//
	// All on one host so a single reverse proxy can serve them. What has to
	// exist there, and what the client expects of each:
	//
	//   /api/           Zotero Web API v3 (sync). API_VERSION below is the
	//                   version header the client sends.
	//   /stream/        WebSocket, the API's event stream
	//   /repo/          translator and style updates; schema.js posts here and
	//                   expects the upstream repo protocol
	//   /services/      recognizeDocument posts to /services/recognizer and
	//                   utilities_internal to /services/oa/search. Overridable
	//                   at runtime with the `extensions.zotero.services.url` pref
	//   /dictionaries/  spell-check dictionary index and .xpi files
	//   /proxy-check    must return a short, stable body over https; used only
	//                   to detect a captive portal or an intercepting proxy
	//
	// Until these exist, the features that use them fail and say so; none of
	// them is needed to start the app or to use a local library.
	// Sync is ours; the read-only services are upstream's.
	//
	// The split is deliberate and it is not symmetric. /api/ and /stream/ carry
	// an account and its credentials, so they have to be ours -- pointing them
	// at api.zotero.org would mean this app asking people for a Zotero login it
	// has no business holding, and writing into libraries on Zotero's servers.
	//
	// The rest only read: translator and style updates, the dictionary index,
	// metadata recognition, open-access lookup. Upstream serves them to every
	// Zotero client already, and until research.ahafrog.com exists, pointing
	// them anywhere else just means the features do not work. The cost is borne
	// by someone else, which is a real thing to weigh again before this is
	// distributed widely -- /services/recognizer/ is compute on their side and
	// /repo/ is bandwidth. For a small, private build it is the same traffic a
	// Zotero install would make.
	API_URL: 'https://research.ahafrog.com/api/',
	STREAMING_URL: 'wss://research.ahafrog.com/stream/',
	REPOSITORY_URL: 'https://repo.zotero.org/repo/',
	SERVICES_URL: 'https://services.zotero.org/',
	DICTIONARIES_URL: 'https://download.zotero.org/dictionaries/',
	PROXY_AUTH_URL: 'https://zoteroproxycheck.s3.amazonaws.com/test',
	WWW_BASE_URL: 'https://research.ahafrog.com/',
	API_VERSION: 3,
	CONNECTOR_MIN_VERSION: '5.0.39', // show upgrade prompt for requests from below this version
	PREF_BRANCH: 'extensions.zotero.',
	BOOKMARKLET_ORIGIN: 'https://research.ahafrog.com',
	BOOKMARKLET_URL: 'https://research.ahafrog.com/bookmarklet/',

	// -- Pages a person opens in a browser --------------------------------
	//
	// Not endpoints: nothing here is requested by the app. They are the
	// destinations of help and settings links, collected here so that they are
	// one edit rather than a hunt. They point at research.ahafrog.com and will
	// 404 until those pages exist. Deep help links inside .ftl strings and a
	// few source files still point at Zotero's documentation for behaviour
	// inherited unchanged from Zotero; those are left alone on purpose, as are
	// the forums.zotero.org and /trac/ links in comments, which cite real
	// upstream discussions and would become false if rewritten.
	START_URL: 'https://research.ahafrog.com/start',
	QUICK_START_URL: 'https://research.ahafrog.com/support/quick_start_guide',
	PDF_TOOLS_URL: 'https://research.ahafrog.com/download/xpdf/',
	SUPPORT_URL: 'https://research.ahafrog.com/support/',
	SYNC_INFO_URL: 'https://research.ahafrog.com/support/sync',
	TROUBLESHOOTING_URL: 'https://research.ahafrog.com/support/getting_help',
	FEEDBACK_URL: 'https://research.ahafrog.com/feedback',
	CONNECTORS_URL: 'https://research.ahafrog.com/download/connectors',
	CHANGELOG_URL: 'https://research.ahafrog.com/support/changelog',
	CREDITS_URL: 'https://research.ahafrog.com/support/credits_and_acknowledgments',
	LICENSING_URL: 'https://research.ahafrog.com/support/licensing',
	GET_INVOLVED_URL: 'https://research.ahafrog.com/getinvolved',
	PLUGINS_URL: 'https://research.ahafrog.com/support/plugins',
	NEW_FEATURES_URL: 'https://research.ahafrog.com/blog/{version}/',
	READ_ALOUD_URL: 'https://research.ahafrog.com/settings/readaloud'
};
