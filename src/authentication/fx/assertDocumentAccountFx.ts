import { Effect } from "effect";
import { DocumentAccountHeader } from "../constant/DocumentAccountHeader";
import { IdSchema } from "~/game-value/schema/IdSchema";
import type { AuthenticatedUserSchema } from "../schema/AuthenticatedUserSchema";

/** Caller identity only constrains the live session; it can never select or authorize an account. */
export const assertDocumentAccountFx = (request: Request, user: AuthenticatedUserSchema.Type) =>
	Effect.try({
		try: () => {
			const header = request.headers.get(DocumentAccountHeader);
			// Native media elements cannot send headers. Only lazy read/stat URLs carry this constraint.
			const encoded =
				header ??
				(request.method === "GET" || request.method === "HEAD"
					? new URL(request.url).searchParams.get(DocumentAccountHeader)
					: null);
			return IdSchema.parse(JSON.parse(decodeURIComponent(encoded ?? "")));
		},
		catch: () =>
			new Response("Document account identity is required.", {
				status: 400,
			}),
	}).pipe(
		Effect.flatMap((expected) =>
			expected === user.id
				? Effect.void
				: Effect.fail(
						new Response("The document account changed.", {
							status: 409,
							headers: {
								[DocumentAccountHeader]: "changed",
							},
						}),
					),
		),
	);
