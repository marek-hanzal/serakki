// long-file: 534 lines; the canonical World declaration keeps the reads and writers next to the state and journal they share.
#pragma once

#include "board-location/schema/location.hpp"
#include "identity/schema/identity.hpp"
#include "atmosphere-state/schema/atmosphere_transition_state.hpp"
#include "config/config.hpp"
#include "counter-state/schema/counter_state.hpp"
#include "item-handle/schema/item_handle.hpp"
#include "item-state/schema/item_state.hpp"
#include "job-handle/schema/job_handle_vector.hpp"
#include "job-runtime/schema/job_runtime.hpp"
#include "kernel/clock.hpp"
#include "kernel/counter.hpp"
#include "kernel/flat_map.hpp"
#include "kernel/timing_wheel.hpp"
#include "kernel/types.hpp"
#include "world/undo_journal.hpp"
#include "world/world_types.hpp"
#include "config/config_types.hpp"
#include "kernel/small_vec.hpp"
#include "uid/schema/uid.hpp"
#include "slot/schema/slot.hpp"
#include "slot/schema/slot_vector.hpp"

#include <cstdint>
#include <limits>
#include <optional>
#include <span>
#include <vector>
#include <cstddef>
#include <utility>

namespace neon {
class ReceiptArena;

class World {
  public:
    explicit World(const Config &config);

    // Non-copyable canonical owner.
    World(const World &) = delete;
    World &operator=(const World &) = delete;

    // --- Transaction & Pinned Read Fence ---

    class Savepoint {
      public:
        explicit Savepoint(World &w) noexcept : w_(&w), marks_(w.begin_tx()), dirty_at_entry_(w.dirty_) {}
        ~Savepoint() {
            if (w_) {
                w_->rollback_tx(marks_);
                w_->dirty_ = dirty_at_entry_;
            }
        }
        Savepoint(const Savepoint &) = delete;
        Savepoint &operator=(const Savepoint &) = delete;

        void commit() noexcept {
            if (w_) {
                w_->commit_tx();
                w_ = nullptr;
            }
        }

      private:
        World *w_;
        UndoWatermarks marks_;
        bool dirty_at_entry_;
    };

    // Temporarily rewinds World back to `pin_mark` so reads observe the exact pinned snapshot,
    // then replays back to the draft on destruction. Zero overhead when `pin_mark == undo_mark()`.
    class RewindGuard {
      public:
        RewindGuard(World &w, std::size_t pin_mark)
            : w_(w), from_(w.rewind_cursor()), to_(pin_mark), snap_marks_(w.snapshot_marks()) {
            if (to_ < from_) w_.rewind_range(from_, to_);
        }
        ~RewindGuard() {
            if (to_ < from_) w_.replay_range(to_, from_, snap_marks_);
        }
        RewindGuard(const RewindGuard &) = delete;
        RewindGuard &operator=(const RewindGuard &) = delete;

      private:
        World &w_;
        std::size_t from_;
        std::size_t to_;
        RewindSnapMarks snap_marks_;
    };

    [[nodiscard]] std::size_t undo_mark() const noexcept { return undo_log_.size(); }
    [[nodiscard]] UndoWatermarks undo_watermarks() const noexcept {
        return {
            undo_log_.size(),
            undo_headers_.size(),
            undo_atmos_.size(),
            undo_item_snaps_.size(),
            undo_space_snaps_.size(),
            undo_job_snaps_.size(),
            undo_move_snaps_.size(),
            undo_counter_adds_.size(),
        };
    }
    [[nodiscard]] std::size_t deferred_free_total() const noexcept {
        return deferred_free_items_.size() + deferred_free_spaces_.size() + deferred_free_jobs_.size();
    }
    [[nodiscard]] bool in_tx() const noexcept { return tx_depth_ > 0; }
    [[nodiscard]] bool dirty() const noexcept { return dirty_; }
    void clear_dirty() noexcept { dirty_ = false; }

    // --- Identity Cursor (outside rollback, monotonically increasing) ---

    [[nodiscard]] serakki::identity::Identity identity_cursor() const noexcept { return id_cursor_; }
    void set_identity_cursor(serakki::identity::Identity c) noexcept { id_cursor_ = c; }
    [[nodiscard]] serakki::identity::Identity next_identity();

    // --- Config & Header Reads ---

