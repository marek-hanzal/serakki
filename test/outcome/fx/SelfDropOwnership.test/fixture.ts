import {
	configFn as baseConfigFn,
	tableFn,
	spaceFn,
	SettlementTestUids as U,
} from "../OutcomeSettlement.test/fixture";

export const NavigationTestUids = {
	visitRoom: 201,
	returnHome: 202,
} as const;

export const drop = tableFn([
	{
		type: "item",
		subject: "self",
		placement: "drop",
		destination: "previous",
	},
]);

export const configFn = () => {
	const config = baseConfigFn(drop);
	const owner = config.items[U.owner];
	if (owner === undefined) throw new Error("Expected an owner definition.");
	const production = owner.production;
	if (production === undefined) throw new Error("Expected a Production owner.");
	const firstLine = production.lines[0];
	if (firstLine === undefined) throw new Error("Expected the original Run recipe.");
	owner.ui = "production";
	for (const [uid, space] of [
		[
			NavigationTestUids.visitRoom,
			{
				type: "inventory",
				spaceUid: U.room2,
			},
		],
		[
			NavigationTestUids.returnHome,
			{
				type: "space",
				spaceUid: U.home,
			},
		],
	] as const) {
		production.lines.push({
			...firstLine,
			uid,
			outcome: tableFn([
				spaceFn(space),
			]),
		});
	}
	return config;
};

export const nestedConfigFn = () => {
	const config = configFn();
	const room = config.spaces.find(({ uid }) => uid === U.room2);
	if (room === undefined) throw new Error("Expected the Inventory room definition.");
	room.board.push({
		itemUid: U.owner,
		x: 0,
		y: 0,
	});
	return config;
};
