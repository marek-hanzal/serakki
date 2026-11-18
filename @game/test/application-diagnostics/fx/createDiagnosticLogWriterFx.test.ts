import { Effect, Exit } from "effect";
import { expect, it } from "vitest";
import { createDiagnosticLogWriterFx } from "~/application-diagnostics/fx/createDiagnosticLogWriterFx";
import { DiagnosticLogFiles } from "~/application-diagnostics/constant/DiagnosticLogFiles";

it("retains redacted local fatal evidence when the support destination fails", () => {
	const files = new Map<string, string>();
	const writer = Effect.runSync(
		createDiagnosticLogWriterFx({
			runtimeIdentity: "Synthetic runtime",
			pathRoots: [
				{
					path: "/private/data",
					placeholder: "<data-root>",
				},
			],
			writeLastGameFn: () => undefined,
			writeFileFn: (name, contents) => {
				if (name === DiagnosticLogFiles.application)
					throw new Error("Support file unavailable");
				files.set(name, contents);
			},
		}),
	);
	const result = Effect.runSync(
		Effect.exit(
			writer.writeApplicationFx({
				level: "fatal",
				message: "Renderer failed",
				body: "Failure while reading /private/data/game/save.serasave",
			}),
		),
	);
	expect(Exit.isFailure(result)).toBe(true);
	const local = files.get(DiagnosticLogFiles.localApplication);
	expect(local).toContain("Renderer failed");
	expect(local).toContain("Failure while reading <data-root>/game/save.serasave");
	expect(local).not.toContain("/private/data");
	Effect.runSync(writer.closeFx);
});
