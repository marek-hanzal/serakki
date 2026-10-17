// @vitest-environment jsdom
import { it } from "@effect/vitest";
import { Context, Effect, Layer } from "effect";
import { TestClock } from "effect/testing";
import { expect, vi } from "vitest";
import { CloudRendererLayer } from "~/cloud-runtime/layer/CloudRendererLayer";
import { ApplicationDiagnostics } from "~/application-diagnostics/service/ApplicationDiagnostics";
import { GameIncidentStorage } from "~/installed-game/service/GameIncidentStorage";

it.effect(
	"cloud diagnostics never sign or transfer logs or incident snapshots, even after an hour",
	() =>
		Effect.scoped(
			Effect.gen(function* () {
				const appFetchFn = vi.fn<typeof fetch>(async () => {
					throw new Error("Unexpected application request.");
				});
				const storageFetchFn = vi.fn<typeof fetch>(async () => {
					throw new Error("Unexpected storage request.");
				});
				vi.stubGlobal("fetch", storageFetchFn);
				yield* Effect.addFinalizer(() => Effect.sync(() => vi.unstubAllGlobals()));
				const context = yield* Layer.build(
					CloudRendererLayer("/api", "synthetic", appFetchFn),
				);
				const diagnostics = Context.get(context, ApplicationDiagnostics);
				const incidents = Context.get(context, GameIncidentStorage);
				yield* diagnostics.writeApplicationLogFx({
					level: "info",
					message: "Queued application record",
					body: "Private details",
				});
				yield* diagnostics.writeDiagnosticRecordFx({
					level: "info",
					category: [
						"game",
					],
					event: "ordinary-record",
				});
				yield* TestClock.adjust("5 minutes");
				yield* diagnostics.writeApplicationLogFx({
					level: "fatal",
					message: "Fatal application record",
					body: "Private failure",
				});
				yield* diagnostics.writeDiagnosticRecordFx(
					{
						level: "error",
						category: [
							"game",
						],
						event: "session-failed",
					},
					{
						flush: true,
					},
				);
				const originalFailure = new Error("Original game failure");
				const result = yield* Effect.fail(originalFailure).pipe(
					Effect.ensuring(
						incidents.writeFx({
							gameJson: "Private game configuration",
							saveBytes: Uint8Array.of(1, 2, 3),
							text: {
								incident: "Incident",
								failure: "Failure",
								history: "History",
								runtimeState: "State",
							},
						}),
					),
					Effect.result,
				);
				expect(result).toMatchObject({
					_tag: "Failure",
					failure: originalFailure,
				});
				yield* TestClock.adjust("1 hour");
				expect(appFetchFn).not.toHaveBeenCalled();
				expect(storageFetchFn).not.toHaveBeenCalled();
			}),
		),
);
