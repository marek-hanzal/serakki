// long-file: 480 lines; Session lifecycle, command transaction envelope, receipt projection, and SKB3 command-reply serialization.
#include "session/session.hpp"

#include "admission/admission.hpp"
#include "checkpoint/fn/read_tagged_checkpoint.hpp"
#include "checkpoint/schema/checkpoint.hpp"
#include "config/config_types.hpp"
#include "error/failure.hpp"
#include "kernel/clock.hpp"
#include "protocol/skb3_reader.hpp"
#include "protocol/skb3_writer.hpp"
#include "protocol/world_writer.hpp"
#include "world/world_types.hpp"
#include "identity/schema/identity.hpp"
#include "uid/schema/uid.hpp"
#include "slot/schema/slot.hpp"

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

void write_interaction_body(Skb3Writer &w, const InteractionReceipt &e) {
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
    bool cheats,
    bool simple_mode
)
    : cfg_(std::move(cfg)),
      world_(*cfg_),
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
      cheats_(cheats),
      simple_mode_(simple_mode),
      cand_cheats_(cheats),
      cand_simple_mode_(simple_mode) {
    world_.set_identity_cursor(cursor);
    world_.set_time(cfg_->start().time);
    if (cfg_->has_music() && cfg_->default_playlist().uid != 0) {
        world_.set_playlist(cfg_->default_playlist().uid);
        if (!cfg_->default_playlist().found()) world_.mark_needs_admission();
    }
    world_.clear_dirty();
}

Session::Session(
    std::unique_ptr<Config> cfg,
    const serakki::checkpoint::Checkpoint &checkpoint,
    bool cheats,
    bool simple_mode
)
    : Session(
          std::move(cfg), checkpoint.random_words, checkpoint.identity_cursor, checkpoint.sequence, cheats, simple_mode
      ) {
    hydrate_world(world_, checkpoint.state);
}

bool Session::command_wants_measure(std::string_view bytes) noexcept {
    return bytes.size() >= 6 && bytes[0] == 'S' && bytes[1] == 'K' && bytes[2] == 'B' &&
           bytes[3] == '3' &&
           static_cast<std::uint8_t>(bytes[4]) == static_cast<std::uint8_t>(skb3::MessageKind::command) &&
           (static_cast<std::uint8_t>(bytes[5]) & 1U) != 0;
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
    const bool cheats = r.read_bool();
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
        return std::unique_ptr<Session>(new Session(std::move(cfg), words, 0, 0, cheats, simple));
    }
    if (init_kind == 1U) {
        auto cfg = std::make_unique<Config>(Config::compile(cfg_doc.root()));
        const auto checkpoint = admit_checkpoint_skb3(r, *cfg);
        return std::unique_ptr<Session>(new Session(std::move(cfg), checkpoint, cheats, simple));
    }
    if (init_kind == 2U) {
        Skb3Doc cp_doc;
        cp_doc.parse_value(r);
        r.require_complete();
        auto cfg = std::make_unique<Config>(Config::compile(cfg_doc.root()));
        const auto checkpoint = serakki::checkpoint::read_tagged_checkpoint(cp_doc.root(), *cfg);
        return std::unique_ptr<Session>(new Session(std::move(cfg), checkpoint, cheats, simple));
    }
    bad_msg("Unknown initial world kind.");
} catch (const Failure &) {
    throw;
} catch (const std::invalid_argument &) {
    bad_msg("Invalid Engine input.");
}

