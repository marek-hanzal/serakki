import { createHash } from "node:crypto";
import { existsSync, globSync, readFileSync } from "node:fs";
import { dirname, relative, resolve } from "node:path";
import { Effect } from "effect";
import { version } from "@typescript/native";
import * as ts from "@typescript/native/ast";
import { API, formatDiagnostics, type ModuleResolver } from "@typescript/native/sync";

// The Vite plugin binds this router entry to Start's virtual import on both client and server.
const startRouterExports = [
	"@game/src/router.tsx",
	"@web/src/router.tsx",
].map((path) => ({
	name: "getRouter",
	path,
	site: "TanStack Start #tanstack-router-entry",
}));

// Start/Vite, Electron, their builders and the repository's independent commands.
const repositoryEntrypoints = [
	"@game/.dependency-cruiser.cjs",
	"@web/.dependency-cruiser.cjs",
	"tools/.dependency-cruiser.cjs",
	"@game/vite.config.ts",
	"@game/electron.vite.config.ts",
	"@game/src/client.tsx",
	...startRouterExports.map(({ path }) => path),
	"@game/src/server.ts",
	"@game/src/start.ts",
	"@web/vite.config.ts",
	"@web/src/client.tsx",
	"tools/benchmark-runner.ts",
	"tools/benchmark-kernel.ts",
	"@game/main/index.ts",
	"@game/preload/index.ts",
	"@game/utility/game-engine.ts",
	"@game/builder/afterPack.mjs",
	"@game/builder/beforeBuild.mjs",
	"@game/builder/gameBundleReceipt.mjs",
	"@game/src/application-build/constant/SerakkiBuild.ts",
	"@cli/vite.config.ts",
	"@game/src/application-build/script/build.ts",
	"@game/src/application-build/script/gameDirectory.ts",
	"@game/src/application-build/script/prepareDesktopAssets.ts",
	"@cli/src/serakki.ts",
	"tools/src/serakki-utils/serakki-utils.ts",
	"@web/src/application-build/script/build.ts",
	"@web/src/site-build/main.ts",
	"@web/src/web-deployment/script/build.ts",
	"tools/press/graphics.ts",
	"tools/press/press.ts",
	"@web/deploy.mjs",
];

const readElectronBuilderHookExportsFn = (config: string) => {
	const lines = config.split(/\r?\n/u);
	return [
		"afterPack",
		"beforeBuild",
	].flatMap((name) => {
		const path = `builder/${name}.mjs`;
		const index = lines.findIndex((line) => line.trimEnd() === `${name}: ./${path}`);
		return index < 0
			? []
			: [
					{
						name,
						path: `@game/${path}`,
						site: `@game/electron-builder.yml:${index + 1}`,
					},
				];
	});
};
const sourceExtensions = [
	".ts",
	".tsx",
	".mts",
	".cts",
	".js",
	".jsx",
	".mjs",
	".cjs",
];
const sourceDirectories = [
	"@cli/src",
	"@cli/test",
	"@game/src",
	"@game/main",
	"@game/preload",
	"@game/utility",
	"@game/contract",
	"@game/builder",
	"@game/test",
	"@web/src",
	"@web/test",
	"tools/src",
	"infra",
	"tools/press",
];
const sourceExclusions = [
	"**/node_modules/**",
	"**/.terraform/**",
	"**/.out/**",
	"**/.output/**",
	"**/target/**",
	"@game/src/_archive/**",
];

const isTestPathFn = (path: string) =>
	/^(?:@cli|@game|@web)\/(?:test\/|vitest\.config\.ts$)/u.test(path) ||
	/[.](?:test|spec)[.](?:[cm]?[jt]s|[jt]sx)$/u.test(path);

const isImportMetaFn = (node: ts.Node): node is ts.MetaProperty =>
	ts.isMetaProperty(node) && node.keywordToken === ts.SyntaxKind.ImportKeyword;

const isImportMetaUrlFn = (node: ts.Node | undefined) =>
	node !== undefined &&
	ts.isPropertyAccessExpression(node) &&
	isImportMetaFn(node.expression) &&
	node.name.text === "url";

