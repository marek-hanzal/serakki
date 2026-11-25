import assert from "node:assert/strict";
import { Effect } from "effect";
import { Skb3 } from "~/engine-worker/constant/Skb3";
import { readPreviousBoardWitnessFn } from "~/engine-worker/fn/readPreviousBoardWitnessFn";
import { EnginePublicationSchema } from "~/engine-worker/schema/EnginePublicationSchema";
import { EngineWorkerContextSchema } from "~/engine-worker/schema/EngineWorkerContextSchema";
import type { View } from "../type/View";

/** Tracks view selection revisions and consumes only the observation the harness checked. */
export const viewFx = (
	queryFn: (op: number, payload: unknown) => unknown,
	controlFn: (op: number, payload: unknown) => unknown,
) =>
	Effect.sync((): View => {
		let viewRevision = 0;
		const contextFn = () =>
			EngineWorkerContextSchema.parse(queryFn(Skb3.Query["publication.context"], {}));
		const watchFn = (itemId: number | null) => {
			viewRevision++;
			assert.deepEqual(
				controlFn(Skb3.Control["view.set"], {
					viewRevision,
					boardObservationRevision: 1,
					detail:
						itemId === null
							? null
							: {
									watchId: viewRevision,
									target: {
										kind: "instance",
										itemId,
									},
								},
				}),
				{
					viewRevision,
				},
			);
			return viewRevision;
		};
		return {
			mountFn: () => {
				// A fresh native Session starts with no published observation or watches.
				viewRevision = 0;
				watchFn(null);
			},
			watchFn,
			contextFn,
			readFn: (previousBoard) =>
				EnginePublicationSchema.parse(
					queryFn(Skb3.Query["publication.read"], {
						previousBoard: previousBoard
							? readPreviousBoardWitnessFn(contextFn(), previousBoard)
							: null,
					}),
				),
			consumeFn: (publication) =>
				assert.deepEqual(
					controlFn(Skb3.Control["publication.consume"], {
						throughSequence: publication.readSequence,
						viewRevision: publication.viewRevision,
						resetRevision: publication.resetRevision,
						navigationSequence: publication.liveCurrentSpaceChanged?.sequence ?? null,
					}),
					{
						pending: false,
					},
				),
		};
	});
