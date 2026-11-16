#pragma once

#include "atmosphere/schema/atmosphere_state.hpp"
#include "counter/schema/counter_receipt.hpp"
#include "engine_symbol/schema/symbol.hpp"
#include "game_runtime/schema/runtime_item.hpp"
#include "game_time/schema/game_time.hpp"
#include "item_schedule/schema/schedule_state.hpp"
#include "production_job/schema/job.hpp"
#include "runtime_memory/service/paged_array.hpp"
#include "runtime_memory/service/receipt_store.hpp"
#include "space/schema/space_instance.hpp"

#include <array>
#include <cstddef>
#include <limits>
#include <memory>
#include <optional>
#include <span>
#include <stdexcept>
#include <string_view>
#include <type_traits>
#include <unordered_map>
#include <unordered_set>
#include <vector>

namespace serakki {
class GameConfig;

// One version of canonical values. A copy pins every population; a caller's draft
// writes through this owner's Item operations. Canonical order is independent of physical slots.
// This owner does not admit or repair externally supplied data.
struct RuntimeState {
  private:
    std::shared_ptr<RuntimeMemory> memory_;
    std::shared_ptr<const GameConfig> config_;
    static std::shared_ptr<const GameConfig>
    checked_config(std::shared_ptr<const GameConfig> config) {
        if (!config)
            throw std::invalid_argument("Runtime snapshots require immutable Config.");
        return config;
    }

  public:
    struct LookupDiagnostics {
        bool built = false;
        std::size_t buckets = 0, distinct_ids = 0, links = 0;
        std::size_t bucket_bytes = 0, link_bytes = 0;
        std::uint64_t queries = 0, probes = 0, hash_collisions = 0, chain_visits = 0;
        std::uint64_t builds = 0, shifted_buckets = 0, linear_visits = 0;
        PageCopyCounters bucket_copies, link_copies;
    };

    struct BoardPopulationDiagnostics {
        bool built = false;
        std::size_t boards = 0, ordinals = 0, range_bytes = 0, ordinal_bytes = 0;
        std::uint64_t queries = 0, fallbacks = 0, build_attempts = 0, builds = 0;
        std::uint64_t preflight_rows = 0, build_rows = 0, allocation_failures = 0;
        std::uint64_t cold_shared_builds = 0, pool_allocations = 0, pool_allocated_bytes = 0;
    };
    struct BoardOccupancyView {
        BoardGeometry geometry;
        std::span<const std::uint64_t> rows;
    };
    struct BoardOccupancyCounters {
        std::uint64_t queries = 0, hits = 0, builds = 0, build_rows = 0;
        std::uint64_t bit_updates = 0, invalidations = 0, directory_copies = 0, mask_copies = 0;
        std::uint64_t fallbacks = 0, allocation_failures = 0;
        std::uint64_t pool_allocations = 0, pool_allocated_bytes = 0;
    };
    struct BoardOccupancyDiagnostics : BoardOccupancyCounters {
        bool built = false;
        std::size_t boards = 0, mask_bytes = 0, row_bytes = 0, directory_bytes = 0;
    };

    RuntimeState(const std::shared_ptr<RuntimeMemory> &memory,
                 std::shared_ptr<const GameConfig> config)
        : memory_(memory), config_(checked_config(std::move(config))), item_slots_(memory),
          item_order_(memory), free_item_slots_(memory), counters(memory), schedules(memory),
          jobs(memory), spaces(memory), atmospheres(memory) {}

    GameTime time;
    RuntimeId current_space{};
    RuntimeId previous_space{};
    Symbol current_playlist_uid;
    bool entry_seen = false;
    bool cheats_ever_enabled = false;
    bool speed_up_gameplay = false;
    bool has_atmosphere_overrides = false;

  private:
    PagedArray<RuntimeItem> item_slots_;
    PagedArray<ItemHandle> item_order_;
    PagedArray<std::uint32_t> free_item_slots_;

    struct LookupCounters {
        std::uint64_t queries = 0, probes = 0, hash_collisions = 0, chain_visits = 0;
        std::uint64_t builds = 0, shifted_buckets = 0, linear_visits = 0;
    };
    struct Lookup {
        static constexpr auto empty_slot = std::numeric_limits<std::uint32_t>::max();
        struct Bucket {
            std::uint32_t hash = 0;
            std::uint32_t head = empty_slot;
        };
        static_assert(sizeof(Bucket) == 8);

