import type { MaterialSchema } from "~/artwork-material/schema/MaterialSchema";
import type { MaterialBake } from "~/artwork-material/type/MaterialBake";

/** The Material references ordinary reserved resources; filenames do not encode channel semantics. */
export const readMaterialBakeResourceUidFn = (
	material: Pick<MaterialSchema.Type, "baked">,
	channel: MaterialBake.Channel,
) => material.baked?.resources[channel];