const isRepoSpecifierFn = (name: string) =>
	/^(?:[.]\.?\/|\/|~(?:cli|electron|test|web|tools)?\/|~(?:game|web)-route-tree$)/u.test(name);

const isCodeSpecifierFn = (name: string) =>
	!/[.][^/.]+$/u.test(name) || sourceExtensions.some((extension) => name.endsWith(extension));

interface ModuleReference {
	readonly node: ts.Node;
	readonly kind: string;
	readonly specifier: ts.Node | undefined;
}

const readModuleReferenceFn = (node: ts.Node): ModuleReference | undefined => {
	if (ts.isImportDeclaration(node) || ts.isExportDeclaration(node)) {
		if (node.moduleSpecifier === undefined) return;
		return {
			node,
			kind: "module",
			specifier: node.moduleSpecifier,
		};
	}
	if (ts.isExternalModuleReference(node))
		return {
			node,
			kind: "require",
			specifier: node.expression,
		};
	if (ts.isImportTypeNode(node) && ts.isLiteralTypeNode(node.argument))
		return {
			node,
			kind: "type import",
			specifier: node.argument.literal,
		};
	if (ts.isCallExpression(node)) {
		const callee = node.expression;
		const specifier = node.arguments[0];
		if (callee.kind === ts.SyntaxKind.ImportKeyword)
			return {
				node,
				kind: "import()",
				specifier,
			};
		if (ts.isIdentifier(callee) && callee.text === "require")
			return {
				node,
				kind: "require()",
				specifier,
			};
		if (ts.isPropertyAccessExpression(callee) && isImportMetaFn(callee.expression)) {
			const member = callee.name.text;
			if (member === "glob" || member === "resolve")
				return {
					node,
					kind: `import.meta.${member}`,
					specifier,
				};
		}
	}
	if (
		ts.isNewExpression(node) &&
		ts.isIdentifier(node.expression) &&
		node.expression.text === "URL" &&
		isImportMetaUrlFn(node.arguments?.[1])
	) {
		const specifier = node.arguments?.[0];
		// Most URL instances carry media paths. Bundled code URLs name the source extension.
		if (
			specifier &&
			ts.isStringLiteralLikeNode(specifier) &&
			sourceExtensions.some((extension) => specifier.text.endsWith(extension))
		)
			return {
				node,
				kind: "URL module",
				specifier,
			};
	}
	return undefined;
};

const collectModuleReferencesFn = (file: ts.SourceFile) => {
	const references: ModuleReference[] = [];
	const visitFn = (node: ts.Node) => {
		const reference = readModuleReferenceFn(node);
		if (reference !== undefined) references.push(reference);
		node.forEachChild(visitFn);
	};
	visitFn(file);
	return references;
};

const readGlobPatternsFn = (
	specifier: ts.Node | undefined,
	repository: string,
	fileName: string,
) => {
	const patterns =
		specifier && ts.isArrayLiteralExpression(specifier)
			? specifier.elements
			: [
					specifier,
				];
	const includes: string[] = [];
	const excludes: string[] = [];
	const unresolved: string[] = [];
	for (const pattern of patterns) {
		if (pattern === undefined || !ts.isStringLiteralLikeNode(pattern)) {
			unresolved.push("computed import.meta.glob");
			continue;
		}
		const negated = pattern.text.startsWith("!");
		const text = negated ? pattern.text.slice(1) : pattern.text;
		if (!text.startsWith(".") && !text.startsWith("/")) {
			unresolved.push(`unresolved import.meta.glob ${pattern.text}`);
			continue;
		}
		const absolute = text.startsWith("/")
			? resolve(repository, text.slice(1))
			: resolve(dirname(fileName), text);
		(negated ? excludes : includes).push(relative(repository, absolute).replaceAll("\\", "/"));
	}
	return {
		includes,
		excludes,
		unresolved,
	};
};

