// long-file: 461 lines; Session lifecycle, command transaction envelope, record projection, and SKB3 command-reply serialization.
#include "session/session.hpp"

#include "space-runtime/schema/space_runtime.hpp"
#include "runtime-undo/service/savepoint.hpp"
#include "checkpoint/fn/read_checkpoint.hpp"
#include "checkpoint/schema/checkpoint.hpp"
#include "config/config_types.hpp"
#include "error/failure.hpp"
#include "kernel/clock.hpp"
#include "protocol/skb3_reader.hpp"
#include "protocol/skb3_writer.hpp"
#include "protocol/world_writer.hpp"
#include "runtime/fn/restore.hpp"
#include "skb3-event/fn/write.hpp"
#include "skb3-failure/fn/write.hpp"
#include "skb3-item-state/fn/write.hpp"
#include "skb3-job-state/fn/write.hpp"
#include "identity/schema/identity.hpp"
#include "uid/schema/uid.hpp"
#include "slot/schema/slot.hpp"
#include "runtime-space/schema/spaces.hpp"
#include "runtime-job/schema/jobs.hpp"
#include "runtime-item/schema/items.hpp"

#include <array>
#include <limits>
#include <span>
#include <stdexcept>
#include <string>
#include <string_view>
#include <type_traits>
#include <utility>
#include <vector>

