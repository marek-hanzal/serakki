#include "runtime/service/runtime.hpp"

#include "config/schema/config.hpp"
#include "error/failure.hpp"
#include "group/schema/catalog.hpp"
#include "identity/schema/identity.hpp"
#include "kernel/types.hpp"
#include "runtime-index/schema/population.hpp"
#include "item/schema/items.hpp"
#include "job/schema/jobs.hpp"
#include "space/schema/spaces.hpp"
#include "runtime-undo/schema/entry.hpp"
#include "slot/schema/slot.hpp"
#include "runtime/schema/live_count.hpp"
#include "item/schema/catalog.hpp"
#include "item/schema/definition.hpp"

#include <string>
#include <vector>

namespace serakki::runtime {

using serakki::config::Config;
using neon::Failure;
using neon::WireErrorCode;
using neon::kMaxSafeInt;
using neon::kNoSlot;
using serakki::identity::Identity;
using serakki::slot::Slot;

Runtime::Runtime(const Config &config)
    : config_(config),
      population_{
          std::vector<LiveCount>(config.items.entries.size(), 0),
          std::vector<LiveCount>(config.groups.uids.size(), 0),
      } {
    journal_.entries.reserve(256);
    scratch_wheel_.reserve(128);
}

Identity Runtime::next_identity() {
    if (identity_cursor_ >= kMaxSafeInt)
        throw Failure(WireErrorCode::invalid_runtime, "Runtime identity cursor exhausted.");
    return ++identity_cursor_;
}

bool Runtime::dirty() const noexcept {
    return dirty_;
}

void Runtime::clear_dirty() noexcept {
    dirty_ = false;
}

serakki::identity::Identity Runtime::identity_cursor() const noexcept {
    return identity_cursor_;
}

void Runtime::set_identity_cursor(serakki::identity::Identity cursor) noexcept {
    identity_cursor_ = cursor;
}

const Config &Runtime::config() const noexcept {
    return config_;
}

const serakki::space::Spaces &Runtime::spaces() const noexcept {
    return spaces_;
}

const serakki::item::Items &Runtime::items() const noexcept {
    return items_;
}

const serakki::job::Jobs &Runtime::jobs() const noexcept {
    return jobs_;
}

const index::Population &Runtime::population() const noexcept {
    return population_;
}

void Runtime::finalize_import() {
    /* Activate timers for all imported scheduled items. */
    for (Slot item_slot = items_.head; item_slot != kNoSlot; item_slot = items_.next_in_order[item_slot]) {
        if (items_.schedule_present[item_slot]) activate_item_timers(item_slot);
    }
}

}
