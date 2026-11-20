// long-file: 418 lines; one owner: the SKB3 byte facade, whose decoding, dispatch and reply envelopes share one message format.
#include "protocol/service/engine.hpp"

#include "world/service/world_read.hpp"

#include "checkpoint/fn/admit_checkpoint.hpp"
#include "config/service/config.hpp"
#include "failure/constant/failure_code.hpp"
#include "failure/schema/failure.hpp"
#include "protocol/fn/typescript_protocol.hpp"
#include "protocol/schema/reply.hpp"
#include "protocol/schema/request.hpp"
#include "numeric/constant/safe_integer.hpp"
#include "view/fn/project_board.hpp"
#include "view/fn/project_status.hpp"
#include "view/fn/studio_read.hpp"
#include "wire/fn/codec.hpp"

#include <algorithm>
#include <string>

namespace serakki::inline next {
    namespace {
        using namespace failure_code;
        constexpr std::array<std::byte, 4> magic{std::byte{'S'}, std::byte{'K'}, std::byte{'B'}, std::byte{'3'}};

        // The request body after the magic and the expected message kind, or empty when they do not match.
        std::span<const std::byte> body(std::span<const std::byte> input, reply::MessageKind kind) {
            if (input.size() < 5 || !std::equal(magic.begin(), magic.end(), input.begin()) ||
                input[4] != std::byte{static_cast<std::uint8_t>(kind)})
                return {};
            return input.subspan(5);
        }

        EngineReply failed(Writer &output, const Failure &value) {
            output.clear();
            output.raw(magic);
            output.byte(static_cast<std::uint8_t>(reply::MessageKind::failure));
            encode(output, value);
            return {std::visit([](const auto &entry) { return entry.code; }, value), output.bytes()};
        }

        EngineReply failure(Writer &output, std::uint32_t code) {
            return failed(output, BareFailure{code});
        }
    } // namespace

    std::unique_ptr<Engine> Engine::create(std::span<const std::byte> input, Writer &output, EngineReply &refusal) {
        const auto message = body(input, reply::MessageKind::construct);
        Reader reader(message);
        request::Construct construct;
        decode(reader, construct);
        if (message.empty() || !reader.complete()) {
            refusal = failure(output, invalid_message);
            return nullptr;
        }
        auto compiled = Config::compile(std::move(construct.config));
        if (!compiled) {
            refusal = failure(output, compiled.error().code);
            return nullptr;
        }
        const SessionPreferences preferences{construct.preferences.simple_mode, construct.preferences.cheats};
        if (const auto *restored = std::get_if<request::RestoredWorld>(&construct.initial)) {
            if (auto failure = admit_checkpoint(restored->checkpoint, **compiled)) {
                refusal = failed(output, *failure);
                return nullptr;
            }
            return std::unique_ptr<Engine>(
                new Engine(std::make_unique<Session>(std::move(*compiled), restored->checkpoint, preferences),
                           construct.facts.value_or(true))
            );
        }
        const auto &created = std::get<request::NewWorld>(construct.initial);
        if (std::ranges::all_of(created.random, [](auto word) { return word == 0; })) {
            refusal = failure(output, invalid_message);
            return nullptr;
        }
        if (!(*compiled)->startup().time) {
            refusal = failure(output, invalid_runtime);
            return nullptr;
        }
        return std::unique_ptr<Engine>(
            new Engine(std::make_unique<Session>(std::move(*compiled), created.random, preferences),
                           construct.facts.value_or(true))
        );
    }

    template <class Value>
    EngineReply Engine::reply(std::uint8_t kind, std::optional<std::uint32_t> op, const Value &value) {
        output_.clear();
        output_.raw(magic);
        output_.byte(kind);
        if (op)
            output_.varint(*op);
        encode(output_, value);
        return {0, output_.bytes()};
    }

