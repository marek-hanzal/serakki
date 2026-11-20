#pragma once

#include "atmosphere/schema/atmosphere_receipt.hpp"
#include "catalog/schema/selector.hpp"
#include "game_clock/schema/clock.hpp"
#include "world/schema/item.hpp"
#include "world/service/route_read.hpp"
#include "world_memory/service/page_store.hpp"
#include <array>
#include <cstddef>
#include <expected>
#include <memory>
#include <span>
#include <vector>

namespace serakki {
    class Catalog;
    class WorldRead;
    class BinaryReplyWriter;
    class WorldInspector;
    class AdmittedWorld;
    struct WorldImage;
    enum class StepPhase : std::uint8_t { settled, jobs, intervals, atmosphere };

    struct SpaceResetResult {
        Identity space = 0;
        DefinitionId previous_definition = 0;
        DefinitionId active_definition = 0;
        DefinitionId evacuated_definition = 0;
        RetiredItems retired;
        std::vector<ItemHandle> created;
    };
    enum class ReplacementBlock : std::uint8_t { held, placement };

    struct ReplacementResult {
        RetiredItems retired;
        ItemHandle successor;
    };

    struct TimerTurn {
        Identity id = 0;
        ItemHandle owner;
    };

    // Only this owner changes canonical columns and their exact derived indexes.
    //
    // Representation: authored UIDs lower to dense Catalog indexes, which are not
    // issued identities. Item fields are separate typed columns by read/write lifetime;
    // full Item objects are explicit projections and no cache or index owns a second
    // Item payload. Counter membership, values and bounds have distinct owners; missing
    // versus empty sets stay observable checkpoint data. Every Board owns its grid,
    // occupancy words and ordered live handles, so local writes touch only affected
    // Boards and local queries never scan unrelated Spaces; global queries use the
    // explicit global live-order cursor. Inventory bindings index the exact owner and
    // creating definition; reset preserves binding and ID. Canonical order is
    // independent of slot reuse; compaction is a measured policy, not end-of-tick work.
    class World {
      public:
        World(const Catalog &catalog, IdentityIssuer &issuer);
        World(const AdmittedWorld &admitted, IdentityIssuer &issuer);
        World(const World &) = delete;
        World &operator=(const World &) = delete;

        [[nodiscard]] PageStore &memory() noexcept {
            return memory_;
        }

        [[nodiscard]] const PageStore &memory() const noexcept {
            return memory_;
        }

        [[nodiscard]] const Catalog &catalog() const noexcept {
            return catalog_;
        }

        [[nodiscard]] WorldRead read() const noexcept;
        [[nodiscard]] WorldRead read(const ReadFence &fence) const noexcept;
        [[nodiscard]] WorldRead before(const UndoScope &scope) const noexcept;

        [[nodiscard]] ItemHandle
        create_item(CatalogSlot definition, Identity space, std::uint64_t x, std::uint64_t y);
        [[nodiscard]] Identity initialize_space(CatalogSlot definition, Identity owner);
        [[nodiscard]] SpaceResetResult reset_space(Identity space, CatalogSlot definition);
        // Discharge deferred admission, then rebuild only provisional Board grids.
        void settle_construction();
        [[nodiscard]] RetiredItems retire_item_tree(ItemHandle item);
        [[nodiscard]] std::expected<ReplacementResult, ReplacementBlock>
        replace_item(ItemHandle source, CatalogReference replacement);
        void revise_item(ItemHandle item);
        void relocate_item(ItemHandle item, BoardLocation destination);
        void swap_items(ItemHandle source, ItemHandle target);
        [[nodiscard]] bool
        change_counter(ItemHandle item, CatalogSlot counter, CounterNumber delta);
        void transfer_counter(ItemHandle item, CatalogSlot counter, CounterReceipt value);
        [[nodiscard]] Identity acquire_hold(ItemHandle item);
        [[nodiscard]] bool release_hold(Identity item, Identity hold);
        void acknowledge_entry();
        void set_speed_up(bool enabled);
        void acknowledge_cheats();
        void assign_time(Clock time);
        void assign_playlist(DefinitionId playlist);
        void navigate(Identity space);
        void settle_history(Identity original);
        void collect_due_jobs(std::vector<JobHandle> &jobs);
        void collect_timer_owners(std::vector<TimerTurn> &owners);
        void credit_timer_owner(ItemHandle owner, std::vector<CatalogSlot> &due_intervals);
        [[nodiscard]] JobHandle create_job(ItemHandle owner, CatalogSlot recipe);
        [[nodiscard]] bool erase_job(JobHandle job);
        // The scheduler admits every conditional RunWhile gate before the first credit.
        [[nodiscard]] bool credit_job(JobHandle job, bool runnable);
        [[nodiscard]] Identity begin_step();
        void finish_job_credit();
        void begin_intervals();
        void set_timer_frontier(Identity owner);
        void begin_atmospheres();
        void finish_step();
        void select_atmosphere(Identity space, DefinitionId target, double duration);
        void advance_atmospheres(Identity step_cutoff);
        [[nodiscard]] bool clear_atmosphere(Identity space);

