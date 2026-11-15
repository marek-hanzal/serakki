import type { RuntimeSchema } from "~/game-runtime/schema/RuntimeSchema";
import { fromRuntimeItemFn } from "~/game-persistence/fn/fromRuntimeItemFn";
import type { StateSchema } from "~/game-persistence/schema/StateSchema";
import { readRuntimeStateFieldsFn } from "~/game-persistence/fn/readRuntimeStateFieldsFn";

interface Props {
	runtime: RuntimeSchema.Type;
}

/**
 * Projects one hydrated runtime into serializable gameplay state.
 *
 * Item definitions are rebound by UID; identities, revisions and optional holds
 * remain exact checkpoint data. The ordinary save writer separately drops holds.
 */
export const fromRuntimeFn = ({ runtime }: Props) => {
	const items = runtime.items.map(fromRuntimeItemFn);
	return {
		...readRuntimeStateFieldsFn(runtime),
		items,
		jobs: runtime.jobs,
	} satisfies StateSchema.Type;
};