    template <class Result> EngineReply Engine::settle(std::uint32_t op, Settlement<Result> settlement) {
        reply::CommandReply<Result> value{session_->sequence(), session_->identity_cursor(), {}, {}};
        if (facts_)
            value.events = std::move(settlement.events);
        if (settlement.outcome)
            value.outcome = reply::Accepted<Result>{std::move(*settlement.outcome)};
        else
            value.outcome = reply::Refused{std::move(settlement.outcome.error())};
        return reply(static_cast<std::uint8_t>(reply::MessageKind::command), op, value);
    }

    // Every command settles as a reply; an operation this engine lacks is refused in it.
    namespace {
        ItemReference seen(const request::BoardItem &item) {
            return {item.item_id, std::nullopt, item.item_uid, item.location};
        }

        std::optional<ItemReference> occupant(const Nullable<request::Occupant> &occupant) {
            if (!occupant.value)
                return std::nullopt;
            return ItemReference{occupant.value->item_id, std::nullopt, occupant.value->item_uid, {}};
        }

        // The three forms of a drop: the lease's, a seen one, or an exact one carrying an optional hold.
        Settlement<DropResult> execute(Session &session, const request::InteractionExecute &request) {
            return std::visit(
                [&]<class Form>(const Form &form) {
                    if constexpr (std::is_same_v<Form, request::ActiveExecution>)
                        return session.execute_interaction(form.interaction_id, form.target.location,
                                                           occupant(form.target.occupant));
                    else if constexpr (std::is_same_v<Form, request::SemanticExecution>)
                        return session.drop({0, seen(form.source), form.target.location, occupant(form.target.occupant)});
                    else {
                        std::optional<ItemReference> exact;
                        if (form.target.occupant.value)
                            exact = ItemReference{form.target.occupant.value->item_id,
                                                  form.target.occupant.value->revision, 0, {}};
                        return session.drop({form.item_hold_id.value_or(0),
                                             {form.source.item_id, form.source.revision, 0, form.source.location},
                                             form.target.location, exact});
                    }
                },
                static_cast<const request::InteractionExecute::variant_type &>(request)
            );
        }
    } // namespace

