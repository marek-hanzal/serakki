/* long-file: 410 lines; the owning Runtime contract declares its readers, semantic writers and their private undo hooks. */
#pragma once

#include "atmosphere-state/schema/atmosphere_transition_state.hpp"
#include "board-location/schema/location.hpp"
#include "counter-runtime/schema/counter_runtime.hpp"
#include "counter-state/schema/counter_state.hpp"
#include "identity/schema/identity.hpp"
#include "item-handle/schema/item_handle.hpp"
#include "item-runtime/schema/counter_mask.hpp"
#include "item-runtime/schema/counters.hpp"
#include "item-runtime/schema/deadlines.hpp"
#include "item-state/schema/item_state.hpp"
#include "job-handle/schema/job_handle_vector.hpp"
#include "kernel/clock.hpp"
#include "kernel/counter.hpp"
#include "kernel/types.hpp"
#include "location/schema/coordinate.hpp"
#include "runtime-index/schema/population.hpp"
#include "runtime-index/schema/population_count.hpp"
#include "runtime-interval/schema/receipt_index.hpp"
#include "runtime-interval/schema/schedule.hpp"
#include "runtime-item/schema/items.hpp"
#include "runtime-item/schema/order_key.hpp"
#include "runtime-job/schema/jobs.hpp"
#include "runtime-retirement/schema/report.hpp"
#include "runtime-space/schema/inventory_owner_count.hpp"
#include "runtime-space/schema/spaces.hpp"
#include "runtime-undo/schema/item_snapshot.hpp"
#include "runtime-undo/schema/job_snapshot.hpp"
#include "runtime-undo/schema/journal.hpp"
#include "runtime-undo/schema/mark.hpp"
#include "runtime-undo/schema/marks.hpp"
#include "runtime-undo/schema/replay_marks.hpp"
#include "runtime-undo/schema/space_snapshot.hpp"
#include "runtime/schema/header.hpp"
#include "runtime/schema/live_count.hpp"
#include "slot/schema/slot.hpp"
#include "slot/schema/slot_count.hpp"
#include "slot/schema/slot_vector.hpp"
#include "time/schema/milliseconds.hpp"
#include "uid/schema/uid.hpp"

#include <cstdint>
#include <limits>
#include <optional>
#include <span>
#include <utility>
#include <vector>

namespace serakki::job::runtime {
struct JobRuntime;
}

namespace serakki::space::runtime {
struct SpaceRuntime;
}

namespace neon {
class Config;
struct DefRef;
enum class Reach : std::uint8_t;
struct Selector;
}

namespace serakki::record {
class Records;
}

namespace serakki::runtime::undo {
enum class Mode : std::uint8_t;
struct Entry;
class Savepoint;
class RewindGuard;
}

namespace serakki::runtime {

/*
 * The live environment of one Session. It owns gameplay values together
 * with the indexes and schedules that serve them. Writers maintain these
 * together and record undo so a rejected command can restore the draft.
 */
class Runtime {
  public:
    explicit Runtime(const neon::Config &config);

    Runtime(const Runtime &) = delete;
    Runtime &operator=(const Runtime &) = delete;

    /* Command draft and publication */
    [[nodiscard]] undo::Mark undo_mark() const noexcept;
    [[nodiscard]] undo::Marks undo_watermarks() const noexcept;
    [[nodiscard]] serakki::slot::SlotCount deferred_free_total() const noexcept;
    [[nodiscard]] bool dirty() const noexcept;
    void clear_dirty() noexcept;

    /* Identities increase even when undo discards a draft. */
    [[nodiscard]] serakki::identity::Identity identity_cursor() const noexcept;
    void set_identity_cursor(serakki::identity::Identity cursor) noexcept;
    [[nodiscard]] serakki::identity::Identity next_identity();

    /* Config, clock and navigation */
    [[nodiscard]] const neon::Config &config() const noexcept;
    [[nodiscard]] neon::Clock time() const noexcept;
    [[nodiscard]] serakki::identity::Identity current_space() const noexcept;
    [[nodiscard]] serakki::identity::Identity previous_space() const noexcept;
    [[nodiscard]] serakki::uid::Uid playlist_uid() const noexcept;
    [[nodiscard]] bool has_atmosphere_map() const noexcept;

