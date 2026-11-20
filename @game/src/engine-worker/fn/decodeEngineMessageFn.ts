import { Skb2 } from "~/engine-worker/constant/Skb2";

interface Reader {
	readonly bytes: Uint8Array;
	readonly view: DataView;
	readonly text: TextDecoder;
	offset: number;
	invalid: boolean;
}

type ValueFrame =
	| {
			readonly kind: "array";
			readonly value: unknown[];
			remaining: number;
	  }
	| {
			readonly kind: "object";
			readonly value: Record<string, unknown>;
			remaining: number;
	  };

// Helpers mutate only the fresh invocation-local cursor. Nothing returned keeps
// the input view, so native buffer reuse or caller mutation cannot alter a reply.
const availableFn = (reader: Reader, count: number) => {
	if (reader.invalid || count > reader.bytes.byteLength - reader.offset) {
		reader.invalid = true;
		return false;
	}
	return true;
};
const byteFn = (reader: Reader) => {
	if (!availableFn(reader, 1)) return 0;
	return reader.view.getUint8(reader.offset++);
};
const wordFn = (reader: Reader) => {
	if (!availableFn(reader, 4)) return 0;
	const value = reader.view.getUint32(reader.offset, true);
	reader.offset += 4;
	return value;
};
const numberFn = (reader: Reader) => {
	if (!availableFn(reader, 8)) return 0;
	const value = reader.view.getFloat64(reader.offset, true);
	reader.offset += 8;
	if (!Number.isFinite(value)) reader.invalid = true;
	return value;
};
const identityFn = (reader: Reader) => {
	const value = numberFn(reader);
	if (!Number.isSafeInteger(value) || value < 0 || Object.is(value, -0)) reader.invalid = true;
	return value;
};
const flagsFn = (reader: Reader, mask: number) => {
	const flags = byteFn(reader);
	if ((flags & ~mask) !== 0) reader.invalid = true;
	return flags;
};
const countFn = (reader: Reader, minimumBytes: number) => {
	const count = wordFn(reader);
	if (count > (reader.bytes.byteLength - reader.offset) / minimumBytes) reader.invalid = true;
	return count;
};
const textFn = (reader: Reader) => {
	const size = wordFn(reader);
	if (!availableFn(reader, size)) return "";
	const at = reader.offset;
	reader.offset += size;
	try {
		return reader.text.decode(reader.bytes.subarray(at, reader.offset));
	} catch {
		reader.invalid = true;
		return "";
	}
};
const locationFn = (reader: Reader) => ({
	space: identityFn(reader),
	position: {
		x: identityFn(reader),
		y: identityFn(reader),
	},
});
const counterFn = (reader: Reader) => {
	const flags = flagsFn(reader, 3);
	const value: Record<string, unknown> = {
		value: numberFn(reader),
	};
	if ((flags & 1) !== 0) value.min = numberFn(reader);
	if ((flags & 2) !== 0) value.max = numberFn(reader);
	return value;
};
const terminalItemFn = (reader: Reader) => {
	const value: Record<string, unknown> = {
		id: identityFn(reader),
		revision: identityFn(reader),
	};
	const flags = flagsFn(reader, 7);
	if ((flags & 1) !== 0) value.itemHoldId = identityFn(reader);
	value.itemUid = wordFn(reader);
	value.location = locationFn(reader);
	if ((flags & 2) !== 0) {
		const counters: Record<string, unknown> = {};
		const count = countFn(reader, 13);
		for (let i = 0; i < count && !reader.invalid; i++)
			counters[`${wordFn(reader)}`] = counterFn(reader);
		value.counters = counters;
	}
	if ((flags & 4) !== 0) {
		const schedule: Record<string, unknown> = {};
		const count = countFn(reader, 12);
		for (let i = 0; i < count && !reader.invalid; i++)
			schedule[`${wordFn(reader)}`] = {
				remainingMs: identityFn(reader),
			};
		value.schedule = schedule;
	}
	return value;
};
const jobEventTypes = {
	[Skb2.EventTag.JobStarted]: "job:started",
	[Skb2.EventTag.JobCompleted]: "job:completed",
	[Skb2.EventTag.JobAborted]: "job:aborted",
} as const;
const eventFn = (reader: Reader): unknown => {
	const tag = byteFn(reader);
	// biome-ignore lint/plugin/no-switch: This bounded command hot-path reader dispatches primitive wire opcodes directly; unknown tags reject the entire reply.
	switch (tag) {
		case Skb2.EventTag.JobStarted:
		case Skb2.EventTag.JobCompleted:
		case Skb2.EventTag.JobAborted: {
			const value: Record<string, unknown> = {
				type: jobEventTypes[tag],
				space: identityFn(reader),
				jobId: identityFn(reader),
				ownerItemId: identityFn(reader),
				itemUid: wordFn(reader),
				productionUid: wordFn(reader),
			};
			if (tag === Skb2.EventTag.JobAborted)
				value.reason = flagsFn(reader, 1) === 0 ? "owner-removed" : "player-cancelled";
			return value;
		}
		case Skb2.EventTag.SpaceReset:
			return {
				type: "space:reset",
				space: identityFn(reader),
				spaceUid: wordFn(reader),
			};
		case Skb2.EventTag.ItemMoved:
		case Skb2.EventTag.ItemPlaced: {
			const value: Record<string, unknown> = {
				type: tag === Skb2.EventTag.ItemMoved ? "item:moved" : "item:placed",
				itemId: identityFn(reader),
				itemUid: wordFn(reader),
				previousLocation: locationFn(reader),
				location: locationFn(reader),
			};
			if (tag === Skb2.EventTag.ItemPlaced) value.originItemId = identityFn(reader);
			return value;
		}
		case Skb2.EventTag.ItemSwapped:
			return {
				type: "item:swapped",
				sourceItemId: identityFn(reader),
				sourceItemUid: wordFn(reader),
				targetItemId: identityFn(reader),
				targetItemUid: wordFn(reader),
				sourceLocation: locationFn(reader),
				targetLocation: locationFn(reader),
			};
		case Skb2.EventTag.ItemInteracted: {
			const value: Record<string, unknown> = {
				type: "item:interacted",
				space: identityFn(reader),
				sourceItemId: identityFn(reader),
				sourceItemUid: wordFn(reader),
				targetItemId: identityFn(reader),
				targetItemUid: wordFn(reader),
				interactionUid: wordFn(reader),
			};
			const flags = flagsFn(reader, 7);
			value.on = (flags & 1) === 0 ? "apply" : "receive";
			if ((flags & 2) !== 0) value.via = "move";
			if ((flags & 4) !== 0) value.targetLocation = locationFn(reader);
			return value;
		}
		case Skb2.EventTag.ItemDisappeared:
			return {
				type: "item:disappeared",
				space: identityFn(reader),
				itemId: identityFn(reader),
				itemUid: wordFn(reader),
				location: locationFn(reader),
			};
		case Skb2.EventTag.CounterChanged:
			return {
				type: "counter:changed",
				itemId: identityFn(reader),
				itemUid: wordFn(reader),
				counterUid: wordFn(reader),
				previous: counterFn(reader),
				state: counterFn(reader),
			};
		case Skb2.EventTag.ItemRemoved:
			return {
				type: "item:removed",
				snapshot: terminalItemFn(reader),
			};
		case Skb2.EventTag.ItemSpawned:
			return {
				type: "item:spawned",
				itemId: identityFn(reader),
				itemUid: wordFn(reader),
				originItemId: identityFn(reader),
				location: locationFn(reader),
			};
		case Skb2.EventTag.ItemConsumed:
			return {
				type: "item:consumed",
				space: identityFn(reader),
				sourceItemId: identityFn(reader),
				ownerItemId: identityFn(reader),
				itemUid: wordFn(reader),
				sourceLocation: locationFn(reader),
			};
		case Skb2.EventTag.CurrentSpaceChanged: {
			const value: Record<string, unknown> = {
				type: "current-space:changed",
				previousSpace: identityFn(reader),
				currentSpace: identityFn(reader),
			};
			if (flagsFn(reader, 1) !== 0) value.destroyedSpaceUid = wordFn(reader);
			return value;
		}
		default:
			reader.invalid = true;
			return undefined;
	}
};

