import { Console, Effect, FileSystem, Path } from "effect";
import { analyzeRepositoryUsageFx } from "~/serakki-utils/fx/analyzeRepositoryUsageFx";

const categories = {
	"test-only": {
		title: "Referenced only by tests",
		guide: "Follow the test references. Keep useful coverage on the live entry point.",
	},
	"write-only": {
		title: "Written with no observed production read",
		guide: "Check callers that provide the field and any boundary that consumes the whole object.",
	},
	"unreachable-module": {
		title: "Modules outside production reachability",
		guide: "Check the entrypoint list and any registration outside the import graph.",
	},
	"type-only": {
		title: "Referenced only as a production type",
		guide: "Keep the live type contract separate from any runtime value under review.",
	},
	"no-static-use": {
		title: "No static consumption found",
		guide: "Read the declaration and verify the owning boundary before removing it.",
	},
	"dynamic-review": {
		title: "Dynamic usage needs review",
		guide: "Inspect the evidence for whole-object use, computed keys and other indirect consumers.",
	},
} satisfies Record<
	analyzeRepositoryUsageFx.Candidate["category"],
	{
		readonly title: string;
		readonly guide: string;
	}
>;

const inlineCodeFn = (text: string) => {
	const value = text.replace(/[\r\n]+/gu, " ").replaceAll("|", "\\|");
	const longestRun = Math.max(0, ...(value.match(/`+/gu) ?? []).map((run) => run.length));
	const fence = "`".repeat(longestRun + 1);
	return `${fence} ${value} ${fence}`;
};

const renderTestOnlyInputsFn = (
	inputs: analyzeRepositoryUsageFx.Result["testOnlyInputs"],
	detailed: boolean,
) => {
	if (inputs.length === 0) return [];
	const displayed = detailed ? inputs : inputs.slice(0, 100);
	const guide =
		"These leads describe supply at direct calls, independent of reads inside the callable. Known runtime escapes and opaque arguments are excluded. Verify the owner and indirect consumers before removal.";
	return [
		"",
		`## Inputs supplied only by tests (${inputs.length})`,
		"",
		displayed.length < inputs.length
			? `${guide} Showing ${displayed.length} of ${inputs.length}.`
			: guide,
		"",
		"| Location | Callable input | Prod omissions | Test supplies | Evidence |",
		"| --- | --- | ---: | ---: | --- |",
		...displayed.map(
			({ path, line, input, productionOmissions, testSupplies, evidence }) =>
				`| ${inlineCodeFn(`${path}:${line}`)} | ${inlineCodeFn(input)} | ${productionOmissions} | ${testSupplies} | ${evidence.map(inlineCodeFn).join("<br>")} |`,
		),
	];
};

const renderReportFn = (analysis: analyzeRepositoryUsageFx.Result, detailed: boolean) => {
	const lines = [
		"# Dead code review",
		"",
		`Scope ${inlineCodeFn(analysis.scope)} · ${analysis.candidates.length} candidates · ${analysis.testOnlyInputs.length} inputs supplied only by tests · ${analysis.productionFileCount} reachable production files · ${analysis.testFileCount} test files.`,
		"",
		`Compiler ${inlineCodeFn(`TypeScript Native ${analysis.compilerVersion}`)}.`,
		"",
		`Scanned inputs SHA-256 ${inlineCodeFn(analysis.sourceFingerprint)}.`,
		"",
		"Use this as a review queue. Verify the owner and consumers before removing code. Counts reflect static references in reachable modules, including callers in those modules that may never execute. Calls are included in reads. The scope filters the report. Tests contribute separate evidence and do not establish production reachability.",
		"",
		"The scan covers the TypeScript app and its Electron, CLI, Worker and build entrypoints. The native C++ core is outside the scan; its TypeScript parity and benchmark entrypoints participate. Candidate declarations include top-level symbols, local callables and explicitly typed members. Inferred anonymous fields and ordinary local values have partial coverage. Check reflection, framework registration, untyped consumers and authored data at the owning boundary.",
	];
	if (!detailed && analysis.candidates.length + analysis.testOnlyInputs.length > 0) {
		const counts = new Map<string, number>();
		for (const { path } of [
			...analysis.candidates,
			...analysis.testOnlyInputs,
		]) {
			const directory = path.split("/").slice(0, 2).join("/");
			counts.set(directory, (counts.get(directory) ?? 0) + 1);
		}
		lines.push(
			"",
			"The overview samples large groups. Run `argc dead-code PATH` for all rows in a file or directory. Use `argc dead-code .` for all rows in the repository.",
			"",
			"## Scope suggestions by candidate count",
			"",
		);
		for (const [path, count] of [
			...counts,
		]
			.sort((left, right) => right[1] - left[1])
			.slice(0, 10))
			lines.push(`- ${inlineCodeFn(path)} · ${count}`);
	}
	if (analysis.candidates.length + analysis.testOnlyInputs.length === 0)
		lines.push("", "No candidates in this scope.");
	lines.push(...renderTestOnlyInputsFn(analysis.testOnlyInputs, detailed));
	for (const [category, { title, guide }] of Object.entries(categories)) {
		const candidates = analysis.candidates.filter((entry) => entry.category === category);
		if (candidates.length === 0) continue;
		const highSignal =
			category === "test-only" ||
			category === "unreachable-module" ||
			category === "type-only";
		const displayed = detailed ? candidates : candidates.slice(0, highSignal ? 100 : 20);
		lines.push(
			"",
			`## ${title} (${candidates.length})`,
			"",
			displayed.length < candidates.length
				? `${guide} Showing ${displayed.length} of ${candidates.length}.`
				: guide,
			"",
			"| Location | Symbol | Kind | Prod calls | Prod reads | Prod types | Prod writes | Test refs | Evidence |",
			"| --- | --- | --- | ---: | ---: | ---: | ---: | ---: | --- |",
		);
		for (const entry of displayed) {
			const evidence = entry.evidence.map(inlineCodeFn).join("<br>") || "—";
			lines.push(
				`| ${inlineCodeFn(`${entry.path}:${entry.line}`)} | ${inlineCodeFn(entry.symbol)} | ${entry.kind} | ${entry.productionCalls} | ${entry.productionReads} | ${entry.productionTypeReferences} | ${entry.productionWrites} | ${entry.testReferences} | ${evidence} |`,
			);
		}
	}
	lines.push("", `## Production entrypoints (${analysis.roots.length})`, "");
	lines.push(...analysis.roots.map((entry) => `- ${inlineCodeFn(entry)}`));
	lines.push("", `## Unresolved dynamic imports (${analysis.dynamicImports.length})`, "");
	lines.push(...analysis.dynamicImports.map((entry) => `- ${inlineCodeFn(entry)}`));
	return `${lines.join("\n")}\n`;
};

/** Publish one complete advisory report, leaving no partial candidate rows for readers. */
export const writeRepositoryUsageReportFx = Effect.fn("writeRepositoryUsageReportFx")(
	function* (props: { readonly repository: string; readonly scope?: string }) {
		const analysis = yield* analyzeRepositoryUsageFx(props);
		const fileSystem = yield* FileSystem.FileSystem;
		const path = yield* Path.Path;
		const directory = path.resolve(props.repository, ".out/dead-code");
		const target = path.join(directory, props.scope === undefined ? "report.md" : "scoped.md");
		yield* fileSystem.makeDirectory(directory, {
			recursive: true,
		});
		yield* Effect.scoped(
			Effect.gen(function* () {
				const pending = yield* fileSystem.makeTempFileScoped({
					directory,
				});
				yield* fileSystem.writeFileString(
					pending,
					renderReportFn(analysis, props.scope !== undefined),
				);
				yield* fileSystem.rename(pending, target);
			}),
		);
		yield* Console.log(
			`Dead code review wrote ${target} (${analysis.candidates.length} candidates, ${analysis.testOnlyInputs.length} inputs supplied only by tests).`,
		);
	},
);
