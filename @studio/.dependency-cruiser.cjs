/** @type {import("dependency-cruiser").IConfiguration} */
module.exports = {
	forbidden: [
		{
			name: "no-orphans",
			comment:
				"Active modules participate in the graph unless they are explicit execution, worker, configuration, or declaration roots.",
			severity: "error",
			from: {
				path: "^(?![.][.]/)",
				orphan: true,
				pathNot: [
					"^src/(?:client|router|server|start)[.]tsx?$|^src/routeTree[.]gen[.]ts$",
					"^(?:main|preload)/index[.]ts$|^utility/game-engine[.]ts$",
					"^builder/(?:beforeBuild|afterPack|gameBundleReceipt)[.]mjs$",
					"^test/setup[.]ts$",
					// The public home page consumes this breakpoint from Game.
					"^src/ui/constant/mobileMediaQuery[.]ts$",
					"^(?:electron[.]vite|vite|vitest)[.]config[.]ts$",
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
					pathNot: "^(?:(?:[.][.]/(?:@web|tools)/)?src)/router[.]tsx$",
				},
			},
		},
		{
			name: "start-router-has-no-runtime-cycle",
			comment:
				"Start generated type registration may recurse through getRouter; every runtime cycle remains forbidden.",
			severity: "error",
			from: {
				path: "^(?:src|main|preload|utility|contract)(?:/|$)",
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
				path: "^(?:src|main|preload|utility|contract)(?:/|$)",
				pathNot: [
					"[.](?:spec|test)[.](?:js|mjs|cjs|jsx|ts|mts|cts|tsx)$",
					"^src/application-build/(?:plugin|config|script)(?:/|$)|^builder/|^[.][.]/tools/",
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
				path: "^(?:src|main|preload|utility|contract)(?:/|$)",
				pathNot: [
					"^src/application-build/(?:plugin|config|script)(?:/|$)|^builder/|^[.][.]/tools/",
				],
			},
			to: {
				path: "^src/application-build/(?:plugin|config|script)(?:/|$)|^builder/|^[.][.]/tools/",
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
				path: "^(?:src|main|preload|utility|contract)(?:/|$)",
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
				path: "^(?:(?:[.][.]/(?:@web|tools)/)?src)/_archive(?:/|$)",
			},
		},
		{
			name: "non-ui-does-not-import-ui",
			comment:
				"UI consumes non-UI providers. Modules outside UI and application composition never import UI implementation.",
			severity: "error",
			from: {
				path: "^(?:src|main|preload|utility|contract)(?:/|$)",
				pathNot: [
					"^src/[^\\n]*/ui(?:/|$)",
					"^src/@routes(?:/|$)",
					"^src/(?:client|router|server|start)[.]tsx?$|^src/routeTree[.]gen[.]ts$",
					"^src/application-shell/(?:fx/createSerakkiRouterFx|route/createDocumentRootRouteFn)[.]tsx$",
				],
			},
			to: {
				path: "^(?:(?:[.][.]/(?:@web|tools)/)?src)/[^\\n]*/ui(?:/|$)",
			},
		},
		{
			name: "non-routes-do-not-import-routes",
			comment:
				"Routes are terminal application composition. Active code provides behavior to routes and never imports route registration or route-private helpers.",
			severity: "error",
			from: {
				path: "^(?:src|main|preload|utility|contract)(?:/|$)",
				pathNot: [
					"^src/(?:@routes(?:/|$)|routeTree[.]gen[.]ts$)",
				],
			},
			to: {
				path: "^(?:(?:[.][.]/(?:@web|tools)/)?src)/@routes(?:/|$)",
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
				path: "^(?:(?:main|preload|utility)|(?:[.][.]/(?:@game|@web)/)?node_modules/electron)(?:/|$)",
			},
		},
		{
			name: "studio-is-independent-of-web-and-wasm",
			comment:
				"Web may reuse Game. Desktop code, types, and tests compile independently of Web and the WASM engine.",
			severity: "error",
			from: {
				path: "^(?![.][.]/)",
			},
			to: {
				path: "^[.][.]/(?:@web|@wasm)(?:/|$)",
			},
		},
		{
			name: "renderer-bootstrap-is-terminal",
			comment:
				"Only the physical renderer entrypoint starts the explicit downstream bootstrap owner.",
			severity: "error",
			from: {
				path: "^(?:src|main|preload|utility|contract)(?:/|$)",
				pathNot: [
					"^src/renderer-bootstrap(?:/|$)",
					"^src/router[.]tsx$",
				],
			},
			to: {
				path: "^src/renderer-bootstrap(?:/|$)",
			},
		},
		{
			name: "game-fn-does-not-import-runtime-fx",
			comment:
				"Fn provides total value operations to Fx. A Fn never imports runtime Fx composition; type-only references do not execute an Fx.",
			severity: "error",
			from: {
				path: "^src/[^\\n]*(?:/fn/|Fn[.]tsx?$)",
				pathNot: [
					"^src/application-backend/handler/handleBackendEventsFn[.]ts$",
					"^src/authoring-mcp/handler/handleMcpRequestFn[.]ts$",
					"^src/authoring-mcp/serverfn/studioMcpContextClearFn[.]ts$",
					"^src/authoring-mcp/serverfn/studioMcpContextSetFn[.]ts$",
					"^src/authoring-mcp/serverfn/studioMcpResultFn[.]ts$",
					"^src/project-authoring/serverfn/projectBuildFn[.]ts$",
					"^src/project-authoring/serverfn/projectBuildVersionFn[.]ts$",
					"^src/project-authoring/serverfn/projectConfigFn[.]ts$",
					"^src/project-authoring/serverfn/projectCreateFn[.]ts$",
					"^src/project-authoring/serverfn/projectDeleteFn[.]ts$",
					"^src/project-authoring/serverfn/projectDismissFn[.]ts$",
					"^src/project-authoring/serverfn/projectItemsDeleteFn[.]ts$",
					"^src/project-authoring/serverfn/projectItemsUpsertFn[.]ts$",
					"^src/project-authoring/serverfn/projectListFn[.]ts$",
					"^src/project-authoring/serverfn/projectNotesCreateFn[.]ts$",
					"^src/project-authoring/serverfn/projectNotesDeleteFn[.]ts$",
					"^src/project-authoring/serverfn/projectNotesListFn[.]ts$",
					"^src/project-authoring/serverfn/projectNotesUpdateFn[.]ts$",
					"^src/project-authoring/serverfn/projectPersistenceStatusFn[.]ts$",
					"^src/project-authoring/serverfn/projectReadFn[.]ts$",
					"^src/project-authoring/serverfn/projectRefreshFn[.]ts$",
					"^src/project-authoring/serverfn/projectResourcesDeleteFn[.]ts$",
					"^src/project-authoring/serverfn/projectResourcesMetadataFn[.]ts$",
					"^src/project-authoring/serverfn/projectResourcesOptimizeFn[.]ts$",
					"^src/project-authoring/serverfn/projectResourcesReplaceFn[.]ts$",
					"^src/resource-authoring/handler/handleResourceImportFn[.]ts$",
					"^src/resource-authoring/handler/handleResourceReplaceFn[.]ts$",
					"^src/resource-delivery/handler/handleStudioMediaFn[.]ts$",
				],
			},
			to: {
				path: "^(?:(?:[.][.]/(?:@web|tools)/)?src)/[^\\n]*(?:/fx/|Fx[.]tsx?$)",
				dependencyTypesNot: [
					"type-only",
				],
			},
		},
		{
			name: "authoring-mcp-backend-does-not-import-electron-contract",
			comment:
				"The Node-compatible MCP backend owns its semantic contracts without depending on the Electron transport seam.",
			severity: "error",
			from: {
				path: "^src/authoring-mcp/(?:auth|fx|http|schema|storage|tool|tunnel|type)(?:/|$)",
				pathNot: "^src/authoring-mcp/fx/createElectron[^/]+Fx[.]ts$",
			},
			to: {
				path: "^contract(?:/|$)",
			},
		},
		{
			name: "authoring-mcp-backend-does-not-import-electron-factories",
			comment:
				"Explicit renderer Electron factories may bind the preload contract; the Node-compatible MCP backend never consumes those bindings.",
			severity: "error",
			from: {
				path: "^src/authoring-mcp/(?:auth|fx|http|schema|storage|tool|tunnel|type)(?:/|$)",
				pathNot: "^src/authoring-mcp/fx/createElectron[^/]+Fx[.]ts$",
			},
			to: {
				path: "^src/authoring-mcp/fx/createElectron[^/]+Fx[.]ts$",
			},
		},
		{
			name: "electron-contract-is-pure",
			comment:
				"The shared transport must stay loadable by main, preload, and renderer without executing application behavior or Electron process implementation.",
			severity: "error",
			from: {
				path: "^contract(?:/|$)",
			},
			to: {
				path: "^(?:src|main|preload|utility|contract)(?:/|$)|^(?:[.][.]/@web/)?node_modules/electron(?:/|$)",
				pathNot: [
					"^contract(?:/|$)",
				],
				dependencyTypesNot: [
					"type-only",
				],
			},
		},
		{
			name: "electron-preload-is-transport-only",
			comment:
				"Preload exposes the IPC bridge; application and backend capabilities are composed by their process owners instead of executing inside that privileged bridge.",
			severity: "error",
			from: {
				path: "^preload(?:/|$)",
			},
			to: {
				path: "^(?:src|main|preload|utility|contract)(?:/|$)",
				pathNot: [
					"^contract(?:/|$)",
					"^preload(?:/|$)",
				],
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