    [[nodiscard]] const Config &config() const noexcept { return cfg_; }
    [[nodiscard]] const WorldHeader &header() const noexcept { return hdr_; }
    [[nodiscard]] Clock time() const noexcept { return hdr_.time; }
    [[nodiscard]] bool entry_seen() const noexcept { return hdr_.entry_seen; }
    [[nodiscard]] bool cheats_ever_enabled() const noexcept { return hdr_.cheats_ever_enabled; }
    [[nodiscard]] bool speed_up() const noexcept { return hdr_.speed_up; }
    [[nodiscard]] serakki::identity::Identity current_space() const noexcept { return hdr_.current_space; }
    [[nodiscard]] serakki::identity::Identity previous_space() const noexcept { return hdr_.previous_space; }
    [[nodiscard]] serakki::uid::Uid playlist_uid() const noexcept { return hdr_.playlist_uid; }
    [[nodiscard]] bool has_atmosphere_map() const noexcept { return hdr_.has_atmosphere_map; }

    // --- Header & Step-Phase Writers ---

    void set_time(Clock t);
    void set_entry_seen(bool v);
    void set_cheats(bool ever_enabled, bool speed_up);
    void set_current_space(serakki::identity::Identity space);
    void set_previous_space(serakki::identity::Identity space);
    void set_playlist(serakki::uid::Uid uid);
    void set_has_atmosphere_map(bool v);

    serakki::identity::Identity begin_step();
    void advance_job_timeline();
    void begin_intervals();
    void begin_atmospheres();
    void finish_step();

    // --- Space Reads ---

    [[nodiscard]] std::uint32_t space_count() const noexcept { return space_count_; }
    [[nodiscard]] serakki::slot::Slot first_space() const noexcept { return space_head_; }
    [[nodiscard]] serakki::slot::Slot next_space(serakki::slot::Slot s) const noexcept { return spaces_[s].next_space; }
    [[nodiscard]] const SpaceRow &space(serakki::slot::Slot s) const noexcept { return spaces_[s]; }
    [[nodiscard]] serakki::slot::Slot find_space(serakki::identity::Identity id) const noexcept {
        const auto *p = space_by_id_.find(id);
        return p ? *p : kNoSlot;
    }
    [[nodiscard]] serakki::slot::Slot find_space_addr(
        serakki::identity::Identity owner_id, serakki::uid::Uid creating_def
    ) const noexcept {
        const auto *p = space_by_addr_.find({owner_id, creating_def});
        return p ? *p : kNoSlot;
    }
    [[nodiscard]] serakki::slot::Slot first_owned_space(serakki::identity::Identity owner_id) const noexcept {
        if (owned_spaces_by_owner_.empty()) return kNoSlot;
        const auto *list = owned_spaces_by_owner_.find(owner_id);
        return list ? list->head : kNoSlot;
    }
    [[nodiscard]] serakki::slot::Slot next_owned_space(serakki::slot::Slot s) const noexcept {
        return spaces_[s].owner_next;
    }
    [[nodiscard]] std::size_t owned_space_owner_count() const noexcept { return owned_spaces_by_owner_.size(); }
    [[nodiscard]] DefRef effective_atmosphere(serakki::slot::Slot space_slot) const noexcept;
    [[nodiscard]] serakki::slot::Slot first_atmo_space() const noexcept { return atmo_head_; }
    [[nodiscard]] serakki::slot::Slot next_atmo_space(serakki::slot::Slot s) const noexcept {
        return spaces_[s].atmo_next;
    }
    [[nodiscard]] serakki::slot::Slot occupant_at(
        serakki::slot::Slot space_slot, std::uint64_t x, std::uint64_t y
    ) const noexcept;
    [[nodiscard]] bool cell_matches(
        serakki::slot::Slot space_slot, std::uint64_t x, std::uint64_t y, const Selector &sel
    ) const noexcept;
    [[nodiscard]] std::uint64_t count_population_in_space(
        serakki::slot::Slot sp_slot,
        const Selector &sel,
        Reach reach,
        serakki::board::location::Location origin,
        std::uint64_t stop_at = std::numeric_limits<std::uint64_t>::max()
    ) const noexcept;
    [[nodiscard]] std::uint64_t count_population(
        const Selector &sel,
        Reach reach,
        serakki::board::location::Location origin,
        std::uint64_t stop_at = std::numeric_limits<std::uint64_t>::max()
    ) const noexcept;

    // --- Space Writers ---