void Session::project_receipts(Identity original_current) {
    published_.clear();
    const std::size_t count = receipts_.size();

    if (receipts_.has_work_starts()) {
        for (std::size_t w : settled_jobs_dirty_) settled_jobs_bits_[w] = 0;
        settled_jobs_dirty_.clear();
        for (std::size_t i = 0; i < count; ++i) {
            const auto *wrk = std::get_if<WorkReceipt>(&receipts_.at(i));
            if (!wrk || wrk->kind == WorkEventKind::started || wrk->job <= cmd_base_cursor_) continue;
            const std::uint64_t off = wrk->job - cmd_base_cursor_ - 1;
            const auto word = static_cast<std::size_t>(off / 64);
            if (word >= settled_jobs_bits_.size()) settled_jobs_bits_.resize(word + 1, 0);
            if (settled_jobs_bits_[word] == 0) settled_jobs_dirty_.push_back(word);
            settled_jobs_bits_[word] |= (std::uint64_t{1} << (off % 64));
        }
    }

    auto before_member = [&](Identity id) noexcept { return id != 0 && id <= cmd_base_cursor_; };
    auto final_member = [&](Identity id) noexcept { return world_.find_item(id) != kNoSlot; };
    auto retained_start = [&](Identity id) noexcept {
        if (world_.find_job(id) != kNoSlot) return true;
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
                    throw std::logic_error("Unfilled receipt on commit.");
                } else if constexpr (std::is_same_v<T, CounterReceiptEv>) {
                    return before_member(v.item) || final_member(v.item);
                } else if constexpr (std::is_same_v<T, RemoveReceipt>) {
                    return before_member(receipts_.capture(v.capture).id);
                } else if constexpr (std::is_same_v<T, DisappearReceipt>) {
                    return before_member(v.item) && v.visible && !final_member(v.item) &&
                           (!v.successor || !final_member(v.successor));
                } else if constexpr (std::is_same_v<T, PlaceReceipt> || std::is_same_v<T, SpawnReceipt>) {
                    const Slot s = world_.find_item(v.item);
                    return s != kNoSlot && world_.item_uid(s) == v.item_uid && world_.item_loc(s) == v.location;
                } else if constexpr (std::is_same_v<T, WorkReceipt>) {
                    return v.kind != WorkEventKind::started || retained_start(v.job);
                } else if constexpr (std::is_same_v<T, NavReceipt>) {
                    if (destroyed_def == 0 && v.previous == original_current)
                        destroyed_def = v.destroyed_def;
                    return false;
                } else {
                    return true;
                }
            },
            receipts_.at(i)
        );
        if (keep) published_.push_back(static_cast<std::uint32_t>(i));
    }

    if (original_current != world_.current_space()) {
        if (world_.find_space(original_current) != kNoSlot) destroyed_def = 0;
        published_.push_back(
            receipts_.append(NavReceipt{original_current, world_.current_space(), destroyed_def})
        );
    }
}

void Session::execute_command(std::string_view bytes) {
    receipts_.clear();
    published_.clear();
    failure_.reset();
    result_ = std::monostate{};
    last_op_ = 0;
    cmd_base_cursor_ = world_.identity_cursor();
    cand_cheats_ = cheats_;
    cand_simple_mode_ = simple_mode_;
    retire_ui_.reset();
    start_ui_.reset();

    Skb3Reader r(bytes);
    r.read_header(skb3::MessageKind::command);
    (void)r.flags(1U);
    const std::uint64_t raw_op = r.varint();
    if (r.failed()) r.require_complete();
    last_op_ = raw_op;

    try {
        if (raw_op == 0 || raw_op > 25) {
            require_wire_complete(r);
            if (raw_op > 255) bad_msg("Operation code must be an unsigned byte.");
            throw Failure(WireErrorCode::unsupported_operation, "Unknown command operation.");
        }
        const auto op = static_cast<skb3::CommandOp>(raw_op);

        RandomService candidate_rng = rng_;
        const Identity orig_current = world_.current_space();
        const Uid orig_def = [&]() -> Uid {
            const Slot s = world_.find_space(orig_current);
            return s != kNoSlot ? cfg_->space(world_.space(s).active_def).uid : 0;
        }();
        world_.clear_dirty();
        World::Savepoint sp(world_);

        result_ = dispatch_command(op, r, candidate_rng);
        const auto *adv = std::get_if<AdvanceResult>(&result_);

        if (pres_.check_invalidation(world_) != InteractionInvalidation::none) {
            if (const auto &lease = pres_.interaction(); lease && lease->hold) {
                if (const Slot s = world_.find_item(lease->source.id);
                    s != kNoSlot && world_.item_hold(s) == lease->hold) {
                    world_.release_hold(s);
                }
            }
        }

        const auto *act = std::get_if<skb3::ActivationResult>(&result_);
        const auto *acc = std::get_if<bool>(&result_);
        const bool ui_read_only =
            (op == skb3::CommandOp::ui_item_activate && act && *act != skb3::ActivationResult::accepted) ||
            (op == skb3::CommandOp::ui_interaction_start && acc && !*acc);

        if (!ui_read_only) {
            if (!adv) world_.settle_history(orig_current);
            if (world_.needs_admission()) {
                validate_live_world(world_);
                world_.clear_needs_admission();
            }
            project_receipts(orig_current);
        }

        const bool changed =
            world_.dirty() || !published_.empty() || candidate_rng.words() != rng_.words();
        if (changed && seq_ == kMaxSafeInt)
            throw Failure(WireErrorCode::invalid_runtime, "Commit sequence exhausted.");

        auto delta = pres_.prepare_delta(
            world_,
            orig_current,
            orig_def,
            cmd_base_cursor_,
            receipts_,
            published_,
            seq_ + (changed ? 1U : 0U),
            adv ? adv->steps : 0,
            cfg_->start().current_space.uid
        );

        sp.commit();
        if (changed) ++seq_;
        rng_ = candidate_rng;
        cheats_ = cand_cheats_;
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
        receipts_.clear();
    }
    if (retire_ui_) cleanup_interaction(*retire_ui_);
}

