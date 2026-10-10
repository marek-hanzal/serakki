import { sourceLocation } from "~test/production-input/support/inputRuntimeTestConfig";
import type { RuntimeItemSchema } from "~/game-runtime/schema/RuntimeItemSchema";
import type { JobSchema } from "~/production-job/schema/JobSchema";
import { outboundFn, owner } from "../advanceDeliveriesRuntimeFx.test/fixtures";

export const lineUid = "line:workshop:build";
export const otherLineUid = "line:workshop:other";
export const producer = {
	...owner,
	location: sourceLocation(0),
	item: {
		...owner.item,
		lines: [
			...owner.item.lines,
			{
				...owner.item.lines[0],
				uid: otherLineUid,
			},
		],
	},
} satisfies RuntimeItemSchema.Type;

const material = {
	...outboundFn("definition", 1).item,
	lifetime: {
		durationMs: 1000,
		enable: true,
		rules: [],
	},
};

export const deliveryFn = (id: string, x: number, generation = 0) => {
	const delivery = outboundFn(id, x);
	return {
		...delivery,
		item: material,
		location: {
			...delivery.location,
			generation,
		},
	};
};

export const storedFn = (id: string, expired = false) =>
	({
		id,
		revision: id,
		item: material,
		schedule: {
			remainingDurationMs: expired ? 0 : 1000,
		},
		location: {
			scope: "input",
			ownerItemId: producer.id,
			lineUid,
			inputIndex: 0,
		},
	}) satisfies RuntimeItemSchema.Type;

export const jobFn = (ownerItemId: string, lineUid: string): JobSchema.Type => ({
	id: `job:${ownerItemId}:${lineUid}`,
	ownerItemId,
	lineUid,
	durationMs: 1000,
	remainingMs: 1000,
});