    serakki::slot::Slot import_space(
        serakki::identity::Identity id, serakki::identity::Identity owner_id, serakki::uid::Uid creating_def,
        DefIdx active_def
    );
    serakki::slot::Slot create_space(
        serakki::identity::Identity owner_id, serakki::uid::Uid creating_def, DefIdx active_def
    );
    serakki::slot::Slot ensure_global_space(DefIdx def_idx, ReceiptArena *receipts);
    serakki::slot::Slot ensure_inventory_space(
        serakki::identity::Identity owner_id, DefIdx def_idx, ReceiptArena *receipts
    );
    void populate_space_initial(serakki::slot::Slot space_slot);
    void reset_space(
        serakki::slot::Slot space_slot, DefIdx new_def_idx, ReceiptArena &receipts, serakki::uid::Uid home_uid
    );
    void destroy_space_into(serakki::slot::Slot space_slot, RetireReport &report, serakki::uid::Uid home_uid);
    void install_atmosphere(
        serakki::slot::Slot space_slot,
        DefIdx target_idx,
        std::optional<serakki::atmosphere::state::AtmosphereTransitionState> transition
    );
    void select_atmosphere(serakki::identity::Identity space_id, serakki::uid::Uid target_uid, std::uint64_t duration_ms);
    void clear_atmosphere(serakki::slot::Slot space_slot);
    void advance_atmospheres(serakki::identity::Identity step_cutoff);
    void settle_history(serakki::identity::Identity original_current);

    // --- Item Reads ---

    [[nodiscard]] std::uint32_t item_count() const noexcept { return live_item_count_; }
    [[nodiscard]] serakki::slot::Slot first_item() const noexcept { return item_world_head_; }
    [[nodiscard]] serakki::slot::Slot next_item(serakki::slot::Slot s) const noexcept { return item_world_next_[s]; }
    [[nodiscard]] serakki::slot::Slot first_space_item(serakki::slot::Slot sp) const noexcept {
        return spaces_[sp].item_head;
    }
    [[nodiscard]] serakki::slot::Slot next_space_item(serakki::slot::Slot s) const noexcept {
        return item_space_next_[s];
    }

    [[nodiscard]] serakki::slot::Slot find_item(serakki::identity::Identity id) const noexcept {
        const auto *p = item_by_id_.find(id);
        return p ? *p : kNoSlot;
    }
    [[nodiscard]] bool live(serakki::item::handle::ItemHandle handle) const noexcept {
        return handle.slot < item_id_.size() &&
               item_id_[handle.slot] != 0 &&
               item_gen_[handle.slot] == handle.generation;
    }
    [[nodiscard]] serakki::item::handle::ItemHandle handle_of(serakki::slot::Slot slot) const noexcept {
        return {slot, item_gen_[slot]};
    }
    [[nodiscard]] serakki::identity::Identity item_id(serakki::slot::Slot s) const noexcept { return item_id_[s]; }
    [[nodiscard]] serakki::identity::Identity item_rev(serakki::slot::Slot s) const noexcept { return item_rev_[s]; }
    [[nodiscard]] DefIdx item_def(serakki::slot::Slot s) const noexcept { return item_def_[s]; }
    [[nodiscard]] serakki::uid::Uid item_uid(serakki::slot::Slot s) const noexcept {
        return cfg_.item(item_def_[s]).uid;
    }
    [[nodiscard]] serakki::board::location::Location item_loc(serakki::slot::Slot s) const noexcept {
        return item_loc_[s];
    }
    [[nodiscard]] serakki::slot::Slot item_space_slot(serakki::slot::Slot s) const noexcept {
        return item_space_slot_[s];
    }
    [[nodiscard]] serakki::identity::Identity item_hold(serakki::slot::Slot s) const noexcept { return item_hold_[s]; }
    [[nodiscard]] serakki::slot::Slot item_job_slot(serakki::slot::Slot s) const noexcept { return item_job_slot_[s]; }
    [[nodiscard]] std::uint64_t item_order_key(serakki::slot::Slot s) const noexcept { return item_order_key_[s]; }
    [[nodiscard]] std::uint64_t item_counter_mask64(serakki::slot::Slot s) const noexcept {
        return item_counter_mask64_[s];
    }
    [[nodiscard]] bool item_has_counters_field(serakki::slot::Slot s) const noexcept { return item_has_counters_[s]; }
    [[nodiscard]] std::span<const ItemCounterEntry> item_counters(serakki::slot::Slot s) const noexcept {
        return item_counters_[s];
    }
    [[nodiscard]] bool has_counter(serakki::slot::Slot s, DefIdx counter_idx) const noexcept;
    [[nodiscard]] std::optional<CounterVal> counter_value(serakki::slot::Slot s, DefIdx counter_idx) const noexcept;
    [[nodiscard]] std::optional<serakki::counter::state::CounterState>
    counter_state(serakki::slot::Slot s, DefIdx counter_idx) const noexcept;
    [[nodiscard]] bool item_has_schedule(serakki::slot::Slot s) const noexcept { return item_has_schedule_[s]; }
    [[nodiscard]] std::uint64_t item_timer_remaining(serakki::slot::Slot s, std::uint32_t receipt_slot) const noexcept;
    /**
     * Reads a live Item's values by slot. Include the hold when the caller
     * needs the current session's interaction state.
     */
    [[nodiscard]] serakki::item::state::ItemState read_item_state(
        serakki::slot::Slot item_slot, bool include_hold = true
    ) const;

