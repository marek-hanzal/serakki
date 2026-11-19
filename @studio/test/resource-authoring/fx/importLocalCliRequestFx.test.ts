import { Effect, Result } from "effect";
import { expect, it, vi } from "vitest";
import { installLocalServerAdmissionFx } from "~studio/application-backend/fx/installLocalServerAdmissionFx";
import { importLocalCliRequestFx } from "~studio/resource-authoring/fx/importLocalCliRequestFx";
const Uids = {
	artwork: 6034,
};

it("dispatches local CLI writes only for the current admission token without a browser Origin", async () => {
	const input = {
		operation: "replace-artwork",
		projectId: "project",
		artworkId: Uids.artwork,
		path: "/artwork.avif",
		token: "snapshot-token",
	};
	const result = {
		artworkId: input.artworkId,
		token: "next-snapshot-token",
	};
	const replaceArtworkFn = vi.fn(async () => Result.succeed(result));
	const uninstallFn = Effect.runSync(
		installLocalServerAdmissionFx({
			token: "launch-api-token",
			importFn: undefined,
			replaceArtworkFn,
		}),
	);
	const requestFn = (headers?: HeadersInit) =>
		Effect.runPromise(
			importLocalCliRequestFx(
				new Request("http://localhost/api/studio/cli-import", {
					method: "POST",
					headers,
					body: JSON.stringify(input),
				}),
			),
		);
	try {
		expect((await requestFn()).status).toBe(404);
		expect(
			(
				await requestFn({
					authorization: "Bearer ui-token",
				})
			).status,
		).toBe(404);
		expect(
			(
				await requestFn({
					authorization: "Bearer launch-api-token",
					origin: "https://foreign.example",
				})
			).status,
		).toBe(404);
		expect(replaceArtworkFn).not.toHaveBeenCalled();
		const accepted = await requestFn({
			authorization: "Bearer launch-api-token",
		});
		expect(accepted.status).toBe(200);
		expect(await accepted.json()).toEqual(result);
		expect(replaceArtworkFn).toHaveBeenCalledExactlyOnceWith(input);
	} finally {
		uninstallFn();
	}
	expect(
		(
			await requestFn({
				authorization: "Bearer launch-api-token",
			})
		).status,
	).toBe(404);
	expect(replaceArtworkFn).toHaveBeenCalledTimes(1);
});
