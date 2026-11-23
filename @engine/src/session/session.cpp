// long-file: 360 lines; owns Session startup and command settlement, including Record selection at the transaction boundary.
#include "session/session.hpp"

#include "interaction-view/schema/invalidation.hpp"
#include "interaction-view/schema/view.hpp"
#include "interaction/fn/invalidation.hpp"
#include "interaction/fn/retire.hpp"
#include "interaction/schema/state.hpp"
#include "skb3-message/schema/kind.hpp"
#include "skb3-command/schema/operation.hpp"
#include "skb3-activation/schema/result.hpp"
#include "space-runtime/schema/space_runtime.hpp"
#include "runtime-undo/service/savepoint.hpp"
#include "skb3-construct/fn/read.hpp"
#include "skb3-construct/schema/request.hpp"
#include "checkpoint/schema/checkpoint.hpp"
#include "condition/fn/prepare.hpp"
#include "config/config_types.hpp"
#include "error/failure.hpp"
#include "kernel/clock.hpp"
#include "outcome/schema/scratch.hpp"
#include "presentation-fact/constant/limit.hpp"
#include "presentation-fact/schema/fact.hpp"
#include "presentation/fn/apply.hpp"
#include "presentation/fn/prepare.hpp"
#include "presentation/schema/command.hpp"
#include "presentation/schema/delta.hpp"
#include "presentation/schema/state.hpp"
#include "command-result/schema/advance.hpp"
#include "skb3-command/fn/write.hpp"
#include "skb3-command/schema/reply.hpp"
#include "runtime/fn/restore.hpp"
#include "identity/schema/identity.hpp"
#include "uid/schema/uid.hpp"
#include "slot/schema/slot.hpp"
#include "runtime-space/schema/spaces.hpp"
#include "runtime-job/schema/jobs.hpp"
#include "runtime-item/schema/items.hpp"
#include "board-location/schema/location.hpp"
#include "skb3-reader/fn/cursor.hpp"
#include "skb3-reader/fn/read.hpp"
#include "skb3/schema/reader.hpp"
#include "item-reference/schema/board.hpp"

#include <array>
#include <span>
#include <stdexcept>
#include <string>
#include <string_view>
#include <type_traits>
#include <utility>
#include <vector>
#include <variant>