// Counted values share one explicit stack for ingress and result/error payloads.
// Work and depth are bounded by bytes, without a recursive JS call chain.
const valueFn = (reader: Reader): unknown => {
	const frames: ValueFrame[] = [];
	let result: unknown;
	while (!reader.invalid) {
		const parent = frames.at(-1);
		const key = parent?.kind === "object" ? textFn(reader) : "";
		const tag = byteFn(reader);
		let value: unknown;
		let next: ValueFrame | undefined;
		// biome-ignore lint/plugin/no-switch: The nonrecursive command codec advances one bounded wire opcode per iteration without a pattern-dispatch allocation.
		switch (tag) {
			case Skb2.ValueTag.Null:
				value = null;
				break;
			case Skb2.ValueTag.False:
				value = false;
				break;
			case Skb2.ValueTag.True:
				value = true;
				break;
			case Skb2.ValueTag.Number:
				value = numberFn(reader);
				break;
			case Skb2.ValueTag.String:
				value = textFn(reader);
				break;
			case Skb2.ValueTag.Array: {
				const array: unknown[] = [];
				const count = countFn(reader, 1);
				value = array;
				if (count !== 0)
					next = {
						kind: "array",
						value: array,
						remaining: count,
					};
				break;
			}
			case Skb2.ValueTag.Object: {
				const object: Record<string, unknown> = {};
				const count = countFn(reader, 5);
				value = object;
				if (count !== 0)
					next = {
						kind: "object",
						value: object,
						remaining: count,
					};
				break;
			}
			default:
				reader.invalid = true;
				return undefined;
		}
		if (parent === undefined) result = value;
		else {
			if (parent.kind === "array") parent.value.push(value);
			else if (key === "__proto__")
				Object.defineProperty(parent.value, key, {
					value,
					writable: true,
					enumerable: true,
					configurable: true,
				});
			else parent.value[key] = value;
			parent.remaining--;
		}
		if (next !== undefined) frames.push(next);
		while (frames.at(-1)?.remaining === 0) frames.pop();
		if (frames.length === 0) return result;
	}
	return undefined;
};