    // --- Item Writers ---

    serakki::slot::Slot import_item(
        serakki::identity::Identity id,
        serakki::identity::Identity rev,
        serakki::identity::Identity hold,
        DefIdx def_idx,
        serakki::board::location::Location loc,
        serakki::slot::Slot space_slot,
        bool has_counters,
        ItemCounters counters,
        bool has_schedule,
        ItemDeadlines timer_deadlines
    );
    serakki::slot::Slot spawn_item(DefIdx def_idx, serakki::slot::Slot space_slot, std::uint64_t x, std::uint64_t y);
    RetireReport retire_item_tree(serakki::slot::Slot item_slot, serakki::uid::Uid home_uid);
    void relocate_item(
        serakki::slot::Slot item_slot, serakki::slot::Slot new_space_slot, std::uint64_t nx, std::uint64_t ny, bool bump_rev
    );
    void swap_items(serakki::slot::Slot a, serakki::slot::Slot b);
    serakki::identity::Identity revise_item(serakki::slot::Slot item_slot);
    serakki::identity::Identity hold_item(serakki::slot::Slot item_slot);
    void release_hold(serakki::slot::Slot item_slot);
    std::optional<std::pair<serakki::counter::state::CounterState, serakki::counter::state::CounterState>>
    apply_counter_delta(serakki::slot::Slot item_slot, DefIdx counter_idx, CounterVal delta);
    void set_or_add_counter(
        serakki::slot::Slot item_slot,
        serakki::uid::Uid uid,
        DefIdx counter_idx,
        serakki::counter::state::CounterState st
    );

    // --- Job Reads & Writers ---

    [[nodiscard]] std::uint32_t job_count() const noexcept { return job_count_; }
    [[nodiscard]] serakki::slot::Slot first_job() const noexcept { return job_head_; }
    [[nodiscard]] serakki::slot::Slot next_job(serakki::slot::Slot s) const noexcept { return jobs_[s].next; }
    [[nodiscard]] serakki::slot::Slot first_cond_job() const noexcept { return cond_job_head_; }
    [[nodiscard]] serakki::slot::Slot next_cond_job(serakki::slot::Slot s) const noexcept { return jobs_[s].cond_next; }
    [[nodiscard]] const serakki::job::runtime::JobRuntime &job(serakki::slot::Slot slot) const noexcept {
        return jobs_[slot];
    }
    [[nodiscard]] std::uint64_t job_remaining_ms(serakki::slot::Slot s) const noexcept;
    [[nodiscard]] serakki::slot::Slot find_job(serakki::identity::Identity id) const noexcept {
        const auto *p = job_by_id_.find(id);
        return p ? *p : kNoSlot;
    }

    serakki::slot::Slot import_job(
        serakki::identity::Identity id,
        serakki::slot::Slot owner_slot,
        DefIdx recipe_idx,
        std::uint64_t duration_ms,
        std::uint64_t remaining_ms
    );
    serakki::slot::Slot create_job(serakki::slot::Slot owner_slot, DefIdx recipe_idx);
    void erase_job(serakki::slot::Slot job_slot);
    /*
     * Reports readiness after one eligible step, including an already-ready Job retrying its Outcome.
     */
    [[nodiscard]] bool credit_conditional_job(serakki::slot::Slot job_slot);
    void collect_due_unconditional_jobs(
        serakki::identity::Identity cutoff,
        serakki::job::handle::JobHandleVector &ready_jobs
    );

