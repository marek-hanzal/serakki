import { Effect, Exit } from "effect";
import { expect, it } from "vitest";
import { createDiagnosticLogWriterFx } from "~/diagnostics/fx/createDiagnosticLogWriterFx";
import { DiagnosticLogFiles } from "~/diagnostics/constant/DiagnosticLogFiles";

it("retains local fatal evidence when the support destination fails", () => {
	const files = new Map<string, string>();
	const writer = Effect.runSync(
		createDiagnosticLogWriterFx({
			runtimeIdentity: "Synthetic runtime",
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
				body: "Failure while reading the current save",
			}),
		),
	);
	expect(Exit.isFailure(result)).toBe(true);
	const local = files.get(DiagnosticLogFiles.localApplication);
	expect(local).toContain("Renderer failed");
	expect(local).toContain("Failure while reading the current save");
	Effect.runSync(writer.closeFx);
});
