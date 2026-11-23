// long-file: 281 lines; owns Session startup and the transaction boundary for commands.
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
#include "kernel/types.hpp"
#include "outcome/schema/scratch.hpp"
#include "presentation-fact/constant/limit.hpp"
#include "presentation-fact/schema/fact.hpp"
#include "presentation/fn/apply.hpp"
#include "presentation/fn/prepare.hpp"
#include "presentation/schema/command.hpp"
#include "presentation/schema/delta.hpp"
#include "presentation/schema/state.hpp"
#include "record/fn/select.hpp"
#include "command-result/schema/advance.hpp"
#include "skb3-command/fn/write.hpp"
#include "skb3-command/schema/reply.hpp"
#include "runtime/fn/restore.hpp"
#include "identity/schema/identity.hpp"
#include "uid/schema/uid.hpp"
#include "slot/schema/slot.hpp"
#include "runtime-space/schema/spaces.hpp"
#include "runtime-item/schema/items.hpp"
#include "skb3-reader/fn/cursor.hpp"
#include "skb3-reader/fn/read.hpp"
#include "skb3/schema/reader.hpp"
#include "item-reference/schema/board.hpp"

#include <array>
#include <span>
#include <stdexcept>
#include <string>
#include <string_view>
#include <utility>
#include <vector>
#include <variant>

namespace neon {

namespace wire = serakki::skb3;

using serakki::skb3::Reader;
using serakki::skb3::Writer;

using serakki::runtime::undo::Savepoint;
using serakki::interaction::view::Invalidation;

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

void Session::execute_command(std::string_view bytes) {
    records_.clear();
    published_.clear();
    failure_.reset();
    result_ = std::monostate{};
    last_op_ = 0;
    const Identity base_cursor = runtime_.identity_cursor();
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
            serakki::record::select(runtime_, records_, orig_current, base_cursor, published_, record_scratch_);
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
                .base_cursor = base_cursor,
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
