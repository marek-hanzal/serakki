#pragma once

#include "kernel/types.hpp"
#include "world/receipts.hpp"

#include <cstdint>

namespace neon {
class Skb3Writer;
class World;

void write_captured_item(Skb3Writer &w, const CapturedItem &item);
void write_live_item(Skb3Writer &w, const World &world, Slot item_slot, bool include_hold = true);
void write_job(Skb3Writer &w, const World &world, Slot job_slot);
void write_job(Skb3Writer &w, Identity id, Identity owner, DefUid recipe, std::uint64_t dur, std::uint64_t rem);
void write_world_state(Skb3Writer &w, const World &world, bool include_hold = true);
void write_receipt_event(Skb3Writer &w, const Receipt &r, const ReceiptArena &arena);

} // namespace neon