      private:
        struct EmptyWorldTag {};

        World(const Catalog &catalog, IdentityIssuer &issuer, EmptyWorldTag);
        void import(const AdmittedWorld &admitted);

        struct ItemIdentity {
            Identity id = 0;
            CatalogSlot definition = missing_catalog_slot;
            std::uint32_t generation = 0;
        };

        struct ItemLocation {
            PhysicalSlot room = no_slot;
            std::uint8_t x = 0;
            std::uint8_t y = 0;
        };

        struct OrderLinks {
            PhysicalSlot previous = no_slot;
            PhysicalSlot next = no_slot;
        };

        struct ItemOwnership {
            PhysicalSlot room_head = no_slot;
            PhysicalSlot room_tail = no_slot;
            PhysicalSlot counter_head = no_slot;
            PhysicalSlot counter_tail = no_slot;
            PhysicalSlot free_next = no_slot;
            PhysicalSlot job = no_slot;
            std::uint32_t counter_count = 0;
            std::uint8_t presence = 0;
            static constexpr std::uint8_t counters = 1;
            static constexpr std::uint8_t schedule = 2;
        };

        struct CounterMember {
            CatalogSlot counter = missing_catalog_slot;
            PhysicalSlot next = no_slot;
            DefinitionId uid = 0;
        };

        struct RoomIdentity {
            Identity id = 0;
            Identity owner = 0;
            CatalogSlot creating = missing_catalog_slot;
        };

        struct RoomState {
            CatalogSlot active = missing_catalog_slot;
            PhysicalSlot item_head = no_slot;
            PhysicalSlot item_tail = no_slot;
            std::uint32_t item_count = 0;
            OrderLinks order;
            OrderLinks owned_order;
            OrderLinks unsettled_order;
            PhysicalSlot free_next = no_slot;
            bool unsettled = false;
        };

        struct JobBody {
            Identity id = 0;
            PhysicalSlot owner = no_slot;
            CatalogSlot recipe = missing_catalog_slot;
            std::uint64_t duration_ms = 0;
            bool conditional = false;
        };

        struct JobClock {
            std::uint64_t value = 0;
            bool ready = false;
        };

        struct JobState {
            OrderLinks order;
            PhysicalSlot free_next = no_slot;
            PhysicalSlot agenda_position = no_slot;
        };

        struct AgendaEntry {
            std::uint64_t when = 0;
            Identity id = 0;
            PhysicalSlot slot = no_slot;
        };
        enum class Agenda : std::uint8_t { jobs, timers };

        struct TimerState {
            PhysicalSlot agenda_position = no_slot;
            OrderLinks fault_order;
            bool fault_member = false;
        };

        struct AtmosphereBody {
            CatalogSlot target = missing_catalog_slot;
            // Source is the actual previous target UID. A missing default remains
            // provisional until complete settlement or a later effect repairs it.
            DefinitionId from = 0;
            bool present = false;
        };

        struct AtmosphereClock {
            double duration = 0;
            double elapsed = 0;
        };

