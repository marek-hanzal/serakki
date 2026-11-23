import { describe, expect, it } from "vitest";
import { redactDiagnosticPathsFn } from "~/diagnostics/fn/redactDiagnosticPathsFn";

describe("known diagnostic roots", () => {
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
});