    EngineReply Engine::command(std::span<const std::byte> input) {
        const auto message = body(input, reply::MessageKind::command);
        Reader reader(message);
        request::Command command;
        decode(reader, command);
        if (message.empty() || !reader.complete())
            return failure(output_, invalid_message);
        auto &session = *session_;
        return std::visit(
            [&]<class Request>(const Request &request) {
                if constexpr (std::is_same_v<Request, request::SessionPreferences>)
                    return settle(request.op, session.set_preferences({request.simple_mode, request.cheats}));
                else if constexpr (std::is_same_v<Request, request::AcknowledgeEntry>)
                    return settle(request.op, session.acknowledge_entry());
                else if constexpr (std::is_same_v<Request, request::SetSpeedUp>)
                    return settle(request.op, session.set_speed_up(request.enabled));
                else if constexpr (std::is_same_v<Request, request::SetWorldTime>)
                    return settle(request.op, session.set_world_time(request.time));
                else if constexpr (std::is_same_v<Request, request::StartGame>)
                    return settle(request.op, session.start_game());
                else if constexpr (std::is_same_v<Request, request::AdvanceSimulation>)
                    return settle(request.op, session.advance(request.steps));
                else if constexpr (std::is_same_v<Request, request::ToolProductionStart>)
                    return settle(request.op, session.tool_start(request.owner_item_id, request.production_uid));
                else if constexpr (std::is_same_v<Request, request::ToolProductionCancel>)
                    return settle(request.op, session.tool_cancel(request.owner_item_id, request.job_id));
                else if constexpr (std::is_same_v<Request, request::ProductionStart>)
                    return settle(request.op, session.player_start(request.owner_item_id,
                                                                   request.owner_identity.item_uid,
                                                                   request.owner_identity.location,
                                                                   request.production_uid));
                else if constexpr (std::is_same_v<Request, request::ActivateItem>)
                    return settle(request.op, session.activate_item(seen(request.item)));
                else if constexpr (std::is_same_v<Request, request::SpawnItem>) {
                    std::optional<Location> origin;
                    if (request.origin && request.origin->value)
                        origin = *request.origin->value;
                    return settle(request.op, session.spawn_item(request.item_uid, origin));
                } else if constexpr (std::is_same_v<Request, request::RemoveItem>) {
                    // The tool names an Item exactly; a Board view names it as seen; a Detail view cannot remove.
                    const bool tool = std::holds_alternative<request::ToolOrigin>(request.origin);
                    const auto *exact = std::get_if<request::ExactItem>(&request.item);
                    if (std::holds_alternative<request::DetailOrigin>(request.origin) || tool != (exact != nullptr))
                        return settle(request.op, Settlement<std::monostate>{{}, std::unexpected{Failure{BareFailure{invalid_message}}}});
                    return settle(request.op, session.remove_item(
                                                  exact ? ItemReference{exact->item_id, exact->revision, 0, {}}
                                                        : seen(std::get<request::BoardItem>(request.item))
                                              ));
                } else if constexpr (std::is_same_v<Request, request::InteractionStart>)
                    return settle(request.op, session.start_interaction(request.interaction_id, seen(request.source)));
                else if constexpr (std::is_same_v<Request, request::InteractionCancel>)
                    return settle(request.op, session.cancel_interaction(request.interaction_id));
                else if constexpr (std::is_same_v<Request, request::InteractionExecute>)
                    return settle(request.op, execute(session, request));
                else if constexpr (std::is_same_v<Request, request::ShowSpace>)
                    return settle(request.op, session.show_space(request.space));
                else if constexpr (std::is_same_v<Request, request::RelocateItem>)
                    return settle(request.op, session.relocate_item(request.item_id, request.location));
                else if constexpr (std::is_same_v<Request, request::ResetSpace>)
                    return settle(request.op, session.reset_space(request.space, request.space_uid));
                else if constexpr (std::is_same_v<Request, request::ProductionCancel>)
                    return settle(request.op, session.player_cancel(request.owner_item_id,
                                                                    request.owner_identity.item_uid,
                                                                    request.owner_identity.location, request.job_id));
                else
                    return settle(
                        Request::op,
                        Settlement<std::monostate>{{}, std::unexpected{BareFailure{unsupported_operation}}}
                    );
            },
            command
        );
    }

    reply::Context Engine::context() const {
        const auto world = session_->world().read();
        const auto clock = world.clock();
        const auto current = world.places().current;
        reply::Context result;
        result.read_sequence = session_->sequence();
        result.identity_cursor = session_->identity_cursor();
        result.session.world_time = clock.time.minutes();
        result.session.current_space = current;
        result.session.current_space_uid = world.space_definition(current);
        if (clock.playlist != 0)
            result.session.current_playlist_uid.value = clock.playlist;
        result.session.entry_seen = clock.entry_seen;
        result.session.cheats = {session_->preferences().cheats, clock.cheats_ever_enabled, clock.speed_up};
        result.population = {world.item_count(), world.job_count(), world.space_count()};
        const auto &presentation = session_->presentation();
        result.has_board_facts = presentation.has_board_facts();
        result.board_epoch = presentation.epoch();
        result.detail.watch_id.value = presentation.watch();
        result.detail.owner_item_id.value = presentation.watched_item();
        return result;
    }

