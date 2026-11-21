// long-file: 488 lines; Session lifecycle, command transaction envelope, receipt projection, and SKB2 command-reply serialization.
#include "session/session.hpp"

#include "error/failure.hpp"
#include "protocol/world_writer.hpp"
#include "admission/admission.hpp"
#include "config/config_types.hpp"
#include "kernel/clock.hpp"
#include "protocol/skb2_reader.hpp"
#include "protocol/skb2_writer.hpp"
#include "world/world_types.hpp"

#include <algorithm>
#include <cmath>
#include <initializer_list> // IWYU pragma: keep
#include <stdexcept>
#include <type_traits>
#include <utility>
#include <array>
#include <span>
#include <string>
#include <string_view>
#include <vector>

namespace neon {

namespace {

[[noreturn]] void bad_msg(const char *msg) {
    throw Failure(WireErrorCode::invalid_message, msg);
}

void check_keys(Skb2Val v, std::initializer_list<std::string_view> allowed) {
    if (!v.is_object()) bad_msg("Expected object.");
    for (const auto f : v) {
        if (std::ranges::find(allowed, f.key()) == allowed.end()) bad_msg("Unknown field.");
    }
}

Identity read_int(Skb2Val v, bool positive = false) {
    if (!v.is_number()) bad_msg("Expected integer.");
    const double d = v.as_number();
    if (!std::isfinite(d) || d < (positive ? 1.0 : 0.0) || d > static_cast<double>(kMaxSafeInt) ||
        std::floor(d) != d)
        bad_msg("Integer out of range.");
    return static_cast<Identity>(d);
}

void write_moved(Skb2Writer &w, const MovedActor &m) {
    w.object(4);
    w.field("itemId", m.id);
    w.field("revision", m.rev);
    w.key("previousLocation");
    w.val_loc(m.previous);
    w.key("location");
    w.val_loc(m.location);
}

void write_interacted_actor(Skb2Writer &w, const InteractedActor &a, std::optional<DefUid> def_uid = {}) {
    w.object(def_uid ? 5U : 4U);
    w.field("itemId", a.id);
    w.field("previousRevision", a.prev_rev);
    w.key("previousLocation");
    w.val_loc(a.previous);
    w.key("current");
    if (a.current) {
        w.object(4);
        w.field("itemId", a.current->id);
        w.field("itemUid", a.current->def_uid);
        w.field("revision", a.current->rev);
        w.key("location");
        w.val_loc(a.current->location);
    } else {
        w.null_val();
    }
    if (def_uid) w.field("itemUid", *def_uid);
}

void write_interaction_val(Skb2Writer &w, const InteractionReceipt &e) {
    w.object(8U + (e.via_move ? 1U : 0U) + (e.target_loc.space ? 1U : 0U));
    w.field("type", "item:interacted");
    w.field("space", e.space);
    w.field("sourceItemId", e.source);
    w.field("sourceItemUid", e.source_uid);
    w.field("targetItemId", e.target);
    w.field("targetItemUid", e.target_uid);
    w.field("interactionUid", e.rule_uid);
    w.field("on", e.receive ? "receive" : "apply");
    if (e.via_move) w.field("via", "move");
    if (e.target_loc.space) {
        w.key("targetLocation");
        w.val_loc(e.target_loc);
    }
}

void write_drop_result(Skb2Writer &w, const DropResult &drop) {
    std::visit(
        [&](const auto &e) {
            using T = std::decay_t<decltype(e)>;
            if constexpr (std::is_same_v<T, DropMoved>) {
                w.object(5);
                w.field("itemId", e.actor.id);
                w.field("revision", e.actor.rev);
                w.key("previousLocation");
                w.val_loc(e.actor.previous);
                w.key("location");
                w.val_loc(e.actor.location);
                w.field("kind", static_cast<std::uint8_t>(skb2::DropKind::move));
            } else if constexpr (std::is_same_v<T, DropSwapped>) {
                w.object(3);
                w.field("kind", static_cast<std::uint8_t>(skb2::DropKind::swap));
                w.key("source");
                write_moved(w, e.source);
                w.key("target");
                write_moved(w, e.target);
            } else if constexpr (std::is_same_v<T, DropInteracted>) {
                w.object(5);
                w.field("kind", static_cast<std::uint8_t>(skb2::DropKind::interaction));
                w.field("interactionUid", e.rule_uid);
                w.field("on", e.on == ContactOn::apply ? "apply" : "receive");
                w.key("source");
                write_interacted_actor(w, e.source);
                w.key("target");
                write_interacted_actor(w, e.target.actor, e.target.def_uid);
            } else if constexpr (std::is_same_v<T, DropIgnored>) {
                w.object(4);
                w.field("kind", static_cast<std::uint8_t>(skb2::DropKind::ignored));
                w.field("reason", "same-location");
                w.field("itemId", e.id);
                w.key("location");
                w.val_loc(e.location);
            } else if constexpr (std::is_same_v<T, DropRejected>) {
                w.object(e.target ? 4U : 3U);
                w.field("kind", static_cast<std::uint8_t>(skb2::DropKind::reject));
                w.field("reason", static_cast<std::uint8_t>(e.reason));
                w.field("itemId", e.id);
                if (e.target) w.field("targetItemId", e.target);
            }
        },
        drop
    );
}

} // namespace

Session::Session(
    std::unique_ptr<Config> cfg,
    Random::Words rnd,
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
    const AdmittedCheckpoint &cp,
    bool cheats,
    bool simple_mode
)
    : Session(std::move(cfg), cp.random_words, cp.identity_cursor, cp.sequence, cheats, simple_mode) {
    hydrate_world(world_, cp.state);
}

std::unique_ptr<Session> Session::create(Skb2Val input) try {
    check_keys(input, {"config", "preferences", "initial"});
    const Skb2Val prefs = input.at("preferences");
    check_keys(prefs, {"simpleMode", "cheats"});
    const bool simple = prefs.at("simpleMode").as_bool();
    const bool cheats = prefs.at("cheats").as_bool();
    const Skb2Val init = input.at("initial");
    const auto kind = init.at("kind").as_string();
    auto cfg = std::make_unique<Config>(Config::compile(input.at("config")));
    if (kind == "restore") {
        check_keys(init, {"kind", "checkpoint"});
        const auto cp = admit_checkpoint(init.at("checkpoint"), *cfg);
        return std::unique_ptr<Session>(new Session(std::move(cfg), cp, cheats, simple));
    }
    if (kind != "new") bad_msg("Unknown initial world kind.");
    check_keys(init, {"kind", "random"});
    const Skb2Val rnd = init.at("random");
    if (!rnd.is_array() || rnd.size() != 4) bad_msg("Random requires 4 u32 words.");
    Random::Words words{};
    for (std::uint32_t i = 0; i < 4; ++i) {
        const auto w = read_int(rnd.elem(i));
        if (w > UINT32_MAX) bad_msg("Random word out of u32 range.");
        words[i] = static_cast<std::uint32_t>(w);
    }
    (void)Random(words);
    return std::unique_ptr<Session>(new Session(std::move(cfg), words, 0, 0, cheats, simple));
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

    DefUid destroyed_def = 0;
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

void Session::execute_command(Skb2Val request) {
    receipts_.clear();
    published_.clear();
    failure_.reset();
    result_ = std::monostate{};
    cmd_base_cursor_ = world_.identity_cursor();
    cand_cheats_ = cheats_;
    cand_simple_mode_ = simple_mode_;
    retire_ui_.reset();
    start_ui_.reset();

    try {
        check_keys(request, {"op", "payload", "measure"});
        if (const auto m = request.find("measure")) (void)m->as_bool();
        const double op_num = request.at("op").as_number();
        if (!(op_num >= 0.0 && op_num <= 255.0) || std::trunc(op_num) != op_num)
            bad_msg("Operation code must be an unsigned byte.");
        const auto op = static_cast<skb2::CommandOp>(static_cast<std::uint8_t>(op_num));
        const Skb2Val payload = request.at("payload");

        Random candidate_rng = rng_;
        const Identity orig_current = world_.current_space();
        const DefUid orig_def = [&]() -> DefUid {
            const Slot s = world_.find_space(orig_current);
            return s != kNoSlot ? cfg_->space(world_.space(s).active_def).uid : 0;
        }();
        world_.clear_dirty();
        World::Savepoint sp(world_);

        result_ = dispatch_command(op, payload, candidate_rng);
        const auto *adv = std::get_if<AdvanceResult>(&result_);

        if (pres_.check_invalidation(world_) != InteractionInvalidation::none) {
            if (const auto &lease = pres_.interaction(); lease && lease->hold) {
                if (const Slot s = world_.find_item(lease->source.id);
                    s != kNoSlot && world_.item_hold(s) == lease->hold) {
                    world_.release_hold(s);
                }
            }
        }

        const auto *act = std::get_if<skb2::ActivationResult>(&result_);
        const auto *acc = std::get_if<bool>(&result_);
        const bool ui_read_only =
            (op == skb2::CommandOp::ui_item_activate && act && *act != skb2::ActivationResult::accepted) ||
            (op == skb2::CommandOp::ui_interaction_start && acc && !*acc);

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
        const DefUid prev_def = [&]() -> DefUid {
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

void Session::write_command_reply(Skb2Writer &w, std::optional<double> core_ms) const {
    w.begin_command_reply(seq_, world_.identity_cursor(), static_cast<std::uint32_t>(published_.size()), core_ms.has_value());
    for (std::uint32_t idx : published_) write_receipt_event(w, receipts_.at(idx), receipts_);
    w.u8(failure_ ? 1U : 0U);
    if (failure_) {
        w.val_failure(*failure_);
    } else {
        std::visit(
            [&](const auto &e) {
                using T = std::decay_t<decltype(e)>;
                if constexpr (std::is_same_v<T, std::monostate>) {
                    w.null_val();
                } else if constexpr (std::is_same_v<T, bool>) {
                    w.bool_val(e);
                } else if constexpr (std::is_same_v<T, AdvanceResult>) {
                    w.int_val(e.simulated_ms);
                } else if constexpr (std::is_same_v<T, CheatsResult>) {
                    w.object(2);
                    w.field("everEnabled", e.ever_enabled);
                    w.field("speedUpGameplay", e.speed_up);
                } else if constexpr (std::is_same_v<T, Slot>) {
                    write_live_item_val(w, world_, e, true);
                } else if constexpr (std::is_same_v<T, TerminalResult>) {
                    write_captured_item_val(w, receipts_.capture(e.capture));
                } else if constexpr (std::is_same_v<T, JobSnapshot>) {
                    write_job_val(w, e.id, e.owner, e.recipe, e.duration_ms, e.remaining_ms);
                } else if constexpr (std::is_same_v<T, HoldResult>) {
                    w.object(2);
                    w.field("itemId", e.item);
                    w.field("holdId", e.hold);
                } else if constexpr (std::is_same_v<T, RelocationResult>) {
                    w.object(4);
                    w.field("itemId", e.item);
                    w.field("itemUid", e.def_uid);
                    w.key("previousLocation");
                    w.val_loc(e.previous);
                    w.key("location");
                    w.val_loc(e.location);
                } else if constexpr (std::is_same_v<T, DropResult>) {
                    write_drop_result(w, e);
                } else if constexpr (std::is_same_v<T, ReceiveResult>) {
                    w.object(3U + (e.source_after ? 1U : 0U) + (e.target_after ? 1U : 0U));
                    w.key("event");
                    write_interaction_val(w, e.event);
                    w.key("sourceBefore");
                    write_captured_item_val(w, receipts_.capture(e.source_before));
                    w.key("targetBefore");
                    write_captured_item_val(w, receipts_.capture(e.target_before));
                    if (e.source_after) {
                        w.key("sourceAfter");
                        write_captured_item_val(w, receipts_.capture(*e.source_after));
                    }
                    if (e.target_after) {
                        w.key("targetAfter");
                        write_captured_item_val(w, receipts_.capture(*e.target_after));
                    }
                } else if constexpr (std::is_same_v<T, skb2::ActivationResult>) {
                    w.int_val(static_cast<std::uint8_t>(e));
                }
            },
            result_
        );
    }
    if (core_ms) w.f64(*core_ms);
}

} // namespace neon