    /* Clock and navigation writes */
    void set_time(neon::Clock time);
    void set_current_space(serakki::identity::Identity space);
    void set_previous_space(serakki::identity::Identity space);
    void set_playlist(serakki::uid::Uid uid);
    void set_has_atmosphere_map(bool present);

    /* Fixed-step simulation phases */
    serakki::identity::Identity begin_step();
    void advance_job_timeline();
    void begin_intervals();
    void begin_atmospheres();
    void finish_step();

    /* Spaces and their Inventory addresses */
    [[nodiscard]] LiveCount space_count() const noexcept;
    [[nodiscard]] serakki::slot::Slot first_space() const noexcept;
    [[nodiscard]] serakki::slot::Slot next_space(serakki::slot::Slot space_slot) const noexcept;
    [[nodiscard]] const serakki::space::runtime::SpaceRuntime &space(serakki::slot::Slot space_slot) const noexcept;
    [[nodiscard]] serakki::slot::Slot find_space(serakki::identity::Identity id) const noexcept;
    [[nodiscard]] serakki::slot::Slot find_space_addr(
        serakki::identity::Identity owner_id, serakki::uid::Uid creating_def
    ) const noexcept;
    [[nodiscard]] serakki::slot::Slot first_owned_space(serakki::identity::Identity owner_id) const noexcept;
    [[nodiscard]] serakki::slot::Slot next_owned_space(serakki::slot::Slot space_slot) const noexcept;
    [[nodiscard]] space::InventoryOwnerCount inventory_owner_count() const noexcept;

    serakki::slot::Slot import_space(
        serakki::identity::Identity id, serakki::identity::Identity owner_id, serakki::uid::Uid creating_def,
        neon::DefIdx active_def
    );
    serakki::slot::Slot create_space(
        serakki::identity::Identity owner_id, serakki::uid::Uid creating_def, neon::DefIdx active_def
    );
    serakki::slot::Slot ensure_global_space(neon::DefIdx def_idx, serakki::record::Records *records);
    serakki::slot::Slot ensure_inventory_space(
        serakki::identity::Identity owner_id, neon::DefIdx def_idx, serakki::record::Records *records
    );
    void populate_space_initial(serakki::slot::Slot space_slot);
    void reset_space(
        serakki::slot::Slot space_slot,
        neon::DefIdx new_def_idx,
        serakki::record::Records &records,
        serakki::uid::Uid home_uid
    );
    void settle_history(serakki::identity::Identity original_current);

    /* Atmosphere overrides */
    [[nodiscard]] neon::DefRef effective_atmosphere(serakki::slot::Slot space_slot) const noexcept;
    [[nodiscard]] serakki::slot::Slot first_atmosphere_space() const noexcept;
    [[nodiscard]] serakki::slot::Slot next_atmosphere_space(serakki::slot::Slot space_slot) const noexcept;
    void install_atmosphere(
        serakki::slot::Slot space_slot,
        neon::DefIdx target_idx,
        std::optional<serakki::atmosphere::state::AtmosphereTransitionState> transition
    );
    void select_atmosphere(
        serakki::identity::Identity space_id,
        serakki::uid::Uid target_uid,
        serakki::time::Milliseconds duration_ms
    );
    void advance_atmospheres(serakki::identity::Identity step_cutoff);

    /* Board occupancy and population indexes */
    [[nodiscard]] serakki::slot::Slot occupant_at(
        serakki::slot::Slot space_slot,
        serakki::location::Coordinate x,
        serakki::location::Coordinate y
    ) const noexcept;
    [[nodiscard]] bool cell_matches(
        serakki::slot::Slot space_slot,
        serakki::location::Coordinate x,
        serakki::location::Coordinate y,
        const neon::Selector &selector
    ) const noexcept;
    [[nodiscard]] index::PopulationCount count_population_in_space(
        serakki::slot::Slot space_slot,
        const neon::Selector &selector,
        neon::Reach reach,
        serakki::board::location::Location origin,
        index::PopulationCount stop_at = std::numeric_limits<index::PopulationCount>::max()
    ) const noexcept;
    [[nodiscard]] index::PopulationCount count_population(
        const neon::Selector &selector,
        neon::Reach reach,
        serakki::board::location::Location origin,
        index::PopulationCount stop_at = std::numeric_limits<index::PopulationCount>::max()
    ) const noexcept;

