/** @type {import("dependency-cruiser").IConfiguration} */
module.exports = {
	forbidden: [
		{
			name: "web-owns-its-test-support",
			comment:
				"Web owns its fixtures and setup; Game dependencies consume production source.",
			severity: "error",
			from: {},
			to: {
				path: "^[.][.]/@game/test(?:/|$)",
			},
		},
		{
			name: "renderer-bootstrap-is-terminal",
			comment: "Only the application's router entrypoint starts the renderer bootstrap.",
			severity: "error",
			from: {
				path: "^src(?:/|$)",
				pathNot: "^src/router[.]tsx$",
			},
			to: {
				path: "^[.][.]/@game/src/renderer-bootstrap(?:/|$)",
			},
		},
		{
			name: "no-orphans",
			comment:
				"Active modules participate in the graph unless they are explicit execution, worker, configuration, or declaration roots.",
			severity: "error",
			from: {
				path: "^(?![.][.]/)",
				orphan: true,
				pathNot: [
					"^src/(?:client|router|server|start)[.]tsx?$",
					"^deploy[.]mjs$",
					"^src/web-deployment/script/build[.]ts$",
					"^test/setup[.]ts$",
					"^(?:vite|vitest)[.]config[.]ts$",
					"[.]worker[.]tsx?$",
					"[.]d[.](?:c|m)?ts$",
				],
			},
			to: {},
		},
		{
			name: "no-circular",
			comment: "Module cycles hide ownership and make change impact harder to reason about.",
			severity: "error",
			from: {
				path: "^(?![.][.]/)",
			},
			to: {
				circular: true,
				viaOnly: {
					pathNot: "^(?:(?:[.][.]/(?:@game|tools)/)?src)/router[.]tsx$",
				},
			},
		},
		{
			name: "start-router-has-no-runtime-cycle",
			comment:
				"Start generated type registration may recurse through getRouter; every runtime cycle remains forbidden.",
			severity: "error",
			from: {
				path: "^src(?:/|$)",
			},
			to: {
				circular: true,
				viaOnly: {
					dependencyTypesNot: [
						"type-only",
					],
				},
			},
		},
		{
			name: "not-to-unresolvable",
			comment: "Every import resolves to a declared module.",
			severity: "error",
			from: {
				path: "^(?![.][.]/)",
			},
			to: {
				couldNotResolve: true,
			},
		},
		{
			name: "no-non-package-json",
			comment: "Runtime package imports are declared in package.json.",
			severity: "error",
			from: {
				path: "^(?![.][.]/)",
			},
			to: {
				dependencyTypes: [
					"npm-no-pkg",
					"npm-unknown",
				],
			},
		},
		{
			name: "not-to-dev-dep-from-production",
			comment: "Production code does not execute packages installed only for development.",
			severity: "error",
			from: {
				path: "^src(?:/|$)",
				pathNot: [
					"[.](?:spec|test)[.](?:js|mjs|cjs|jsx|ts|mts|cts|tsx)$",
					"^src/(?:web-deployment|application-build/(?:plugin|config|script))(?:/|$)|^deploy[.]mjs$|^[.][.]/@game/(?:src/application-build/(?:plugin|config|script)(?:/|$)|builder/)|^[.][.]/tools/",
				],
			},
			to: {
				dependencyTypes: [
					"npm-dev",
				],
				dependencyTypesNot: [
					"type-only",
				],
				pathNot: [
					"node_modules/@types/",
					"node_modules/electron(?:/|$)",
				],
			},
		},
		{
			name: "runtime-code-does-not-import-repository-tooling",
			comment: "Shipped code never executes repository-only commands or development tooling.",
			severity: "error",
			from: {
				path: "^src(?:/|$)",
				pathNot: [
					"^src/(?:web-deployment|application-build/(?:plugin|config|script))(?:/|$)|^deploy[.]mjs$|^[.][.]/@game/(?:src/application-build/(?:plugin|config|script)(?:/|$)|builder/)|^[.][.]/tools/",
				],
			},
			to: {
				path: "^src/(?:web-deployment|application-build/(?:plugin|config|script))(?:/|$)|^deploy[.]mjs$|^[.][.]/@game/(?:src/application-build/(?:plugin|config|script)(?:/|$)|builder/)|^[.][.]/tools/",
			},
		},
		{
			name: "active-code-does-not-import-unpacked-game-resources",
			comment:
				"Application code consumes authored Game resources only through validated game directories.",
			severity: "error",
			from: {
				path: "^(?![.][.]/)",
			},
			to: {
				path: "^[.][.]/project/[^/]+/(?:artwork|image|music|sfx)(?:/|$)",
			},
		},
		{
			name: "active-code-does-not-import-tests",
			comment:
				"Tests may consume active code; active code never consumes tests or test support.",
			severity: "error",
			from: {
				path: "^src(?:/|$)",
			},
			to: {
				path: "(?:^(?:[.][.]/(?:@game|@web)/)?test(?:/|$)|[.](?:spec|test)[.](?:js|mjs|cjs|jsx|ts|mts|cts|tsx)$)",
			},
		},
		{
			name: "active-code-does-not-import-archive",
			comment: "The historical source archive is not an active dependency.",
			severity: "error",
			from: {
				path: "^(?![.][.]/)",
			},
			to: {
				path: "^(?:(?:[.][.]/(?:@game|tools)/)?src)/_archive(?:/|$)",
			},
		},
		{
			name: "fn-does-not-import-runtime-fx",
			comment:
				"Fn provides total value operations to Fx. A Fn never imports runtime Fx composition; type-only references do not execute an Fx.",
			severity: "error",
			from: {
				path: "^src/[^\\n]*(?:/fn/|Fn[.]tsx?$)",
			},
			to: {
				path: "^(?:(?:[.][.]/(?:@game|tools)/)?src)/[^\\n]*(?:/fx/|Fx[.]tsx?$)",
				dependencyTypesNot: [
					"type-only",
				],
			},
		},
		{
			name: "non-ui-does-not-import-ui",
			comment:
				"UI consumes non-UI providers. Modules outside UI and application composition never import UI implementation.",
			severity: "error",
			from: {
				path: "^src(?:/|$)",
				pathNot: [
					"^src/[^\\n]*/ui(?:/|$)",
					"^src/@routes(?:/|$)",
					"^src/(?:client|router|server|start)[.]tsx?$",
					"^src/routeTree[.]gen[.]ts$",
					"^src/application-shell/(?:fx/createSerakkiRouterFx|route/createDocumentRootRouteFn)[.]tsx$",
				],
			},
			to: {
				path: "^(?:(?:[.][.]/(?:@game|tools)/)?src)/[^\\n]*/ui(?:/|$)",
			},
		},
		{
			name: "non-routes-do-not-import-routes",
			comment:
				"Routes are terminal application composition. Active code provides behavior to routes and never imports route registration or route-private helpers.",
			severity: "error",
			from: {
				path: "^src(?:/|$)",
				pathNot: [
					"^src/(?:@routes(?:/|$)|routeTree[.]gen[.]ts$)",
				],
			},
			to: {
				path: "^(?:(?:[.][.]/(?:@game|tools)/)?src)/@routes(?:/|$)",
			},
		},
		{
			name: "renderer-code-only-imports-electron-contract",
			comment:
				"Electron process APIs belong to main/preload; the renderer consumes only the transport contract so native implementation and process privileges stay outside its bundle.",
			severity: "error",
			from: {
				path: "^src(?:/|$)",
			},
			to: {
				path: "^(?:[.][.]/@game/(?:main|preload|utility)|(?:[.][.]/(?:@game|@web)/)?node_modules/electron)(?:/|$)",
			},
		},
		{
			name: "steam-ffi-belongs-to-native-host",
			severity: "error",
			from: {
				path: "^(?![.][.]/)",
			},
			to: {
				path: "^(?:[.][.]/(?:@game|@web)/)?node_modules/koffi(?:/|$)",
			},
		},
	],
	options: {
		doNotFollow: {
			path: [
				"node_modules",
			],
		},
		detectProcessBuiltinModuleCalls: true,
		prefix: `vscode://file/${process.cwd()}/`,
		tsPreCompilationDeps: true,
		enhancedResolveOptions: {
			exportsFields: [
				"exports",
			],
			conditionNames: [
				"import",
				"require",
				"browser",
				"node",
				"default",
				"types",
			],
			mainFields: [
				"module",
				"main",
				"browser",
				"types",
				"typings",
			],
		},
		skipAnalysisNotInRules: true,
		reporterOptions: {
			dot: {
				collapsePattern: "node_modules/(?:@[^/]+/[^/]+|[^/]+)",
			},
			archi: {
				collapsePattern: "^(?:src|test)/[^/]+|node_modules/(?:@[^/]+/[^/]+|[^/]+)",
			},
			text: {
				highlightFocused: true,
			},
		},
		tsConfig: {
			fileName: "tsconfig.json",
		},
	},
};
