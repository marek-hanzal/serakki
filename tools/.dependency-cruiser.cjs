/** @type {import("dependency-cruiser").IConfiguration} */
module.exports = {
	forbidden: [
		{
			name: "renderer-bootstrap-is-terminal",
			comment: "Only the application's router entrypoint starts the renderer bootstrap.",
			severity: "error",
			from: {
				path: "^src(?:/|$)",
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
					"^src/serakki-utils/serakki-utils[.]ts$",
					"^(?:benchmark-runner|benchmark-kernel|press/(?:graphics|press))[.]ts$",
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
					pathNot: "^(?:(?:[.][.]/(?:@game|@web)/)?src)/router[.]tsx$",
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
				path: "^(?:(?:[.][.]/(?:@game|@web)/)?src)/_archive(?:/|$)",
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
				path: "^(?:(?:[.][.]/(?:@game|@web)/)?src)/[^\\n]*(?:/fx/|Fx[.]tsx?$)",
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
					"^src/(?:client|router|server|start|_route)[.]tsx?$",
					"^src/application-shell/(?:fx/createSerakkiRouterFx|route/createDocumentRootRouteFn)[.]tsx$",
				],
			},
			to: {
				path: "^(?:(?:[.][.]/(?:@game|@web)/)?src)/[^\\n]*/ui(?:/|$)",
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
					"^src/(?:@routes(?:/|$)|_route[.]ts$)",
				],
			},
			to: {
				path: "^(?:(?:[.][.]/(?:@game|@web)/)?src)/@routes(?:/|$)",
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