const discoverSourceFilesFx = (
	repository: string,
	includes: readonly string[],
	excludes: readonly string[] = [],
) =>
	Effect.try(() =>
		globSync(
			[
				...includes,
			],
			{
				cwd: repository,
				exclude: [
					...sourceExclusions,
					...excludes,
				],
				withFileTypes: true,
			},
		).flatMap((entry) =>
			entry.isFile() && sourceExtensions.some((extension) => entry.name.endsWith(extension))
				? [
						resolve(entry.parentPath, entry.name),
					]
				: [],
		),
	);

const loadRepositorySourcesFx = (repository: string, api: API) =>
	Effect.gen(function* () {
		const options = yield* Effect.try(() => {
			const parsed = api.parseConfigFile(resolve(repository, "tools/tsconfig.json"));
			const [diagnostic] = parsed.errors;
			if (diagnostic !== undefined)
				throw new Error(
					formatDiagnostics(
						[
							diagnostic,
						],
						api,
					).trimEnd(),
				);
			return {
				...parsed.options,
				allowJs: true,
				checkJs: false,
			};
		});
		const discovered = yield* discoverSourceFilesFx(
			repository,
			sourceDirectories.map((path) => `${path}/**/*`),
		);
		return yield* Effect.try(() => {
			const relativePathFn = (fileName: string) =>
				relative(repository, fileName).replaceAll("\\", "/");
			const rootsOnDisk = [
				...repositoryEntrypoints,
				"@cli/vitest.config.ts",
				"@game/vitest.config.ts",
				"@web/vitest.config.ts",
			]
				.map((path) => resolve(repository, path))
				.filter(existsSync);
			// The API owns the snapshot and its program through the caller's report Scope.
			const snapshot = api.createSnapshot({
				createPrograms: [
					{
						rootFiles: [
							...new Set([
								...discovered,
								...rootsOnDisk,
							]),
						],
						compilerOptions: options,
					},
				],
			});
			const [program] = snapshot.operation.createdPrograms;
			const files = new Map<string, ts.SourceFile>();
			for (const fileName of program.getSourceFileNames()) {
				const path = relativePathFn(fileName);
				if (
					path.startsWith("@game/src/_archive/") ||
					path.startsWith("../") ||
					/(?:^|\/)(?:node_modules|[.]out|[.]output|target)(?:\/|$)/u.test(path)
				)
					continue;
				const file = program.getSourceFile(fileName);
				if (file !== undefined && !program.isSourceFileFromExternalLibrary(file))
					files.set(path, file);
			}
			const sourceFiles = [
				...files.values(),
			];
			const testFiles = new Set(
				[
					...files.keys(),
				].filter(isTestPathFn),
			);
			const roots = [
				...repositoryEntrypoints,
				...sourceFiles
					.filter((file) => file.isDeclarationFile && !ts.isExternalModule(file))
					.map((file) => relativePathFn(file.fileName)),
			]
				.filter((path) => files.has(path) && !testFiles.has(path))
				.sort();
			const fingerprint = createHash("sha256");
			fingerprint.update(
				JSON.stringify([
					"typescript",
					version,
				]),
			);
			let electronBuilderConfig: string | undefined;
			for (const path of [
				...[
					"@cli",
					"@game",
					"@web",
					"tools",
				].flatMap((module) =>
					[
						"tsconfig.json",
						"package.json",
						"package-lock.json",
					].map((name) => `${module}/${name}`),
				),
				"@game/electron-builder.yml",
			]) {
				const fileName = resolve(repository, path);
				const content = existsSync(fileName) ? readFileSync(fileName, "utf8") : undefined;
				fingerprint.update(
					JSON.stringify([
						path,
						content ?? null,
					]),
				);
				if (path === "@game/electron-builder.yml") electronBuilderConfig = content;
			}
			for (const path of [
				...files.keys(),
			].sort())
				fingerprint.update(
					JSON.stringify([
						path,
						files.get(path)?.text,
					]),
				);
			return {
				program,
				options,
				sourceFiles,
				files,
				testFiles,
				roots,
				relativePathFn,
				sourceFingerprint: fingerprint.digest("hex"),
				frameworkCalls: [
					...startRouterExports,
					...readElectronBuilderHookExportsFn(electronBuilderConfig ?? ""),
				],
			};
		});
	}).pipe(
		Effect.mapError(
			(cause) =>
				new Error("Could not load the repository source program.", {
					cause: cause.cause,
				}),
		),
	);