        struct LookupKey {
            Identity first = 0;
            std::uint64_t second = 0;
            friend bool operator==(LookupKey, LookupKey) = default;
        };
        enum class LookupRole : std::uint8_t { empty, item, room, job, address, population };

        struct LookupCell {
            LookupKey key;
            // Identity/address roles store a physical slot; population stores a count.
            std::uint32_t value = 0;
            LookupRole role = LookupRole::empty;
        };

        struct LookupRoot {
            std::size_t offset = 0;
            std::size_t capacity = 0;
            std::size_t size = 0;
        };

        struct Header {
            Clock clock;
            Identity current = 0;
            Identity previous = 0;
            DefinitionId playlist = 0;
            PhysicalSlot item_head = no_slot;
            PhysicalSlot item_tail = no_slot;
            PhysicalSlot free_item = no_slot;
            PhysicalSlot item_slots = 0;
            PhysicalSlot room_head = no_slot;
            PhysicalSlot room_tail = no_slot;
            PhysicalSlot free_room = no_slot;
            PhysicalSlot room_slots = 0;
            PhysicalSlot counter_slots = 0;
            PhysicalSlot free_counter = no_slot;
            PhysicalSlot job_head = no_slot;
            PhysicalSlot job_tail = no_slot;
            PhysicalSlot free_job = no_slot;
            PhysicalSlot job_slots = 0;
            PhysicalSlot conditional_head = no_slot;
            PhysicalSlot conditional_tail = no_slot;
            PhysicalSlot atmosphere_head = no_slot;
            PhysicalSlot atmosphere_tail = no_slot;
            PhysicalSlot atmosphere_numeric_tail = no_slot;
            PhysicalSlot transition_head = no_slot;
            PhysicalSlot transition_tail = no_slot;
            PhysicalSlot unsettled_head = no_slot;
            PhysicalSlot unsettled_tail = no_slot;
            PhysicalSlot job_agenda_size = 0;
            PhysicalSlot timer_agenda_size = 0;
            PhysicalSlot timer_fault_head = no_slot;
            PhysicalSlot timer_fault_tail = no_slot;
            std::size_t items = 0;
            std::size_t rooms = 0;
            std::size_t jobs = 0;
            LookupRoot lookup;
            std::size_t lookup_high_water = 0;
            std::uint64_t writes = 0;
            std::uint64_t next_order_key = 0;
            std::uint64_t timeline_ms = 0;
            Identity cohort_cursor = 0;
            Identity timer_frontier = 0;
            StepPhase phase = StepPhase::settled;
            bool job_credit_complete = true;
            // Each agenda retains exact membership while its phase defers heap order.
            bool job_agenda_deferred = false;
            bool timer_agenda_deferred = false;
            bool entry_seen = false;
            bool cheats_ever_enabled = false;
            bool speed_up = false;
            bool has_atmosphere = false;
            // Sticky under undo until final semantic admission and grid rebuilding.
            bool pending_admission = false;
        };

        struct CounterColumn {
            explicit CounterColumn(PageStore &memory)
                : presence(memory), values(memory), bounds(memory) {
            }

            Column<std::uint8_t> presence;
            Column<CounterNumber> values;
            Column<CounterBounds> bounds;
        };

        struct TimerColumn {
            explicit TimerColumn(PageStore &memory) : deadlines(memory) {
            }

            Column<std::uint64_t> deadlines;
        };

