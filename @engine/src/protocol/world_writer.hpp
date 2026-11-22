#pragma once

#include "identity/schema/identity.hpp"
#include "record/schema/record.hpp"
#include "slot/schema/slot.hpp"
#include "uid/schema/uid.hpp"

#include <cstdint>

namespace serakki::runtime {
class Runtime;
}

namespace serakki::item::state {
struct ItemState;
}

namespace serakki::atmosphere::state {
struct AtmosphereTransitionState;
}

namespace serakki::record {
class Records;
}

namespace neon {
class Skb3Writer;

void write_item_state(Skb3Writer &writer, const serakki::item::state::ItemState &item);
void write_live_item(Skb3Writer &w, const serakki::runtime::Runtime &world, serakki::slot::Slot item_slot, bool include_hold = true);
void write_job(Skb3Writer &w, const serakki::runtime::Runtime &world, serakki::slot::Slot job_slot);
void write_job(
    Skb3Writer &w,
    serakki::identity::Identity id,
    serakki::identity::Identity owner,
    serakki::uid::Uid recipe,
    std::uint64_t dur,
    std::uint64_t rem
);
void write_atmosphere_transition(
    Skb3Writer &w, const serakki::atmosphere::state::AtmosphereTransitionState &transition
);
void write_world_state(Skb3Writer &w, const serakki::runtime::Runtime &world, bool include_hold = true);
void write_event(Skb3Writer &w, const serakki::record::Record &record, const serakki::record::Records &records);

} // namespace neon
