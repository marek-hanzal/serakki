const activeCodePattern =
	"^(?:(?:game|web|tools)/src|game/(?:main|preload|utility|contract)|shared)(?:/|$)";
const activeCodeAndTestsPattern =
	"^(?:(?:game|web|tools)/src|game/(?:main|preload|utility|contract)|(?:game|web)/test|shared)(?:/|$)";
const repositoryToolingPattern =
	"^(?:game|web)/src/(?:web-deployment|site-build|application-build/(?:plugin|config|script))(?:/|$)|^tools/|^web/deploy[.]mjs$|^game/builder/";
const applicationEntrypointPattern =
	"^(?:game|web)/src/(?:client|router|server|start|_route)[.]tsx?$|^game/src/application-shell/(?:fx/createSerakkiRouterFx|route/createDocumentRootRouteFn)[.]tsx$";
const fnOperationPattern = "^(?:game|web|tools)/src/[^\\n]*(?:/fn/|Fn[.]tsx?$)";
const fxOperationPattern = "^(?:game|web|tools)/src/[^\\n]*(?:/fx/|Fx[.]tsx?$)";
const uiModulePattern = "^(?:game|web|tools)/src/[^\\n]*/ui(?:/|$)";
const routeModulePattern = "^(?:game|web|tools)/src/@routes(?:/|$)";
const routeCompositionPattern = "^(?:game|web|tools)/src/(?:@routes(?:/|$)|_route[.]ts$)";
const electronContractPattern = "^game/contract(?:/|$)";
const electronPreloadPattern = "^game/preload(?:/|$)";
const authoringMcpBackendPattern =
	"^game/src/authoring-mcp/(?:auth|fx|http|schema|storage|tool|tunnel|type)(?:/|$)";
const authoringMcpElectronFactoryPattern = "^game/src/authoring-mcp/fx/createElectron[^/]+Fx[.]ts$";
const filesystemWritePattern = "^game/src/filesystem-write(?:/|$)";
const gameValuePattern = "^game/src/game-value(?:/|$)";
const itemRevisionPattern = "^game/src/item-revision(?:/|$)";
const rendererBootstrapPattern = "^game/src/renderer-bootstrap(?:/|$)";

/**
 * Dependency rules state the forbidden import directly: `from` must not import `to`.
 * Keep this file limited to stable graph-wide invariants. Product ownership belongs in
 * wiki/_internal/engineering/architecture.md unless it can be expressed as one small direction that remains useful
 * when modules and consumers change.
 *
 * @type {import('dependency-cruiser').IConfiguration}
 */
