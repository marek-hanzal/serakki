/** Byte assignments shared with the native SKB2 reader and writer. */
export const Skb2 = {
	Magic: 0x32424b53,
	MessageKind: {
		Value: 0,
		CommandReply: 1,
	},
	ValueTag: {
		Null: 0,
		False: 1,
		True: 2,
		Number: 3,
		String: 4,
		Array: 5,
		Object: 6,
	},
	EventTag: {
		JobStarted: 0,
		JobCompleted: 1,
		JobAborted: 2,
		SpaceReset: 3,
		ItemMoved: 4,
		ItemPlaced: 5,
		ItemSwapped: 6,
		ItemInteracted: 7,
		ItemDisappeared: 8,
		CounterChanged: 9,
		ItemRemoved: 10,
		ItemSpawned: 11,
		ItemConsumed: 12,
		CurrentSpaceChanged: 13,
	},
} as const;
