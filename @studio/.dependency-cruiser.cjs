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
					"^(?:main|preload)/index[.]ts$",
					"^test/setup[.]ts$",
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
					pathNot: "^src/router[.]tsx$",
				},
			},
		},
		{
			name: "start-router-has-no-runtime-cycle",
			comment:
				"Start generated type registration may recurse through getRouter; every runtime cycle remains forbidden.",
			severity: "error",
			from: {
				path: "^(?:src|main|preload|contract)(?:/|$)",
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
				path: "^(?:src|main|preload|contract)(?:/|$)",
				pathNot: [
					"[.](?:spec|test)[.](?:js|mjs|cjs|jsx|ts|mts|cts|tsx)$",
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
				path: "^(?:src|main|preload|contract)(?:/|$)",
			},
			to: {
				path: "^[.][.]/tool(?:/|$)",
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
				path: "^(?:src|main|preload|contract)(?:/|$)",
			},
			to: {
				path: "(?:^(?:[.][.]/@game/)?test(?:/|$)|[.](?:spec|test)[.](?:js|mjs|cjs|jsx|ts|mts|cts|tsx)$)",
			},
		},
		{
			name: "non-ui-does-not-import-ui",
			comment:
				"UI consumes non-UI providers. Modules outside UI and application composition never import UI implementation.",
			severity: "error",
			from: {
				path: "^(?:src|main|preload|contract)(?:/|$)",
				pathNot: [
					"^src/[^\\n]*/ui(?:/|$)",
					"^src/@routes(?:/|$)",
					"^src/(?:client|router|server|start)[.]tsx?$|^src/routeTree[.]gen[.]ts$",
				],
			},
			to: {
				path: "^src/[^\\n]*/ui(?:/|$)",
			},
		},
		{
			name: "non-routes-do-not-import-routes",
			comment:
				"Routes are terminal application composition. Active code provides behavior to routes and never imports route registration or route-private helpers.",
			severity: "error",
			from: {
				path: "^(?:src|main|preload|contract)(?:/|$)",
				pathNot: [
					"^src/(?:@routes(?:/|$)|routeTree[.]gen[.]ts$)",
				],
			},
			to: {
				path: "^src/@routes(?:/|$)",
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
				path: "^(?:(?:[.][.]/@game/)?(?:main|preload|engine)|(?:[.][.]/@game/)?node_modules/electron)(?:/|$)",
			},
		},
		{
			name: "studio-is-independent-of-web-and-wasm",
			comment:
				"Web may reuse Studio. Studio code, types, and tests compile independently of Web and the WASM engine.",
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
				path: "^(?:src|main|preload|contract)(?:/|$)",
				pathNot: [
					"^src/renderer/fx/(?:bootstrapRendererFx|activateDesktopDocumentFx)[.]ts$",
					"^src/router[.]tsx$",
				],
			},
			to: {
				path: "^src/renderer/fx/(?:bootstrapRendererFx|activateDesktopDocumentFx)[.]ts$",
			},
		},
		{
			name: "studio-does-not-use-game-backend-extension",
			comment:
				"Both apps install their backend in one process slot; nothing Studio runs, directly or through Game modules, reads or runs Game's extension of the core LocalBackend.",
			severity: "error",
			from: {
				path: "^(?![.][.]/)",
			},
			to: {
				path: "^[.][.]/@game/src/server/(?:constant/GameLocalBackendBrand|service/GameLocalBackend|fx/readGameLocalBackendFx|layer/LocalLayer|type/LocalServices|runtime/runLocalBackendFn)[.]ts$",
				reachable: true,
			},
		},
		{
			name: "studio-fn-does-not-import-runtime-fx",
			comment:
				"Fn provides total value operations to Fx. A Fn never imports runtime Fx composition; type-only references do not execute an Fx.",
			severity: "error",
			from: {
				path: "^src/[^\\n]*(?:/fn/|Fn[.]tsx?$)",
				pathNot: [
					"^src/authoring-mcp/handler/handleMcpRequestFn[.]ts$",
					"^src/authoring-mcp/serverfn/studioMcpContextClearFn[.]ts$",
					"^src/authoring-mcp/serverfn/studioMcpContextSetFn[.]ts$",
					"^src/studio-command/serverfn/studioCommandResultFn[.]ts$",
					"^src/project-authoring/serverfn/projectBuildFn[.]ts$",
					"^src/project-authoring/serverfn/projectBuildVersionFn[.]ts$",
					"^src/project-authoring/serverfn/projectConfigFn[.]ts$",
					"^src/project-authoring/serverfn/projectCreateFn[.]ts$",
					"^src/project-authoring/serverfn/projectDeleteFn[.]ts$",
					"^src/project-authoring/serverfn/projectDismissFn[.]ts$",
					"^src/project-authoring/serverfn/projectItemsDeleteFn[.]ts$",
					"^src/project-authoring/serverfn/projectItemsUpsertFn[.]ts$",
					"^src/project-authoring/serverfn/projectListFn[.]ts$",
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
				path: "^src/[^\\n]*(?:/fx/|Fx[.]tsx?$)",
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
				path: "^(?:[.][.]/@game/)?contract(?:/|$)",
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
				path: "^(?:(?:[.][.]/@game/)?(?:src|main|preload|engine|contract)|node_modules/electron)(?:/|$)",
				pathNot: [
					"^(?:[.][.]/@game/)?contract(?:/|$)",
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
				path: "^(?:[.][.]/@game/)?(?:src|main|preload|engine|contract)(?:/|$)",
				pathNot: [
					"^(?:[.][.]/@game/)?(?:contract|preload)(?:/|$)",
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