        [[nodiscard]] std::optional<LookupCell> lookup(LookupKey key) const;
        [[nodiscard]] static LookupKey
        space_address(Identity owner, DefinitionId creating) noexcept;
        void index_insert(LookupKey key, std::uint32_t value, LookupRole role);
        void index_erase(LookupKey key);
        void change_population_pair(LookupKey key, bool adding);
        void change_local_population(PhysicalSlot item, PhysicalSlot room, bool adding);
        void change_global_population(CatalogSlot definition, bool adding);
        void reserve_index(std::size_t size);
        [[nodiscard]] PhysicalSlot exact_item(ItemHandle item) const;
        [[nodiscard]] PhysicalSlot exact_room(Identity id) const;
        void assert_placement(
            PhysicalSlot room,
            std::uint64_t x,
            std::uint64_t y,
            PhysicalSlot ignored = no_slot
        ) const;
        [[nodiscard]] bool
        cell_free(PhysicalSlot room, std::uint64_t x, std::uint64_t y, PhysicalSlot ignored) const;
        void assert_ancestry(PhysicalSlot item, PhysicalSlot destination) const;
        void link_item(PhysicalSlot item, PhysicalSlot room);
        void unlink_item(PhysicalSlot item, PhysicalSlot room);
        [[nodiscard]] ItemHandle initial_item(
            CatalogReference definition,
            PhysicalSlot room,
            std::uint64_t x,
            std::uint64_t y
        );
        [[nodiscard]] ItemHandle append_birth(
            CatalogSlot definition,
            PhysicalSlot room,
            std::uint64_t x,
            std::uint64_t y,
            Identity id,
            Identity revision
        );
        void admit_birth_headers(CatalogSlot definition) const;
        void request_admission();
        void mark_board_unsettled(PhysicalSlot room);
        void unmark_board_unsettled(PhysicalSlot room);
        void clear_board_grid(PhysicalSlot room);
        void rebuild_board(PhysicalSlot room);
        [[nodiscard]] WorldImage construction_image() const;
        void write_counter(PhysicalSlot item, CatalogSlot counter, CounterReceipt value);
        void
        write_initial_counter(PhysicalSlot item, CatalogReference counter, CounterReceipt value);
        void erase_counter_members(PhysicalSlot item);
        void retire_room(PhysicalSlot room);
        [[nodiscard]] RetiredItems
        force_retire_item_tree(ItemHandle item, std::optional<CapturedItem> root_capture = {});
        [[nodiscard]] JobHandle install_job(const PaidJob &job);
        [[nodiscard]] static bool agenda_precedes(AgendaEntry left, AgendaEntry right) noexcept;
        [[nodiscard]] PhysicalSlot agenda_size(Agenda kind) const;
        [[nodiscard]] bool agenda_repair_deferred(Agenda kind) const;
        void defer_agenda_repair(Agenda kind, std::size_t due);
        void repair_agenda(Agenda kind);
        [[nodiscard]] AgendaEntry agenda_entry(Agenda kind, PhysicalSlot position) const;
        [[nodiscard]] PhysicalSlot agenda_position(Agenda kind, PhysicalSlot slot) const;
        void set_agenda_size(Agenda kind, PhysicalSlot size);
        void set_agenda_position(Agenda kind, PhysicalSlot slot, PhysicalSlot position);
        void place_agenda(Agenda kind, PhysicalSlot position, AgendaEntry entry);
        void push_agenda(Agenda kind, AgendaEntry entry);
        void erase_agenda(Agenda kind, PhysicalSlot slot);
        void rekey_agenda(Agenda kind, AgendaEntry entry);
        void sift_agenda_up(Agenda kind, PhysicalSlot position);
        void sift_agenda_down(Agenda kind, PhysicalSlot position);
        void activate_timer_owner(PhysicalSlot slot);
        void deactivate_timer_owner(PhysicalSlot slot);
        void initialize_timer_agendas();
        void link_conditional_job(PhysicalSlot slot);
        void install_atmosphere(PhysicalSlot room, const AtmosphereReceipt &value);
        void link_atmosphere(PhysicalSlot room);
        void link_transition(PhysicalSlot room);
        void unlink_transition(PhysicalSlot room);
        [[nodiscard]] bool clear_atmosphere_at(PhysicalSlot room);
        void touch();

