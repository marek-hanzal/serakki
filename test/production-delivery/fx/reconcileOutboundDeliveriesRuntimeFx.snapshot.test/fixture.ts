import { readLineExecutionUidFn } from "~/line-execution/fn/readLineExecutionUidFn";
import { sourceLocation } from "~test/production-input/support/inputRuntimeTestConfig";
import type { RuntimeItemSchema } from "~/game-runtime/schema/RuntimeItemSchema";
import type { JobSchema } from "~/line-execution/schema/JobSchema";
import { outboundFn, owner } from "../advanceDeliveriesRuntimeFx.test/fixtures";

export const lineUid = "line:workshop:build";
export const otherLineUid = "line:workshop:other";
export const producer = {
	...owner,
	location: sourceLocation(0),
	item: {
		...owner.item,
		production: {
			...owner.item.production!,
			lines: [
				...owner.item.production!.lines,
				{
					...owner.item.production!.lines[0],
					uid: otherLineUid,
					lineUid: otherLineUid,
				},
			],
		},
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
		lines: [],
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
			executionUid: readLineExecutionUidFn({
				type: "production",
				uid: lineUid,
			}),
			inputIndex: 0,
		},
	}) satisfies RuntimeItemSchema.Type;

export const jobFn = (ownerItemId: string, lineUid: string): JobSchema.Type => ({
	id: `job:${ownerItemId}:${lineUid}`,
	ownerItemId,
	lineUid,
	executionUid: readLineExecutionUidFn({
		type: "production",
		uid: lineUid,
	}),
	durationMs: 1000,
	remainingMs: 1000,
});
