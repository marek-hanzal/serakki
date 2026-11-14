#pragma once

#include "atmosphere/schema/atmosphere_state.hpp"
#include "counter/schema/counter_receipt.hpp"
#include "engine_symbol/service/symbol_table.hpp"
#include "game_runtime/schema/runtime_item.hpp"
#include "game_time/schema/game_time.hpp"
#include "item_schedule/schema/schedule_state.hpp"
#include "production_job/schema/job.hpp"
#include "runtime_memory/service/paged_array.hpp"
#include "runtime_memory/service/receipt_store.hpp"
#include "space/schema/inventory_binding.hpp"
#include "space/schema/space_instance.hpp"

#include <cstddef>
#include <limits>
#include <memory>
#include <optional>
#include <stdexcept>
#include <string_view>
#include <type_traits>

namespace serakki {

// One version of canonical values. A copy pins every population; a caller's draft
// writes through this owner's Item operations. Canonical order is independent of physical slots.
// This owner does not admit or repair externally supplied data.
struct RuntimeState {
  private:
    std::shared_ptr<RuntimeMemory> memory_;
    std::shared_ptr<SymbolTable> symbols_;

    static std::shared_ptr<SymbolTable> checked_symbols(std::shared_ptr<SymbolTable> symbols) {
        if (!symbols) {
            throw std::invalid_argument("Runtime snapshots require their definition symbols");
        }
        return symbols;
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

    RuntimeState(const std::shared_ptr<RuntimeMemory> &memory, std::shared_ptr<SymbolTable> symbols)
        : memory_(memory), symbols_(checked_symbols(std::move(symbols))), item_slots_(memory),
          item_order_(memory), free_item_slots_(memory), counters(memory), inventories(memory),
          schedules(memory), jobs(memory), spaces(memory), atmospheres(memory) {}

    GameTime time;
    IdentityText current_space;
    IdentityText previous_space;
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
        [[nodiscard]] std::size_t bucket_for(const RuntimeState &state, const IdentityText &id,
                                             LookupCounters &counts) const;
        [[nodiscard]] std::optional<ItemHandle> find(const RuntimeState &state,
                                                     const IdentityText &id, Symbol uid,
                                                     LookupCounters &counts) const;
        void append(const RuntimeState &state, std::uint32_t slot, LookupCounters &counts);
        void remove(const RuntimeState &state, std::uint32_t slot, LookupCounters &counts);
        void grow(const RuntimeState &state, LookupCounters &counts);
        void erase_bucket(std::size_t position, LookupCounters &counts);
        [[nodiscard]] static std::uint32_t hash_key(const IdentityText &id) noexcept;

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

  public:
    ReceiptStore<CounterReceipt> counters;
    ReceiptStore<InventoryBinding> inventories;
    ReceiptStore<ScheduleReceipt> schedules;
    PagedArray<RuntimeJob> jobs;
    PagedArray<SpaceInstance> spaces;
    PagedArray<RuntimeAtmosphere> atmospheres;

    [[nodiscard]] SymbolTable &symbols() const noexcept { return *symbols_; }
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

    [[nodiscard]] const RuntimeItem &item(std::size_t ordinal) const {
        const auto handle = item_handle(ordinal);
        return item(handle);
    }

    [[nodiscard]] const RuntimeItem &item(ItemHandle handle) const {
        const auto &value = item_slots_.at(handle.slot);
        if (!value.id.present() || value.generation != handle.generation) {
            throw std::logic_error("Runtime order addresses a retired Item generation");
        }
        return value;
    }

    // Counter writes select the first exact ID+UID pair. Reference/Move/Order
    // admission instead reads the first ID alone, then checks its definition.
    [[nodiscard]] std::optional<ItemHandle> find_item(const IdentityText &id,
                                                      Symbol uid = {}) const;
    [[nodiscard]] LookupDiagnostics item_lookup_diagnostics() const noexcept;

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

    [[nodiscard]] Symbol space_definition(std::string_view instance) const {
        for (std::size_t ordinal = 0; ordinal < spaces.size(); ++ordinal) {
            const auto &value = spaces.at(ordinal);
            if (value.id.present() && value.id.text() == instance) {
                return value.space_uid;
            }
        }
        return {};
    }

    [[nodiscard]] Symbol space_definition(const IdentityText &instance) const {
        return instance.present() ? space_definition(instance.text()) : Symbol{};
    }

    [[nodiscard]] const RuntimeAtmosphere *atmosphere(std::string_view instance) const {
        for (std::size_t ordinal = 0; ordinal < atmospheres.size(); ++ordinal) {
            const auto &value = atmospheres.at(ordinal);
            if (value.space.present() && value.space.text() == instance) {
                return &value;
            }
        }
        return nullptr;
    }

    [[nodiscard]] const RuntimeAtmosphere *atmosphere(const IdentityText &instance) const {
        return instance.present() ? atmosphere(instance.text()) : nullptr;
    }
};

} // namespace serakki
