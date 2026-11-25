import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import { createHash } from "node:crypto";
import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";
import { Effect } from "effect";
import { CoverageSources } from "../constant/CoverageSources";
import { NativeCoverageSchema } from "../schema/NativeCoverageSchema";
import { NativeSourceCoverageSchema } from "../schema/NativeSourceCoverageSchema";

const execFileFn = promisify(execFile);
const root = fileURLToPath(new URL("../../../../../", import.meta.url));

/** Opens the LLVM profile and resolves branch counts against each frozen source span. */
export const readProfileFx = (addon: string, output: string, branchProfile: string) =>
	Effect.promise(async () => {
		const indexed = join(output, "engine.profdata");
		const llvmFn = (program: string, args: string[]) =>
			execFileFn(
				"mise.exe",
				[
					"-C",
					join(root, "@napi"),
					"exec",
					"--",
					program,
					...args,
				],
				{
					timeout: 30_000,
					windowsHide: true,
					maxBuffer: 16 * 2 ** 20,
				},
			);
		await llvmFn("llvm-profdata", [
			"merge",
			"-sparse",
			branchProfile,
			"-o",
			indexed,
		]);
		const { stdout: sourceSummary } = await llvmFn("llvm-cov", [
			"export",
			"-summary-only",
			`-instr-profile=${indexed}`,
			addon,
		]);
		const enginePrefix = `${join(root, "@engine", "src").replaceAll("\\", "/")}/`;
		const sourceFiles = NativeSourceCoverageSchema.parse(JSON.parse(sourceSummary))
			.data.flatMap(({ files }) => files)
			.flatMap(({ filename, summary }) => {
				const normalized = filename.replaceAll("\\", "/");
				return normalized.toLowerCase().startsWith(enginePrefix.toLowerCase())
					? [
							{
								path: normalized.slice(enginePrefix.length),
								...summary,
							},
						]
					: [];
			});
		assert.ok(
			sourceFiles.length > 0 &&
				new Set(sourceFiles.map(({ path }) => path)).size === sourceFiles.length,
		);
		const totalFn = (metric: "lines" | "branches" | "functions") =>
			sourceFiles.reduce(
				({ count, covered }, file) => ({
					count: count + file[metric].count,
					covered: covered + file[metric].covered,
				}),
				{
					count: 0,
					covered: 0,
				},
			);
		writeFileSync(
			join(output, "native-engine-coverage.json"),
			JSON.stringify(
				{
					totals: {
						lines: totalFn("lines"),
						branches: totalFn("branches"),
						functions: totalFn("functions"),
					},
					files: sourceFiles,
				},
				null,
				2,
			) + "\n",
		);
		const { stdout } = await llvmFn("llvm-cov", [
			"export",
			"-skip-functions",
			"-skip-expansions",
			`-instr-profile=${indexed}`,
			addon,
			"-sources",
			...CoverageSources.map(({ source }) => join(root, source)),
		]);
		writeFileSync(join(output, "native-coverage.json"), stdout);
		const { data } = NativeCoverageSchema.parse(JSON.parse(stdout));
		const files = data.flatMap(({ files }) => files);
		const sourceFn = ({ source, snapshot }: { source: string; snapshot: string }) => {
			const contents = readFileSync(join(output, snapshot), "utf8");
			const normalized = contents.replaceAll("\r\n", "\n");
			const matches = files.filter(
				({ filename }) =>
					filename.replaceAll("\\", "/").toLowerCase() ===
					join(root, source).replaceAll("\\", "/").toLowerCase(),
			);
			const [matched] = matches;
			assert.ok(
				matched && matches.length === 1,
				`Coverage must map to ${source} in this checkout.`,
			);
			const locationFn = (offset: number) => {
				const lines = normalized.slice(0, offset).split("\n");
				return {
					line: lines.length,
					column: (lines.at(-1)?.length ?? 0) + 1,
				};
			};
			const branchFn = ({
				anchor,
				expression = anchor,
				expectedRegions = 1,
			}: {
				anchor: string;
				expression?: string;
				expectedRegions?: number;
			}) => {
				const anchorOffset = normalized.indexOf(anchor);
				assert.ok(
					anchorOffset >= 0 && anchorOffset === normalized.lastIndexOf(anchor),
					`Locate a unique source span for ${anchor}.`,
				);
				const offset = anchor.indexOf(expression);
				assert.ok(offset >= 0 && offset === anchor.lastIndexOf(expression));
				const { line, column } = locationFn(anchorOffset + offset);
				const end = locationFn(anchorOffset + offset + expression.length);
				const regions = matched.branches.filter(
					([startLine, startColumn, endLine, endColumn]) =>
						startLine === line &&
						startColumn === column &&
						endLine === end.line &&
						endColumn === end.column,
				);
				assert.ok(
					regions.length === expectedRegions,
					`Expected ${expectedRegions} compiler regions for ${expression} at line ${line}, got ${regions.length}.`,
				);
				return {
					line,
					column,
					trueHits: regions.reduce((total, region) => total + region[4], 0),
					falseHits: regions.reduce((total, region) => total + region[5], 0),
				};
			};
			return {
				source,
				sourceSha256: createHash("sha256").update(contents).digest("hex"),
				branchFn,
			};
		};
		return sourceFn;
	});
