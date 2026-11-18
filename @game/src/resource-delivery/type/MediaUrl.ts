import type { Effect } from "effect";

/** A stable media identity resolves its temporary transport URL only at the actual load boundary. */
export type MediaUrl =
	| string
	| {
			readonly key: string;
			readonly useFx: <A, E, R>(
				consumeFx: (url: string) => Effect.Effect<A, E, R>,
			) => Effect.Effect<A, unknown, R>;
	  };