    // --- Schedule (Interval) Operations ---

    void collect_due_timer_owners(serakki::identity::Identity cutoff,
                                  std::vector<serakki::item::handle::ItemHandle> &owners);
    void credit_timer_owner(serakki::slot::Slot item_slot, std::vector<std::uint32_t> &due_indices);

    // --- Finalization on Import ---
    void finalize_import();

    // --- Internal Access for Inspector ---
    [[nodiscard]] const std::vector<SpaceRow> &raw_spaces() const noexcept { return spaces_; }
    [[nodiscard]] std::size_t raw_item_slots() const noexcept { return item_id_.size(); }
    [[nodiscard]] const std::vector<serakki::job::runtime::JobRuntime> &raw_jobs() const noexcept {
        return jobs_;
    }

  private:
    enum class ToggleMode : std::uint8_t { rewind, replay, rollback };

    struct OwnedSpaceList {
        serakki::slot::Slot head = kNoSlot;
        serakki::slot::Slot tail = kNoSlot;
    };

    UndoWatermarks begin_tx() noexcept;
    void commit_tx() noexcept;
    void rollback_tx(UndoWatermarks marks);
    [[nodiscard]] std::size_t rewind_cursor() const noexcept {
        return rewind_depth_ == 0 ? undo_log_.size() : rewind_pos_;
    }
    [[nodiscard]] RewindSnapMarks snapshot_marks() const noexcept {
        return {undo_item_snaps_.size(), undo_space_snaps_.size(), undo_job_snaps_.size()};
    }
    void rewind_range(std::size_t from, std::size_t to);
    void replay_range(std::size_t from, std::size_t to, RewindSnapMarks snap_marks);
    template <ToggleMode Mode>
    void toggle_entry(UndoEntry &e, const RewindSnapMarks *replay_marks = nullptr);
    void flush_deferred_wheels();
    void flush_deferred_frees() noexcept;

    void log_header();
    void log_entry(UndoEntry e);

    // Low-level index maintenance helpers (no logging).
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
    void inc_pop_counts(serakki::slot::Slot space_slot, DefIdx def_idx) noexcept;
    void dec_pop_counts(serakki::slot::Slot space_slot, DefIdx def_idx) noexcept;
    void rebuild_space_grid(serakki::slot::Slot space_slot);

    void link_space_list(serakki::slot::Slot s, serakki::slot::Slot prev, serakki::slot::Slot next);
    void unlink_space_list(serakki::slot::Slot s);
    void link_owner_space(serakki::slot::Slot s, serakki::slot::Slot prev, serakki::slot::Slot next);
    void unlink_owner_space(serakki::slot::Slot s);
    void link_atmo_order(serakki::slot::Slot s);
    void unlink_atmo_order(serakki::slot::Slot s);
    void link_trans_list(serakki::slot::Slot s);
    void unlink_trans_list(serakki::slot::Slot s);

    void link_job_list(serakki::slot::Slot j, serakki::slot::Slot prev, serakki::slot::Slot next);
    void unlink_job_list(serakki::slot::Slot j);
    void link_cond_job_list(serakki::slot::Slot j);
    void unlink_cond_job_list(serakki::slot::Slot j);
    /*
     * Capture a live Job and its neighbors so undo can restore its place
     * in World traversal order.
     */
    DestroyedJobSnap snapshot_job_for_undo(serakki::slot::Slot job_slot) const noexcept;
    /*
     * Remove a live Job from its indexes. The caller controls slot reuse.
     */
    void detach_job(serakki::slot::Slot job_slot);

    void activate_item_timers(serakki::slot::Slot item_slot);
    void deactivate_item_timers(serakki::slot::Slot item_slot);

    void retire_item_into(serakki::slot::Slot item_slot, RetireReport &report, serakki::uid::Uid home_uid);
    void destroy_item_leaf(serakki::slot::Slot item_slot, bool defer_free = true);
    void restore_item_from_snap(const DestroyedItemSnap &snap);
    DestroyedItemSnap snapshot_item_for_undo(serakki::slot::Slot item_slot) const;
    void destroy_space_leaf(serakki::slot::Slot space_slot, bool defer_free = true);
    void restore_space_from_snap(const DestroyedSpaceSnap &snap);
    DestroyedSpaceSnap snapshot_space_for_undo(serakki::slot::Slot space_slot) const;