namespace neon {

namespace wire = serakki::skb3;

using serakki::skb3::Reader;
using serakki::skb3::Writer;

using serakki::runtime::undo::Savepoint;
using serakki::interaction::view::Invalidation;

using serakki::counter::record::CounterChangeRecord;
using serakki::item::record::DisappearRecord;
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
      condition_scratch_(serakki::condition::prepare(*cfg_)),
      outcome_scratch_{condition_scratch_, plan_scratch_, placement_scratch_},
      rng_(rnd),
      seq_(seq),
      simple_mode_(simple_mode),
      cand_simple_mode_(simple_mode) {
    presentation_.facts.reserve(serakki::presentation::fact::kLimit);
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

void Session::require_wire_complete(const Reader &r) {
    if (!wire::reader::complete(r)) throw WireInvalidMessage{};
}

std::unique_ptr<Session> Session::create(std::string_view bytes) try {
    auto request = serakki::skb3::construct::read(bytes);
    if (const auto *seed = std::get_if<RandomService::Words>(&request.initial)) {
        return std::unique_ptr<Session>(new Session(std::move(request.config), *seed, 0, 0, request.simple_mode));
    }
    const auto &checkpoint = std::get<serakki::checkpoint::Checkpoint>(request.initial);
    return std::unique_ptr<Session>(new Session(std::move(request.config), checkpoint, request.simple_mode));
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
    interaction_to_retire_.reset();
    interaction_to_start_.reset();

    auto r = wire::reader::open(bytes);
    wire::reader::header(r, serakki::skb3::message::Kind::command);
    const std::uint64_t raw_op = wire::reader::varint(r);
    if (r.failed) wire::reader::require_complete(r);
    last_op_ = raw_op;

    try {
        if (raw_op == 0 || raw_op > static_cast<std::uint64_t>(serakki::skb3::command::Operation::ui_interaction_execute)) {
            require_wire_complete(r);
            if (raw_op > 255) bad_msg("Operation code must be an unsigned byte.");
            throw Failure(WireErrorCode::unsupported_operation, "Unknown command operation.");
        }
        const auto op = static_cast<serakki::skb3::command::Operation>(raw_op);

        RandomService candidate_rng = rng_;
        const Identity orig_current = runtime_.current_space();
        const Uid orig_def = [&]() -> Uid {
            const Slot s = runtime_.spaces().find(orig_current);
            return s != kNoSlot ? cfg_->space(runtime_.spaces()[s].active_def).uid : 0;
        }();
        runtime_.clear_dirty();
        Savepoint sp(runtime_);

        result_ = dispatch_command(op, r, candidate_rng);
        const auto *adv = std::get_if<serakki::command::result::AdvanceResult>(&result_);

        auto &gesture = interaction_.active;
        if (gesture && gesture->hold &&
            serakki::interaction::invalidation(runtime_, *gesture) != Invalidation::none) {
            if (const Slot source_slot = runtime_.items().find(gesture->source.id);
                source_slot != kNoSlot && runtime_.items().hold(source_slot) == gesture->hold) {
                runtime_.release_hold(source_slot);
            }
        }

        const auto *act = std::get_if<serakki::skb3::activation::Result>(&result_);
        const auto *acc = std::get_if<bool>(&result_);
        const bool ui_read_only =
            (op == serakki::skb3::command::Operation::ui_item_activate && act && *act != serakki::skb3::activation::Result::accepted) ||
            (op == serakki::skb3::command::Operation::ui_interaction_start && acc && !*acc);

        if (!ui_read_only) {
            if (!adv) runtime_.settle_history(orig_current);
            project_records(orig_current);
        }

        const bool changed =
            runtime_.dirty() || !published_.empty() || candidate_rng.words() != rng_.words();
        if (changed && seq_ == kMaxSafeInt)
            throw Failure(WireErrorCode::invalid_runtime, "Commit sequence exhausted.");

        /* The published reason uses the settled source and hold. */
        const auto invalidation = gesture ? serakki::interaction::invalidation(runtime_, *gesture) : Invalidation::none;
        auto delta = serakki::presentation::prepare(
            presentation_,
            runtime_,
            {
                .records = records_,
                .published = published_,
                .before_space = orig_current,
                .before_definition = orig_def,
                .base_cursor = cmd_base_cursor_,
                .sequence = seq_ + (changed ? 1U : 0U),
                .steps = adv ? adv->steps : 0,
            },
            presentation_scratch_
        );

        sp.commit();
        if (changed) ++seq_;
        rng_ = candidate_rng;
        simple_mode_ = cand_simple_mode_;
        serakki::presentation::apply(presentation_, std::move(delta));
        if (invalidation != Invalidation::none) {
            gesture->invalidated = invalidation;
            gesture->hold = 0;
        }
        if (interaction_to_start_) {
            gesture = *interaction_to_start_;
            interaction_to_retire_.reset();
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
    if (interaction_to_retire_) cleanup_interaction(*interaction_to_retire_);
}

void Session::cleanup_interaction(std::uint64_t id) {
    const auto &gesture = interaction_.active;
    if (gesture && gesture->id == id && gesture->hold) {
        Savepoint sp(runtime_);
        const Identity prev = runtime_.current_space();
        const Uid prev_def = [&]() -> Uid {
            const Slot sp_slot = runtime_.spaces().find(prev);
            return sp_slot != kNoSlot ? cfg_->space(runtime_.spaces()[sp_slot].active_def).uid : 0;
        }();
        const Slot source_slot = runtime_.items().find(gesture->source.id);
        if (source_slot != kNoSlot && runtime_.items().hold(source_slot) == gesture->hold) {
            runtime_.release_hold(source_slot);
            runtime_.settle_history(prev);
            if (seq_ == kMaxSafeInt)
                throw Failure(WireErrorCode::invalid_runtime, "Commit sequence exhausted.");
            serakki::record::Records empty;
            auto delta = serakki::presentation::prepare(
                presentation_,
                runtime_,
                {
                    .records = empty,
                    .published = {},
                    .before_space = prev,
                    .before_definition = prev_def,
                    .base_cursor = runtime_.identity_cursor(),
                    .sequence = seq_ + 1,
                    .steps = 0,
                },
                presentation_scratch_
            );
            sp.commit();
            ++seq_;
            serakki::presentation::apply(presentation_, std::move(delta));
        } else {
            sp.commit();
        }
    }
    serakki::interaction::retire(interaction_, id);
}

void Session::write_command_reply(Writer &writer) const {
    serakki::skb3::command::write(
        writer,
        {last_op_, seq_, runtime_, records_, published_, result_, failure_ ? &*failure_ : nullptr}
    );
}

} // namespace neon
