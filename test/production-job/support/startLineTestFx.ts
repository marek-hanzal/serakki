import { Effect } from "effect";
import { startLineFx as startProductionLineFx } from "~/production-job/fx/startLineFx";

export namespace startLineFx {
	export interface Props extends startProductionLineFx.Props {}
}

/** Existing scenarios use the canonical immediate-start command. */
export const startLineFx = Effect.fn("startLineTestFx")(function* (props: startLineFx.Props) {
	const job = yield* startProductionLineFx(props);
	return {
		type: "started",
		job,
	} as const;
});
