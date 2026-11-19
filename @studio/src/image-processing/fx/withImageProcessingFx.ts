import { Effect, type Layer } from "effect";
import * as RpcClient from "effect/rpc/RpcClient";
import type * as Worker from "effect/workers/Worker";
import { withWorkerRpcFx } from "~studio/worker-rpc/fx/withWorkerRpcFx";
import { ImageProcessingError } from "../error/ImageProcessingError";
import { ImageProcessing } from "../service/ImageProcessing";
import { ImageProcessingRpc } from "../schema/ImageProcessingRpc";

/** Image policy retains its two-worker pool and exact caller-owned byte copies. */
export const withImageProcessingFx = <Value, Failure, Requirements>(
	effect: Effect.Effect<Value, Failure, Requirements>,
	platform: Layer.Layer<Worker.WorkerPlatform | Worker.Spawner>,
	terminateFx: Effect.Effect<void>,
) =>
	withWorkerRpcFx(
		{
			platform,
			terminateFx,
			size: 2,
			clientFx: RpcClient.make(ImageProcessingRpc),
			readyFx: (client) => client.Ready(),
			errorFn: (phase, cause) =>
				new ImageProcessingError({
					message: {
						startup: "Image workers could not start.",
						ready: "Image workers did not become ready.",
						request: typeof cause === "string" ? cause : "Image worker failed.",
					}[phase],
					cause,
				}),
		},
		(client) =>
			Effect.provideService(effect, ImageProcessing, {
				bakeMaterialFx: (request) =>
					client.requestFx((rpc) =>
						rpc.BakeMaterial({
							...request,
							inputs: request.inputs.map((input) => ({
								...input,
								bytes: Uint8Array.from(input.bytes),
							})),
						}),
					),
				processFx: (request) =>
					client.requestFx((rpc) =>
						rpc.Process({
							...request,
							// Only this exact private view crosses the transferable boundary.
							bytes: Uint8Array.from(request.bytes),
						}),
					),
			}),
	);