    namespace {
        // Integers the host may name: safe integers, positive ones, and UIDs from 1.
        bool safe(std::uint64_t value) {
            return value <= safe_integer;
        }
        bool positive(std::uint64_t value) {
            return value >= 1 && value <= safe_integer;
        }
        bool admitted(const request::ReadPublication &request) {
            if (!request.previous_board.value)
                return true;
            const auto &board = *request.previous_board.value;
            return safe(board.board_epoch) && positive(board.space) &&
                   std::ranges::all_of(board.actors, [](const auto &actor) {
                       return positive(actor[0]) && actor[1] >= 1 && actor[1] <= 0xffff'ffff && actor[2] >= 1 &&
                              actor[2] <= 0xffff'ffff;
                   });
        }
        bool admitted(const request::ReadInstances &request) {
            const auto bounded = [](const auto &list) { return !list || (!list->empty() && list->size() <= 200); };
            return bounded(request.item_ids) && bounded(request.item_uids) &&
                   (!request.item_ids || std::ranges::all_of(*request.item_ids, positive)) &&
                   (!request.item_uids || std::ranges::all_of(*request.item_uids, [](Uid uid) { return uid >= 1; })) &&
                   request.item_uid.value_or(1) >= 1 && positive(request.space.value_or(1));
        }
        bool admitted(const request::SetView &request) {
            const auto &observation = request.board_observation_revision.value;
            const auto &detail = request.detail.value;
            return safe(request.view_revision) && (!observation || *observation <= request.view_revision) &&
                   (!detail || (safe(detail->watch_id) && positive(detail->target.item_id)));
        }
    } // namespace

    EngineReply Engine::query(std::span<const std::byte> input) {
        const auto message = body(input, reply::MessageKind::query);
        Reader reader(message);
        request::Query query;
        decode(reader, query);
        if (message.empty() || !reader.complete())
            return failure(output_, invalid_message);
        constexpr auto kind = static_cast<std::uint8_t>(reply::MessageKind::query);
        if (std::holds_alternative<request::SaveCheckpoint>(query))
            return reply(kind, request::SaveCheckpoint::op, session_->checkpoint(false));
        if (std::holds_alternative<request::ReadContext>(query))
            return reply(kind, request::ReadContext::op, context());
        auto &session = *session_;
        const auto read = [&]<class Value>(std::uint32_t op, Value value) {
            return reply(kind, op, reply::ReadReply<Value>{session.sequence(), session.identity_cursor(), std::move(value)});
        };
        if (const auto *publication = std::get_if<request::ReadPublication>(&query)) {
            if (!admitted(*publication))
                return failure(output_, invalid_message);
            const auto &previous = publication->previous_board.value;
            auto published = session.publish(previous ? &*previous : nullptr);
            if (!published)
                return failed(output_, published.error());
            return reply(kind, request::ReadPublication::op, *published);
        }
        if (const auto *board = std::get_if<request::ReadBoard>(&query)) {
            if (!positive(board->space.value_or(1)))
                return failure(output_, invalid_message);
            const auto world = session.world().read();
            const auto room = world.space_row(board->space.value_or(world.places().current));
            if (room == no_row)
                return read(request::ReadBoard::op, BoardRead{MissingBoard{}});
            auto projected = project_board(world, room, session.presentation().epoch(), {});
            if (!projected)
                return failed(output_, projected.error());
            return read(request::ReadBoard::op, BoardRead{ReadyBoard{std::move(*projected)}});
        }
        if (const auto *instances = std::get_if<request::ReadInstances>(&query)) {
            if (!admitted(*instances))
                return failure(output_, invalid_message);
            return read(request::ReadInstances::op,
                        read_instances(session.world().read(), {instances->item_ids, instances->item_uid,
                                                                instances->item_uids, instances->space}));
        }
        if (const auto *status = std::get_if<request::ReadProductionStatus>(&query)) {
            if (!positive(status->owner_item_id))
                return failure(output_, invalid_message);
            auto projected = project_status(session.world().read(), status->owner_item_id);
            if (!projected)
                return failed(output_, projected.error());
            return read(request::ReadProductionStatus::op, std::move(*projected));
        }
        if (const auto *text = std::get_if<request::ReadBoardText>(&query)) {
            if (!positive(text->space.value_or(1)))
                return failure(output_, invalid_message);
            const auto world = session.world().read();
            return read(request::ReadBoardText::op, read_board_text(world, text->space.value_or(world.places().current)));
        }
        if (const auto *inspection = std::get_if<request::InspectState>(&query)) {
            const auto *item = std::get_if<request::ItemFocus>(&inspection->focus);
            if (!item)
                return read(request::InspectState::op, Inspected{WorldInspected{session.checkpoint(true).state}});
            if (!positive(item->item_id))
                return failure(output_, invalid_message);
            auto inspected = inspect_item(session.world().read(), item->item_id);
            return read(request::InspectState::op,
                        inspected ? Inspected{ItemInspected{std::move(*inspected)}} : Inspected{MissingInspected{}});
        }
        if (const auto *validation = std::get_if<request::ValidateCheckpoint>(&query)) {
            if (auto refusal = admit_checkpoint(validation->checkpoint, session_->config()))
                return failed(output_, *refusal);
            return reply(
                kind,
                request::ValidateCheckpoint::op,
                reply::ReadReply<reply::Empty>{session_->sequence(), session_->identity_cursor(), {}}
            );
        }
        return failure(output_, unsupported_operation);
    }