        explicit Lookup(const std::shared_ptr<RuntimeMemory> &memory)
            : buckets(memory), next_same_id(memory) {}
        void initialize(const RuntimeState &state, LookupCounters &counts);
        [[nodiscard]] std::size_t bucket_for(const RuntimeState &state, RuntimeId id,
                                             LookupCounters &counts) const;
        [[nodiscard]] std::optional<ItemHandle> find(const RuntimeState &state, RuntimeId id,
                                                     Symbol uid, LookupCounters &counts) const;
        void append(const RuntimeState &state, std::uint32_t slot, LookupCounters &counts);
        void remove(const RuntimeState &state, std::uint32_t slot, LookupCounters &counts);
        void grow(const RuntimeState &state, LookupCounters &counts);
        void erase_bucket(std::size_t position, LookupCounters &counts);
        [[nodiscard]] static std::uint32_t hash_key(RuntimeId id) noexcept;

        PagedArray<Bucket> buckets;
        PagedArray<std::uint32_t> next_same_id;
        std::size_t distinct_ids = 0;
    };
    static_assert(std::is_nothrow_move_constructible_v<Lookup> &&
                  std::is_nothrow_move_assignable_v<Lookup>);
    // Each snapshot owns this header. Only immutable metadata pages are shared;
    // bucket heads and links reference that same version's canonical physical slots.
    mutable std::optional<Lookup> item_lookup_;
    // Diagnostic work follows snapshot copies; discarded branches are excluded.
    mutable LookupCounters lookup_counters_;
    void ensure_item_lookup() const;

    struct BoardPopulation {
        struct Range {
            RuntimeId space{};
            std::uint32_t begin{}, count{};
        };
        static_assert(sizeof(Range) == 16);
        explicit BoardPopulation(const std::shared_ptr<RuntimeMemory> &memory)
            : memory_owner(memory), ranges(memory.get()), ordinals(memory.get()) {}
        // This lease must outlive both PMR vectors, including the final shared owner.
        std::shared_ptr<RuntimeMemory> memory_owner;
        std::pmr::vector<Range> ranges;
        std::pmr::vector<std::uint32_t> ordinals;
    };
    // A copied version shares immutable membership only; payload is always read live.
    mutable std::shared_ptr<const BoardPopulation> board_population_;
    struct BoardPopulationCounters {
        std::uint64_t queries = 0, fallbacks = 0, build_attempts = 0, builds = 0;
        std::uint64_t preflight_rows = 0, build_rows = 0, allocation_failures = 0;
        std::uint64_t cold_shared_builds = 0, pool_allocations = 0, pool_allocated_bytes = 0;
    };
    mutable BoardPopulationCounters board_population_counters_;

    struct BoardOccupancyMask {
        explicit BoardOccupancyMask(BoardGeometry source_geometry) : geometry(source_geometry) {}
        BoardGeometry geometry;
        bool unique = true;
        std::array<std::uint64_t, 64> rows{};
    };
    struct BoardOccupancyDirectory {
        BoardOccupancyDirectory(const std::shared_ptr<RuntimeMemory> &memory,
                                const PagedArray<SpaceInstance> &registry_source)
            : memory_owner(memory), registry(registry_source), slots(memory.get()) {
            for (std::size_t index = 0; index < registry.size(); ++index)
                slots.try_emplace(registry.at(index).id, index);
        }
        std::shared_ptr<RuntimeMemory> memory_owner;
        // Public Space writes detach this pinned root, including empty-Board resets.
        PagedArray<SpaceInstance> registry;
        std::pmr::unordered_map<RuntimeId, std::size_t> slots;
    };
    struct BoardOccupancyIndex {
        BoardOccupancyIndex(const std::shared_ptr<RuntimeMemory> &memory,
                            std::shared_ptr<const BoardOccupancyDirectory> source)
            : directory(std::move(source)), masks(memory) {
            for (std::size_t index = 0; index < directory->registry.size(); ++index)
                masks.push_back({});
        }
        std::shared_ptr<const BoardOccupancyDirectory> directory;
        PagedArray<std::shared_ptr<BoardOccupancyMask>> masks;
    };
    // Detach both the header and the entry Page before testing a mask's owners.
    mutable std::shared_ptr<BoardOccupancyIndex> board_occupancy_;
    mutable BoardOccupancyCounters board_occupancy_counters_;
    [[nodiscard]] BoardOccupancyIndex &writable_board_occupancy() const;
    void update_board_occupancy(std::optional<BoardLocation> before,
                                std::optional<BoardLocation> after) noexcept;
    void retire_item_slot(ItemHandle handle);

  public:
    ReceiptStore<CounterReceipt> counters;
    ReceiptStore<ScheduleReceipt> schedules;
    PagedArray<RuntimeJob> jobs;
    PagedArray<SpaceInstance> spaces;
    PagedArray<RuntimeAtmosphere> atmospheres;

    [[nodiscard]] const GameConfig &config() const noexcept { return *config_; }
    [[nodiscard]] const std::shared_ptr<const GameConfig> &config_owner() const noexcept {
        return config_;
    }
    [[nodiscard]] const std::shared_ptr<RuntimeMemory> &memory() const noexcept { return memory_; }