        const Catalog &catalog_;
        IdentityIssuer &issuer_;
        PageStore memory_;
        Column<Header, 1> header_;
        Column<ItemIdentity> identities_;
        Column<ItemLocation> locations_;
        Column<Identity> revisions_;
        Column<Identity> holds_;
        Column<OrderLinks> item_order_;
        Column<std::uint64_t> order_keys_;
        Column<OrderLinks> board_order_;
        Column<ItemOwnership> ownership_;
        Column<CounterMember> counter_members_;
        Column<CounterReceipt> foreign_counters_;
        Column<RoomIdentity> room_ids_;
        Column<RoomState> room_state_;
        Column<std::uint32_t, 128> grid_;
        Column<std::uint64_t> occupied_;
        Column<LookupCell> lookup_cells_;
        Column<std::uint32_t> item_populations_;
        Column<std::uint32_t> group_populations_;
        Column<JobBody> job_bodies_;
        Column<JobClock> job_clocks_;
        Column<JobState> job_state_;
        Column<AgendaEntry> job_agenda_;
        Column<AgendaEntry> timer_agenda_;
        Column<TimerState> timer_state_;
        Column<OrderLinks> conditional_job_order_;
        Column<AtmosphereBody> atmospheres_;
        Column<AtmosphereClock> atmosphere_clocks_;
        Column<OrderLinks> atmosphere_order_;
        Column<OrderLinks> transition_order_;
        std::vector<CounterColumn> counters_;
        std::vector<TimerColumn> timers_;
        friend class WorldRead;
        friend class RouteRead;
        friend class BinaryReplyWriter;
        friend class WorldInspector;
    };

    // A reader always uses the same fence for payload, membership and geometry.
    class WorldRead {
      public:
        [[nodiscard]] const Catalog &catalog() const noexcept {
            return world_.catalog_;
        }

        [[nodiscard]] std::optional<RouteRead> route_read(ItemHandle source) const &;
        std::optional<RouteRead> route_read(ItemHandle source) const && = delete;
        [[nodiscard]] Clock time() const;
        [[nodiscard]] Identity current_space() const;
        [[nodiscard]] Identity previous_space() const;
        [[nodiscard]] DefinitionId playlist() const;
        [[nodiscard]] bool entry_seen() const;
        [[nodiscard]] bool cheats_ever_enabled() const;
        [[nodiscard]] bool speed_up() const;
        [[nodiscard]] std::uint64_t mutation_stamp() const;
        [[nodiscard]] std::size_t item_count() const;
        [[nodiscard]] std::size_t room_count() const;
        [[nodiscard]] std::size_t job_count() const;
        [[nodiscard]] std::optional<JobHandle> find_job(Identity id) const;
        [[nodiscard]] std::optional<JobHandle> item_job(ItemHandle owner) const;
        [[nodiscard]] PaidJob job(JobHandle handle) const;
        [[nodiscard]] bool job_is_conditional(JobHandle handle) const;
        [[nodiscard]] JobHandle first_job() const;
        [[nodiscard]] JobHandle next_job(JobHandle handle) const;
        [[nodiscard]] JobHandle first_conditional_job() const;
        [[nodiscard]] JobHandle next_conditional_job(JobHandle handle) const;
        [[nodiscard]] std::uint64_t timeline_ms() const;
        [[nodiscard]] Identity cohort_cursor() const;
        [[nodiscard]] Identity timer_frontier() const;
        [[nodiscard]] StepPhase step_phase() const;
        [[nodiscard]] bool has_atmosphere_map() const;
        [[nodiscard]] std::optional<AtmosphereReceipt> atmosphere(PhysicalSlot room) const;
        [[nodiscard]] PhysicalSlot first_atmosphere() const;
        [[nodiscard]] PhysicalSlot next_atmosphere(PhysicalSlot room) const;
        // Origin admission belongs to the caller's context; these facts use this reader's grid.
        [[nodiscard]] std::uint64_t
        population_count(const Selector &selector, Reach reach, BoardLocation origin) const;
        [[nodiscard]] std::optional<ItemHandle> find_item(Identity id) const;
        [[nodiscard]] bool live(ItemHandle item) const;
        [[nodiscard]] std::optional<PhysicalSlot> find_room(Identity id) const;
        [[nodiscard]] std::optional<PhysicalSlot>
        find_address(Identity owner, DefinitionId creating) const;
        [[nodiscard]] Identity item_id(ItemHandle item) const;
        [[nodiscard]] std::uint64_t item_order_key(ItemHandle item) const;
        [[nodiscard]] DefinitionId item_definition(ItemHandle item) const;
        [[nodiscard]] CatalogSlot item_definition_slot(ItemHandle item) const;
        [[nodiscard]] Identity revision(ItemHandle item) const;
        [[nodiscard]] Identity hold(ItemHandle item) const;
        [[nodiscard]] BoardLocation location(ItemHandle item) const;
        [[nodiscard]] bool has_counter(ItemHandle item, CatalogSlot counter) const;
        [[nodiscard]] std::optional<CounterNumber>
        counter_value(ItemHandle item, CatalogSlot counter) const;
        [[nodiscard]] std::optional<CounterReceipt>
        counter(ItemHandle item, CatalogSlot counter) const;
        // Exact saved membership includes foreign Counter UIDs, in numeric UID order.
        [[nodiscard]] PhysicalSlot first_counter(ItemHandle item) const;
        [[nodiscard]] PhysicalSlot next_counter(PhysicalSlot member) const;
        [[nodiscard]] NamedCounter counter_member(ItemHandle item, PhysicalSlot member) const;
        [[nodiscard]] bool has_schedule(ItemHandle item) const;
        [[nodiscard]] CapturedItem capture(ItemHandle item) const;
        [[nodiscard]] std::uint64_t timer_remaining(ItemHandle item, CatalogSlot receipt) const;
        [[nodiscard]] ItemHandle first_item() const;
        [[nodiscard]] ItemHandle next_item(ItemHandle item) const;
        [[nodiscard]] ItemHandle first_item(PhysicalSlot room) const;
        [[nodiscard]] ItemHandle next_local_item(ItemHandle item) const;
        [[nodiscard]] std::optional<ItemHandle>
        occupant(Identity room, std::uint64_t x, std::uint64_t y) const;
        [[nodiscard]] std::optional<ItemHandle>
        occupant_at(PhysicalSlot room, std::uint8_t x, std::uint8_t y) const;
        [[nodiscard]] bool board_indexed(PhysicalSlot room) const;
        [[nodiscard]] bool cell_matches(
            PhysicalSlot room,
            std::uint64_t x,
            std::uint64_t y,
            const Selector &selector
        ) const;
        [[nodiscard]] std::uint64_t occupied_row(PhysicalSlot room, std::uint8_t y) const;
        [[nodiscard]] Identity room_id(PhysicalSlot room) const;
        [[nodiscard]] Identity room_owner(PhysicalSlot room) const;
        [[nodiscard]] DefinitionId room_creating_definition(PhysicalSlot room) const;
        [[nodiscard]] CatalogSlot room_active_definition(PhysicalSlot room) const;
        [[nodiscard]] CatalogReference effective_atmosphere(PhysicalSlot room) const;
        [[nodiscard]] PhysicalSlot first_room() const;
        [[nodiscard]] PhysicalSlot next_room(PhysicalSlot room) const;

