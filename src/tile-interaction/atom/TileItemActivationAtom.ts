import { RendererCommandRuntime } from "~/application-runtime/atom/RendererCommandRuntime";
import { Cause, Effect } from "effect";
import * as Atom from "effect/reactivity/Atom";
import * as AtomRef from "effect/reactivity/AtomRef";

import { makeExactGameAtomFamilyFx } from "~/game-presentation/fx/makeExactGameAtomFamilyFx";
import { settleRendererCommandFailureFx } from "~/game-presentation/fx/settleRendererCommandFailureFx";
import { toDiagnosticValueFn } from "~/application-diagnostics/fn/toDiagnosticValueFn";
import { writeDiagnosticRecordFx } from "~/application-diagnostics/fx/writeDiagnosticRecordFx";
import { RendererRuntime } from "~/application-runtime/service/RendererRuntime";
import { requestGameWorkerFx } from "~/game-worker/fx/requestGameWorkerFx";

interface Command {
	readonly kind: "fill" | "enqueue";
	readonly ownerItemId: string;
	readonly ownerRevision: string;
	readonly onOpenFx: Effect.Effect<void>;
}

interface AdmittedCommand extends Command {
	readonly generation: number;
}

/**
 * Immediately admits independent Item activations for the mounted Pixi game surface.
 *
 * Repeated actions for the same owner coalesce while their engine command is
 * unsettled. Different owners still overlap and revalidate
 * against canonical engine state without a presentation-wide lock.
 */
export const TileItemActivationAtom = Effect.runSync(
	makeExactGameAtomFamilyFx((game) => {
		const activeOwners = AtomRef.make<ReadonlySet<string>>(new Set<string>());
		let commandGeneration = 0;
		const fatalCauseAtom = Atom.make<Cause.Cause<unknown> | undefined>(undefined).pipe(
			Atom.setIdleTTL(0),
		);
		const runnerAtom = RendererCommandRuntime.fn(
			(command: AdmittedCommand) =>
				Effect.gen(function* () {
					const board = game.getViewFn().view.board;
					if (board === null) return;
					const commandExit = yield* Effect.exit(
						requestGameWorkerFx({
							game,
							request: {
								op: "item.activate",
								payload: {
									origin: {
										kind: "board",
										boardEpoch: board.boardEpoch,
									},
									item: {
										itemId: command.ownerItemId,
										revision: command.ownerRevision,
									},
									intent: command.kind === "fill" ? "fill-queue" : "primary",
								},
							},
						}),
					);
					if (commandExit._tag === "Failure") {
						yield* writeDiagnosticRecordFx({
							category: [
								"game",
								"command",
							],
							event: "item-activation-rejected",
							level: "warning",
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
							// Expected command rejections settle this admission; the client owns fatal session failures.
							onFailureFx: () => Effect.void,
							setFatalCauseFx: (cause) => Atom.set(fatalCauseAtom, cause),
						});
					}
					// Accepted commands settle independently; only the latest player intent may open UI.
					if (
						commandExit.value === "open-detail" &&
						command.generation === commandGeneration
					) {
						const current = game.getViewFn().view.board;
						const owner = current?.actors.find(
							(item) => item.id === command.ownerItemId,
						);
						if (
							current?.boardEpoch === board.boardEpoch &&
							owner?.revision === command.ownerRevision
						)
							yield* command.onOpenFx;
					}
					yield* writeDiagnosticRecordFx({
						category: [
							"game",
							"command",
						],
						event: "item-activation-settled",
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
						event: "item-activation-admitted",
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
