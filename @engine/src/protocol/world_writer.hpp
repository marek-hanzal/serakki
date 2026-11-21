#pragma once

#include "world/receipts.hpp"
#include "kernel/types.hpp"

#include <cstdint>

namespace neon {
class Skb2Writer;
class World;

void write_captured_item_val(Skb2Writer &w, const CapturedItem &item);
void write_captured_item_bin(Skb2Writer &w, const CapturedItem &item);
void write_live_item_val(Skb2Writer &w, const World &world, Slot item_slot, bool include_hold = true);
void write_job_val(Skb2Writer &w, const World &world, Slot job_slot);
void write_job_val(Skb2Writer &w, Identity id, Identity owner, DefUid recipe, std::uint64_t dur, std::uint64_t rem);
void write_world_state(Skb2Writer &w, const World &world, bool include_hold = true);
void write_receipt_event(Skb2Writer &w, const Receipt &r, const ReceiptArena &arena);

} // namespace neon