void Session::cleanup_interaction(std::uint64_t id) {
    const auto lease = pres_.interaction();
    if (lease && lease->id == id && lease->hold) {
        World::Savepoint sp(world_);
        const Identity prev = world_.current_space();
        const Uid prev_def = [&]() -> Uid {
            const Slot sp_slot = world_.find_space(prev);
            return sp_slot != kNoSlot ? cfg_->space(world_.space(sp_slot).active_def).uid : 0;
        }();
        const Slot s = world_.find_item(lease->source.id);
        if (s != kNoSlot && world_.item_hold(s) == lease->hold) {
            world_.release_hold(s);
            world_.settle_history(prev);
            if (world_.needs_admission()) {
                validate_live_world(world_);
                world_.clear_needs_admission();
            }
            if (seq_ == kMaxSafeInt)
                throw Failure(WireErrorCode::invalid_runtime, "Commit sequence exhausted.");
            ReceiptArena empty;
            auto delta = pres_.prepare_delta(
                world_, prev, prev_def, world_.identity_cursor(), empty, {}, seq_ + 1, 0, cfg_->start().current_space.uid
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

void Session::write_command_reply(Skb3Writer &w, std::optional<double> core_ms) const {
    w.begin(skb3::MessageKind::command);
    w.u8(core_ms ? 1U : 0U);
    w.varint(last_op_);
    w.varint(seq_);
    w.varint(world_.identity_cursor());
    w.varint(published_.size());
    for (std::uint32_t idx : published_) write_receipt_event(w, receipts_.at(idx), receipts_);
    w.u8(failure_ ? 1U : 0U);
    if (failure_) {
        w.write_failure(*failure_);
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
                } else if constexpr (std::is_same_v<T, CheatsResult>) {
                    w.bool_val(e.ever_enabled);
                    w.bool_val(e.speed_up);
                } else if constexpr (std::is_same_v<T, Slot>) {
                    write_live_item(w, world_, e, true);
                } else if constexpr (std::is_same_v<T, TerminalResult>) {
                    write_item_state(w, receipts_.capture(e.capture));
                } else if constexpr (std::is_same_v<T, JobSnapshot>) {
                    write_job(w, e.id, e.owner, e.recipe, e.duration_ms, e.remaining_ms);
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
                    write_interaction_body(w, e.event);
                    write_item_state(w, receipts_.capture(e.source_before));
                    write_item_state(w, receipts_.capture(e.target_before));
                    w.bool_val(e.source_after.has_value());
                    if (e.source_after) write_item_state(w, receipts_.capture(*e.source_after));
                    w.bool_val(e.target_after.has_value());
                    if (e.target_after) write_item_state(w, receipts_.capture(*e.target_after));
                } else if constexpr (std::is_same_v<T, skb3::ActivationResult>) {
                    w.u8(static_cast<std::uint8_t>(e));
                }
            },
            result_
        );
    }
    if (core_ms) w.f64(*core_ms);
}

} // namespace neon
