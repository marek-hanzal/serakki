import { createHash } from "node:crypto";
import { dirname, relative, resolve } from "node:path";
import { Effect } from "effect";
import ts from "typescript";

// Start/Vite, Electron, their builders and the repository's independent commands.
const repositoryEntrypoints = [
	".dependency-cruiser.cjs",
	"vite.config.ts",
	"electron.vite.config.ts",
	"src/client.tsx",
	"src/router.tsx",
	"src/server.ts",
	"src/start.ts",
	"electron/main/index.ts",
	"electron/preload/index.ts",
	// Electron Vite's utility entry and the shell's native notices script do not have TS importers.
	"electron/utility/rust-shadow.ts",
	"electron/builder/afterPack.mjs",
	"electron/builder/beforeBuild.mjs",
	"electron/builder/writeRustNotices.mjs",
	"src/application-build/constant/SerakkiBuild.ts",
	"src/application-build/config/CliViteConfig.ts",
	"src/application-build/script/build.ts",
	"src/serakki-cli/serakki.ts",
	"src/serakki-utils/engineBenchmark.node.ts",
	"src/serakki-utils/serakki-utils.ts",
	"src/site-build/main.ts",
	"src/web-deployment/script/build.ts",
	"game/serakki-press/production/graphics.ts",
	"game/serakki-press/production/press.ts",
	"infra/build.mjs",
];

