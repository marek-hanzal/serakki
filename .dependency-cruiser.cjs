const activeCodePattern = "^(?:src|electron|shared)(?:/|$)";
const activeCodeAndTestsPattern = "^(?:src|electron|shared|test)(?:/|$)";
const repositoryToolingPattern =
	"^src/(?:serakki-utils|database-migration|web-deployment|site-build|authentication-mail-build|application-build/(?:plugin|config|script))(?:/|$)|^src/hosted-publication/fx/(?:prepareHostedPublicationFx|writeHostedPackFx)[.]ts$|^infra/.*[.]mjs$|^electron/builder/(?:beforeBuild|afterPack)[.]mjs$";
const applicationEntrypointPattern =
	"^src/(?:client|router|server|start|_route)[.]tsx?$|^src/application-shell/fx/createSerakkiRouterFx[.]tsx$";
const fnOperationPattern = "^src/[^\\n]*(?:/fn/|Fn[.]tsx?$)";
const fxOperationPattern = "^src/[^\\n]*(?:/fx/|Fx[.]tsx?$)";
const uiModulePattern = "^src/[^\\n]*/ui(?:/|$)";
const routeModulePattern = "^src/@routes(?:/|$)";
const routeCompositionPattern = "^src/(?:@routes(?:/|$)|_route[.]ts$)";
const electronContractPattern = "^electron/contract(?:/|$)";
const electronPreloadPattern = "^electron/preload(?:/|$)";
const authoringMcpBackendPattern =
	"^src/authoring-mcp/(?:auth|fx|http|schema|storage|tool|tunnel|type)(?:/|$)";
