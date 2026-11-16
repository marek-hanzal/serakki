#include "game_runtime/service/runtime_state.hpp"

#include "game_config/schema/game_config.hpp"
#include "runtime_memory/service/pooled_allocator.hpp"

#include <algorithm>
#include <limits>
#include <new>
#include <unordered_map>
#include <utility>

namespace serakki {
namespace {
std::size_t doubled_capacity(std::size_t capacity) {
    if (capacity > std::numeric_limits<std::size_t>::max() / 2)
        throw std::length_error("Runtime Item lookup capacity exhausted");
    return capacity * 2;
}
} // namespace

std::uint32_t RuntimeState::Lookup::hash_key(RuntimeId id) noexcept {
    // SplitMix finalizer distributes sequential safe-53 IDs across probe buckets.
    auto hash = id;
    hash = (hash ^ (hash >> 30U)) * UINT64_C(0xbf58476d1ce4e5b9);
    hash = (hash ^ (hash >> 27U)) * UINT64_C(0x94d049bb133111eb);
    hash ^= hash >> 31U;
    return static_cast<std::uint32_t>(hash ^ (hash >> 32U));
}

std::size_t RuntimeState::Lookup::bucket_for(const RuntimeState &state, RuntimeId id,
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

std::optional<ItemHandle> RuntimeState::Lookup::find(const RuntimeState &state, RuntimeId id,
                                                     Symbol uid, LookupCounters &counts) const {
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
        if (!(value.id != 0) || value.generation != handle.generation)
            return;
    }
    Lookup next(memory_);
    ++lookup_counters_.builds;
    next.initialize(*this, lookup_counters_);
    item_lookup_.emplace(std::move(next));
}

std::optional<ItemHandle> RuntimeState::find_item(RuntimeId id, Symbol uid) const {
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

bool RuntimeState::prepare_board_population(const GameConfig &consumer_config) const {
    if (&consumer_config != config_.get())
        return false;
    if (board_population_ || item_count() == 0)
        return true;
    if (item_count() > std::numeric_limits<std::uint32_t>::max())
        return false;
    ++board_population_counters_.build_attempts;
    // Check without Item::at admission or allocations: the old query may finish
    // at a valid prefix before encountering a later malformed native row.
    for (std::size_t ordinal = 0; ordinal < item_count(); ++ordinal) {
        ++board_population_counters_.preflight_rows;
        const auto handle = item_order_.at(ordinal);
        if (handle.slot >= item_slots_.size())
            return false;
        const auto &value = item_slots_.at(handle.slot);
        if (value.id == 0 || value.generation != handle.generation ||
            !consumer_config.item(value.item_uid))
            return false;
    }
    const auto before = memory_->requests();
    const auto record_pool_work = [&] {
        const auto after = memory_->requests();
        board_population_counters_.pool_allocations += after.allocations - before.allocations;
        board_population_counters_.pool_allocated_bytes +=
            after.allocated_bytes - before.allocated_bytes;
    };
    try {
        auto next = std::make_shared<BoardPopulation>(memory_);
        ++board_population_counters_.cold_shared_builds;
        if (item_count() > next->ordinals.max_size() || item_count() > next->ranges.max_size()) {
            record_pool_work();
            return false;
        }
        struct BuildingRange {
            std::uint32_t count{}, cursor{};
        };
        std::pmr::unordered_map<RuntimeId, BuildingRange> counts{memory_.get()};
        if (item_count() > counts.max_size()) {
            record_pool_work();
            return false;
        }
        for (std::size_t ordinal = 0; ordinal < item_count(); ++ordinal) {
            ++board_population_counters_.build_rows;
            ++counts[item(ordinal).space].count;
        }
        next->ranges.reserve(counts.size());
        for (const auto &[space, range] : counts)
            next->ranges.push_back({space, 0, range.count});
        std::ranges::sort(next->ranges, {}, &BoardPopulation::Range::space);
        std::uint32_t begin = 0;
        for (auto &range : next->ranges) {
            range.begin = begin;
            counts.at(range.space).cursor = begin;
            begin += range.count; // The complete sum is the checked u32 Item count.
        }
        next->ordinals.resize(item_count());
        for (std::size_t ordinal = 0; ordinal < item_count(); ++ordinal) {
            ++board_population_counters_.build_rows;
            auto &range = counts.at(item(ordinal).space);
            next->ordinals[range.cursor++] = static_cast<std::uint32_t>(ordinal);
        }
        board_population_ = std::move(next);
        ++board_population_counters_.builds;
        record_pool_work();
        return true;
    } catch (const std::bad_alloc &) {
        // Range/Pattern previously needed no allocation. Metadata is optional;
        // the original capped query, not this accelerator, owns any later error.
        ++board_population_counters_.allocation_failures;
        record_pool_work();
        return false;
    }
}

std::optional<std::span<const std::uint32_t>>
RuntimeState::board_ordinals(RuntimeId space, const GameConfig &consumer_config) const {
    ++board_population_counters_.queries;
    if (!prepare_board_population(consumer_config)) {
        ++board_population_counters_.fallbacks;
        return std::nullopt;
    }
    if (!board_population_)
        return std::span<const std::uint32_t>{};
    const auto &ranges = board_population_->ranges;
    const auto found = std::ranges::lower_bound(ranges, space, {}, &BoardPopulation::Range::space);
    if (found == ranges.end() || found->space != space)
        return std::span<const std::uint32_t>{};
    return std::span<const std::uint32_t>{board_population_->ordinals}.subspan(found->begin,
                                                                               found->count);
}

RuntimeState::BoardPopulationDiagnostics
RuntimeState::board_population_diagnostics() const noexcept {
    BoardPopulationDiagnostics result;
    result.queries = board_population_counters_.queries;
    result.fallbacks = board_population_counters_.fallbacks;
    result.build_attempts = board_population_counters_.build_attempts;
    result.builds = board_population_counters_.builds;
    result.preflight_rows = board_population_counters_.preflight_rows;
    result.build_rows = board_population_counters_.build_rows;
    result.allocation_failures = board_population_counters_.allocation_failures;
    result.cold_shared_builds = board_population_counters_.cold_shared_builds;
    result.pool_allocations = board_population_counters_.pool_allocations;
    result.pool_allocated_bytes = board_population_counters_.pool_allocated_bytes;
    if (board_population_) {
        result.built = true;
        result.boards = board_population_->ranges.size();
        result.ordinals = board_population_->ordinals.size();
        result.range_bytes = board_population_->ranges.capacity() * sizeof(BoardPopulation::Range);
        result.ordinal_bytes = board_population_->ordinals.capacity() * sizeof(std::uint32_t);
    }
    return result;
}

RuntimeState::BoardOccupancyIndex &RuntimeState::writable_board_occupancy() const {
    if (board_occupancy_.use_count() != 1) {
        board_occupancy_ = std::allocate_shared<BoardOccupancyIndex>(
            PooledAllocator<BoardOccupancyIndex>{memory_}, *board_occupancy_);
        ++board_occupancy_counters_.directory_copies;
    }
    return *board_occupancy_;
}

std::optional<RuntimeState::BoardOccupancyView>
RuntimeState::board_occupancy(RuntimeId space_id, const GameConfig &consumer_config) const {
    auto &counts = board_occupancy_counters_;
    ++counts.queries;
    if (&consumer_config != config_.get()) {
        ++counts.fallbacks;
        return std::nullopt;
    }
    if (board_occupancy_ && !board_occupancy_->directory->registry.shares_root(spaces)) {
        board_occupancy_.reset();
        ++counts.invalidations;
    }
    if (!board_occupancy_ && !prepare_board_population(consumer_config)) {
        ++counts.fallbacks;
        return std::nullopt;
    }
    const auto view = [](const BoardOccupancyMask &mask) {
        return BoardOccupancyView{mask.geometry,
                                  std::span<const std::uint64_t>{mask.rows}.first(
                                      static_cast<std::size_t>(mask.geometry.height))};
    };
    if (board_occupancy_) {
        const auto found = board_occupancy_->directory->slots.find(space_id);
        if (found != board_occupancy_->directory->slots.end()) {
            const auto &mask = board_occupancy_->masks.at(found->second);
            if (mask) {
                ++counts.hits;
                return view(*mask);
            }
        }
    }
    const auto *definition = config_->space(space_definition(space_id));
    if (!definition) {
        ++counts.fallbacks;
        return std::nullopt;
    }
    const auto before = memory_->requests();
    const auto record_pool_work = [&] {
        const auto after = memory_->requests();
        counts.pool_allocations += after.allocations - before.allocations;
        counts.pool_allocated_bytes += after.allocated_bytes - before.allocated_bytes;
    };
    try {
        if (!board_occupancy_) {
            auto directory = std::allocate_shared<BoardOccupancyDirectory>(
                PooledAllocator<BoardOccupancyDirectory>{memory_}, memory_, spaces);
            board_occupancy_ = std::allocate_shared<BoardOccupancyIndex>(
                PooledAllocator<BoardOccupancyIndex>{memory_}, memory_, std::move(directory));
        }
        auto mask = std::allocate_shared<BoardOccupancyMask>(
            PooledAllocator<BoardOccupancyMask>{memory_}, definition->geometry());
        const auto inspect = [&](std::size_t ordinal) {
            ++counts.build_rows;
            const auto &value = item(ordinal);
            if (value.space != space_id)
                return true;
            if (!mask->geometry.is_cell(value.position()))
                return false;
            const auto bit = std::uint64_t{1} << value.x;
            auto &row = mask->rows[value.y];
            mask->unique = mask->unique && (row & bit) == 0;
            row |= bit;
            return true;
        };
        bool valid = true;
        // The index's global handle/definition proof survives locally checked
        // Item writes; unlike ordinal membership it contains no Item references.
        const auto board =
            board_population_ ? board_ordinals(space_id, consumer_config) : std::nullopt;
        if (board) {
            for (const auto ordinal : *board)
                if (!inspect(ordinal)) {
                    valid = false;
                    break;
                }
        } else {
            for (std::size_t ordinal = 0; ordinal < item_count(); ++ordinal)
                if (!inspect(ordinal)) {
                    valid = false;
                    break;
                }
        }
        if (!valid) {
            ++counts.fallbacks;
            record_pool_work();
            return std::nullopt;
        }
        auto &index = writable_board_occupancy();
        const auto slot = index.directory->slots.at(space_id);
        index.masks.set(slot, std::move(mask));
        ++counts.builds;
        record_pool_work();
        return view(*index.masks.at(slot));
    } catch (const std::bad_alloc &) {
        ++counts.allocation_failures;
        ++counts.fallbacks;
        record_pool_work();
        return std::nullopt;
    }
}

std::optional<RuntimeState::BoardOccupancyView>
RuntimeState::prepared_board_occupancy(RuntimeId space_id) const {
    auto &counts = board_occupancy_counters_;
    ++counts.queries;
    if (board_occupancy_ && board_occupancy_->directory->registry.shares_root(spaces)) {
        const auto found = board_occupancy_->directory->slots.find(space_id);
        if (found != board_occupancy_->directory->slots.end()) {
            const auto &mask = board_occupancy_->masks.at(found->second);
            if (mask) {
                ++counts.hits;
                return BoardOccupancyView{mask->geometry,
                                          std::span<const std::uint64_t>{mask->rows}.first(
                                              static_cast<std::size_t>(mask->geometry.height))};
            }
        }
    }
    ++counts.fallbacks;
    return std::nullopt;
}

void RuntimeState::update_board_occupancy(std::optional<BoardLocation> before,
                                          std::optional<BoardLocation> after) noexcept {
    if (!board_occupancy_)
        return;
    auto &counts = board_occupancy_counters_;
    if (!board_occupancy_->directory->registry.shares_root(spaces)) {
        board_occupancy_.reset();
        ++counts.invalidations;
        return;
    }
    const auto pool_before = memory_->requests();
    try {
        const auto change = [&](BoardLocation location, bool occupied) {
            const auto found = board_occupancy_->directory->slots.find(location.space);
            if (found == board_occupancy_->directory->slots.end() ||
                !board_occupancy_->masks.at(found->second))
                return;
            auto &index = writable_board_occupancy();
            const auto slot = found->second;
            const auto &mask = index.masks.at(slot);
            // Presence permits raw duplicates; incremental clearing does not.
            if (!mask->unique || !mask->geometry.is_cell(location.position)) {
                index.masks.set(slot, {});
                ++counts.invalidations;
                return;
            }
            const auto bit = std::uint64_t{1} << location.position.x;
            if (occupied && (mask->rows[location.position.y] & bit) != 0) {
                index.masks.set(slot, {});
                ++counts.invalidations;
                return;
            }
            index.masks.prepare_write(slot);
            const auto &owned = index.masks.at(slot);
            if (owned.use_count() != 1) {
                auto next = std::allocate_shared<BoardOccupancyMask>(
                    PooledAllocator<BoardOccupancyMask>{memory_}, *owned);
                index.masks.set(slot, std::move(next));
                ++counts.mask_copies;
            }
            auto &row = index.masks.at(slot)->rows[location.position.y];
            row = occupied ? row | bit : row & ~bit;
            ++counts.bit_updates;
        };
        if (before)
            change(*before, false);
        if (after)
            change(*after, true);
    } catch (const std::bad_alloc &) {
        board_occupancy_.reset();
        ++counts.invalidations;
        ++counts.allocation_failures;
    } catch (...) {
        // Derived metadata cannot introduce a storage rejection. Canonical Item
        // mutation stays outside this optional-cache boundary and owns admission.
        board_occupancy_.reset();
        ++counts.invalidations;
        ++counts.fallbacks;
    }
    const auto pool_after = memory_->requests();
    counts.pool_allocations += pool_after.allocations - pool_before.allocations;
    counts.pool_allocated_bytes += pool_after.allocated_bytes - pool_before.allocated_bytes;
}

RuntimeState::BoardOccupancyDiagnostics RuntimeState::board_occupancy_diagnostics() const {
    BoardOccupancyDiagnostics result;
    static_cast<BoardOccupancyCounters &>(result) = board_occupancy_counters_;
    if (board_occupancy_) {
        result.built = board_occupancy_->directory->registry.shares_root(spaces);
        for (std::size_t slot = 0; slot < board_occupancy_->masks.size(); ++slot)
            if (board_occupancy_->masks.at(slot))
                ++result.boards;
        result.mask_bytes = result.boards * sizeof(BoardOccupancyMask);
        result.row_bytes = result.boards * sizeof(BoardOccupancyMask::rows);
        result.directory_bytes = sizeof(BoardOccupancyIndex) + sizeof(BoardOccupancyDirectory);
    }
    return result;
}

ItemHandle RuntimeState::append_item(RuntimeItem value) {
    if (board_occupancy_) {
        if (value.id == 0 || !config_->item(value.item_uid))
            board_occupancy_.reset();
        else
            update_board_occupancy(std::nullopt, value.location());
    }
    board_population_.reset();
    auto lookup = std::exchange(item_lookup_, std::nullopt);
    ItemHandle handle;
    if (free_item_slots_.size() != 0) {
        handle.slot = free_item_slots_.at(free_item_slots_.size() - 1);
        handle.generation = item_slots_.at(handle.slot).generation;
        free_item_slots_.pop_back();
        value.generation = handle.generation;
        item_slots_.set(handle.slot, value);
    } else {
        if (item_slots_.size() == std::numeric_limits<std::uint32_t>::max())
            throw std::length_error("Runtime Item slot capacity exhausted");
        handle.slot = static_cast<std::uint32_t>(item_slots_.size());
        value.generation = handle.generation;
        item_slots_.push_back(value);
    }
    item_order_.push_back(handle);
    if (lookup && item_slots_.at(handle.slot).id != 0) {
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
    if (board_occupancy_) {
        if (value.id == 0 ||
            (previous.item_uid != value.item_uid && !config_->item(value.item_uid)))
            board_occupancy_.reset();
        else if (previous.location() != value.location())
            update_board_occupancy(previous.location(), value.location());
    }
    if (board_population_ &&
        (previous.space != value.space || value.id == 0 ||
         (previous.item_uid != value.item_uid && !config_->item(value.item_uid))))
        board_population_.reset();
    item_slots_.set(handle.slot, value);
}

void RuntimeState::retire_item(std::size_t ordinal) {
    const auto handle = item_handle(ordinal);
    retire_item_slot(handle);
    item_order_.erase_at(ordinal);
}

std::size_t RuntimeState::retire_item_identity(RuntimeId id) {
    if (item_lookup_) {
        const auto handle = item_lookup_->find(*this, id, {}, lookup_counters_);
        if (!handle)
            return 0;
        if (item_lookup_->next_same_id.at(handle->slot) == Lookup::empty_slot) {
            const auto ordinal = item_order_.find_index(*handle);
            if (!ordinal)
                throw std::logic_error("Runtime Item lookup addresses an unordered slot");
            retire_item(*ordinal);
            return 1;
        }
    }
    // Cold/incomplete native candidates retain payload access and failure order.
    // Raw duplicate IDs must retire every occurrence in canonical/free-slot order.
    std::size_t removed = 0;
    for (std::size_t ordinal = 0; ordinal < item_count();) {
        if (item(ordinal).id == id) {
            retire_item(ordinal);
            ++removed;
        } else
            ++ordinal;
    }
    return removed;
}

std::size_t RuntimeState::retire_items(const std::pmr::unordered_set<RuntimeId> &ids) {
    if (ids.empty())
        return 0;
    const auto count = item_count();
    std::size_t kept = 0;
    for (std::size_t ordinal = 0; ordinal < count; ++ordinal) {
        const auto handle = item_handle(ordinal);
        if (ids.contains(item(handle).id))
            retire_item_slot(handle);
        else {
            if (kept != ordinal)
                item_order_.set(kept, handle);
            ++kept;
        }
    }
    while (item_order_.size() > kept)
        item_order_.pop_back();
    return count - kept;
}

void RuntimeState::retire_item_slot(ItemHandle handle) {
    // Bulk compaction retains dead tail handles until its final trim. Slot/receipt
    // retirement and its derived metadata must never consult canonical ordinals.
    const auto value = item(handle);
    update_board_occupancy(value.location(), std::nullopt);
    board_population_.reset();
    auto lookup = std::exchange(item_lookup_, std::nullopt);
    if (lookup)
        lookup->remove(*this, handle.slot, lookup_counters_);
    counters.release(value.counters);
    schedules.release(value.schedule);
    RuntimeItem tombstone;
    // A wrapped generation could let an old handle address a new external identity.
    tombstone.generation = handle.generation;
    if (handle.generation != std::numeric_limits<std::uint32_t>::max())
        ++tombstone.generation;
    item_slots_.set(handle.slot, tombstone);
    if (handle.generation != std::numeric_limits<std::uint32_t>::max())
        free_item_slots_.push_back(handle.slot);
    item_lookup_ = std::move(lookup);
}

} // namespace serakki