namespace neon {

using serakki::runtime::undo::Savepoint;

using serakki::counter::record::CounterChangeRecord;
using serakki::item::record::DisappearRecord;
using serakki::item::record::InteractionRecord;
using serakki::item::record::PlaceRecord;
using serakki::item::record::RemoveRecord;
using serakki::item::record::SpawnRecord;
using serakki::job::record::JobRecord;
using serakki::space::record::NavigationRecord;

using serakki::identity::Identity;
using serakki::uid::Uid;
using serakki::slot::Slot;
using serakki::random::RandomService;

namespace {

[[noreturn]] void bad_msg(const char *msg) {
    throw Failure(WireErrorCode::invalid_message, msg);
}

void write_moved(Skb3Writer &w, const MovedActor &m) {
    w.varint(m.id);
    w.varint(m.rev);
    w.write_loc(m.previous);
    w.write_loc(m.location);
}

void write_interacted_actor(Skb3Writer &w, const InteractedActor &a) {
    w.varint(a.id);
    w.varint(a.prev_rev);
    w.write_loc(a.previous);
    w.bool_val(a.current.has_value());
    if (a.current) {
        w.varint(a.current->id);
        w.varint(a.current->def_uid);
        w.varint(a.current->rev);
        w.write_loc(a.current->location);
    }
}

void write_interaction_body(Skb3Writer &w, const InteractionRecord &e) {
    w.varint(e.space);
    w.varint(e.source);
    w.varint(e.source_uid);
    w.varint(e.target);
    w.varint(e.target_uid);
    w.varint(e.rule_uid);
    const std::uint8_t flags = (e.receive ? 1U : 0U) | (e.via_move ? 2U : 0U) |
                               (e.target_loc.space ? 4U : 0U);
    w.u8(flags);
    if (e.target_loc.space) w.write_loc(e.target_loc);
}

void write_drop_result(Skb3Writer &w, const DropResult &drop) {
    std::visit(
        [&](const auto &e) {
            using T = std::decay_t<decltype(e)>;
            if constexpr (std::is_same_v<T, DropMoved>) {
                w.u8(static_cast<std::uint8_t>(skb3::DropKind::move));
                write_moved(w, e.actor);
            } else if constexpr (std::is_same_v<T, DropSwapped>) {
                w.u8(static_cast<std::uint8_t>(skb3::DropKind::swap));
                write_moved(w, e.source);
                write_moved(w, e.target);
            } else if constexpr (std::is_same_v<T, DropInteracted>) {
                w.u8(static_cast<std::uint8_t>(skb3::DropKind::interaction));
                w.varint(e.rule_uid);
                w.u8(e.on == ContactOn::apply ? 0U : 1U);
                write_interacted_actor(w, e.source);
                write_interacted_actor(w, e.target.actor);
                w.varint(e.target.def_uid);
            } else if constexpr (std::is_same_v<T, DropIgnored>) {
                w.u8(static_cast<std::uint8_t>(skb3::DropKind::ignored));
                w.varint(e.id);
                w.write_loc(e.location);
            } else if constexpr (std::is_same_v<T, DropRejected>) {
                w.u8(static_cast<std::uint8_t>(skb3::DropKind::reject));
                w.u8(static_cast<std::uint8_t>(e.reason));
                w.varint(e.id);
                w.bool_val(e.target != 0);
                if (e.target) w.varint(e.target);
            }
        },
        drop
    );
}

} // namespace

Session::Session(
    std::unique_ptr<Config> cfg,
    RandomService::Words rnd,
    Identity cursor,
    std::uint64_t seq,
    bool simple_mode
)
    : cfg_(std::move(cfg)),
      runtime_(*cfg_),
      cond_(*cfg_),
      alloc_(*cfg_),
      planner_(*cfg_, cond_),
      prod_(*cfg_, cond_, alloc_),
      place_(*cfg_),
      move_(*cfg_, cond_, planner_),
      exec_(*cfg_, planner_, prod_, move_, place_),
      sim_(*cfg_, cond_, planner_, exec_),
      proj_(*cfg_, cond_, alloc_, move_),
      rng_(rnd),
      seq_(seq),
      simple_mode_(simple_mode),
      cand_simple_mode_(simple_mode) {
    runtime_.set_identity_cursor(cursor);
    runtime_.set_time(cfg_->start().time);
    runtime_.set_playlist(cfg_->default_playlist_uid());
    runtime_.clear_dirty();
}

Session::Session(
    std::unique_ptr<Config> cfg,
    const serakki::checkpoint::Checkpoint &checkpoint,
    bool simple_mode
)
    : Session(std::move(cfg), checkpoint.random_words, checkpoint.identity_cursor, checkpoint.sequence, simple_mode) {
    serakki::runtime::restore(runtime_, checkpoint.state);
}

void Session::require_wire_complete(const Skb3Reader &r) {
    if (!r.complete()) throw WireInvalidMessage{};
}

std::unique_ptr<Session> Session::create(std::string_view bytes) try {
    Skb3Reader r(bytes);
    r.read_header(skb3::MessageKind::construct);
    Skb3Doc cfg_doc;
    cfg_doc.parse_value(r);
    const bool simple = r.read_bool();
    const std::uint8_t init_kind = r.u8();
    if (r.failed()) r.require_complete();

    if (init_kind == 0U) {
        RandomService::Words words{};
        for (std::uint32_t i = 0; i < 4; ++i) {
            const auto encoded_word = r.safe_int(false);
            if (encoded_word > std::numeric_limits<RandomService::Word>::max())
                bad_msg("Random word out of u32 range.");
            words[i] = static_cast<RandomService::Word>(encoded_word);
        }
        r.require_complete();
        auto cfg = std::make_unique<Config>(Config::compile(cfg_doc.root()));
        (void)RandomService(words);
        return std::unique_ptr<Session>(new Session(std::move(cfg), words, 0, 0, simple));
    }
    if (init_kind == 1U) {
        auto cfg = std::make_unique<Config>(Config::compile(cfg_doc.root()));
        const auto checkpoint = serakki::checkpoint::read_checkpoint(r, *cfg);
        return std::unique_ptr<Session>(new Session(std::move(cfg), checkpoint, simple));
    }
    bad_msg("Unknown initial world kind.");
} catch (const Failure &) {
    throw;
} catch (const std::invalid_argument &) {
    bad_msg("Invalid Engine input.");
}

void Session::project_records(Identity original_current) {
    const auto &items = runtime_.items();
    published_.clear();
    const std::size_t count = records_.size();

    if (records_.has_job_starts()) {
        for (std::size_t w : settled_jobs_dirty_) settled_jobs_bits_[w] = 0;
        settled_jobs_dirty_.clear();
        for (std::size_t i = 0; i < count; ++i) {
            const auto *wrk = std::get_if<JobRecord>(&records_.at(i));
            if (!wrk || wrk->kind == JobRecord::Kind::started || wrk->job <= cmd_base_cursor_) continue;
            const std::uint64_t off = wrk->job - cmd_base_cursor_ - 1;
            const auto word = static_cast<std::size_t>(off / 64);
            if (word >= settled_jobs_bits_.size()) settled_jobs_bits_.resize(word + 1, 0);
            if (settled_jobs_bits_[word] == 0) settled_jobs_dirty_.push_back(word);
            settled_jobs_bits_[word] |= (std::uint64_t{1} << (off % 64));
        }
    }

    auto before_member = [&](Identity id) noexcept { return id != 0 && id <= cmd_base_cursor_; };
    auto final_member = [&](Identity id) noexcept { return items.find(id) != kNoSlot; };
    auto retained_start = [&](Identity id) noexcept {
        if (runtime_.jobs().find(id) != kNoSlot) return true;
        if (id <= cmd_base_cursor_) return false;
        const std::uint64_t off = id - cmd_base_cursor_ - 1;
        const auto word = static_cast<std::size_t>(off / 64);
        return word < settled_jobs_bits_.size() &&
               (settled_jobs_bits_[word] & (std::uint64_t{1} << (off % 64))) != 0;
    };

    Uid destroyed_def = 0;
    for (std::size_t i = 0; i < count; ++i) {
        const bool keep = std::visit(
            [&](const auto &v) -> bool {
                using T = std::decay_t<decltype(v)>;
                if constexpr (std::is_same_v<T, std::monostate>) {
                    throw std::logic_error("Unfilled record on commit.");
                } else if constexpr (std::is_same_v<T, CounterChangeRecord>) {
                    return before_member(v.item) || final_member(v.item);
                } else if constexpr (std::is_same_v<T, RemoveRecord>) {
                    return before_member(records_.capture(v.capture).id);
                } else if constexpr (std::is_same_v<T, DisappearRecord>) {
                    return before_member(v.item) && v.visible && !final_member(v.item) &&
                           (!v.successor || !final_member(v.successor));
                } else if constexpr (std::is_same_v<T, PlaceRecord> || std::is_same_v<T, SpawnRecord>) {
                    const Slot s = items.find(v.item);
                    return s != kNoSlot && runtime_.item_uid(s) == v.item_uid && items.location(s) == v.location;
                } else if constexpr (std::is_same_v<T, JobRecord>) {
                    return v.kind != JobRecord::Kind::started || retained_start(v.job);
                } else if constexpr (std::is_same_v<T, NavigationRecord>) {
                    if (destroyed_def == 0 && v.previous == original_current)
                        destroyed_def = v.destroyed_def;
                    return false;
                } else {
                    return true;
                }
            },
            records_.at(i)
        );
        if (keep) published_.push_back(static_cast<std::uint32_t>(i));
    }

    if (original_current != runtime_.current_space()) {
        if (runtime_.spaces().find(original_current) != kNoSlot) destroyed_def = 0;
        published_.push_back(
            records_.append(NavigationRecord{original_current, runtime_.current_space(), destroyed_def})
        );
    }
}

void Session::execute_command(std::string_view bytes) {
    records_.clear();
    published_.clear();
    failure_.reset();
    result_ = std::monostate{};
    last_op_ = 0;
    cmd_base_cursor_ = runtime_.identity_cursor();
    cand_simple_mode_ = simple_mode_;
    retire_ui_.reset();
    start_ui_.reset();

    Skb3Reader r(bytes);
    r.read_header(skb3::MessageKind::command);
    const std::uint64_t raw_op = r.varint();
    if (r.failed()) r.require_complete();
    last_op_ = raw_op;

    try {
        if (raw_op == 0 || raw_op > static_cast<std::uint64_t>(skb3::CommandOp::ui_interaction_execute)) {
            require_wire_complete(r);
            if (raw_op > 255) bad_msg("Operation code must be an unsigned byte.");
            throw Failure(WireErrorCode::unsupported_operation, "Unknown command operation.");
        }
        const auto op = static_cast<skb3::CommandOp>(raw_op);

        RandomService candidate_rng = rng_;
        const Identity orig_current = runtime_.current_space();
        const Uid orig_def = [&]() -> Uid {
            const Slot s = runtime_.spaces().find(orig_current);
            return s != kNoSlot ? cfg_->space(runtime_.spaces()[s].active_def).uid : 0;
        }();
        runtime_.clear_dirty();
        Savepoint sp(runtime_);

        result_ = dispatch_command(op, r, candidate_rng);
        const auto *adv = std::get_if<AdvanceResult>(&result_);

        if (pres_.check_invalidation(runtime_) != InteractionInvalidation::none) {
            if (const auto &lease = pres_.interaction(); lease && lease->hold) {
                if (const Slot s = runtime_.items().find(lease->source.id);
                    s != kNoSlot && runtime_.items().hold(s) == lease->hold) {
                    runtime_.release_hold(s);
                }
            }
        }

        const auto *act = std::get_if<skb3::ActivationResult>(&result_);
        const auto *acc = std::get_if<bool>(&result_);
        const bool ui_read_only =
            (op == skb3::CommandOp::ui_item_activate && act && *act != skb3::ActivationResult::accepted) ||
            (op == skb3::CommandOp::ui_interaction_start && acc && !*acc);

        if (!ui_read_only) {
            if (!adv) runtime_.settle_history(orig_current);
            project_records(orig_current);
        }

        const bool changed =
            runtime_.dirty() || !published_.empty() || candidate_rng.words() != rng_.words();
        if (changed && seq_ == kMaxSafeInt)
            throw Failure(WireErrorCode::invalid_runtime, "Commit sequence exhausted.");

        auto delta = pres_.prepare_delta(
            runtime_,
            orig_current,
            orig_def,
            cmd_base_cursor_,
            records_,
            published_,
            seq_ + (changed ? 1U : 0U),
            adv ? adv->steps : 0,
            cfg_->start().current_space.uid
        );

        sp.commit();
        if (changed) ++seq_;
        rng_ = candidate_rng;
        simple_mode_ = cand_simple_mode_;
        pres_.apply_delta(std::move(delta));
        if (start_ui_) {
            pres_.started_interaction(*start_ui_);
            retire_ui_.reset();
        }
    } catch (const WireInvalidMessage &) {
        bad_msg("Malformed SKB3 command.");
    } catch (const Failure &f) {
        failure_ = f;
    } catch (const std::invalid_argument &) {
        failure_.emplace(WireErrorCode::invalid_message, "Invalid numeric command value.");
    } catch (const std::overflow_error &) {
        failure_.emplace(WireErrorCode::invalid_runtime, "Runtime identity cursor exhausted.");
    }

    if (failure_) {
        published_.clear();
        records_.clear();
    }
    if (retire_ui_) cleanup_interaction(*retire_ui_);
}

void Session::cleanup_interaction(std::uint64_t id) {
    const auto lease = pres_.interaction();
    if (lease && lease->id == id && lease->hold) {
        Savepoint sp(runtime_);
        const Identity prev = runtime_.current_space();
        const Uid prev_def = [&]() -> Uid {
            const Slot sp_slot = runtime_.spaces().find(prev);
            return sp_slot != kNoSlot ? cfg_->space(runtime_.spaces()[sp_slot].active_def).uid : 0;
        }();
        const Slot s = runtime_.items().find(lease->source.id);
        if (s != kNoSlot && runtime_.items().hold(s) == lease->hold) {
            runtime_.release_hold(s);
            runtime_.settle_history(prev);
            if (seq_ == kMaxSafeInt)
                throw Failure(WireErrorCode::invalid_runtime, "Commit sequence exhausted.");
            serakki::record::Records empty;
            auto delta = pres_.prepare_delta(
                runtime_, prev, prev_def, runtime_.identity_cursor(), empty, {}, seq_ + 1, 0, cfg_->start().current_space.uid
            );
            sp.commit();
            ++seq_;
            pres_.apply_delta(std::move(delta));
        } else {
            sp.commit();
        }
    }
    pres_.retire_interaction(id);
}

void Session::write_command_reply(Skb3Writer &w) const {
    w.begin(skb3::MessageKind::command);
    w.varint(last_op_);
    w.varint(seq_);
    w.varint(runtime_.identity_cursor());
    w.varint(published_.size());
    for (std::uint32_t record_index : published_) {
        serakki::skb3::event::write(w, records_.at(record_index), records_);
    }
    w.u8(failure_ ? 1U : 0U);
    if (failure_) {
        serakki::skb3::failure::write(w, *failure_);
    } else {
        std::visit(
            [&](const auto &e) {
                using T = std::decay_t<decltype(e)>;
                if constexpr (std::is_same_v<T, std::monostate>) {
                    // Empty positional result -> decoded as null by host for void ops.
                } else if constexpr (std::is_same_v<T, bool>) {
                    w.bool_val(e);
                } else if constexpr (std::is_same_v<T, AdvanceResult>) {
                    w.varint(e.simulated_ms);
                } else if constexpr (std::is_same_v<T, Slot>) {
                    write_live_item(w, runtime_, e, true);
                } else if constexpr (std::is_same_v<T, TerminalResult>) {
                    serakki::skb3::item::state::write(w, records_.capture(e.capture));
                } else if constexpr (std::is_same_v<T, JobSnapshot>) {
                    serakki::skb3::job::state::write(w, e.id, e.owner, e.recipe, e.duration_ms, e.remaining_ms);
                } else if constexpr (std::is_same_v<T, std::optional<HoldResult>>) {
                    w.bool_val(e.has_value());
                    if (e) {
                        w.varint(e->item);
                        w.varint(e->hold);
                    }
                } else if constexpr (std::is_same_v<T, RelocationResult>) {
                    w.varint(e.item);
                    w.varint(e.def_uid);
                    w.write_loc(e.previous);
                    w.write_loc(e.location);
                } else if constexpr (std::is_same_v<T, DropResult>) {
                    write_drop_result(w, e);
                } else if constexpr (std::is_same_v<T, ReceiveResult>) {
                    write_interaction_body(w, e.interaction);
                    serakki::skb3::item::state::write(w, records_.capture(e.source_before));
                    serakki::skb3::item::state::write(w, records_.capture(e.target_before));
                    w.bool_val(e.source_after.has_value());
                    if (e.source_after) serakki::skb3::item::state::write(w, records_.capture(*e.source_after));
                    w.bool_val(e.target_after.has_value());
                    if (e.target_after) serakki::skb3::item::state::write(w, records_.capture(*e.target_after));
                } else if constexpr (std::is_same_v<T, skb3::ActivationResult>) {
                    w.u8(static_cast<std::uint8_t>(e));
                }
            },
            result_
        );
    }
}

} // namespace neon