const authoringMcpElectronFactoryPattern = "^src/authoring-mcp/fx/createElectron[^/]+Fx[.]ts$";
const filesystemWritePattern = "^src/filesystem-write(?:/|$)";
const gameValuePattern = "^src/game-value(?:/|$)";
const itemRevisionPattern = "^src/item-revision(?:/|$)";
const rendererBootstrapPattern = "^src/renderer-bootstrap(?:/|$)";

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
			name: "no-orphans",
			comment:
				"Active modules participate in the graph unless they are explicit execution, worker, configuration, or declaration roots.",
			severity: "error",
			from: {
				orphan: true,
				pathNot: [
					applicationEntrypointPattern,
					"^src/serakki-cli/serakki[.]ts$",
					"^electron/(?:main|preload)/index[.]ts$",
					"^electron/builder/(?:beforeBuild|afterPack)[.]mjs$",
					"^infra/(?:build|downloads|app/(?:stripe-catalog|game-catalog))[.]mjs$",
					"^src/serakki-utils/serakki-utils[.]ts$",
					"^src/serakki-utils/engineBenchmark[.]node[.]ts$",
					"^src/database-migration/script/migrate[.]ts$",
					"^src/site-build/main[.]ts$",
					"^src/web-deployment/script/build[.]ts$",
					"^src/application-build/script/build[.]ts$",
					"^src/application-build/config/(?:Cli|Migration)ViteConfig[.]ts$",
					"^test/setup[.]ts$",
					"^(?:electron[.]vite|vitest)[.]config[.]ts$",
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
				path: "^src/application-version(?:/|$)",
			},
			to: {
				path: "^src/game-version(?:/|$)",
			},
		},
		{
			name: "game-version-does-not-import-application-version",
			comment:
				"Project-owned gameplay compatibility does not depend on Serakki application releases.",
			severity: "error",
			from: {
				path: "^src/game-version(?:/|$)",
			},
			to: {
				path: "^src/application-version(?:/|$)",
			},
		},
		{
			name: "not-to-unresolvable",
			comment: "Every import resolves to a declared module.",
			severity: "error",
			from: {},
			to: {
				couldNotResolve: true,
				pathNot: [
					// Declared in My's artwork.d.ts and supplied by registrationArtworkPlugin.
					"^virtual:registration-artwork$",
					// Declared in Rust shadow's rust-shadow.d.ts and supplied by rustShadowPlugin.
					"^virtual:serakki-rust-shadow$",
				],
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
				path: "(?:^test(?:/|$)|[.](?:spec|test)[.](?:js|mjs|cjs|jsx|ts|mts|cts|tsx)$)",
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
				path: "^src/_archive(?:/|$)",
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
				"Item Revision owns opaque optimistic-concurrency tokens and stale-write rejection without importing its Runtime or command consumers.",
			severity: "error",
			from: {
				path: itemRevisionPattern,
			},
			to: {
				path: activeCodePattern,
				pathNot: [
					itemRevisionPattern,
					"^src/runtime-identity/context/RuntimeIdentityFx[.]ts$",
					"^src/game-value/schema/IdSchema[.]ts$",
				],
			},
		},
		{
			name: "item-revision-uses-id-schema-as-type-only",
			comment:
				"Revision conflict payloads share exact entity identity as a type contract without a runtime dependency on Game Value.",
			severity: "error",
			from: {
				path: itemRevisionPattern,
			},
			to: {
				path: "^src/game-value/schema/IdSchema[.]ts$",
				dependencyTypesNot: [
					"type-only",
				],
			},
		},
		{
			name: "tick-lifecycle-owners-stay-upstream",
			comment:
				"Production delivery/jobs and item-schedule lifecycle provide behavior to Game Tick and never import its clock, replay, or loop implementation.",
			severity: "error",
			from: {
				path: "^src/(?:production-(?:delivery|job)|item-schedule)(?:/|$)",
			},
			to: {
				path: "^src/game-tick(?:/|$)",
			},
		},
		{
			name: "game-session-stays-upstream-of-playable-game",
			comment:
				"The canonical session lifecycle provides runtime execution to playable and installed Game capabilities without importing their renderer/package ownership.",
			severity: "error",
			from: {
				path: "^src/game-session(?:/|$)",
			},
			to: {
				path: "^src/(?:playable-game|installed-game)(?:/|$)",
			},
		},
		{
			name: "playable-game-stays-package-independent",
			comment:
				"Package-independent live Game capabilities provide behavior to installed-game bootstrap and lifecycle without importing game-directory/save ownership.",
			severity: "error",
			from: {
				path: "^src/playable-game(?:/|$)",
			},
			to: {
				path: "^src/installed-game(?:/|$)",
			},
		},
		{
			name: "item-detail-reads-stay-upstream",
			comment:
				"Shared Item Detail reads and projections provide facts to Frame, Lines, and presentation owners without importing those consumers.",
			severity: "error",
			from: {
				path: "^src/item-detail-read(?:/|$)",
			},
			to: {
				path: "^src/item-(?:detail|detail-frame|line-detail)(?:/|$)",
			},
		},
		{
			name: "runtime-and-tick-stay-upstream-of-game-cheat",
			comment:
				"Runtime exposes live host cheat permission and saved cheat history/options; Tick and Game Cheat commands consume that owner without a reverse dependency.",
			severity: "error",
			from: {
				path: "^src/(?:game-runtime|game-tick)(?:/|$)",
			},
			to: {
				path: "^src/game-cheat(?:/|$)",
			},
		},
		{
			name: "item-query-dependencies-stay-upstream",
			comment:
				"Canonical Runtime, authored Item selection, and Location semantics provide facts to Item Query without importing query execution.",
			severity: "error",
			from: {
				path: "^src/(?:game-runtime|item-definition|item-location)(?:/|$)",
			},
			to: {
				path: "^src/item-query(?:/|$)",
			},
		},
		{
			name: "item-resolution-dependencies-stay-upstream",
			comment:
				"Loaded config, authored Item definitions, and Location values provide facts to Item Resolution without importing its lookup operation or failure. Physical Context's exact failure-type edge is constrained separately.",
			severity: "error",
			from: {
				path: "^src/(?:game-config|item-definition|item-location)(?:/|$)",
				pathNot: "^src/item-location/context/ItemPhysicalContextFx[.]ts$",
			},
			to: {
				path: "^src/item-resolution(?:/|$)",
			},
		},
		{
			name: "item-physical-context-resolution-contract-is-exact",
			comment:
				"Physical Context exposes the canonical missing-Item failure type; no other Item Resolution dependency belongs to this Runtime lookup capability.",
			severity: "error",
			from: {
				path: "^src/item-location/context/ItemPhysicalContextFx[.]ts$",
			},
			to: {
				path: "^src/item-resolution(?:/|$)",
				pathNot: "^src/item-resolution/error/ItemNotFoundError[.]ts$",
			},
		},
		{
			name: "item-physical-context-resolution-failure-is-type-only",
			comment:
				"Physical Context declares ItemNotFoundError without importing its runtime value; the ancestry operation retains failure behavior.",
			severity: "error",
			from: {
				path: "^src/item-location/context/ItemPhysicalContextFx[.]ts$",
			},
			to: {
				path: "^src/item-resolution/error/ItemNotFoundError[.]ts$",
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
					"^src/application-shell/fx/createSerakkiRouterFx[.]tsx$",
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
				path: "^(?:src|electron)(?:/|$)",
			},
			to: {
				path: "^game/[^/]+/(?:artwork|image|music|sfx)(?:/|$)",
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
					"^src/application-backend/handler/handleBackendEventsFn[.]ts$",
					"^src/authentication/serverfn/authLoginFn[.]ts$",
					"^src/authentication/serverfn/authSessionFn[.]ts$",
					"^src/authentication/serverfn/authVerifyOtpFn[.]ts$",
					"^src/authoring-mcp/handler/handleMcpRequestFn[.]ts$",
					"^src/authoring-mcp/serverfn/studioMcpContextClearFn[.]ts$",
					"^src/authoring-mcp/serverfn/studioMcpContextSetFn[.]ts$",
					"^src/authoring-mcp/serverfn/studioMcpResultFn[.]ts$",
					"^src/entitlement/serverfn/requireStudioFn[.]ts$",
					"^src/game-catalog/serverfn/gamesReadFn[.]ts$",
					"^src/mail-subscription/serverfn/changeMailSubscriptionFn[.]ts$",
					"^src/mail-subscription/serverfn/readMailSubscriptionsFn[.]ts$",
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
					"^src/registration/serverfn/registrationCompleteFn[.]ts$",
					"^src/registration/serverfn/registrationRequestFn[.]ts$",
					"^src/resource-authoring/handler/handleResourceImportFn[.]ts$",
					"^src/resource-authoring/handler/handleResourceReplaceFn[.]ts$",
					"^src/resource-delivery/handler/handleStudioMediaFn[.]ts$",
					"^src/resource-delivery/handler/handleGameMediaFn[.]ts$",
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
				path: "^src(?:/|$)",
			},
			to: {
				path: "^(?:electron(?:/|$)|node_modules/electron(?:/|$))",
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
				path: "^(?:src|electron)(?:/|$)|^node_modules/electron(?:/|$)",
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
				path: "^(?:src|electron)(?:/|$)",
				pathNot: "^electron/main/(createSteamPlatformFx|attachSteamOverlaySurfaceFx)[.]ts$",
			},
			to: {
				path: "^node_modules/koffi(?:/|$)",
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
			fileName: "tsconfig.test.json",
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
				collapsePattern: "^(?:src|test|tests)/[^/]+|node_modules/(?:@[^/]+/[^/]+|[^/]+)",
			},
			text: {
				highlightFocused: true,
			},
		},
	},
};