    /* Items */
    [[nodiscard]] LiveCount item_count() const noexcept;
    [[nodiscard]] serakki::slot::Slot first_item() const noexcept;
    [[nodiscard]] serakki::slot::Slot next_item(serakki::slot::Slot item_slot) const noexcept;
    [[nodiscard]] serakki::slot::Slot first_space_item(serakki::slot::Slot space_slot) const noexcept;
    [[nodiscard]] serakki::slot::Slot next_space_item(serakki::slot::Slot item_slot) const noexcept;

    [[nodiscard]] serakki::slot::Slot find_item(serakki::identity::Identity id) const noexcept;
    [[nodiscard]] bool live(serakki::item::handle::ItemHandle handle) const noexcept;
    [[nodiscard]] serakki::item::handle::ItemHandle handle_of(serakki::slot::Slot slot) const noexcept;
    [[nodiscard]] serakki::identity::Identity item_id(serakki::slot::Slot item_slot) const noexcept;
    [[nodiscard]] serakki::identity::Identity item_rev(serakki::slot::Slot item_slot) const noexcept;
    [[nodiscard]] neon::DefIdx item_def(serakki::slot::Slot item_slot) const noexcept;
    [[nodiscard]] serakki::uid::Uid item_uid(serakki::slot::Slot item_slot) const noexcept;
    [[nodiscard]] serakki::board::location::Location item_loc(serakki::slot::Slot item_slot) const noexcept;
    [[nodiscard]] serakki::slot::Slot item_space_slot(serakki::slot::Slot item_slot) const noexcept;
    [[nodiscard]] serakki::identity::Identity item_hold(serakki::slot::Slot item_slot) const noexcept;
    [[nodiscard]] serakki::slot::Slot item_job_slot(serakki::slot::Slot item_slot) const noexcept;
    [[nodiscard]] item::OrderKey item_order_key(serakki::slot::Slot item_slot) const noexcept;
    [[nodiscard]] serakki::item::runtime::CounterMask item_counter_mask(serakki::slot::Slot item_slot) const noexcept;
    [[nodiscard]] bool item_has_counters_field(serakki::slot::Slot item_slot) const noexcept;
    [[nodiscard]] std::span<const serakki::counter::runtime::CounterRuntime>
    item_counters(serakki::slot::Slot item_slot) const noexcept;
    [[nodiscard]] bool has_counter(serakki::slot::Slot item_slot, neon::DefIdx counter_idx) const noexcept;
    [[nodiscard]] std::optional<neon::CounterVal> counter_value(
        serakki::slot::Slot item_slot,
        neon::DefIdx counter_idx
    ) const noexcept;
    [[nodiscard]] std::optional<serakki::counter::state::CounterState>
    counter_state(serakki::slot::Slot item_slot, neon::DefIdx counter_idx) const noexcept;
    [[nodiscard]] bool item_has_schedule(serakki::slot::Slot item_slot) const noexcept;
    [[nodiscard]] serakki::time::Milliseconds item_timer_remaining(
        serakki::slot::Slot item_slot,
        interval::ReceiptIndex receipt_slot
    ) const noexcept;
    /*
     * Reads a live Item's values by slot. Include the hold when the caller
     * needs the current session's interaction state.
     */
    [[nodiscard]] serakki::item::state::ItemState read_item_state(
        serakki::slot::Slot item_slot, bool include_hold = true
    ) const;

