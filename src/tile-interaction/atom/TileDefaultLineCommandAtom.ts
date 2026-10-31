import { RendererCommandRuntime } from "~/application-runtime/atom/RendererCommandRuntime";
import { Cause, Effect, Exit } from "effect";
import * as Atom from "effect/reactivity/Atom";
import * as AtomRef from "effect/reactivity/AtomRef";

import { makeExactGameAtomFamilyFx } from "~/game-presentation/fx/makeExactGameAtomFamilyFx";
import { settleRendererCommandFailureFx } from "~/game-presentation/fx/settleRendererCommandFailureFx";
import { toDiagnosticValueFn } from "~/application-diagnostics/fn/toDiagnosticValueFn";
import { writeDiagnosticRecordFx } from "~/application-diagnostics/fx/writeDiagnosticRecordFx";
import { RendererRuntime } from "~/application-runtime/service/RendererRuntime";
import { enqueueDefaultLineFx } from "~/production-job/fx/enqueueDefaultLineFx";
import { fillDefaultLineQueueFx } from "~/production-job/fx/fillDefaultLineQueueFx";

interface Command {
	readonly kind: "enqueue" | "fill";
	readonly ownerItemId: string;
}

interface AdmittedCommand extends Command {
	readonly generation: number;
}

/**
 * Immediately admits independent default-line queue actions for the mounted Pixi game surface.
 *
 * Repeated actions for the same owner coalesce while their engine command is
 * unsettled. Different owners still overlap and revalidate
 * against canonical engine state without a presentation-wide lock.
 */
export const TileDefaultLineCommandAtom = Effect.runSync(
	makeExactGameAtomFamilyFx((game) => {
		const activeOwners = AtomRef.make<ReadonlySet<string>>(new Set<string>());
		let commandGeneration = 0;
		const fatalCauseAtom = Atom.make<Cause.Cause<unknown> | undefined>(undefined).pipe(
			Atom.setIdleTTL(0),
		);
		const runnerAtom = RendererCommandRuntime.fn(
			(command: AdmittedCommand) =>
				Effect.gen(function* () {
					// Keep command rejection distinct from Game admission or teardown failure.
					const exit = yield* Effect.exit(
						game.runFx(
							Effect.exit(
								Effect.gen(function* () {
									if (command.kind === "enqueue") {
										return {
											kind: command.kind,
											result: yield* enqueueDefaultLineFx({
												ownerItemId: command.ownerItemId,
											}),
										} as const;
									}
									return {
										kind: command.kind,
										result: yield* fillDefaultLineQueueFx({
											ownerItemId: command.ownerItemId,
										}),
									} as const;
								}),
							),
						),
					);
					const commandExit = Exit.isFailure(exit) ? exit : exit.value;
					if (commandExit._tag === "Failure") {
						yield* writeDiagnosticRecordFx({
							category: [
								"game",
								"command",
							],
							event: Exit.isFailure(exit)
								? "default-line-command-failed"
								: "default-line-queue-rejected",
							level: Exit.isFailure(exit) ? "error" : "warning",
							sessionId: game.diagnosticSessionId,
							data: {
								action: command.kind,
								generation: command.generation,
								ownerItemId: command.ownerItemId,
								cause: toDiagnosticValueFn(commandExit.cause),
							},
						});
						return yield* settleRendererCommandFailureFx({
							cause: commandExit.cause,
							game,
							// Expected rejection has no Board presentation to acknowledge or reset.
							onFailureFx: () => Effect.void,
							setFatalCauseFx: (cause) => Atom.set(fatalCauseAtom, cause),
						});
					}
					yield* writeDiagnosticRecordFx({
						category: [
							"game",
							"command",
						],
						event: "default-line-queue-succeeded",
						level: "info",
						sessionId: game.diagnosticSessionId,
						data: {
							action: command.kind,
							generation: command.generation,
							ownerItemId: command.ownerItemId,
							result: toDiagnosticValueFn(commandExit.value),
						},
					});
				}).pipe(
					Effect.ensuring(
						Effect.sync(() => {
							// Admission outlives individual concurrent runners and their UI subscriptions.
							const next = new Set(activeOwners.value);
							next.delete(command.ownerItemId);
							activeOwners.set(next);
						}),
					),
				),
			{
				concurrent: true,
			},
		).pipe(Atom.setIdleTTL(0));

		return Atom.writable(
			(get) => {
				get(runnerAtom);
				const fatalCause = get(fatalCauseAtom);
				if (fatalCause !== undefined) throw fatalCause;
				get.addFinalizer(activeOwners.subscribe((owners) => get.setSelf(owners)));
				return activeOwners.value;
			},
			(context, command: Command) => {
				if (activeOwners.value.has(command.ownerItemId)) return;
				activeOwners.set(
					new Set([
						...activeOwners.value,
						command.ownerItemId,
					]),
				);
				const generation = ++commandGeneration;
				RendererRuntime.runSync(
					writeDiagnosticRecordFx({
						category: [
							"game",
							"command",
						],
						event: "default-line-queue-admitted",
						level: "info",
						sessionId: game.diagnosticSessionId,
						data: {
							action: command.kind,
							generation,
							ownerItemId: command.ownerItemId,
						},
					}),
				);
				context.set(runnerAtom, {
					...command,
					generation,
				});
			},
		).pipe(Atom.setIdleTTL(0));
	}),
);
