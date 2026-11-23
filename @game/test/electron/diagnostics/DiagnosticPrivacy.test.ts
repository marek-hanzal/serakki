import { Effect } from "effect";
import { mkdtemp, readFile, readdir, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import { formatApplicationDiagnosticTextFn } from "~/diagnostics/fn/formatApplicationDiagnosticTextFn";
import { createDiagnosticLogFx } from "~electron/main/diagnostics/createDiagnosticLogFx";
import { writeFatalApplicationLogFx } from "~electron/main/diagnostics/writeFatalApplicationLogFx";

vi.mock("electron", () => ({
	app: {
		isPackaged: true,
	},
	shell: {
		openPath: vi.fn(),
	},
}));

const layouts = [
	{
		app: "C:\\Users\\Synthetic Player\\Serakki",
		data: "D:\\Synthetic Data\\Serakki",
		separator: "\\",
	},
	{
		app: "/Applications/Synthetic Serakki.app",
		data: "/Users/Synthetic Player/.serakki",
		separator: "/",
	},
];
const directories: string[] = [];
afterEach(async () => {
	for (const directory of directories.splice(0))
		await rm(directory, {
			recursive: true,
			force: true,
		});
	vi.clearAllMocks();
});

describe("native diagnostic privacy", () => {
	it.each(layouts)(
		"replaces the two roots in persisted application, structured and fatal records: $app",
		async ({ app, data, separator }) => {
			const pathRoots = [
				{
					path: app,
					placeholder: "<app-root>" as const,
				},
				{
					path: data,
					placeholder: "<data-root>" as const,
				},
			];
			const text = `read '${app}${separator}resources${separator}app.asar:12:3'\nwrite '${data}${separator}game${separator}save.serasave'`;
			const directory = await mkdtemp(join(tmpdir(), "serakki-log-privacy-"));
			directories.push(directory);
			const log = Effect.runSync(createDiagnosticLogFx(directory, pathRoots));
			const cause = new Error(
				JSON.stringify({
					file: `${data}${separator}studio${separator}project.json`,
				}),
			);
			cause.stack = `Error: nested\n    at read (${app}${separator}read.ts:4:2)`;
			const error = new Error(text, {
				cause,
			});
			error.stack = `Error: read failed\n    at read (${app}${separator}read.ts:12:3)`;
			try {
				const body = formatApplicationDiagnosticTextFn({
					value: {
						error,
						nested: [
							text,
							cause.message,
						],
					},
				});
				const record = {
					level: "error" as const,
					message: `Open ${data}`,
					body,
				};
				Effect.runSync(log.writeApplicationFx(record));
				Effect.runSync(
					log.writeFx({
						category: [
							"diagnostics",
							app,
						],
						event: data,
						sessionId: "session:test",
						level: "error",
						data: {
							[data]: text,
							unlisted: [
								text,
								cause.message,
							],
							token: "private-token",
							projectId: "private-studio-project",
							email: "private@example.invalid",
							error: "private raw error",
						},
					}),
				);
			} finally {
				Effect.runSync(log.closeFx);
			}
			await Effect.runPromise(
				writeFatalApplicationLogFx({
					openLogFx: createDiagnosticLogFx(directory, pathRoots),
					pathRoots,
					error,
				}),
			);
			for (const name of await readdir(directory)) {
				const contents = await readFile(join(directory, name), "utf8");
				expect(contents).not.toContain("Synthetic");
				expect(contents).not.toContain("private-token");
				expect(contents).not.toContain("private-studio-project");
				expect(contents).not.toContain("private@example.invalid");
			}
			const application = await readFile(join(directory, "application.md"), "utf8");
			expect(application).toContain(
				`<app-root>${separator}resources${separator}app.asar:12:3`,
			);
			expect(application).toContain(`<data-root>${separator}game${separator}save.serasave`);
		},
	);
});
