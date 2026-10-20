import { describe, expect, it } from "vitest";
import { APPLICATION_LOG_BODY_MAX_LENGTH } from "~/application-diagnostics/constant/APPLICATION_LOG_BODY_MAX_LENGTH";
import { ApplicationLogRecordSchema } from "~/application-diagnostics/schema/ApplicationLogRecordSchema";
import { formatApplicationDiagnosticTextFn } from "~/application-diagnostics/fn/formatApplicationDiagnosticTextFn";
import { formatDiagnosticValueTextFn } from "~/application-diagnostics/fn/formatDiagnosticValueTextFn";
describe("formatDiagnosticValueTextFn", () => {
	it("renders explicit unredacted intermediate values before the persistence boundary", () => {
		const path = "/Users/developer/Project/serakki/editor/project.json";
		const text = formatDiagnosticValueTextFn({
			value: {
				cause: {
					message: "Project creation failed",
					path,
				},
			},
		});

		expect(text).toContain("Project creation failed");
		expect(text).toContain(path);
		expect(text).not.toContain("{");
	});

	it("redacts nested Error evidence and the prefix before a console fallback can receive it", () => {
		const cause = new Error("read /synthetic/data/private.json");
		cause.stack = "Error: nested\n    at read (/synthetic/app/read.ts:4:2)";
		const error = new Error("open /synthetic/data/private.json", {
			cause,
		});
		error.stack = "Error: outer\n    at open (/synthetic/app/open.ts:12:3)";
		const body = formatApplicationDiagnosticTextFn({
			value: error,
			prefix: "Root: /synthetic/data",
			pathRoots: [
				{
					path: "/synthetic/app",
					placeholder: "<app-root>",
				},
				{
					path: "/synthetic/data",
					placeholder: "<data-root>",
				},
			],
		});
		expect(body).not.toMatch(/Synthetic|synthetic|Unknown Private/u);
		expect(body).toContain("<app-root>/open.ts:12:3");
		expect(body).toContain("<app-root>/read.ts:4:2");
	});

	it("keeps expanded renderer failures inside the application IPC contract", () => {
		const body = formatApplicationDiagnosticTextFn({
			value: Object.fromEntries(
				Array.from(
					{
						length: 50,
					},
					(_, index) => [
						`failure-${index}`,
						"\n".repeat(450),
					],
				),
			),
			prefix: "Boundary: renderer root",
		});

		expect(body.length).toBeLessThanOrEqual(APPLICATION_LOG_BODY_MAX_LENGTH);
		expect(body).toContain("diagnostic text truncated during formatting");
		expect(() =>
			ApplicationLogRecordSchema.parse({
				level: "fatal",
				message: "Renderer entered the fatal boundary",
				body,
			}),
		).not.toThrow();
	});

	it("marks truncation performed while normalizing unknown failures", () => {
		const body = formatApplicationDiagnosticTextFn({
			value: {
				message: "x".repeat(100_000),
			},
		});

		expect(body).toContain("diagnostic value truncated during normalization");
		expect(body.length).toBeLessThanOrEqual(APPLICATION_LOG_BODY_MAX_LENGTH);
	});
});