    [[nodiscard]] std::size_t item_count() const noexcept { return item_order_.size(); }
    [[nodiscard]] std::size_t item_slot_count() const noexcept { return item_slots_.size(); }
    [[nodiscard]] ItemHandle item_handle(std::size_t ordinal) const {
        return item_order_.at(ordinal);
    }

    // Hydration and unpublished callbacks share gameplay's storage owner. Draft
    // helpers additionally mark changes and own facts/publication. A mutation
    // exception discards its enclosing draft; these are not separate transactions.
    [[nodiscard]] ItemHandle append_item(RuntimeItem value);
    void write_item(ItemHandle handle, RuntimeItem value);
    void retire_item(std::size_t ordinal);
    // Retire every raw occurrence; prepared singleton IDs search only handle order.
    [[nodiscard]] std::size_t retire_item_identity(RuntimeId id);
    // Retire all occurrences of these IDs, preserving survivor and free-slot order.
    [[nodiscard]] std::size_t retire_items(const std::pmr::unordered_set<RuntimeId> &ids);

    [[nodiscard]] const RuntimeItem &item(std::size_t ordinal) const {
        const auto handle = item_handle(ordinal);
        return item(handle);
    }

    [[nodiscard]] const RuntimeItem &item(ItemHandle handle) const {
        const auto &value = item_slots_.at(handle.slot);
        if (!(value.id != 0) || value.generation != handle.generation) {
            throw std::logic_error("Runtime order addresses a retired Item generation");
        }
        return value;
    }

    // Counter writes select the first exact ID+UID pair. Reference/Move/Order
    // admission instead reads the first ID alone, then checks its definition.
    [[nodiscard]] std::optional<ItemHandle> find_item(RuntimeId id, Symbol uid = {}) const;
    // Complete maintained ID metadata, not semantic world admission. This read
    // neither prepares storage nor changes diagnostics; cold consumers retain their scan.
    [[nodiscard]] bool item_lookup_prepared() const noexcept { return item_lookup_.has_value(); }
    [[nodiscard]] LookupDiagnostics item_lookup_diagnostics() const noexcept;

    // Optional acceleration, never admission. A mismatched Config, incomplete
    // native candidate or allocation failure retains the caller's former scan.
    [[nodiscard]] bool prepare_board_population(const GameConfig &consumer_config) const;
    // Borrow valid until a membership mutation of this exact wrapper. Pin a State
    // before retaining ordinals across gameplay writes (Move already does this).
    [[nodiscard]] std::optional<std::span<const std::uint32_t>>
    board_ordinals(RuntimeId space, const GameConfig &consumer_config) const;
    [[nodiscard]] BoardPopulationDiagnostics board_population_diagnostics() const noexcept;
    // Optional occupancy only. Item/Group matching continues to read canonical payloads.
    // The view is borrowed until a mutation of this exact State wrapper.
    [[nodiscard]] std::optional<BoardOccupancyView>
    board_occupancy(RuntimeId space, const GameConfig &consumer_config) const;
    // Read an existing mask only. Cold/stale metadata never triggers preparation.
    [[nodiscard]] std::optional<BoardOccupancyView> prepared_board_occupancy(RuntimeId space) const;
    [[nodiscard]] BoardOccupancyDiagnostics board_occupancy_diagnostics() const;

    [[nodiscard]] const CounterState *counter(const RuntimeItem &owner, Symbol uid) const {
        if (!owner.has_counters()) {
            return nullptr;
        }
        for (std::size_t offset = 0; offset < owner.counters.count; ++offset) {
            const auto &receipt =
                counters.at(static_cast<std::size_t>(owner.counters.begin) + offset);
            if (receipt.uid == uid) {
                return &receipt.state;
            }
        }
        return nullptr;
    }

    [[nodiscard]] const SpaceInstance *space(RuntimeId instance) const {
        for (std::size_t ordinal = 0; ordinal < spaces.size(); ++ordinal)
            if (spaces.at(ordinal).id == instance)
                return &spaces.at(ordinal);
        return nullptr;
    }
    [[nodiscard]] const SpaceInstance *find_space(RuntimeId owner, Symbol creating_def) const {
        for (std::size_t ordinal = 0; ordinal < spaces.size(); ++ordinal) {
            const auto &row = spaces.at(ordinal);
            if (row.owner_id == owner && row.creating_def == creating_def)
                return &row;
        }
        return nullptr;
    }
    [[nodiscard]] Symbol space_definition(RuntimeId instance) const {
        const auto *row = space(instance);
        return row ? row->active_def : Symbol{};
    }
    [[nodiscard]] const RuntimeAtmosphere *atmosphere(RuntimeId instance) const {
        for (std::size_t ordinal = 0; ordinal < atmospheres.size(); ++ordinal) {
            const auto &value = atmospheres.at(ordinal);
            if (value.space == instance)
                return &value;
        }
        return nullptr;
    }
};
} // namespace serakki