      private:
        explicit WorldRead(
            const World &world,
            const ReadFence *fence = nullptr,
            const UndoScope *before = nullptr
        ) noexcept
            : world_(world), fence_(fence), before_(before) {
        }

        template <typename T, std::size_t N>
        [[nodiscard]] const T &at(const Column<T, N> &column, std::size_t row) const {
            if (fence_)
                return column.at(row, *fence_);
            if (before_)
                return column.before(row, *before_);
            return column.at(row);
        }

        [[nodiscard]] const World::Header &header() const {
            return at(world_.header_, 0);
        }

        [[nodiscard]] std::optional<World::LookupCell> lookup(World::LookupKey key) const;
        [[nodiscard]] ItemHandle handle(PhysicalSlot slot) const;
        [[nodiscard]] JobHandle job_handle(PhysicalSlot slot) const;
        [[nodiscard]] bool live(JobHandle job) const;
        [[nodiscard]] std::uint64_t
        timer_remaining_at(ItemHandle item, std::uint64_t deadline) const;
        [[nodiscard]] bool population_selected(const Selector &selector, ItemHandle item) const;
        const World &world_;
        const ReadFence *fence_;
        const UndoScope *before_;
        friend class World;
        friend class RouteRead;
        friend class BinaryReplyWriter;
    };
} // namespace serakki