    serakki::slot::Slot import_item(
        serakki::identity::Identity id,
        serakki::identity::Identity rev,
        serakki::identity::Identity hold,
        neon::DefIdx def_idx,
        serakki::board::location::Location loc,
        serakki::slot::Slot space_slot,
        bool has_counters,
        serakki::item::runtime::Counters counters,
        bool has_schedule,
        serakki::item::runtime::Deadlines timer_deadlines
    );
    serakki::slot::Slot spawn_item(
        neon::DefIdx def_idx,
        serakki::slot::Slot space_slot,
        serakki::location::Coordinate x,
        serakki::location::Coordinate y
    );
    retirement::Report retire_item_tree(serakki::slot::Slot item_slot, serakki::uid::Uid home_uid);
    void relocate_item(
        serakki::slot::Slot item_slot,
        serakki::slot::Slot new_space_slot,
        serakki::location::Coordinate x,
        serakki::location::Coordinate y,
        bool bump_revision
    );
    void swap_items(serakki::slot::Slot first_slot, serakki::slot::Slot second_slot);
    serakki::identity::Identity revise_item(serakki::slot::Slot item_slot);
    serakki::identity::Identity hold_item(serakki::slot::Slot item_slot);
    void release_hold(serakki::slot::Slot item_slot);
    std::optional<std::pair<serakki::counter::state::CounterState, serakki::counter::state::CounterState>>
    apply_counter_delta(serakki::slot::Slot item_slot, neon::DefIdx counter_idx, neon::CounterVal delta);
    void set_or_add_counter(
        serakki::slot::Slot item_slot,
        serakki::uid::Uid uid,
        neon::DefIdx counter_idx,
        serakki::counter::state::CounterState state
    );

    /* Jobs */
    [[nodiscard]] LiveCount job_count() const noexcept;
    [[nodiscard]] serakki::slot::Slot first_job() const noexcept;
    [[nodiscard]] serakki::slot::Slot next_job(serakki::slot::Slot job_slot) const noexcept;
    [[nodiscard]] serakki::slot::Slot first_cond_job() const noexcept;
    [[nodiscard]] serakki::slot::Slot next_cond_job(serakki::slot::Slot job_slot) const noexcept;
    [[nodiscard]] const serakki::job::runtime::JobRuntime &job(serakki::slot::Slot slot) const noexcept;
    [[nodiscard]] serakki::time::Milliseconds job_remaining_ms(serakki::slot::Slot job_slot) const noexcept;
    [[nodiscard]] serakki::slot::Slot find_job(serakki::identity::Identity id) const noexcept;

    serakki::slot::Slot import_job(
        serakki::identity::Identity id,
        serakki::slot::Slot owner_slot,
        neon::DefIdx recipe_idx,
        serakki::time::Milliseconds duration_ms,
        serakki::time::Milliseconds remaining_ms
    );
    serakki::slot::Slot create_job(serakki::slot::Slot owner_slot, neon::DefIdx recipe_idx);
    void erase_job(serakki::slot::Slot job_slot);
    /*
     * Reports readiness after one eligible step, including an already-ready Job retrying its Outcome.
     */
    [[nodiscard]] bool credit_conditional_job(serakki::slot::Slot job_slot);
    void collect_due_unconditional_jobs(
        serakki::identity::Identity cutoff,
        serakki::job::handle::JobHandleVector &ready_jobs
    );

    /* Intervals */
    void collect_due_timer_owners(serakki::identity::Identity cutoff,
                                 std::vector<serakki::item::handle::ItemHandle> &owners);
    void credit_timer_owner(serakki::slot::Slot item_slot, std::vector<neon::DefIdx> &due_definitions);

    /* Arm Item Intervals after all checkpoint rows have been imported. */
    void finalize_import();

    /* Slot ranges and counts for index inspection. */
    [[nodiscard]] const std::vector<serakki::space::runtime::SpaceRuntime> &space_slots() const noexcept;
    [[nodiscard]] serakki::slot::SlotCount item_slot_count() const noexcept;

  private:
    friend class undo::Savepoint;
    friend class undo::RewindGuard;

    undo::Marks begin_tx() noexcept;
    void commit_tx() noexcept;
    void rollback_tx(undo::Marks marks);
    void clear_journal() noexcept;
    [[nodiscard]] undo::Mark rewind_cursor() const noexcept;
    [[nodiscard]] undo::ReplayMarks snapshot_marks() const noexcept;
    void rewind_range(undo::Mark from, undo::Mark to);
    void replay_range(undo::Mark from, undo::Mark to, undo::ReplayMarks snap_marks);
    template <undo::Mode Mode>
    void toggle_entry(undo::Entry &entry, const undo::ReplayMarks *replay_marks = nullptr);
    void flush_deferred_wheels();
    void flush_deferred_frees() noexcept;

