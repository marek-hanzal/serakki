import { isMatching, match } from "ts-pattern";
import type { GameWorkerClient } from "~/game-worker/type/GameWorkerClient";
import type { GameWorkerProtocolSchema } from "~/game-worker/schema/GameWorkerProtocolSchema";
import type { GameViewSchema } from "~/game-view/schema/GameViewSchema";

export namespace applyGameViewFrameFn {
	export type Result =
		| {
				readonly kind: "applied";
				readonly value: GameWorkerClient.View;
		  }
		| {
				readonly kind: "resync";
				readonly failedPublicationId: number;
		  };
}

/** Applies a domain patch only to its acknowledged base; no missing world state is guessed. */
export const applyGameViewFrameFn = ({
	previous,
	frame,
}: {
	readonly previous: GameWorkerClient.View | undefined;
	readonly frame: GameWorkerProtocolSchema.Frame;
}): applyGameViewFrameFn.Result => {
	const base = {
		publicationId: frame.publicationId,
		viewRevision: frame.viewRevision,
		throughSequence: frame.throughSequence,
		simulationStep: frame.simulationStep,
		presentation: frame.presentation,
		liveCurrentSpaceChanged: frame.liveCurrentSpaceChanged,
	};
	return match(frame)
		.returnType<applyGameViewFrameFn.Result>()
		.with(
			{
				mode: "snapshot",
			},
			(snapshot) => ({
				kind: "applied",
				value: {
					...base,
					session: snapshot.session,
					view: {
						board: snapshot.board,
						detail: snapshot.detail,
						interaction: snapshot.interaction,
						hints: snapshot.hints,
					},
				},
			}),
		)
		.with(
			{
				mode: "update",
			},
			(update) => {
				// Publication zero is the renderer placeholder between open and the first snapshot.
				if (!previous?.publicationId || update.basePublicationId !== previous.publicationId)
					return {
						kind: "resync",
						failedPublicationId: update.publicationId,
					};
				let board = previous.view.board;
				const change = update.board;
				if (change === null) board = null;
				else if (change !== undefined) {
					const next = match(change)
						.returnType<
							| {
									kind: "ok";
									board: GameViewSchema.Board;
							  }
							| {
									kind: "resync";
							  }
						>()
						.with(
							{
								kind: "replace",
							},
							({ value }) => ({
								kind: "ok",
								board: value,
							}),
						)
						.with(
							{
								kind: "patch",
							},
							(patch) => {
								if (board === null || patch.boardEpoch !== board.boardEpoch)
									return {
										kind: "resync",
									};
								let actors = board.actors;
								if (patch.actors !== undefined) {
									const removed = new Set(patch.actors.remove);
									const upserted = new Map(
										patch.actors.upsert.map((actor) => [
											actor.id,
											actor,
										]),
									);
									if (
										removed.size !== patch.actors.remove.length ||
										upserted.size !== patch.actors.upsert.length ||
										patch.actors.upsert.some((actor) => removed.has(actor.id))
									)
										return {
											kind: "resync",
										};
									const retained = board.actors
										.filter((actor) => !removed.has(actor.id))
										.map((actor) => {
											const replacement = upserted.get(actor.id);
											upserted.delete(actor.id);
											return replacement ?? actor;
										});
									actors = [
										...retained,
										...upserted.values(),
									];
								}
								return {
									kind: "ok",
									board: {
										...board,
										actors,
										environment: patch.environment ?? board.environment,
										navigationNotice:
											patch.navigationNotice === undefined
												? board.navigationNotice
												: patch.navigationNotice,
									},
								};
							},
						)
						.exhaustive();
					if (
						isMatching(
							{
								kind: "resync",
							},
							next,
						)
					)
						return {
							kind: "resync",
							failedPublicationId: update.publicationId,
						};
					board = next.board;
				}
				return {
					kind: "applied",
					value: {
						...base,
						session:
							typeof update.session === "number"
								? {
										...previous.session,
										timeOfDayMs: update.session,
									}
								: update.session,
						view: {
							board,
							detail:
								update.detail === undefined ? previous.view.detail : update.detail,
							interaction:
								update.interaction === undefined
									? previous.view.interaction
									: update.interaction,
							hints: update.hints,
						},
					},
				};
			},
		)
		.exhaustive();
};