    const Config &cfg_;
    WorldHeader hdr_{};
    serakki::identity::Identity id_cursor_ = 0;
    std::uint64_t next_order_key_ = 1;
    bool dirty_ = false;

    // Spaces
    std::vector<SpaceRow> spaces_;
    serakki::slot::SlotVector free_space_slots_;
    serakki::slot::SlotVector deferred_free_spaces_;
    serakki::slot::Slot space_head_ = kNoSlot;
    serakki::slot::Slot space_tail_ = kNoSlot;
    std::uint32_t space_count_ = 0;
    serakki::slot::Slot atmo_head_ = kNoSlot;
    serakki::slot::Slot atmo_tail_ = kNoSlot;
    serakki::slot::Slot atmo_num_tail_ = kNoSlot;
    serakki::slot::Slot trans_head_ = kNoSlot;
    serakki::slot::Slot trans_tail_ = kNoSlot;
    FlatMap<serakki::identity::Identity, serakki::slot::Slot> space_by_id_;
    SpaceAddrMap space_by_addr_;
    FlatMap<serakki::identity::Identity, OwnedSpaceList> owned_spaces_by_owner_;

    // Items (SoA)
    std::vector<serakki::identity::Identity> item_id_;
    std::vector<std::uint32_t> item_gen_;
    std::vector<serakki::identity::Identity> item_rev_;
    std::vector<DefIdx> item_def_;
    std::vector<serakki::board::location::Location> item_loc_;
    serakki::slot::SlotVector item_space_slot_;
    std::vector<serakki::identity::Identity> item_hold_;
    serakki::slot::SlotVector item_job_slot_;
    std::vector<std::uint64_t> item_order_key_;
    serakki::slot::SlotVector item_world_prev_;
    serakki::slot::SlotVector item_world_next_;
    serakki::slot::SlotVector item_space_prev_;
    serakki::slot::SlotVector item_space_next_;
    std::vector<std::uint64_t> item_counter_mask64_;
    std::vector<std::uint8_t> item_has_counters_;
    std::vector<ItemCounters> item_counters_;
    std::vector<std::uint8_t> item_has_schedule_;
    std::vector<std::uint8_t> item_timer_dirty_;
    std::vector<ItemDeadlines> item_timer_deadlines_;
    serakki::slot::SlotVector free_item_slots_;
    serakki::slot::SlotVector deferred_free_items_;
    serakki::slot::Slot item_world_head_ = kNoSlot;
    serakki::slot::Slot item_world_tail_ = kNoSlot;
    std::uint32_t live_item_count_ = 0;
    FlatMap<serakki::identity::Identity, serakki::slot::Slot> item_by_id_;

    // Global population counts (O(1) `spaces` queries)
    std::vector<std::uint32_t> global_count_by_item_;
    std::vector<std::uint32_t> global_count_by_group_;

    // Jobs
    std::vector<serakki::job::runtime::JobRuntime> jobs_;
    serakki::slot::SlotVector free_job_slots_;
    serakki::slot::SlotVector deferred_free_jobs_;
    serakki::slot::Slot job_head_ = kNoSlot;
    serakki::slot::Slot job_tail_ = kNoSlot;
    serakki::slot::Slot cond_job_head_ = kNoSlot;
    serakki::slot::Slot cond_job_tail_ = kNoSlot;
    std::uint32_t job_count_ = 0;
    FlatMap<serakki::identity::Identity, serakki::slot::Slot> job_by_id_;
    TimingWheel job_wheel_;

    // Timers
    TimingWheel timer_wheel_;

    // Scratch buffers
    serakki::slot::SlotVector scratch_wheel_;
    serakki::slot::SlotVector dirty_timer_slots_;
    serakki::slot::SlotVector dirty_job_slots_;

    // Transactional undo journal
    std::uint32_t tx_depth_ = 0;
    std::uint32_t rewind_depth_ = 0;
    std::size_t rewind_pos_ = 0;
    bool rewinding_ = false;
    std::vector<UndoEntry> undo_log_;
    std::vector<WorldHeader> undo_headers_;
    std::vector<SpaceAtmoState> undo_atmos_;
    std::vector<DestroyedItemSnap> undo_item_snaps_;
    std::vector<DestroyedSpaceSnap> undo_space_snaps_;
    std::vector<DestroyedJobSnap> undo_job_snaps_;
    std::vector<MoveCrossSnap> undo_move_snaps_;
    std::vector<CounterAddSnap> undo_counter_adds_;
};

} // namespace neon
