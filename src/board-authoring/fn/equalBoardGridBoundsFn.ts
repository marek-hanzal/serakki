/** A pointer gesture belongs to the exact grid rectangle where it started. */
export const equalBoardGridBoundsFn = (left: DOMRect, right: DOMRect): boolean =>
	left.left === right.left &&
	left.top === right.top &&
	left.width === right.width &&
	left.height === right.height;