const resolveModuleEdgesFx = (
	file: ts.SourceFile,
	path: string,
	repository: string,
	resolver: ModuleResolver,
) =>
	Effect.gen(function* () {
		const targets = new Set<string>();
		const unresolved = new Set<string>();
		const reportFn = (node: ts.Node, description: string) => {
			const { line } = file.getLineAndCharacterOfPosition(node.getStart(file));
			unresolved.add(`${path}:${line + 1} — ${description}`);
		};
		const references = yield* Effect.try(() => collectModuleReferencesFn(file));
		for (const { node, specifier, kind } of references) {
			if (kind === "import.meta.glob") {
				const patterns = readGlobPatternsFn(specifier, repository, file.fileName);
				for (const issue of patterns.unresolved) reportFn(node, issue);
				if (patterns.includes.length === 0) continue;
				for (const found of yield* discoverSourceFilesFx(
					repository,
					patterns.includes,
					patterns.excludes,
				))
					targets.add(found);
				continue;
			}
			if (specifier === undefined || !ts.isStringLiteralLikeNode(specifier)) {
				reportFn(node, `computed ${kind}`);
				continue;
			}
			const [name] = specifier.text.split(/[?#]/u, 1);
			if (!isRepoSpecifierFn(name)) continue;
			const local = name.startsWith("/") ? resolve(repository, name.slice(1)) : name;
			const { resolvedModule } = yield* Effect.try(() =>
				resolver.resolveModuleName(local, dirname(file.fileName)),
			);
			if (resolvedModule !== undefined) targets.add(resolvedModule.resolvedFileName);
			else if (isCodeSpecifierFn(name))
				reportFn(node, `unresolved ${kind} ${specifier.text}`);
		}
		return {
			targets,
			unresolved,
		};
	}).pipe(
		Effect.mapError(
			(cause) =>
				new Error(`Could not resolve repository imports in ${path}.`, {
					cause: cause.cause,
				}),
		),
	);

/** Load both cohorts for symbol lookup, but trace the live graph exclusively from non-test roots. */
export const readRepositoryUsageProgramFx = Effect.fn("readRepositoryUsageProgramFx")(function* (
	directory: string,
) {
	const repository = resolve(directory);
	const api = yield* Effect.acquireRelease(
		Effect.try(
			() =>
				new API({
					cwd: repository,
				}),
		),
		(api) => Effect.sync(() => api.close()),
	);
	const {
		program,
		options,
		sourceFiles,
		files,
		testFiles,
		roots,
		relativePathFn,
		sourceFingerprint,
		frameworkCalls,
	} = yield* loadRepositorySourcesFx(repository, api);
	const resolver = yield* Effect.acquireRelease(
		Effect.try(() => api.createModuleResolver(options)),
		(resolver) => Effect.sync(() => resolver.dispose()),
	);
	const productionFiles = new Set(roots);
	const dynamicImports = new Set<string>();

	// Set iteration visits newly added dependencies, keeping discovery and reachability together.
	for (const path of productionFiles) {
		const file = files.get(path);
		if (file === undefined) continue;
		const { targets, unresolved } = yield* resolveModuleEdgesFx(
			file,
			path,
			repository,
			resolver,
		);
		for (const target of targets) {
			const dependency = relativePathFn(target);
			if (files.has(dependency) && !testFiles.has(dependency))
				productionFiles.add(dependency);
		}
		for (const issue of unresolved) dynamicImports.add(issue);
	}

	return {
		program,
		repository,
		sourceFiles,
		productionFiles,
		testFiles,
		relativePathFn,
		roots,
		frameworkCalls,
		compilerVersion: version,
		sourceFingerprint,
		dynamicImports: [
			...dynamicImports,
		].sort(),
	};
});