module.exports = {
	forbidden: [
		{
			name: "game-is-independent-of-web-and-wasm",
			comment:
				"Web may reuse Game. Desktop code, types, and tests compile independently of Web and the WASM engine.",
			severity: "error",
			from: {
				path: "^(?:game|shared)(?:/|$)",
			},
			to: {
				path: "^(?:web|wasm)(?:/|$)",
			},
		},
		{
			name: "no-orphans",
			comment:
				"Active modules participate in the graph unless they are explicit execution, worker, configuration, or declaration roots.",
			severity: "error",
			from: {
				orphan: true,
				pathNot: [
					applicationEntrypointPattern,
					"^game/src/serakki-cli/serakki[.]ts$",
					"^game/(?:main|preload)/index[.]ts$|^game/utility/game-engine[.]ts$",
					"^game/builder/(?:beforeBuild|afterPack|gameBundleReceipt)[.]mjs$",
					"^web/deploy[.]mjs$",
					"^tools/src/serakki-utils/serakki-utils[.]ts$",
					"^tools/(?:benchmark-runner|benchmark-kernel|press/(?:graphics|press))[.]ts$",
					"^web/src/site-build/main[.]ts$",
					"^web/src/web-deployment/script/build[.]ts$",
					"^(?:game|web)/src/application-build/script/build[.]ts$|^game/src/application-build/script/(?:prepareDesktopAssets|gameDirectory)[.]ts$",
					"^game/src/application-build/config/CliViteConfig[.]ts$",
					"^(?:game|web)/test/setup[.]ts$",
					"^(?:game|web)/(?:electron[.]vite|vite|vitest)[.]config[.]ts$",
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
			from: {},
			to: {
				circular: true,
				// Start's generated tree imports getRouter only to register its inferred type.
				// All other authored cycles remain forbidden, including mixed type/value cycles.
				viaOnly: {
					pathNot: "^(?:game|web|tools)/src/router[.]tsx$",
				},
			},
		},
		{
			name: "start-router-has-no-runtime-cycle",
			comment:
				"Start generated type registration may recurse through getRouter; every runtime cycle remains forbidden.",
			severity: "error",
			from: {
				path: activeCodePattern,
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
			name: "application-version-does-not-import-game-version",
			comment:
				"Application writer admission is independent from project-owned gameplay compatibility.",
			severity: "error",
			from: {
				path: "^game/src/application-version(?:/|$)",
			},
			to: {
				path: "^game/src/game-version(?:/|$)",
			},
		},
		{
			name: "game-version-does-not-import-application-version",
			comment:
				"Project-owned gameplay compatibility does not depend on Serakki application releases.",
			severity: "error",
			from: {
				path: "^game/src/game-version(?:/|$)",
			},
			to: {
				path: "^game/src/application-version(?:/|$)",
			},
		},
		{
			name: "not-to-unresolvable",
			comment: "Every import resolves to a declared module.",
			severity: "error",
			from: {},
			to: {
				couldNotResolve: true,
			},
		},
		{
			name: "no-non-package-json",
			comment: "Runtime package imports are declared in package.json.",
			severity: "error",
			from: {},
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
				path: activeCodePattern,
				pathNot: [
					"[.](?:spec|test)[.](?:js|mjs|cjs|jsx|ts|mts|cts|tsx)$",
					repositoryToolingPattern,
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
				path: activeCodePattern,
				pathNot: [
					repositoryToolingPattern,
				],
			},
			to: {
				path: repositoryToolingPattern,
			},
		},
		{
			name: "active-code-does-not-import-tests",
			comment:
				"Tests may consume active code; active code never consumes tests or test support.",
			severity: "error",
			from: {
				path: activeCodePattern,
			},
			to: {
				path: "(?:^(?:game|web)/test(?:/|$)|[.](?:spec|test)[.](?:js|mjs|cjs|jsx|ts|mts|cts|tsx)$)",
			},
		},
		{
			name: "active-code-does-not-import-archive",
			comment: "The historical source archive is not an active dependency.",
			severity: "error",
			from: {
				path: activeCodeAndTestsPattern,
			},
			to: {
				path: "^(?:game|web)/src/_archive(?:/|$)",
			},
		},
		{
			name: "filesystem-write-stays-mechanical",
			comment:
				"The shared Node-only write capability owns lock and durable single-file mechanics without importing its product consumers.",
			severity: "error",
			from: {
				path: filesystemWritePattern,
			},
			to: {
				path: activeCodePattern,
				pathNot: [
					filesystemWritePattern,
				],
			},
		},
		{
			name: "game-value-stays-foundational",
			comment:
				"Game Value owns immutable scalar schemas without importing aggregate, runtime, authoring, or platform owners.",
			severity: "error",
			from: {
				path: gameValuePattern,
			},
			to: {
				path: activeCodePattern,
				pathNot: [
					gameValuePattern,
				],
			},
		},
		{
			name: "item-revision-stays-upstream",
			comment:
				"Item Revision uses the upstream numeric identity schema without importing command consumers.",
			severity: "error",
			from: {
				path: itemRevisionPattern,
			},
			to: {
				path: activeCodePattern,
				pathNot: [
					itemRevisionPattern,
					"^game/src/runtime-identity/schema/RuntimeIdSchema[.]ts$",
				],
			},
		},
		{
			name: "game-session-stays-upstream-of-playable-game",
			comment:
				"The canonical session lifecycle provides runtime execution to playable and installed Game capabilities without importing their renderer/package ownership.",
			severity: "error",
			from: {
				path: "^game/src/game-session(?:/|$)",
			},
			to: {
				path: "^game/src/(?:playable-game|installed-game)(?:/|$)",
			},
		},
		{
			name: "playable-game-stays-package-independent",
			comment:
				"Package-independent live Game capabilities provide behavior to installed-game bootstrap and lifecycle without importing game-directory/save ownership.",
			severity: "error",
			from: {
				path: "^game/src/playable-game(?:/|$)",
			},
			to: {
				path: "^game/src/installed-game(?:/|$)",
			},
		},
		{
			name: "runtime-and-tick-stay-upstream-of-game-cheat",
			comment:
				"Runtime exposes live host cheat permission and saved cheat history/options; Tick and Game Cheat commands consume that owner without a reverse dependency.",
			severity: "error",
			from: {
				path: "^game/src/(?:game-runtime|game-tick)(?:/|$)",
			},
			to: {
				path: "^game/src/game-cheat(?:/|$)",
			},
		},
		{
			name: "item-query-dependencies-stay-upstream",
			comment:
				"Canonical Runtime, authored Item selection, and Location semantics provide facts to Item Query without importing query execution.",
			severity: "error",
			from: {
				path: "^game/src/(?:game-runtime|item-definition|item-location)(?:/|$)",
			},
			to: {
				path: "^game/src/item-query(?:/|$)",
			},
		},
		{
			name: "item-resolution-dependencies-stay-upstream",
			comment:
				"Loaded config, authored Item definitions, and Location values provide facts to Item Resolution without importing its lookup operation or failure. Physical Context's exact failure-type edge is constrained separately.",
			severity: "error",
			from: {
				path: "^game/src/(?:game-config|item-definition|item-location)(?:/|$)",
				pathNot: "^game/src/item-location/context/ItemPhysicalContextFx[.]ts$",
			},
			to: {
				path: "^game/src/item-resolution(?:/|$)",
			},
		},
		{
			name: "item-physical-context-resolution-contract-is-exact",
			comment:
				"Physical Context exposes the canonical missing-Item failure type; no other Item Resolution dependency belongs to this Runtime lookup capability.",
			severity: "error",
			from: {
				path: "^game/src/item-location/context/ItemPhysicalContextFx[.]ts$",
			},
			to: {
				path: "^game/src/item-resolution(?:/|$)",
				pathNot: "^game/src/item-resolution/error/ItemNotFoundError[.]ts$",
			},
		},
		{
			name: "item-physical-context-resolution-failure-is-type-only",
			comment:
				"Physical Context declares ItemNotFoundError without importing its runtime value; the ancestry operation retains failure behavior.",
			severity: "error",
			from: {
				path: "^game/src/item-location/context/ItemPhysicalContextFx[.]ts$",
			},
			to: {
				path: "^game/src/item-resolution/error/ItemNotFoundError[.]ts$",
				dependencyTypesNot: [
					"type-only",
				],
			},
		},
		{
			name: "renderer-bootstrap-is-terminal",
			comment:
				"Only the physical renderer entrypoint starts the explicit downstream bootstrap owner.",
			severity: "error",
			from: {
				path: activeCodePattern,
				pathNot: [
					rendererBootstrapPattern,
					"^(?:game|web)/src/router[.]tsx$",
				],
			},
			to: {
				path: rendererBootstrapPattern,
			},
		},
		{
			name: "active-code-does-not-import-unpacked-game-resources",
			comment:
				"Application code consumes authored Game resources only through validated game directories.",
			severity: "error",
			from: {
				path: "^(?:game|web)(?:/|$)",
			},
			to: {
				path: "^project/[^/]+/(?:artwork|image|music|sfx)(?:/|$)",
			},
		},
		{
			name: "fn-does-not-import-runtime-fx",
			comment:
				"Fn provides total value operations to Fx. A Fn never imports runtime Fx composition; type-only references do not execute an Fx.",
			severity: "error",
			from: {
				path: fnOperationPattern,
				// CODE_GRAMMAR separates these reviewed native declarations/callbacks from total Fn operations.
				pathNot: [
					"^game/src/application-backend/handler/handleBackendEventsFn[.]ts$",
					"^game/src/authentication/serverfn/authLoginFn[.]ts$",
					"^game/src/authentication/serverfn/authSessionFn[.]ts$",
					"^game/src/authentication/serverfn/authVerifyOtpFn[.]ts$",
					"^game/src/authoring-mcp/handler/handleMcpRequestFn[.]ts$",
					"^game/src/authoring-mcp/serverfn/studioMcpContextClearFn[.]ts$",
					"^game/src/authoring-mcp/serverfn/studioMcpContextSetFn[.]ts$",
					"^game/src/authoring-mcp/serverfn/studioMcpResultFn[.]ts$",
					"^game/src/entitlement/serverfn/requireStudioFn[.]ts$",
					"^game/src/game-catalog/serverfn/gamesReadFn[.]ts$",
					"^game/src/mail-subscription/serverfn/changeMailSubscriptionFn[.]ts$",
					"^game/src/mail-subscription/serverfn/readMailSubscriptionsFn[.]ts$",
					"^game/src/project-authoring/serverfn/projectBuildFn[.]ts$",
					"^game/src/project-authoring/serverfn/projectBuildVersionFn[.]ts$",
					"^game/src/project-authoring/serverfn/projectConfigFn[.]ts$",
					"^game/src/project-authoring/serverfn/projectCreateFn[.]ts$",
					"^game/src/project-authoring/serverfn/projectDeleteFn[.]ts$",
					"^game/src/project-authoring/serverfn/projectDismissFn[.]ts$",
					"^game/src/project-authoring/serverfn/projectItemsDeleteFn[.]ts$",
					"^game/src/project-authoring/serverfn/projectItemsUpsertFn[.]ts$",
					"^game/src/project-authoring/serverfn/projectListFn[.]ts$",
					"^game/src/project-authoring/serverfn/projectNotesCreateFn[.]ts$",
					"^game/src/project-authoring/serverfn/projectNotesDeleteFn[.]ts$",
					"^game/src/project-authoring/serverfn/projectNotesListFn[.]ts$",
					"^game/src/project-authoring/serverfn/projectNotesUpdateFn[.]ts$",
					"^game/src/project-authoring/serverfn/projectPersistenceStatusFn[.]ts$",
					"^game/src/project-authoring/serverfn/projectReadFn[.]ts$",
					"^game/src/project-authoring/serverfn/projectRefreshFn[.]ts$",
					"^game/src/project-authoring/serverfn/projectResourcesDeleteFn[.]ts$",
					"^game/src/project-authoring/serverfn/projectResourcesDeleteManyFn[.]ts$",
					"^game/src/project-authoring/serverfn/projectResourcesMetadataFn[.]ts$",
					"^game/src/project-authoring/serverfn/projectResourcesOptimizeFn[.]ts$",
					"^game/src/project-authoring/serverfn/projectResourcesReplaceFn[.]ts$",
					"^game/src/resource-authoring/handler/handleResourceImportFn[.]ts$",
					"^game/src/resource-authoring/handler/handleResourceReplaceFn[.]ts$",
					"^game/src/resource-delivery/handler/handleStudioMediaFn[.]ts$",
					"^game/src/resource-delivery/handler/handleGameMediaFn[.]ts$",
				],
			},
			to: {
				path: fxOperationPattern,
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
				path: activeCodePattern,
				pathNot: [
					uiModulePattern,
					routeModulePattern,
					applicationEntrypointPattern,
				],
			},
			to: {
				path: uiModulePattern,
			},
		},
		{
			name: "non-routes-do-not-import-routes",
			comment:
				"Routes are terminal application composition. Active code provides behavior to routes and never imports route registration or route-private helpers.",
			severity: "error",
			from: {
				path: activeCodePattern,
				pathNot: [
					routeCompositionPattern,
				],
			},
			to: {
				path: routeModulePattern,
			},
		},
		{
			name: "renderer-code-only-imports-electron-contract",
			comment:
				"Electron process APIs belong to main/preload; the renderer consumes only the transport contract so native implementation and process privileges stay outside its bundle.",
			severity: "error",
			from: {
				path: "^(?:game|web)/src(?:/|$)",
			},
			to: {
				path: "^(?:game/(?:main|preload|utility|contract)|(?:game/|web/)?node_modules/electron)(?:/|$)",
				pathNot: [
					electronContractPattern,
				],
			},
		},
		{
			name: "authoring-mcp-backend-does-not-import-electron-contract",
			comment:
				"The Node-compatible MCP backend owns its semantic contracts without depending on the Electron transport seam.",
			severity: "error",
			from: {
				path: authoringMcpBackendPattern,
				pathNot: authoringMcpElectronFactoryPattern,
			},
			to: {
				path: electronContractPattern,
			},
		},
		{
			name: "authoring-mcp-backend-does-not-import-electron-factories",
			comment:
				"Explicit renderer Electron factories may bind the preload contract; the Node-compatible MCP backend never consumes those bindings.",
			severity: "error",
			from: {
				path: authoringMcpBackendPattern,
				pathNot: authoringMcpElectronFactoryPattern,
			},
			to: {
				path: authoringMcpElectronFactoryPattern,
			},
		},
		// Main, preload, and renderer load this contract. Runtime imports must not bring
		// application behavior or process implementation into the bridge. Erased types
		// reuse canonical domain contracts without executing their dependencies.
		{
			name: "electron-contract-is-pure",
			comment:
				"The shared transport must stay loadable by main, preload, and renderer without executing application behavior or Electron process implementation.",
			severity: "error",
			from: {
				path: electronContractPattern,
			},
			to: {
				path: "^game/(?:src|main|preload|utility|contract)(?:/|$)|^(?:game/|web/)?node_modules/electron(?:/|$)",
				pathNot: [
					electronContractPattern,
				],
				dependencyTypesNot: [
					"type-only",
				],
			},
		},
		{
			name: "steam-ffi-belongs-to-native-host",
			severity: "error",
			from: {
				path: "^(?:game|web)(?:/|$)",
				pathNot: "^game/main/(createSteamPlatformFx|attachSteamOverlaySurfaceFx)[.]ts$",
			},
			to: {
				path: "^(?:game/|web/)?node_modules/koffi(?:/|$)",
			},
		},
		{
			name: "electron-preload-is-transport-only",
			comment:
				"Preload exposes the IPC bridge; application and backend capabilities are composed by their process owners instead of executing inside that privileged bridge.",
			severity: "error",
			from: {
				path: electronPreloadPattern,
			},
			to: {
				path: activeCodePattern,
				pathNot: [
					electronContractPattern,
					electronPreloadPattern,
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
		tsConfig: {
			fileName: "tools/tsconfig.json",
		},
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
				collapsePattern:
					"^(?:game|web|tools)/(?:src|test)/[^/]+|node_modules/(?:@[^/]+/[^/]+|[^/]+)",
			},
			text: {
				highlightFocused: true,
			},
		},
	},
};
