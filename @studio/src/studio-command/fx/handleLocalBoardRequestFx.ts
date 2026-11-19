import { Effect } from "effect";
import { readLocalServerAdmissionFx } from "~studio/application-backend/fx/readLocalServerAdmissionFx";
import { BoardCommandSchema } from "~studio/studio-command/schema/BoardCommandSchema";

/** The private CLI endpoint uses the same current-project bridge as MCP, independently of MCP activation. */
export const handleLocalBoardRequestFx = Effect.fn("handleLocalBoardRequestFx")(function* (
	request: Request,
) {
	const admission = yield* readLocalServerAdmissionFx;
	const runFn = admission?.boardCommandsFn;
	if (
		admission === undefined ||
		runFn === undefined ||
		request.headers.has("origin") ||
		request.headers.get("authorization") !== `Bearer ${admission.token}`
	)
		return new Response(null, {
			status: 404,
		});
	const input = yield* Effect.tryPromise(() => request.json()).pipe(
		Effect.flatMap((value) => Effect.try(() => BoardCommandSchema.parse(value))),
		Effect.result,
	);
	if (input._tag === "Failure")
		return new Response("Invalid Board command batch.", {
			status: 400,
		});
	return yield* Effect.tryPromise(() => runFn(input.success, request.signal)).pipe(
		Effect.map((result) => Response.json(result)),
		Effect.catch((cause) =>
			Effect.succeed(
				new Response(cause instanceof Error ? cause.message : String(cause), {
					status: 400,
				}),
			),
		),
	);
});
