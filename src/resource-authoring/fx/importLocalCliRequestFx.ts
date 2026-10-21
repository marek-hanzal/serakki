import { Effect } from "effect";
import { StudioCliImportSchema } from "~/resource-authoring/schema/StudioCliImportSchema";
import { readLocalServerAdmissionFx } from "~/application-backend/fx/readLocalServerAdmissionFx";
/** Only the launch-local discovery token admits the CLI's native file paths. */
export const importLocalCliRequestFx = Effect.fn("importLocalCliRequestFx")(function* (
	request: Request,
) {
	const admission = yield* readLocalServerAdmissionFx;
	if (
		admission?.importFn === undefined ||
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
		StudioCliImportSchema.safeParse(JSON.parse(Buffer.concat(chunks).toString("utf8"))),
	).pipe(Effect.result);
	if (decoded._tag === "Failure" || !decoded.success.success)
		return new Response("Invalid import request.", {
			status: 400,
		});
	const input = decoded.success;
	const result = yield* Effect.tryPromise(() =>
		admission.importFn === undefined
			? Promise.reject(new Error("CLI import capability retired."))
			: admission.importFn(input.data),
	);
	return Response.json(result);
});