const readElectronBuilderHookExportsFn = (config: string) => {
	const lines = config.split(/\r?\n/u);
	return [
		"afterPack",
		"beforeBuild",
	].flatMap((name) => {
		const path = `electron/builder/${name}.mjs`;
		const index = lines.findIndex((line) => line.trimEnd() === `${name}: ./${path}`);
		return index < 0
			? []
			: [
					{
						name,
						path,
						site: `electron-builder.yml:${index + 1}`,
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
	"src",
	"electron",
	"shared",
	"infra",
	"game/serakki-press/production",
	"test",
];
const sourceExclusions = [
	"**/node_modules/**",
	"**/.terraform/**",
	"**/.out/**",
	"**/.output/**",
	"**/target/**",
	"src/_archive/**",
];

const isTestPathFn = (path: string) =>
	path.startsWith("test/") ||
	path === "vitest.config.ts" ||
	/[.](?:test|spec)[.](?:[cm]?[jt]s|[jt]sx)$/u.test(path);

const isImportMetaFn = (node: ts.Node): node is ts.MetaProperty =>
	ts.isMetaProperty(node) && node.keywordToken === ts.SyntaxKind.ImportKeyword;

const isImportMetaUrlFn = (node: ts.Node | undefined) =>
	node !== undefined &&
	ts.isPropertyAccessExpression(node) &&
	isImportMetaFn(node.expression) &&
	node.name.text === "url";

const isRepoSpecifierFn = (name: string) =>
	/^(?:[.]\.?\/|\/|~(?:electron|shared|test)?\/)/u.test(name);

const isCodeSpecifierFn = (name: string) =>
	!/[.][^/.]+$/u.test(name) || sourceExtensions.some((extension) => name.endsWith(extension));

interface ModuleReference {
	readonly node: ts.Node;
	readonly kind: string;
	readonly specifier: ts.Expression | undefined;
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
			ts.isStringLiteralLike(specifier) &&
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
		ts.forEachChild(node, visitFn);
	};
	visitFn(file);
	return references;
};

const readGlobPatternsFn = (
	specifier: ts.Expression | undefined,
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
		if (pattern === undefined || !ts.isStringLiteralLike(pattern)) {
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

const loadRepositorySourcesFx = (directory: string) =>
	Effect.try({
		try: () => {
			const repository = resolve(directory);
			const relativePathFn = (fileName: string) =>
				relative(repository, fileName).replaceAll("\\", "/");
			const configFile = resolve(repository, "tsconfig.test.json");
			const config = ts.readConfigFile(configFile, ts.sys.readFile);
			if (config.error !== undefined)
				throw new Error(ts.flattenDiagnosticMessageText(config.error.messageText, "\n"));
			const parsed = ts.parseJsonConfigFileContent(
				config.config,
				ts.sys,
				repository,
				{
					allowJs: true,
					checkJs: false,
				},
				configFile,
			);
			const diagnostic = parsed.errors[0];
			if (diagnostic !== undefined)
				throw new Error(ts.flattenDiagnosticMessageText(diagnostic.messageText, "\n"));

			const discoverFilesFn = (root: string, includes: readonly string[]) =>
				ts.sys.readDirectory(root, sourceExtensions, sourceExclusions, includes);
			const candidates = [
				...discoverFilesFn(
					repository,
					sourceDirectories.map((path) => `${path}/**/*`),
				),
				...repositoryEntrypoints.map((path) => resolve(repository, path)),
				resolve(repository, "vitest.config.ts"),
			].filter(ts.sys.fileExists);
			const host = ts.createCompilerHost(parsed.options);
			host.getCurrentDirectory = () => repository;
			const program = ts.createProgram(
				[
					...new Set(candidates),
				],
				parsed.options,
				host,
			);
			const sourceFiles = program.getSourceFiles().filter((file) => {
				const path = relativePathFn(file.fileName);
				return (
					!program.isSourceFileFromExternalLibrary(file) &&
					!path.startsWith("src/_archive/") &&
					!path.startsWith("engine-rust/") &&
					!path.startsWith("../") &&
					!/(?:^|\/)(?:node_modules|[.]out|[.]output|target)(?:\/|$)/u.test(path)
				);
			});
			const files = new Map(
				sourceFiles.map((file) => [
					relativePathFn(file.fileName),
					file,
				]),
			);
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
			const electronBuilderConfig = ts.sys.readFile(
				resolve(repository, "electron-builder.yml"),
			);
			fingerprint.update(
				JSON.stringify([
					"typescript",
					ts.version,
				]),
			);
			for (const path of [
				"tsconfig.json",
				"tsconfig.test.json",
				"package.json",
				"package-lock.json",
			])
				fingerprint.update(
					JSON.stringify([
						path,
						ts.sys.readFile(resolve(repository, path)) ?? null,
					]),
				);
			fingerprint.update(
				JSON.stringify([
					"electron-builder.yml",
					electronBuilderConfig ?? null,
				]),
			);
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
				repository,
				program,
				sourceFiles,
				files,
				testFiles,
				roots,
				host,
				relativePathFn,
				sourceFingerprint: fingerprint.digest("hex"),
				frameworkCalls: readElectronBuilderHookExportsFn(electronBuilderConfig ?? ""),
			};
		},
		catch: (cause) =>
			new Error("Could not load the repository source program.", {
				cause,
			}),
	});

const resolveModuleEdgesFx = (
	file: ts.SourceFile,
	path: string,
	{
		repository,
		options,
		host,
		cache,
	}: {
		readonly repository: string;
		readonly options: ts.CompilerOptions;
		readonly host: ts.ModuleResolutionHost;
		readonly cache: ts.ModuleResolutionCache;
	},
) =>
	Effect.try({
		try: () => {
			const targets = new Set<string>();
			const unresolved = new Set<string>();
			const reportFn = (node: ts.Node, description: string) => {
				const { line } = file.getLineAndCharacterOfPosition(node.getStart(file));
				unresolved.add(`${path}:${line + 1} — ${description}`);
			};
			for (const { node, specifier, kind } of collectModuleReferencesFn(file)) {
				if (kind === "import.meta.glob") {
					const patterns = readGlobPatternsFn(specifier, repository, file.fileName);
					for (const issue of patterns.unresolved) reportFn(node, issue);
					if (patterns.includes.length === 0) continue;
					for (const found of ts.sys.readDirectory(
						repository,
						sourceExtensions,
						[
							...sourceExclusions,
							...patterns.excludes,
						],
						patterns.includes,
					))
						targets.add(found);
					continue;
				}
				if (specifier === undefined || !ts.isStringLiteralLike(specifier)) {
					reportFn(node, `computed ${kind}`);
					continue;
				}
				const [name] = specifier.text.split(/[?#]/u, 1);
				if (!isRepoSpecifierFn(name)) continue;
				const local = name.startsWith("/") ? resolve(repository, name.slice(1)) : name;
				const { resolvedModule } = ts.resolveModuleName(
					local,
					file.fileName,
					options,
					host,
					cache,
				);
				if (resolvedModule !== undefined) targets.add(resolvedModule.resolvedFileName);
				else if (isCodeSpecifierFn(name))
					reportFn(node, `unresolved ${kind} ${specifier.text}`);
			}
			return {
				targets,
				unresolved,
			};
		},
		catch: (cause) =>
			new Error(`Could not resolve repository imports in ${path}.`, {
				cause,
			}),
	});

/** Load both cohorts for symbol lookup, but trace the live graph exclusively from non-test roots. */
export const readRepositoryUsageProgramFx = Effect.fn("readRepositoryUsageProgramFx")(function* (
	directory: string,
) {
	const {
		repository,
		program,
		sourceFiles,
		files,
		testFiles,
		roots,
		host,
		relativePathFn,
		sourceFingerprint,
		frameworkCalls,
	} = yield* loadRepositorySourcesFx(directory);
	const productionFiles = new Set(roots);
	const dynamicImports = new Set<string>();
	const options = program.getCompilerOptions();
	const cache = ts.createModuleResolutionCache(repository, host.getCanonicalFileName, options);
	const resolution = {
		repository,
		options,
		host,
		cache,
	};

	// Set iteration visits newly added dependencies, keeping discovery and reachability together.
	for (const path of productionFiles) {
		const file = files.get(path);
		if (file === undefined) continue;
		const { targets, unresolved } = yield* resolveModuleEdgesFx(file, path, resolution);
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
		sourceFingerprint,
		dynamicImports: [
			...dynamicImports,
		].sort(),
	};
});