/** Decode one explicit SKB2 message kind; malformed bytes never yield a partial value. */
export const decodeEngineMessageFn = (bytes: Uint8Array): decodeEngineMessageFn.Result => {
	const failure = {
		ok: false,
		diagnostic: "Malformed C++ binary message.",
	} as const;
	try {
		const reader: Reader = {
			bytes,
			view: new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength),
			// Each string is a scalar payload: a leading BOM belongs to its value,
			// unlike the prefix of a complete JSON document.
			text: new TextDecoder("utf-8", {
				fatal: true,
				ignoreBOM: true,
			}),
			offset: 0,
			invalid: false,
		};
		if (wordFn(reader) !== Skb2.Magic) return failure;
		const messageKind = byteFn(reader);
		if (messageKind === Skb2.MessageKind.Value) {
			const value = valueFn(reader);
			if (reader.invalid || reader.offset !== bytes.byteLength) return failure;
			return {
				ok: true,
				value,
			};
		}
		if (messageKind !== Skb2.MessageKind.CommandReply) return failure;
		const flags = flagsFn(reader, 1);
		const sequence = identityFn(reader),
			identityCursor = identityFn(reader);
		const count = countFn(reader, 1);
		const events: unknown[] = [];
		for (let i = 0; i < count && !reader.invalid; i++) events.push(eventFn(reader));
		if (reader.invalid) return failure;
		const kind = flagsFn(reader, 1);
		const value = valueFn(reader);
		const reply: Record<string, unknown> = {
			sequence,
			identityCursor,
			events,
			outcome:
				kind === 0
					? {
							kind: "ok",
							result: value,
						}
					: {
							kind: "error",
							error: value,
						},
		};
		if ((flags & 1) !== 0) {
			const coreMs = numberFn(reader);
			if (coreMs < 0) reader.invalid = true;
			reply.coreMs = coreMs;
		}
		// biome-ignore lint/plugin/review-if-heavy-block: Message-kind exits, bounded parsing and final byte consumption are independent admission stages; each failure rejects this same reply.
		if (reader.invalid || reader.offset !== bytes.byteLength) return failure;
		return {
			ok: true,
			value: reply,
		};
	} catch {
		// TextDecoder rejects malformed UTF-8; detached/foreign byte views also fail
		// at this untrusted transport boundary, without changing canonical state.
		return failure;
	}
};

export namespace decodeEngineMessageFn {
	export type Result =
		| {
				readonly ok: true;
				readonly value: unknown;
		  }
		| {
				readonly ok: false;
				readonly diagnostic: string;
		  };
}
