import { Uids } from "../../world/constant/Uids";

const marker = {
	type: "item",
	itemUid: Uids.populationMarker,
} as const;
const group = {
	type: "group",
	groupUid: Uids.populationGroup,
} as const;

/** Exact counts from the fixture's two markers and their companion at each location. */
export const PopulationProbe = {
	queries: {
		boardItem: {
			distance: "any",
			selector: marker,
		},
		boardGroup: {
			distance: "any",
			selector: group,
		},
		worldItem: {
			distance: "spaces",
			selector: marker,
		},
		worldGroup: {
			distance: "spaces",
			selector: group,
		},
	},
	ranges: [
		{
			query: "boardItem",
			count: 1,
			title: "One marker on the origin Board",
			conditionUid: Uids.boardOneMarkerCondition,
			counterUid: Uids.boardOneMarkerHits,
		},
		{
			query: "boardItem",
			count: 2,
			title: "Two markers on the origin Board",
			conditionUid: Uids.boardTwoMarkersCondition,
			counterUid: Uids.boardTwoMarkersHits,
		},
		{
			query: "boardGroup",
			count: 1,
			title: "One member on the origin Board",
			conditionUid: Uids.boardOneMemberCondition,
			counterUid: Uids.boardOneMemberHits,
		},
		{
			query: "boardGroup",
			count: 2,
			title: "Two members on the origin Board",
			conditionUid: Uids.boardTwoMembersCondition,
			counterUid: Uids.boardTwoMembersHits,
		},
		{
			query: "boardGroup",
			count: 3,
			title: "Three members on the origin Board",
			conditionUid: Uids.boardThreeMembersCondition,
			counterUid: Uids.boardThreeMembersHits,
		},
		{
			query: "worldItem",
			count: 1,
			title: "One marker across all Spaces",
			conditionUid: Uids.worldOneMarkerCondition,
			counterUid: Uids.worldOneMarkerHits,
		},
		{
			query: "worldItem",
			count: 2,
			title: "Two markers across all Spaces",
			conditionUid: Uids.worldTwoMarkersCondition,
			counterUid: Uids.worldTwoMarkersHits,
		},
		{
			query: "worldGroup",
			count: 2,
			title: "Two members across all Spaces",
			conditionUid: Uids.worldTwoMembersCondition,
			counterUid: Uids.worldTwoMembersHits,
		},
		{
			query: "worldGroup",
			count: 3,
			title: "Three members across all Spaces",
			conditionUid: Uids.worldThreeMembersCondition,
			counterUid: Uids.worldThreeMembersHits,
		},
	],
	expected: {
		beforeMove: {
			boardItem: 2,
			boardGroup: 3,
			worldItem: 2,
			worldGroup: 3,
		},
		stationary: {
			boardItem: 1,
			boardGroup: 2,
			worldItem: 2,
			worldGroup: 3,
		},
		inventory: {
			boardItem: 1,
			boardGroup: 1,
			worldItem: 2,
			worldGroup: 3,
		},
		afterRetry: {
			boardItem: 1,
			boardGroup: 2,
			worldItem: 1,
			worldGroup: 2,
		},
	},
} as const;
