import type { z } from "zod";
import type { RuntimeSnapshotSchema } from "~/engine-worker/schema/RuntimeSnapshotSchema";
import type { RuntimeInspectionInputSchema } from "~studio/studio-board/schema/RuntimeInspectionInputSchema";
import type { RuntimeInspectionSchema } from "~studio/studio-board/schema/RuntimeInspectionSchema";

/** Select from the settled canonical snapshot; descendants never become the selected item's jobs. */
export const readRuntimeInspectionFn = (
	snapshot: Extract<
		z.infer<typeof RuntimeSnapshotSchema>,
		{
			selectedItem: unknown;
		}
	>,
	sections: NonNullable<RuntimeInspectionInputSchema.Type["sections"]>,
): RuntimeInspectionSchema.Type => ({
	item: {
		id: snapshot.selectedItem.id,
		itemUid: snapshot.selectedItem.itemUid,
		revision: snapshot.selectedItem.revision,
	},
	...(sections.includes("counters")
		? {
				counters: snapshot.selectedItem.counters ?? {},
			}
		: {}),
	...(sections.includes("position")
		? {
				position: snapshot.selectedItem.location,
			}
		: {}),
	...(sections.includes("jobs")
		? {
				jobs: snapshot.jobs.filter((job) => job.ownerItemId === snapshot.selectedItem.id),
			}
		: {}),
});
