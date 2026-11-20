import type { IncomingMessage } from "node:http";
import { Effect } from "effect";
import { match, P } from "ts-pattern";
import { IdKeySchema } from "~/game-value/schema/IdKeySchema";
import { readArtworkDownloadPinFn } from "~studio/authoring-mcp/fn/readArtworkDownloadPinFn";
import { readArtworkImagePathFn } from "~studio/authoring-mcp/fn/readArtworkImagePathFn";
import { readArtworkAtlasFx } from "~studio/authoring-mcp/fx/readArtworkAtlasFx";
import { readArtworkPreviewFx } from "~studio/authoring-mcp/fx/readArtworkPreviewFx";
import { ArtworkAtlasInputSchema } from "~studio/authoring-mcp/schema/ArtworkAtlasInputSchema";
import type { StudioMcpRunPromiseFn } from "~studio/authoring-mcp/type/StudioMcpRunPromiseFn";
import type { OwnedStudioProjectRepository } from "~studio/project-authoring/type/OwnedStudioProjectRepository";

export namespace createArtworkImageRouteFx {
	export interface Props {
		readonly repository: OwnedStudioProjectRepository;
		readonly readProjectContextFn: () => string | undefined;
		readonly runPromiseFn: StudioMcpRunPromiseFn;
	}
	/**
	 * Refusals answer immediately. An admitted render yields PNG bytes, or none when the open
	 * project changed meanwhile; it rejects when admission or rendering fails.
	 */
	export type Response =
		| {
				readonly kind: "bad-request";
		  }
		| {
				readonly kind: "not-found";
		  }
		| {
				readonly kind: "busy";
		  }
		| {
				readonly kind: "rendering";
				readonly bytes: Promise<Buffer | undefined>;
		  };
}

const maxConcurrentArtworkPreviews = 2;

type ArtworkImageRoute =
	| {
			readonly kind: "bad-request";
	  }
	| {
			readonly kind: "not-found";
	  }
	| {
			readonly kind: "preview";
			readonly encodedId: string;
			readonly url: URL;
	  }
	| {
			readonly kind: "atlas";
			readonly url: URL;
	  };

const readArtworkImageRouteFn = (request: IncomingMessage): ArtworkImageRoute => {
	if ((request.url?.length ?? 0) > 8192)
		return {
			kind: "bad-request",
		};
	try {
		const url = new URL(request.url ?? "/", "http://127.0.0.1");
		if (request.method !== "GET")
			return {
				kind: "not-found",
			};
		const path = readArtworkImagePathFn(url.pathname);
		if (path === undefined)
			return {
				kind: "not-found",
			};
		return {
			...path,
			url,
		};
	} catch {
		return {
			kind: "not-found",
		};
	}
};

const readArtworkAtlasInputFn = (
	url: URL,
):
	| {
			readonly kind: "bad-request";
	  }
	| {
			readonly kind: "atlas";
			readonly artworks: ArtworkAtlasInputSchema.Type["artworks"];
	  } => {
	const raw = url.searchParams.get("artworks");
	if (raw === null || url.searchParams.getAll("artworks").length !== 1)
		return {
			kind: "bad-request",
		};
	try {
		return {
			kind: "atlas",
			artworks: ArtworkAtlasInputSchema.parse({
				artworks: JSON.parse(raw),
			}).artworks,
		};
	} catch {
		return {
			kind: "bad-request",
		};
	}
};

/**
 * Owns the Artwork image URLs of the open project: request admission, a bounded number of
 * concurrent renders, and publication pins checked before and after rendering.
 */
export const createArtworkImageRouteFx = ({
	repository,
	readProjectContextFn,
	runPromiseFn,
}: createArtworkImageRouteFx.Props) =>
	Effect.sync(() => {
		let activeArtworkPreviews = 0;
		return (request: IncomingMessage): createArtworkImageRouteFx.Response => {
			const route = readArtworkImageRouteFn(request);
			if (route.kind === "bad-request" || route.kind === "not-found") return route;
			const projectId = readProjectContextFn();
			if (projectId === undefined)
				return {
					kind: "not-found",
				};
			const pin = route.url.searchParams.get("pin");
			const assertPinFx = Effect.gen(function* () {
				if (pin === null) return;
				const snapshot = yield* repository.readProjectSnapshotFx(projectId);
				if (
					snapshot?.status !== "changed" ||
					readArtworkDownloadPinFn(snapshot.authoringToken) !== pin
				)
					return yield* Effect.fail(new Error("Artwork download publication changed."));
			});
			const imageRequest =
				route.kind === "atlas" ? readArtworkAtlasInputFn(route.url) : route;
			if (imageRequest.kind === "bad-request") return imageRequest;
			if (activeArtworkPreviews >= maxConcurrentArtworkPreviews)
				return {
					kind: "busy",
				};
			activeArtworkPreviews += 1;
			return {
				kind: "rendering",
				bytes: (async () => {
					try {
						const image = await runPromiseFn<
							{
								readonly bytes: Buffer;
							},
							unknown
						>(
							Effect.gen(function* () {
								yield* assertPinFx;
								const rendered = yield* match(imageRequest)
									.with(
										{
											kind: "preview",
											encodedId: P.select(),
										},
										(encodedId) =>
											Effect.try(() =>
												IdKeySchema.parse(decodeURIComponent(encodedId)),
											).pipe(
												Effect.flatMap((artworkId) =>
													readArtworkPreviewFx({
														repository,
														projectId,
														artworkId,
													}),
												),
											),
									)
									.with(
										{
											kind: "atlas",
											artworks: P.select(),
										},
										(artworks) =>
											readArtworkAtlasFx({
												repository,
												projectId,
												artworks,
											}),
									)
									.exhaustive();
								yield* assertPinFx;
								return rendered;
							}),
						);
						return readProjectContextFn() === projectId ? image.bytes : undefined;
					} finally {
						activeArtworkPreviews -= 1;
					}
				})(),
			};
		};
	});