    void log_header();
    void log_entry(undo::Entry entry);

    /* Low-level index maintenance helpers (no logging). */
    void attach_item_to_space_lists(
        serakki::slot::Slot item_slot,
        serakki::slot::Slot space_slot,
        serakki::slot::Slot prev,
        serakki::slot::Slot next
    );
    void detach_item_from_space_lists(serakki::slot::Slot item_slot);
    void attach_item_to_world_list(serakki::slot::Slot item_slot, serakki::slot::Slot prev, serakki::slot::Slot next);
    void detach_item_from_world_list(serakki::slot::Slot item_slot);
    void place_item_in_grid(serakki::slot::Slot item_slot);
    void remove_item_from_grid(serakki::slot::Slot item_slot);
    void swap_item_cells(serakki::slot::Slot first, serakki::slot::Slot second);
    void inc_pop_counts(serakki::slot::Slot space_slot, neon::DefIdx def_idx) noexcept;
    void dec_pop_counts(serakki::slot::Slot space_slot, neon::DefIdx def_idx) noexcept;
    void rebuild_space_grid(serakki::slot::Slot space_slot);

    void link_space_list(serakki::slot::Slot space_slot, serakki::slot::Slot prev, serakki::slot::Slot next);
    void unlink_space_list(serakki::slot::Slot space_slot);
    void link_owner_space(serakki::slot::Slot space_slot, serakki::slot::Slot prev, serakki::slot::Slot next);
    void unlink_owner_space(serakki::slot::Slot space_slot);
    void link_atmosphere_order(serakki::slot::Slot space_slot);
    void unlink_atmosphere_order(serakki::slot::Slot space_slot);
    void link_transition_list(serakki::slot::Slot space_slot);
    void unlink_transition_list(serakki::slot::Slot space_slot);
    void clear_atmosphere(serakki::slot::Slot space_slot);

    void link_job_list(serakki::slot::Slot job_slot, serakki::slot::Slot prev, serakki::slot::Slot next);
    void unlink_job_list(serakki::slot::Slot job_slot);
    void link_cond_job_list(serakki::slot::Slot job_slot);
    void unlink_cond_job_list(serakki::slot::Slot job_slot);
    /*
     * Capture a live Job and its neighbors so undo can restore its place
     * in Runtime traversal order.
     */
    undo::JobSnapshot snapshot_job_for_undo(serakki::slot::Slot job_slot) const noexcept;
    /*
     * Remove a live Job from its indexes. The caller controls slot reuse.
     */
    void detach_job(serakki::slot::Slot job_slot);

    void activate_item_timers(serakki::slot::Slot item_slot);
    void deactivate_item_timers(serakki::slot::Slot item_slot);

    void destroy_space_into(serakki::slot::Slot space_slot, retirement::Report &report, serakki::uid::Uid home_uid);
    void retire_item_into(serakki::slot::Slot item_slot, retirement::Report &report, serakki::uid::Uid home_uid);
    void destroy_item_leaf(serakki::slot::Slot item_slot, bool defer_free = true);
    void restore_item_from_snap(const undo::ItemSnapshot &snap);
    undo::ItemSnapshot snapshot_item_for_undo(serakki::slot::Slot item_slot) const;
    void destroy_space_leaf(serakki::slot::Slot space_slot, bool defer_free = true);
    void restore_space_from_snap(const undo::SpaceSnapshot &snap);
    undo::SpaceSnapshot snapshot_space_for_undo(serakki::slot::Slot space_slot) const;

    const neon::Config &config_;
    Header header_{};
    serakki::identity::Identity identity_cursor_ = 0;
    item::OrderKey next_order_key_ = 1;
    bool dirty_ = false;

    space::Spaces spaces_;
    item::Items items_;
    index::Population population_;
    job::Jobs jobs_;
    interval::Schedule intervals_;
    serakki::slot::SlotVector scratch_wheel_;
    undo::Journal journal_;
};

}
