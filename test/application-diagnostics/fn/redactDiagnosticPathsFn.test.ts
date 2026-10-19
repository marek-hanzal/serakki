import { describe, expect, it } from "vitest";
import { redactDiagnosticPathsFn } from "~/application-diagnostics/fn/redactDiagnosticPathsFn";

describe("known diagnostic roots", () => {
	it("replaces native and JSON-escaped roots while retaining their suffixes", () => {
		const roots = [
			{
				path: "C:\\Users\\Synthetic O'Connor\\Serakki",
				placeholder: "<app-root>" as const,
			},
			{
				path: "D:\\Synthetic Data\\Serakki",
				placeholder: "<data-root>" as const,
			},
		];
		const text = `at ${roots[0].path}\\resources\\app.asar:12:3\nsave ${roots[1].path}\\game\\current.serasave\n${JSON.stringify(
			{
				file: `${roots[1].path}\\editor\\project.json`,
			},
		)}`;
		const safe = redactDiagnosticPathsFn(text, roots);
		expect(safe).not.toContain("Synthetic");
		expect(safe).toContain("<app-root>\\resources\\app.asar:12:3");
		expect(safe).toContain("<data-root>\\game\\current.serasave");
		expect(safe).toContain('"file":"<data-root>\\\\editor\\\\project.json"');
	});

	it("replaces the longer root first when the installation is inside the data directory", () => {
		const roots = [
			{
				path: "/synthetic/data",
				placeholder: "<data-root>" as const,
			},
			{
				path: "/synthetic/data/app",
				placeholder: "<app-root>" as const,
			},
		];
		expect(
			redactDiagnosticPathsFn("/synthetic/data/app/main.js /synthetic/data/game/save", roots),
		).toBe("<app-root>/main.js <data-root>/game/save");
	});

	it("does not guess unknown paths or reinterpret unrelated text", () => {
		const text =
			"https://example.invalid/api/game artwork/icon.avif /elsewhere/file \\\\server\\share";
		expect(
			redactDiagnosticPathsFn(text, [
				{
					path: "/synthetic/data",
					placeholder: "<data-root>",
				},
			]),
		).toBe(text);
		expect(
			redactDiagnosticPathsFn(text, [
				{
					path: "",
					placeholder: "<data-root>",
				},
			]),
		).toBe(text);
	});
});
