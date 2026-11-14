#include "game_runtime/service/runtime_state.hpp"

#include <limits>
#include <utility>

namespace serakki {
namespace {
std::size_t doubled_capacity(std::size_t capacity) {
    if (capacity > std::numeric_limits<std::size_t>::max() / 2)
        throw std::length_error("Runtime Item lookup capacity exhausted");
    return capacity * 2;
}
} // namespace

std::uint32_t RuntimeState::Lookup::hash_key(const IdentityText &id) noexcept {
    // FNV-1a is only a compact probe filter. Exact identity equality decides keys.
    std::uint32_t hash = 2'166'136'261U;
    for (const auto byte : id.text()) {
        hash ^= static_cast<unsigned char>(byte);
        hash *= 16'777'619U;
    }
    return hash;
}

std::size_t RuntimeState::Lookup::bucket_for(const RuntimeState &state, const IdentityText &id,
                                             LookupCounters &counts) const {
    const auto hash = hash_key(id);
    const auto mask = buckets.size() - 1;
    auto position = static_cast<std::size_t>(hash) & mask;
    for (std::size_t visited = 0; visited < buckets.size(); ++visited) {
        ++counts.probes;
        const auto entry = buckets.at(position);
        if (entry.head == empty_slot)
            return position;
        if (entry.hash == hash) {
            if (state.item_slots_.at(entry.head).id == id)
                return position;
            ++counts.hash_collisions;
        }
        position = (position + 1) & mask;
    }
    throw std::logic_error("Runtime Item lookup has no empty probe bucket");
}

void RuntimeState::Lookup::initialize(const RuntimeState &state, LookupCounters &counts) {
    std::size_t capacity = 16;
    while (state.item_count() > capacity - capacity / 4)
        capacity = doubled_capacity(capacity);
    for (std::size_t index = 0; index < capacity; ++index)
        buckets.push_back({});
    for (std::size_t slot = 0; slot < state.item_slot_count(); ++slot)
        next_same_id.push_back(empty_slot);
    // Prepending in reverse order builds canonical alias chains in linear work,
    // even when an unpublished candidate repeats one external identity many times.
    for (auto ordinal = state.item_count(); ordinal > 0; --ordinal) {
        const auto handle = state.item_handle(ordinal - 1);
        const auto &id = state.item_slots_.at(handle.slot).id;
        const auto position = bucket_for(state, id, counts);
        const auto previous = buckets.at(position);
        if (previous.head == empty_slot)
            ++distinct_ids;
        next_same_id.set(handle.slot, previous.head);
        buckets.set(position, {hash_key(id), handle.slot});
    }
}

std::optional<ItemHandle> RuntimeState::Lookup::find(const RuntimeState &state,
                                                     const IdentityText &id, Symbol uid,
                                                     LookupCounters &counts) const {
    auto slot = buckets.at(bucket_for(state, id, counts)).head;
    for (std::size_t visited = 0; slot != empty_slot && visited < state.item_count(); ++visited) {
        ++counts.chain_visits;
        const auto &value = state.item_slots_.at(slot);
        if (!uid.present() || value.item_uid == uid)
            return ItemHandle{slot, value.generation};
        slot = next_same_id.at(slot);
    }
    if (slot != empty_slot)
        throw std::logic_error("Runtime Item lookup contains a cyclic alias chain");
    return std::nullopt;
}

void RuntimeState::Lookup::grow(const RuntimeState &state, LookupCounters &counts) {
    const auto capacity = doubled_capacity(buckets.size());
    PagedArray<Bucket> next(state.memory_);
    for (std::size_t index = 0; index < capacity; ++index)
        next.push_back({});
    const auto mask = capacity - 1;
    for (std::size_t index = 0; index < buckets.size(); ++index) {
        const auto entry = buckets.at(index);
        if (entry.head == empty_slot)
            continue;
        auto position = static_cast<std::size_t>(entry.hash) & mask;
        std::size_t visited = 0;
        while (next.at(position).head != empty_slot && visited < capacity) {
            ++counts.probes;
            ++visited;
            position = (position + 1) & mask;
        }
        if (visited == capacity)
            throw std::logic_error("Runtime Item lookup growth has no empty bucket");
        ++counts.probes;
        next.set(position, entry);
    }
    buckets = std::move(next);
}

void RuntimeState::Lookup::append(const RuntimeState &state, std::uint32_t slot,
                                  LookupCounters &counts) {
    while (next_same_id.size() < state.item_slot_count())
        next_same_id.push_back(empty_slot);
    if (next_same_id.at(slot) != empty_slot)
        next_same_id.set(slot, empty_slot);
    const auto &id = state.item_slots_.at(slot).id;
    auto position = bucket_for(state, id, counts);
    auto entry = buckets.at(position);
    if (entry.head == empty_slot) {
        if (distinct_ids + 1 > buckets.size() - buckets.size() / 4) {
            grow(state, counts);
            position = bucket_for(state, id, counts);
        }
        buckets.set(position, {hash_key(id), slot});
        ++distinct_ids;
        return;
    }
    auto tail = entry.head;
    for (std::size_t visited = 0; visited < state.item_count(); ++visited) {
        ++counts.chain_visits;
        const auto next = next_same_id.at(tail);
        if (next == empty_slot) {
            next_same_id.set(tail, slot);
            return;
        }
        tail = next;
    }
    throw std::logic_error("Runtime Item lookup append found a cyclic alias chain");
}

void RuntimeState::Lookup::erase_bucket(std::size_t position, LookupCounters &counts) {
    const auto mask = buckets.size() - 1;
    auto hole = position;
    auto cursor = (position + 1) & mask;
    for (std::size_t visited = 0; visited < buckets.size(); ++visited) {
        const auto entry = buckets.at(cursor);
        if (entry.head == empty_slot) {
            buckets.set(hole, {});
            return;
        }
        const auto home = static_cast<std::size_t>(entry.hash) & mask;
        if (((cursor - home) & mask) >= ((cursor - hole) & mask)) {
            buckets.set(hole, entry);
            hole = cursor;
            ++counts.shifted_buckets;
        }
        cursor = (cursor + 1) & mask;
    }
    throw std::logic_error("Runtime Item lookup deletion has no empty probe bucket");
}

void RuntimeState::Lookup::remove(const RuntimeState &state, std::uint32_t slot,
                                  LookupCounters &counts) {
    // Called before canonical retirement, while every bucket head is still live.
    const auto &id = state.item_slots_.at(slot).id;
    const auto position = bucket_for(state, id, counts);
    auto entry = buckets.at(position);
    if (entry.head == empty_slot)
        throw std::logic_error("Runtime Item lookup cannot retire an unknown identity");
    if (entry.head == slot) {
        entry.head = next_same_id.at(slot);
        if (entry.head == empty_slot) {
            erase_bucket(position, counts);
            --distinct_ids;
        } else
            buckets.set(position, entry);
    } else {
        auto previous = entry.head;
        bool unlinked = false;
        for (std::size_t visited = 0; previous != empty_slot && visited < state.item_count();
             ++visited) {
            ++counts.chain_visits;
            const auto next = next_same_id.at(previous);
            if (next == slot) {
                next_same_id.set(previous, next_same_id.at(slot));
                unlinked = true;
                break;
            }
            previous = next;
        }
        if (!unlinked)
            throw std::logic_error("Runtime Item lookup cannot retire an unknown alias");
    }
    next_same_id.set(slot, empty_slot);
}

void RuntimeState::ensure_item_lookup() const {
    // Native builders can temporarily contain an incomplete later row. Its old
    // prefix lookup must still succeed before that row would have been visited.
    for (std::size_t ordinal = 0; ordinal < item_count(); ++ordinal) {
        const auto handle = item_handle(ordinal);
        if (handle.slot >= item_slot_count())
            return;
        const auto &value = item_slots_.at(handle.slot);
        if (!value.id.present() || value.generation != handle.generation)
            return;
    }
    Lookup next(memory_);
    ++lookup_counters_.builds;
    next.initialize(*this, lookup_counters_);
    item_lookup_.emplace(std::move(next));
}

std::optional<ItemHandle> RuntimeState::find_item(const IdentityText &id, Symbol uid) const {
    ++lookup_counters_.queries;
    if (item_count() == 0)
        return std::nullopt;
    if (!item_lookup_)
        ensure_item_lookup();
    if (item_lookup_)
        return item_lookup_->find(*this, id, uid, lookup_counters_);
    for (std::size_t ordinal = 0; ordinal < item_count(); ++ordinal) {
        ++lookup_counters_.linear_visits;
        const auto &candidate = item(ordinal);
        if (candidate.id == id && (!uid.present() || candidate.item_uid == uid))
            return item_handle(ordinal);
    }
    return std::nullopt;
}

RuntimeState::LookupDiagnostics RuntimeState::item_lookup_diagnostics() const noexcept {
    LookupDiagnostics result;
    result.queries = lookup_counters_.queries;
    result.probes = lookup_counters_.probes;
    result.hash_collisions = lookup_counters_.hash_collisions;
    result.chain_visits = lookup_counters_.chain_visits;
    result.builds = lookup_counters_.builds;
    result.shifted_buckets = lookup_counters_.shifted_buckets;
    result.linear_visits = lookup_counters_.linear_visits;
    if (item_lookup_) {
        result.built = true;
        result.buckets = item_lookup_->buckets.size();
        result.distinct_ids = item_lookup_->distinct_ids;
        result.links = item_lookup_->next_same_id.size();
        result.bucket_bytes = result.buckets * sizeof(Lookup::Bucket);
        result.link_bytes = result.links * sizeof(std::uint32_t);
        result.bucket_copies = item_lookup_->buckets.copies();
        result.link_copies = item_lookup_->next_same_id.copies();
    }
    return result;
}

ItemHandle RuntimeState::append_item(RuntimeItem value) {
    auto lookup = std::exchange(item_lookup_, std::nullopt);
    ItemHandle handle;
    if (free_item_slots_.size() != 0) {
        handle.slot = free_item_slots_.at(free_item_slots_.size() - 1);
        handle.generation = item_slots_.at(handle.slot).generation;
        free_item_slots_.pop_back();
        value.generation = handle.generation;
        item_slots_.set(handle.slot, std::move(value));
    } else {
        if (item_slots_.size() == std::numeric_limits<std::uint32_t>::max())
            throw std::length_error("Runtime Item slot capacity exhausted");
        handle.slot = static_cast<std::uint32_t>(item_slots_.size());
        value.generation = handle.generation;
        item_slots_.push_back(std::move(value));
    }
    item_order_.push_back(handle);
    if (lookup && item_slots_.at(handle.slot).id.present()) {
        lookup->append(*this, handle.slot, lookup_counters_);
        item_lookup_ = std::move(lookup);
    }
    return handle;
}

void RuntimeState::write_item(ItemHandle handle, RuntimeItem value) {
    const auto &previous = item(handle);
    if (value.generation != handle.generation)
        throw std::logic_error("Item value writes cannot change physical generation");
    if (previous.id != value.id)
        item_lookup_.reset();
    item_slots_.set(handle.slot, std::move(value));
}

void RuntimeState::retire_item(std::size_t ordinal) {
    const auto handle = item_handle(ordinal);
    const auto value = item(handle);
    auto lookup = std::exchange(item_lookup_, std::nullopt);
    if (lookup)
        lookup->remove(*this, handle.slot, lookup_counters_);
    counters.release(value.counters);
    inventories.release(value.inventories);
    schedules.release(value.schedule);
    RuntimeItem tombstone;
    // A wrapped generation could let an old handle address a new external identity.
    tombstone.generation = handle.generation;
    if (handle.generation != std::numeric_limits<std::uint32_t>::max())
        ++tombstone.generation;
    item_slots_.set(handle.slot, std::move(tombstone));
    item_order_.erase_at(ordinal);
    if (handle.generation != std::numeric_limits<std::uint32_t>::max())
        free_item_slots_.push_back(handle.slot);
    item_lookup_ = std::move(lookup);
}

} // namespace serakki
