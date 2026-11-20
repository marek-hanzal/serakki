/**
 * Where runtime identities (Items, revisions, holds, Jobs, Space instances) live
 * in decoded engine values, and which counters carry no gameplay meaning. Concrete
 * identity numbers are engine internals; only their pairing is gameplay.
 */
export const ParityIdentityKeys = {
	identities: new Set([
		"id",
		"itemId",
		"jobId",
		"ownerItemId",
		"ownerId",
		"sourceItemId",
		"targetItemId",
		"originItemId",
		"detailOwnerItemId",
		"detailItemId",
		"entityId",
		"space",
		"currentSpace",
		"previousSpace",
		"revision",
		"previousRevision",
		"itemHoldId",
		"holdId",
	]),
	identityLists: new Set([
		"candidateItemIds",
		"itemIds",
		"missingItemIds",
		"jobIds",
	]),
	// Objects keyed by a Space instance identity.
	identityMaps: new Set([
		"atmosphereBySpace",
	]),
	// Protocol and bookkeeping counters.
	excluded: new Set([
		"sequence",
		"identityCursor",
		"readSequence",
		"viewRevision",
		"resetRevision",
		"boardEpoch",
		"watchId",
		"coreMs",
		"hasBoardFacts",
		"removedAtSequence",
	]),
} as const;
