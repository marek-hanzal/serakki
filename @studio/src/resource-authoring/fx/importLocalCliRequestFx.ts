import { Effect } from "effect";
import { StudioCliImportSchema } from "~studio/resource-authoring/schema/StudioCliImportSchema";
import { readLocalServerAdmissionFx } from "~studio/application-backend/fx/readLocalServerAdmissionFx";
import { StudioCliReplaceArtworkSchema } from "~studio/resource-authoring/schema/StudioCliReplaceArtworkSchema";
import { z } from "zod";
import { isMatching, match, P } from "ts-pattern";

const requestSchema = z.union([
	StudioCliImportSchema,
	StudioCliReplaceArtworkSchema,
]);

/** Only the launch-local discovery token admits the CLI's native file paths. */
export const importLocalCliRequestFx = Effect.fn("importLocalCliRequestFx")(function* (
	request: Request,
) {
	const admission = yield* readLocalServerAdmissionFx;
	if (
		admission === undefined ||
		(admission.importFn === undefined && admission.replaceArtworkFn === undefined) ||
		request.headers.has("origin") ||
		request.headers.get("authorization") !== `Bearer ${admission.token}`
	)
		return new Response(null, {
			status: 404,
		});
	const reader = request.body?.getReader();
	if (reader === undefined)
		return new Response("Invalid import request.", {
			status: 400,
		});
	const chunks: Uint8Array[] = [];
	let size = 0;
	while (true) {
		const chunk = yield* Effect.tryPromise(() => reader.read());
		if (chunk.done) break;
		size += chunk.value.byteLength;
		if (size > 1024 * 1024) {
			yield* Effect.promise(() => reader.cancel());
			return new Response("Import request is too large.", {
				status: 413,
			});
		}
		chunks.push(chunk.value);
	}
	const decoded = yield* Effect.try(() =>
		requestSchema.safeParse(JSON.parse(Buffer.concat(chunks).toString("utf8"))),
	).pipe(Effect.result);
	if (
		!isMatching(
			{
				_tag: "Success",
				success: {
					success: true,
				},
			},
			decoded,
		)
	)
		return new Response("Invalid import request.", {
			status: 400,
		});
	return yield* match(decoded.success.data)
		.with(
			{
				operation: "replace-artwork",
			},
			(input) =>
				Effect.gen(function* () {
					const replaceArtworkFn = admission.replaceArtworkFn;
					if (replaceArtworkFn === undefined)
						return new Response(null, {
							status: 404,
						});
					const result = yield* Effect.tryPromise(() => replaceArtworkFn(input));
					return match(result)
						.with(
							{
								_tag: "Failure",
								failure: P.select(),
							},
							(failure) =>
								new Response(failure.message, {
									status: failure.reason === "snapshot-conflict" ? 409 : 400,
								}),
						)
						.with(
							{
								_tag: "Success",
								success: P.select(),
							},
							(success) => Response.json(success),
						)
						.exhaustive();
				}),
		)
		.otherwise((input) =>
			Effect.gen(function* () {
				const importFn = admission.importFn;
				if (importFn === undefined)
					return new Response(null, {
						status: 404,
					});
				return Response.json(yield* Effect.tryPromise(() => importFn(input)));
			}),
		);
});
