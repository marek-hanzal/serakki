use std::cmp::Ordering;

use crate::item_location::Position;

#[expect(
    clippy::cast_precision_loss,
    reason = "JS Number arithmetic owns placement rank: admitted coordinates convert exactly, while their Manhattan sum may round and select a row/column tie."
)]
fn distance(left: &Position, right: &Position) -> f64 {
    (left.x as f64 - right.x as f64).abs() + (left.y as f64 - right.y as f64).abs()
}

/// Every ordinary placement path shares JS Manhattan arithmetic and row/column ties.
pub(crate) fn compare_position(left: &Position, right: &Position, origin: &Position) -> Ordering {
    distance(left, origin)
        .total_cmp(&distance(right, origin))
        .then_with(|| left.y.cmp(&right.y))
        .then_with(|| left.x.cmp(&right.x))
}