    EngineReply Engine::control(std::span<const std::byte> input) {
        const auto message = body(input, reply::MessageKind::control);
        Reader reader(message);
        request::Control control;
        decode(reader, control);
        if (message.empty() || !reader.complete())
            return failure(output_, invalid_message);
        auto &session = *session_;
        constexpr auto kind = static_cast<std::uint8_t>(reply::MessageKind::control);
        const auto read = [&]<class Value>(std::uint32_t op, Value value) {
            return reply(kind, op, reply::ReadReply<Value>{session.sequence(), session.identity_cursor(), std::move(value)});
        };
        if (const auto *view = std::get_if<request::SetView>(&control)) {
            if (!admitted(*view))
                return failure(output_, invalid_message);
            const auto &detail = view->detail.value;
            if (auto refusal = session.set_view(view->view_revision, view->board_observation_revision.value,
                                                detail ? std::optional{detail->watch_id} : std::nullopt,
                                                detail ? detail->target.item_id : 0))
                return failed(output_, *refusal);
            return read(request::SetView::op, reply::ViewSelected{session.presentation().revision()});
        }
        if (const auto *consumed = std::get_if<request::ConsumePublication>(&control)) {
            const auto &presentation = session.presentation();
            const auto &navigation = consumed->navigation_sequence.value;
            if (!safe(consumed->through_sequence) || !safe(consumed->view_revision) ||
                !safe(consumed->reset_revision) || consumed->through_sequence > session.sequence() ||
                consumed->view_revision > presentation.revision() ||
                consumed->reset_revision > presentation.reset_revision() ||
                (navigation && *navigation > consumed->through_sequence))
                return failure(output_, invalid_message);
            const bool pending = session.consume_publication(consumed->through_sequence, consumed->view_revision,
                                                             consumed->reset_revision, navigation);
            return read(request::ConsumePublication::op, reply::PublicationConsumed{pending});
        }
        if (std::holds_alternative<request::ResetPublication>(control)) {
            if (auto refusal = session.reset_publication())
                return failed(output_, *refusal);
            return read(request::ResetPublication::op, reply::Empty{});
        }
        if (const auto *target = std::get_if<request::TargetInteraction>(&control)) {
            std::optional<Location> location;
            std::optional<ItemReference> occupied;
            if (target->target.value) {
                location = target->target.value->location;
                occupied = occupant(target->target.value->occupant);
            }
            session_->target_interaction(target->interaction_id, target->target_revision, location, occupied);
            return reply(static_cast<std::uint8_t>(reply::MessageKind::control), request::TargetInteraction::op,
                         reply::ReadReply<reply::Empty>{session_->sequence(), session_->identity_cursor(), {}});
        }
        return failure(output_, unsupported_operation);
    }

    EngineReply Engine::snapshot() {
        return reply(static_cast<std::uint8_t>(reply::MessageKind::snapshot), std::nullopt, session_->checkpoint(true));
    }

    EngineReply Engine::inspect() {
        return failure(output_, unsupported_operation);
    }

    std::string_view Engine::wire_format() {
        static const std::string format = "serakki-binary-3:" + typescript_protocol().hash;
        return format;
    }
} // namespace serakki::inline next
