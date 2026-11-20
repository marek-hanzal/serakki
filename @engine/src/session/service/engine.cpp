#include "session/service/engine.hpp"
#include "receipt/service/retirement.hpp"
#include "wire/service/read_interaction.hpp"
#include "wire/service/wire_input.hpp"
#include "wire/service/world_encoding.hpp"
#include "world/service/world_inspector.hpp"
#include "world_admission/service/world_admission.hpp"
#include <algorithm>
#include <bit>
#include <chrono>
#include <cmath>
#include <limits>
#include <tuple>

namespace serakki {
    namespace {
        [[noreturn]] void malformed(const char *message) {
            throw Failure(FailureCode::message, message);
        }

        void keys(
            WireValue value,
            std::initializer_list<std::string_view> allowed,
            const char *wrong = "Message fields must be objects.",
            const char *unknown = "Message contains unknown field."
        ) {
            if (!value.is_object())
                malformed(wrong);
            for (const auto entry : value) {
                const auto key = entry.key();
                if (std::ranges::find(allowed, key) == allowed.end())
                    malformed(unknown);
            }
        }

        WireValue field(
            WireValue value,
            std::string_view key,
            const char *missing = "Message is missing a required field."
        ) {
            const auto found = value.find(key);
            if (!found)
                malformed(missing);
            return *found;
        }

        std::string_view text(WireValue value) {
            if (!value.is_string())
                malformed("Message tag must be a string.");
            return value.string();
        }

        bool flag(WireValue value) {
            if (!value.is_boolean())
                malformed("Message flag must be boolean.");
            return value.boolean();
        }

        double number(WireValue value) {
            if (!value.is_number())
                malformed("Message scalar must be numeric.");
            return value.number();
        }

        Identity integer(WireValue value, bool positive = false, const char *error = nullptr) {
            if (!error)
                error = positive ? "Message identity must be positive safe integer."
                                 : "Message integer is outside safe range.";
            if (!value.is_number())
                malformed(error);
            const auto scalar = value.number();
            if (!std::isfinite(scalar) || scalar < (positive ? 1.0 : 0.0) ||
                scalar > static_cast<double>(last_identity) || std::floor(scalar) != scalar)
                malformed(error);
            return static_cast<Identity>(scalar);
        }

        template <class Operation> Operation read_operation(WireValue request) {
            const auto value = field(request, "op");
            if (!value.is_number())
                malformed("Operation code must be an unsigned byte.");
            const auto code = value.number();
            if (!(code >= 0 && code <= UINT8_MAX) || std::trunc(code) != code)
                malformed("Operation code must be an unsigned byte.");
            return static_cast<Operation>(static_cast<std::uint8_t>(code));
        }

        DefinitionId
        uid(WireValue value, const char *error = "Message definition UID must be positive u32.") {
            const auto result = integer(value, true, error);
            if (result > UINT32_MAX)
                malformed(error);
            return static_cast<DefinitionId>(result);
        }

        BoardLocation location(WireValue value, bool item = false) {
            const auto object = [&](WireValue source,
                                    std::initializer_list<std::string_view> allowed) {
                if (item)
                    keys(
                        source,
                        allowed,
                        "Item command must be an object.",
                        "Item command contains an unknown field."
                    );
                else
                    keys(source, allowed);
            };
            const auto read = [&](WireValue source, std::string_view key) -> WireValue {
                return field(
                    source,
                    key,
                    item ? "Item command is missing a required field."
                         : "Message is missing a required field."
                );
            };
            object(value, {"space", "position"});
            const auto &point = read(value, "position");
            object(point, {"x", "y"});
            return {
                integer(
                    read(value, "space"),
                    true,
                    item ? "Item command identity must be a positive safe integer." : nullptr
                ),
                integer(
                    read(point, "x"),
                    false,
                    item ? "Item command coordinate must be a safe nonnegative integer." : nullptr
                ),
                integer(
                    read(point, "y"),
                    false,
                    item ? "Item command coordinate must be a safe nonnegative integer." : nullptr
                )};
        }

        void origin(WireValue value) {
            keys(value, {"kind"});
            const auto kind = text(field(value, "kind"));
            if (kind != "tool" && kind != "board")
                malformed("Command origin must be tool or board.");
        }

        struct ItemReference {
            Identity item = 0, revision = 0;
            DefinitionId definition = 0;
            BoardLocation location;
            bool exact = false;
        };

        ItemReference reference(WireValue value) {
            const auto read = [&](std::string_view key) -> WireValue {
                return field(value, key, "Item command is missing a required field.");
            };
            ItemReference result;
            result.exact = value.contains("revision");
            if (result.exact) {
                keys(
                    value,
                    {"itemId", "revision"},
                    "Item command must be an object.",
                    "Item command contains an unknown field."
                );
                result.item = integer(
                    read("itemId"),
                    true,
                    "Item command identity must be a positive safe integer."
                );
                result.revision = integer(
                    read("revision"),
                    true,
                    "Item command identity must be a positive safe integer."
                );
            } else {
                keys(
                    value,
                    {"itemId", "itemUid", "location"},
                    "Item command must be an object.",
                    "Item command contains an unknown field."
                );
                result.item = integer(
                    read("itemId"),
                    true,
                    "Item command identity must be a positive safe integer."
                );
                result.definition =
                    uid(read("itemUid"), "Item command UID must be a positive u32 number.");
                result.location = location(read("location"), true);
            }
            return result;
        }

        ItemHandle resolve(const WorldRead &read, const ItemReference &selected) {
            const auto item = read.find_item(selected.item);
            if (selected.exact) {
                if (!item)
                    throw Failure(
                        FailureTag::item,
                        {{FailureField::item_id, selected.item}},
                        "The command Item is missing."
                    );
                if (read.revision(*item) != selected.revision)
                    throw Failure(
                        FailureTag::revision,
                        {{FailureField::entity_id, selected.item}},
                        "The Item reference is stale."
                    );
            } else if (!item || read.item_definition(*item) != selected.definition ||
                       read.location(*item) != selected.location) {
                throw Failure(
                    FailureTag::board_reference,
                    {{FailureField::item_id, selected.item}},
                    "The Item no longer has the selected identity and location."
                );
            }
            if (!item)
                throw std::logic_error("Reference admission lost its exact Item.");
            return *item;
        }

        void unheld(const WorldRead &read, ItemHandle item) {
            if (read.hold(item))
                throw Failure(
                    FailureTag::held,
                    {{FailureField::item_id, read.item_id(item)}},
                    "The Item is held by an interaction."
                );
        }

        std::optional<JobHandle> owned_job(const WorldRead &read, Identity owner, Identity id) {
            const auto job = read.find_job(id);
            return job && read.job(*job).owner == owner ? job : std::nullopt;
        }

        const CatalogSpace &geometry(const WorldRead &read, Identity space) {
            const auto room = read.find_room(space);
            if (!room) {
                std::vector<FailureReference> data;
                if (space)
                    data.emplace_back(FailureField::space, space);
                throw Failure(
                    FailureTag::space,
                    std::move(data),
                    "Space has no active Board geometry."
                );
            }
            return read.catalog().space_at(read.room_active_definition(*room));
        }
    } // namespace

    namespace {
        std::string_view ui_origin(WireValue value) {
            const auto kind = text(field(value, "kind"));
            if (kind == "tool")
                keys(value, {"kind"});
            else if (kind == "board") {
                keys(value, {"kind", "boardEpoch"});
                static_cast<void>(integer(field(value, "boardEpoch")));
            } else if (kind == "detail") {
                keys(value, {"kind", "watchId"});
                static_cast<void>(integer(field(value, "watchId")));
            } else
                malformed("Unknown UI origin kind.");
            // The common server admitted these lifetime stamps before queueing. Only
            // canonical identity/location is rechecked by a queued native operation.
            return kind;
        }

        GameView::Target ui_target(WireValue value) {
            keys(value, {"kind", "location", "occupant"});
            if (text(field(value, "kind")) != "slot")
                malformed("Interaction target requires a slot.");
            GameView::Target result{location(field(value, "location")), {}};
            const auto &occupant = field(value, "occupant");
            if (!occupant.is_null()) {
                keys(occupant, {"itemId", "itemUid"});
                result.occupant = {integer(field(occupant, "itemId"), true),
                                   uid(field(occupant, "itemUid"))};
            }
            return result;
        }

        template <typename T> const T &prepared_ui(const Prepared<T> &value) {
            if (!value)
                throw Failure(FailureCode::runtime, value.error().message);
            return *value;
        }
    } // namespace

    Engine::Engine(
        std::unique_ptr<Catalog> catalog,
        Random::Words random,
        Identity cursor,
        std::uint64_t sequence,
        bool cheats
    )
        : catalog_(std::move(catalog)), issuer_(cursor), world_(*catalog_, issuer_),
          conditions_(*catalog_), planner_(*catalog_, conditions_),
          production_(*catalog_, conditions_), movement_(*catalog_, conditions_, planner_),
          executor_(*catalog_, planner_, production_, movement_),
          simulation_(*catalog_, conditions_, planner_, executor_),
          view_(*catalog_, conditions_, movement_), random_(random), sequence_(sequence),
          cheats_(cheats), candidate_cheats_(cheats) {
    }

    Engine::Engine(std::unique_ptr<Catalog> catalog, AdmittedCheckpoint checkpoint, bool cheats)
        : catalog_(std::move(catalog)), issuer_(checkpoint.cursor),
          world_(checkpoint.world, issuer_), conditions_(*catalog_),
          planner_(*catalog_, conditions_), production_(*catalog_, conditions_),
          movement_(*catalog_, conditions_, planner_),
          executor_(*catalog_, planner_, production_, movement_),
          simulation_(*catalog_, conditions_, planner_, executor_),
          view_(*catalog_, conditions_, movement_), random_(checkpoint.random),
          sequence_(checkpoint.sequence), cheats_(cheats), candidate_cheats_(cheats) {
    }

    std::unique_ptr<Engine> Engine::create(WireValue input) try {
        keys(input, {"config", "preferences", "initial", "diagnostics"});
        const auto &preferences = field(input, "preferences");
        keys(preferences, {"simpleMode", "cheats"});
        const auto simple = flag(field(preferences, "simpleMode"));
        const auto cheats = flag(field(preferences, "cheats"));
        std::uint8_t profile = 0;
        std::size_t capacity = 0;
        if (const auto options = input.find("diagnostics"); options) {
            keys(*options, {"profile", "traceCapacity"});
            const auto level = text(field(*options, "profile"));
            if (level == "aggregate")
                profile = 1;
            else if (level == "trace")
                profile = 2;
            else if (level != "off")
                malformed("Unknown profile level.");
            if (options->contains("traceCapacity")) {
                const auto requested = integer(options->at("traceCapacity"));
                // Admitted before conversion so wide integers cannot wrap on wasm32.
                if (requested > 1048576)
                    malformed("Profile trace capacity exceeds the admitted limit.");
                capacity = static_cast<std::size_t>(requested);
            }
        }
        const auto &initial = field(input, "initial");
        const auto kind = text(field(initial, "kind"));
        auto catalog = std::make_unique<Catalog>(field(input, "config"));
        std::unique_ptr<Engine> engine;
        if (kind == "restore") {
            keys(initial, {"kind", "checkpoint"});
            auto checkpoint = WorldAdmission::checkpoint(field(initial, "checkpoint"), *catalog);
            engine.reset(new Engine(std::move(catalog), std::move(checkpoint), cheats));
        } else {
            if (kind != "new")
                malformed("Unknown initial world kind.");
            keys(initial, {"kind", "random"});
            const auto &random = field(initial, "random");
            if (!random.is_array() || random.size() != 4)
                malformed("World random state requires four u32 words.");
            Random::Words words{};
            for (std::size_t i = 0; i < words.size(); ++i) {
                const auto word = integer(random.at(i));
                if (word > UINT32_MAX)
                    malformed("Random word exceeds u32 range.");
                words[i] = static_cast<std::uint32_t>(word);
            }
            static_cast<void>(Random(words));
            engine.reset(new Engine(std::move(catalog), words, 0, 0, cheats));
        }
        engine->profile_level_ = profile;
        engine->simple_mode_ = simple;
        if (profile == 2)
            engine->profile_trace_.resize(capacity);
        return engine;
    } catch (const CatalogAdmissionError &error) {
        throw Failure(
            error.invalid_message ? FailureCode::message : FailureCode::runtime,
            error.what()
        );
    } catch (const WireShapeError &) {
        malformed("Invalid numeric Engine input.");
    } catch (const std::invalid_argument &) {
        malformed("Invalid numeric Engine input.");
    }

    void Engine::execute(WireValue request) {
        receipts_.clear();
        published_.clear();
        failure_.reset();
        result_ = std::monostate{};
        command_base_cursor_ = issuer_.cursor();
        candidate_cheats_ = cheats_;
        candidate_simple_mode_ = simple_mode_;
        retire_ui_.reset();
        start_ui_.reset();
        const bool profiling = profile_level_ != 0;
        const auto began =
            profiling ? std::chrono::steady_clock::now() : std::chrono::steady_clock::time_point{};
        try {
            keys(request, {"op", "payload", "measure"});
            if (request.contains("measure"))
                static_cast<void>(flag(request.at("measure")));
            const auto operation = read_operation<skb2::Command>(request);
            const auto &payload = field(request, "payload");
            auto candidate = random_;
            const auto original_current = world_.read().current_space();
            const auto before = world_.read().mutation_stamp();
            UndoScope command(world_.memory());
            result_ = dispatch(operation, payload, candidate);
            const auto *advance = std::get_if<AdvanceResult>(&result_);
            if (presentation_.invalidation(world_.read()) != GameView::Invalidation::none)
                if (const auto &lease = presentation_.interaction(); lease && lease->hold)
                    static_cast<void>(world_.release_hold(lease->source.id, lease->hold));
            const auto *activation = std::get_if<ActivationResult>(&result_);
            const auto *accepted = std::get_if<bool>(&result_);
            const bool ui_read_only =
                (operation == skb2::Command::ui_item_activate && activation &&
                 *activation != ActivationResult::accepted) ||
                (operation == skb2::Command::ui_interaction_start && accepted && !*accepted);
            if (!ui_read_only) {
                if (!advance)
                    world_.settle_history(original_current);
                world_.settle_construction();
                project_receipts(original_current);
            }
            const bool changed = before != world_.read().mutation_stamp() || !published_.empty() ||
                                 candidate.words() != random_.words();
            if (changed && sequence_ == last_identity)
                throw Failure(FailureCode::runtime, "Commit sequence exhausted.");
            auto presentation = presentation_.prepare(
                world_.before(command),
                world_.read(),
                receipts_,
                published_,
                sequence_ + (changed ? 1U : 0U),
                advance ? advance->steps : 0,
                catalog_->startup().current_space.uid
            );
            command.commit();
            if (changed)
                ++sequence_;
            random_ = candidate;
            cheats_ = candidate_cheats_;
            simple_mode_ = candidate_simple_mode_;
            presentation_.committed(std::move(presentation));
            if (start_ui_) {
                presentation_.started(*start_ui_);
                retire_ui_.reset();
            }
        } catch (const Failure &error) {
            failure_ = error;
        } catch (const WireShapeError &) {
            failure_.emplace(FailureCode::message, "Invalid numeric command shape.");
        } catch (const std::invalid_argument &) {
            failure_.emplace(FailureCode::message, "Invalid numeric command value.");
        } catch (const std::overflow_error &) {
            failure_.emplace(FailureCode::runtime, "Runtime identity cursor exhausted.");
        }
        if (failure_) {
            published_.clear();
            receipts_.clear();
        }
        if (retire_ui_)
            cleanup_interaction(*retire_ui_);
        if (profiling) {
            const auto elapsed =
                static_cast<std::uint64_t>(std::chrono::duration_cast<std::chrono::nanoseconds>(
                                               std::chrono::steady_clock::now() - began
                )
                                               .count());
            ++profile_calls_;
            profile_elapsed_ns_ += elapsed;
            profile_maximum_ns_ = std::max(profile_maximum_ns_, elapsed);
            if (!profile_trace_.empty())
                profile_trace_[(profile_calls_ - 1) % profile_trace_.size()] =
                    {sequence_, elapsed, issuer_.cursor(), failure_.has_value()};
        }
    }

    void Engine::cleanup_interaction(std::uint64_t id) {
        const auto lease = presentation_.interaction();
        if (lease && lease->id == id && lease->hold) {
            // A failed drop restored its hold with the ordinary command rollback.
            // Its deciding Failure stays intact while this independent release
            // commits exactly like an ordinary interaction.release operation.
            UndoScope cleanup(world_.memory());
            const auto previous = world_.read().current_space();
            if (world_.release_hold(lease->source.id, lease->hold)) {
                world_.settle_history(previous);
                world_.settle_construction();
                if (sequence_ == last_identity)
                    throw Failure(
                        FailureCode::runtime,
                        "Commit sequence exhausted during release."
                    );
                ReceiptArena empty;
                auto delta = presentation_.prepare(
                    world_.before(cleanup),
                    world_.read(),
                    empty,
                    {},
                    sequence_ + 1,
                    0,
                    catalog_->startup().current_space.uid
                );
                cleanup.commit();
                ++sequence_;
                presentation_.committed(std::move(delta));
            } else
                cleanup.commit();
        }
        presentation_.retire(id);
    }

    CommandResult
    Engine::dispatch(skb2::Command operation, WireValue payload, Random &candidate) {
        switch (operation) {
        case skb2::Command::ui_item_activate:
        case skb2::Command::ui_production_start:
        case skb2::Command::ui_production_cancel_job:
        case skb2::Command::ui_cheat_remove_item:
        case skb2::Command::ui_interaction_start:
        case skb2::Command::ui_interaction_cancel:
        case skb2::Command::ui_interaction_execute:
            return ui_dispatch(operation, payload, candidate);
        case skb2::Command::session_preferences: {
            keys(payload, {"simpleMode", "cheats"});
            candidate_simple_mode_ = flag(field(payload, "simpleMode"));
            candidate_cheats_ = flag(field(payload, "cheats"));
            if (candidate_cheats_)
                world_.acknowledge_cheats();
            return std::monostate{};
        }
        case skb2::Command::game_acknowledge_entry: {
            keys(payload, {});
            const bool fresh = !world_.read().entry_seen();
            world_.acknowledge_entry();
            return fresh;
        }
        case skb2::Command::cheat_set_speed_up: {
            keys(payload, {"enabled"});
            world_.set_speed_up(flag(field(payload, "enabled")));
            return CheatsResult{world_.read().cheats_ever_enabled(), world_.read().speed_up()};
        }
        case skb2::Command::cheat_set_world_time: {
            keys(payload, {"time"});
            const auto minutes = number(field(payload, "time"));
            if (!cheats_)
                throw Failure(FailureTag::cheat_mode, "World time requires Cheat mode.");
            const auto time = Clock::admit(minutes);
            if (!time)
                throw Failure(FailureCode::runtime, "World time is outside its admitted range.");
            world_.assign_time(*time);
            return std::monostate{};
        }
        case skb2::Command::game_start: {
            keys(payload, {});
            if (world_.read().current_space() || world_.read().item_count() ||
                world_.read().room_count())
                throw Failure(
                    FailureTag::not_empty,
                    {{FailureField::item_count, world_.read().item_count()}},
                    "The Game runtime is already initialized."
                );
            for (const auto &room : catalog_->startup().initial_spaces) {
                const auto id = world_.initialize_space(room.slot, 0);
                receipts_.append<ResetRecord>(ResetRecord{id, room.uid, true});
            }
            const auto home = world_.read().find_address(0, catalog_->startup().current_space.uid);
            if (!home)
                throw std::logic_error("Prepared startup did not initialize home.");
            world_.navigate(world_.read().room_id(*home));
            return std::monostate{};
        }
        case skb2::Command::cheat_spawn_item: {
            keys(payload, {"itemUid", "origin"});
            const auto definition = uid(field(payload, "itemUid"));
            std::optional<BoardLocation> supplied;
            if (const auto found = payload.find("origin"); found && !found->is_null())
                supplied = location(*found);
            const auto *item = catalog_->item(definition);
            if (!item)
                throw Failure(
                    FailureTag::item,
                    {{FailureField::item_uid, definition}},
                    "Cheat Item definition is missing."
                );
            if (!cheats_)
                throw Failure(FailureTag::cheat_mode, "Cheats are disabled.");
            const auto space = supplied ? supplied->space : world_.read().current_space();
            const auto &board = geometry(world_.read(), space);
            const BoardLocation anchor =
                supplied.value_or(BoardLocation{space, board.width / 2U, board.height / 2U});
            const auto room = world_.read().find_room(space);
            if (!room)
                throw std::logic_error("Admitted Board lost its room.");
            std::optional<BoardLocation> chosen;
            auto best = std::tuple{std::numeric_limits<double>::infinity(),
                                   std::uint64_t{0},
                                   std::uint64_t{0}};
            for (std::uint64_t y = 0; y < board.height; ++y) {
                auto cells = board.enabled_rows[static_cast<std::size_t>(y)] &
                             ~world_.read().occupied_row(*room, static_cast<std::uint8_t>(y));
                while (cells) {
                    const auto x = static_cast<std::uint64_t>(std::countr_zero(cells));
                    cells &= cells - 1U;
                    const auto rank = std::tuple{
                        std::abs(static_cast<double>(x) - static_cast<double>(anchor.x)) +
                            std::abs(static_cast<double>(y) - static_cast<double>(anchor.y)),
                        y,
                        x};
                    if (!chosen || rank < best) {
                        best = rank;
                        chosen = BoardLocation{space, x, y};
                    }
                }
            }
            if (!chosen)
                throw Failure(
                    FailureTag::placement,
                    {{FailureField::reason, "board:full"}},
                    "board:full"
                );
            return world_.create_item(item->slot, space, chosen->x, chosen->y);
        }
        case skb2::Command::interaction_hold: {
            const auto selected = reference(payload);
            if (selected.exact)
                malformed("Hold requires Board reference.");
            const auto item = world_.read().find_item(selected.item);
            if (!item || world_.read().item_definition(*item) != selected.definition ||
                world_.read().location(*item) != selected.location || world_.read().hold(*item))
                return std::monostate{};
            return HoldResult{selected.item, world_.acquire_hold(*item)};
        }
        case skb2::Command::interaction_release: {
            keys(payload, {"itemId", "holdId"});
            const auto item = integer(field(payload, "itemId"), true);
            const auto hold = integer(field(payload, "holdId"), true);
            static_cast<void>(world_.release_hold(item, hold));
            return std::monostate{};
        }
        case skb2::Command::cheat_remove_item: {
            keys(payload, {"origin", "item"});
            const auto &command_origin = field(payload, "origin");
            origin(command_origin);
            const auto selected = reference(field(payload, "item"));
            if ((text(field(command_origin, "kind")) == "tool") != selected.exact)
                malformed("Removal reference does not match origin.");
            if (!cheats_)
                throw Failure(FailureTag::cheat_mode, "Cheats are disabled.");
            const auto item = resolve(world_.read(), selected);
            if (!selected.exact && selected.location.space != world_.read().current_space())
                throw Failure(
                    FailureTag::board_reference,
                    {{FailureField::item_id, selected.item}},
                    "The Item is no longer in the active Space."
                );
            return retire_item(item);
        }
        case skb2::Command::studio_show_space: {
            keys(payload, {"space"});
            const auto space = integer(field(payload, "space"), true);
            if (!world_.read().find_room(space))
                throw Failure(
                    FailureTag::space,
                    {{FailureField::space, space}},
                    "The selected Space is not initialized."
                );
            world_.navigate(space);
            return std::monostate{};
        }
        case skb2::Command::studio_relocate_item: {
            keys(payload, {"itemId", "location"});
            const auto item_id = integer(field(payload, "itemId"), true);
            const auto destination = location(field(payload, "location"));
            const auto item = world_.read().find_item(item_id);
            if (!item)
                throw Failure(
                    FailureTag::item,
                    {{FailureField::item_id, item_id}},
                    "The fixture Item does not exist."
                );
            unheld(world_.read(), *item);
            auto ancestor = destination.space;
            while (const auto room = world_.read().find_room(ancestor)) {
                const auto owner = world_.read().room_owner(*room);
                if (!owner)
                    break;
                if (owner == item_id)
                    throw Failure(
                        FailureTag::placement,
                        {{FailureField::reason, "inventory:self"}},
                        "inventory:self"
                    );
                const auto parent = world_.read().find_item(owner);
                if (!parent)
                    break;
                ancestor = world_.read().location(*parent).space;
            }
            const auto &board = geometry(world_.read(), destination.space);
            const auto occupied =
                world_.read().occupant(destination.space, destination.x, destination.y);
            if (destination.x >= board.width || destination.y >= board.height ||
                !(board.enabled_rows[static_cast<std::size_t>(destination.y)] &
                  (UINT64_C(1) << destination.x)) ||
                (occupied && *occupied != *item))
                throw Failure(
                    FailureTag::placement,
                    {{FailureField::reason, "board:full"}},
                    "board:full"
                );
            const auto previous = world_.read().location(*item);
            const auto definition = world_.read().item_definition(*item);
            if (previous == destination)
                world_.revise_item(*item);
            else
                world_.relocate_item(*item, destination);
            receipts_.append<PlacementRecord>(
                PlacementRecord{item_id, item_id, definition, previous, destination}
            );
            return RelocationResult{item_id, definition, previous, destination};
        }
        case skb2::Command::studio_reset_space: {
            keys(payload, {"space", "spaceUid"});
            const auto space = integer(field(payload, "space"), true);
            const auto definition = uid(field(payload, "spaceUid"));
            const auto *board = catalog_->space(definition);
            if (!board)
                throw Failure(
                    FailureTag::space,
                    {{FailureField::space_uid, definition}},
                    "Space definition is missing."
                );
            if (!world_.read().find_room(space))
                throw Failure(
                    FailureTag::space,
                    {{FailureField::space, space}},
                    "Space instance is missing."
                );
            auto reset = world_.reset_space(space, board->slot);
            static_cast<void>(
                append_retired(receipts_, std::move(reset.retired), 0, reset.evacuated_definition)
            );
            receipts_.append<ResetRecord>(ResetRecord{space, definition});
            return std::monostate{};
        }
        case skb2::Command::production_start:
        case skb2::Command::item_activate: {
            const bool activation = operation == skb2::Command::item_activate;
            if (activation)
                keys(payload, {"origin", "item"});
            else
                keys(payload, {"origin", "ownerItemId", "productionUid"});
            origin(field(payload, "origin"));
            Identity owner_id = 0;
            DefinitionId recipe_id = 0;
            std::optional<ItemReference> selected;
            if (activation) {
                selected = reference(field(payload, "item"));
                if (selected->exact)
                    malformed("Activation requires Board reference.");
                owner_id = selected->item;
                static_cast<void>(resolve(world_.read(), *selected));
                if (selected->location.space != world_.read().current_space())
                    throw Failure(
                        FailureTag::board_reference,
                        {{FailureField::item_id, owner_id}},
                        "The Item is no longer in the active Space."
                    );
            } else {
                owner_id = integer(field(payload, "ownerItemId"), true);
                recipe_id = uid(field(payload, "productionUid"));
            }
            const auto owner = world_.read().find_item(owner_id);
            if (!owner)
                throw Failure(
                    FailureTag::item,
                    {{FailureField::item_id, owner_id}},
                    "Production owner is missing."
                );
            const auto definition = world_.read().item_definition_slot(*owner);
            auto recipe = catalog_->recipe_slot(definition, recipe_id);
            if (activation) {
                const auto &authored = catalog_->item_at(definition);
                if (!authored.production_present || authored.recipes.size() != 1)
                    throw Failure(
                        FailureTag::action_line,
                        "Action requires exactly one Production recipe."
                    );
                recipe = authored.recipes.front();
            }
            if (recipe == missing_catalog_slot)
                throw Failure(
                    FailureTag::recipe,
                    {{FailureField::item_id, owner_id}, {FailureField::production_uid, recipe_id}},
                    "Production recipe is missing."
                );
            ReadFence fence(world_.memory());
            return start_line(world_.read(fence), *owner, recipe, activation);
        }
        case skb2::Command::production_cancel_job: {
            keys(payload, {"origin", "ownerItemId", "jobId"});
            origin(field(payload, "origin"));
            const auto owner_id = integer(field(payload, "ownerItemId"), true);
            const auto job_id = integer(field(payload, "jobId"), true);
            const auto job = owned_job(world_.read(), owner_id, job_id);
            if (!job)
                return false;
            cancel_job(*job);
            return true;
        }
        case skb2::Command::simulation_advance: {
            keys(payload, {"steps"});
            const auto steps = integer(field(payload, "steps"));
            if (steps > 6000)
                malformed("Simulation advancement exceeds 6000 steps.");
            const auto before_ms = world_.read().timeline_ms();
            simulation_.advance(world_, receipts_, candidate, steps);
            return AdvanceResult{steps, world_.read().timeline_ms() - before_ms};
        }
        case skb2::Command::interaction_drop: {
            const auto command = read_drop_command(payload);
            ReadFence observation(world_.memory());
            return movement_
                .drop(world_, receipts_, command, world_.read(observation), candidate, executor_);
        }
        case skb2::Command::internal_apply_receive: {
            const auto command = read_receive_command(payload);
            ReadFence observation(world_.memory());
            return movement_.receive(
                world_,
                receipts_,
                command,
                world_.read(observation),
                candidate,
                executor_
            );
        }
        }
        throw Failure(FailureCode::operation, "Unknown native operation.");
    }

    TerminalResult Engine::retire_item(ItemHandle item) {
        const auto id = world_.read().item_id(item);
        unheld(world_.read(), item);
        const auto before = world_.read();
        const auto position = before.location(item);
        const auto definition = before.item_definition(item);
        DefinitionId viewed_definition = 0;
        if (const auto viewed = before.find_room(before.current_space()))
            viewed_definition = catalog_->space_at(before.room_active_definition(*viewed)).uid;
        receipts_.append<RetirementRecord>(RetirementRecord{id, 0, definition, position});
        auto removed = world_.retire_item_tree(item);
        const auto terminal = append_retired(receipts_, std::move(removed), id, viewed_definition);
        if (!terminal)
            throw std::logic_error("Exact retirement lost its terminal capture.");
        return TerminalResult{*terminal};
    }

    PaidJob Engine::start_line(
        const WorldRead &read,
        ItemHandle owner,
        CatalogSlot recipe,
        bool require_visible
    ) {
        const FrameFacts facts{read,
                               SelfReceipt{read, owner},
                               read.item_id(owner),
                               read.location(owner),
                               read,
                               {read.item_definition(owner), read.item_definition_slot(owner)}};
        if (require_visible) {
            const auto visible = catalog_->recipe_at(recipe).visible;
            if (visible.uid && !conditions_.evaluate(visible, facts).active)
                throw Failure(FailureTag::action_line, "The Action recipe is hidden.");
        }
        const auto started = production_.start(world_, receipts_, owner, recipe, facts);
        if (!started)
            throw start_error(started.error());
        return world_.read().job(*started);
    }

    void Engine::cancel_job(JobHandle job) {
        if (const auto cancelled = production_.cancel(world_, receipts_, job); !cancelled)
            throw Failure(
                FailureTag::held,
                {{FailureField::item_id, cancelled.error().id}},
                "The Item is held by an interaction."
            );
    }

    CommandResult
    Engine::ui_dispatch(skb2::Command operation, WireValue payload, Random &candidate) {
        switch (operation) {
        case skb2::Command::ui_item_activate: {
            keys(payload, {"origin", "item"});
            static_cast<void>(ui_origin(field(payload, "origin")));
            const auto selected = reference(field(payload, "item"));
            if (selected.exact)
                malformed("UI activation requires semantic identity.");
            const auto read = world_.read();
            const auto owner = read.find_item(selected.item);
            if (!owner || read.item_definition(*owner) != selected.definition ||
                read.location(*owner) != selected.location)
                return ActivationResult::stale;
            const auto &item = catalog_->item_at(read.item_definition_slot(*owner));
            if (prepared_ui(item.trigger) == ItemTrigger::open)
                return ActivationResult::open_detail;
            if (!item.production_present || item.recipes.size() != 1)
                return ActivationResult::open_detail;
            const auto recipe = item.recipes.front();
            ReadFence fence(world_.memory());
            const auto pinned = world_.read(fence);
            const FrameFacts facts{pinned,
                                   SelfReceipt{pinned, *owner},
                                   selected.item,
                                   pinned.location(*owner),
                                   pinned,
                                   {item.uid, item.slot}};
            const auto visible = catalog_->recipe_at(recipe).visible;
            if (visible.uid && !conditions_.evaluate(visible, facts).active)
                return ActivationResult::open_detail;
            const auto started = production_.start(world_, receipts_, *owner, recipe, facts);
            if (!started) {
                if (started.error().block == StartBlock::held)
                    throw start_error(started.error());
                return ActivationResult::open_detail;
            }
            return ActivationResult::accepted;
        }
        case skb2::Command::ui_production_start:
        case skb2::Command::ui_production_cancel_job: {
            const bool cancel = operation == skb2::Command::ui_production_cancel_job;
            if (cancel)
                keys(payload, {"origin", "ownerItemId", "ownerIdentity", "jobId"});
            else
                keys(payload, {"origin", "ownerItemId", "ownerIdentity", "productionUid"});
            if (ui_origin(field(payload, "origin")) == "tool")
                malformed("Player Line frontend requires an admitted UI origin.");
            const auto owner_id = integer(field(payload, "ownerItemId"), true);
            DefinitionId recipe_id = 0;
            std::optional<JobHandle> job;
            if (cancel) {
                job = owned_job(world_.read(), owner_id, integer(field(payload, "jobId"), true));
                if (!job)
                    return false;
                recipe_id = world_.read().job(*job).recipe;
            } else
                recipe_id = uid(field(payload, "productionUid"));
            const auto &identity = field(payload, "ownerIdentity");
            keys(identity, {"itemUid", "location"});
            const ItemReference selected{owner_id,
                                         0,
                                         uid(field(identity, "itemUid")),
                                         location(field(identity, "location")),
                                         false};
            const auto owner = resolve(world_.read(), selected);
            const auto recipe =
                catalog_->recipe_slot(world_.read().item_definition_slot(owner), recipe_id);
            ReadFence fence(world_.memory());
            const auto read = world_.read(fence);
            if (recipe == missing_catalog_slot || !view_.control_enabled(
                                                      read,
                                                      owner,
                                                      recipe,
                                                      job ? std::optional{job->id} : std::nullopt
                                                  ))
                throw Failure(
                    FailureCode::control,
                    {{FailureField::item_id, owner_id}, {FailureField::production_uid, recipe_id}},
                    "Line control is unavailable."
                );
            if (job) {
                cancel_job(*job);
                return true;
            }
            return start_line(read, owner, recipe);
        }
        case skb2::Command::ui_cheat_remove_item: {
            keys(payload, {"origin", "item"});
            const auto kind = ui_origin(field(payload, "origin"));
            const auto selected = reference(field(payload, "item"));
            if (kind == "detail" || ((kind == "tool") != selected.exact))
                malformed("Removal reference does not match its UI origin.");
            if (!cheats_)
                throw Failure(FailureTag::cheat_mode, "Cheats are disabled.");
            const auto item = resolve(world_.read(), selected);
            return retire_item(item);
        }
        case skb2::Command::ui_interaction_start: {
            keys(payload, {"interactionId", "origin", "source"});
            static_cast<void>(ui_origin(field(payload, "origin")));
            const auto id = integer(field(payload, "interactionId"));
            const auto source = reference(field(payload, "source"));
            if (source.exact)
                malformed("Interaction start requires semantic identity.");
            if (presentation_.is_retired(id))
                return false;
            if (presentation_.interaction())
                throw Failure(
                    FailureTag::interaction_busy,
                    {{FailureField::item_id, source.item}},
                    "Another interaction owns the source."
                );
            retire_ui_ = id;
            const auto owner = world_.read().find_item(source.item);
            if (!owner || world_.read().item_definition(*owner) != source.definition ||
                world_.read().location(*owner) != source.location || world_.read().hold(*owner))
                return false;
            const auto hold = world_.acquire_hold(*owner);
            if (!hold)
                return false;
            start_ui_ = GameView::Interaction{id,
                                              0,
                                              {source.item, source.definition, source.location},
                                              hold,
                                              {},
                                              GameView::Invalidation::none};
            return true;
        }
        case skb2::Command::ui_interaction_cancel: {
            keys(payload, {"interactionId"});
            const auto id = integer(field(payload, "interactionId"));
            retire_ui_ = id;
            if (const auto &value = presentation_.interaction();
                value && value->id == id && value->hold)
                static_cast<void>(world_.release_hold(value->source.id, value->hold));
            return std::monostate{};
        }
        case skb2::Command::ui_interaction_execute: {
            const auto kind = text(field(payload, "kind"));
            DropCommand command;
            if (kind == "active") {
                keys(payload, {"kind", "interactionId", "target"});
                const auto id = integer(field(payload, "interactionId"));
                retire_ui_ = id;
                const auto &value = presentation_.interaction();
                if (!value || value->id != id ||
                    value->invalidated != GameView::Invalidation::none || !value->hold)
                    throw Failure(
                        FailureTag::interaction_retired,
                        "Interaction no longer owns its source."
                    );
                const auto target = ui_target(field(payload, "target"));
                command = SemanticDropCommand{value->hold,
                                              value->source,
                                              target.location,
                                              target.occupant};
            } else if (kind == "semantic") {
                keys(payload, {"kind", "origin", "source", "target"});
                static_cast<void>(ui_origin(field(payload, "origin")));
                const auto source = field(payload, "source");
                command = read_semantic_drop_command(source, field(payload, "target"));
            } else if (kind == "exact")
                command = read_drop_command(payload);
            else
                malformed("Unknown interaction execution kind.");
            ReadFence fence(world_.memory());
            return movement_
                .drop(world_, receipts_, command, world_.read(fence), candidate, executor_);
        }
        default:
            throw Failure(FailureCode::operation, "Unknown native UI operation.");
        }
    }

    void Engine::append_snapshot(BinaryReplyWriter &output, CheckpointMode mode) const {
        output.begin_value();
        output.object(4);
        output.text("sequence");
        output.integer_value(sequence_);
        output.text("identityCursor");
        output.integer_value(issuer_.cursor());
        output.text("random");
        output.array(random_.words().size());
        for (const auto word : random_.words())
            output.integer_value(word);
        output.text("state");
        append_world_state(output, world_.read(), mode);
    }

    void Engine::append_session_view(BinaryReplyWriter &output, const WorldRead &read) const {
        DefinitionId definition = 0;
        if (const auto room = read.find_room(read.current_space()))
            definition = catalog_->space_at(read.room_active_definition(*room)).uid;
        output.object(6);
        output.field("worldTime", read.time().minutes());
        output.field("currentSpace", read.current_space());
        output.field("currentSpaceUid", definition);
        if (read.playlist())
            output.field("currentPlaylistUid", read.playlist());
        else
            output.field("currentPlaylistUid", nullptr);
        output.field("entrySeen", read.entry_seen());
        output.text("cheats");
        output.object(3);
        output.field("enabled", cheats_);
        output.field("everEnabled", read.cheats_ever_enabled());
        output.field("speedUpGameplay", read.speed_up());
    }

    void Engine::append_context(BinaryReplyWriter &output, const WorldRead &read) const {
        output.begin_value();
        output.object(7);
        output.field("readSequence", sequence_);
        output.field("identityCursor", issuer_.cursor());
        output.field("hasBoardFacts", presentation_.has_board_facts());
        output.text("session");
        append_session_view(output, read);
        output.field("boardEpoch", presentation_.epoch());
        output.text("detail");
        presentation_.append_detail_context(output);
        output.text("population");
        output.object(3);
        output.field("items", read.item_count());
        output.field("jobs", read.job_count());
        output.field("initializedSpaces", read.room_count());
    }

    void Engine::begin_read_reply(BinaryReplyWriter &output) const {
        output.begin_value();
        output.object(3);
        output.field("readSequence", sequence_);
        output.field("identityCursor", issuer_.cursor());
        output.text("value");
    }
    void Engine::append_query(WireValue request, BinaryReplyWriter &output) try {
        keys(request, {"op", "payload"});
        const auto operation = read_operation<skb2::Query>(request);
        const auto payload = field(request, "payload");
        if (operation == skb2::Query::checkpoint_save) {
            keys(payload, {});
            append_snapshot(output, CheckpointMode::durable);
            return;
        }
        ReadFence fence(world_.memory());
        const auto read = world_.read(fence);
        if (operation == skb2::Query::publication_context) {
            keys(payload, {});
            append_context(output, read);
            return;
        }
        if (operation == skb2::Query::publication_read) {
            keys(payload, {"previousBoard"});
            const auto previous_value = field(payload, "previousBoard");
            std::optional<Presentation::ObservedBoard> previous;
            if (!previous_value.is_null()) {
                previous.emplace(
                    Presentation::ObservedBoard{integer(field(previous_value, "boardEpoch")),
                                                integer(field(previous_value, "space"), true),
                                                {}}
                );
                const auto actors = field(previous_value, "actors");
                if (!actors.is_array())
                    malformed("Previous Board actors must be an array.");
                previous->actors.reserve(actors.size());
                for (const auto actor : actors) {
                    if (!actor.is_array() || actor.size() != 3)
                        malformed(
                            "Previous Board actor requires an ID, Item UID and material UID."
                        );
                    previous->actors.push_back(
                        {integer(actor.at(0), true), uid(actor.at(1)), uid(actor.at(2))}
                    );
                }
            }
            output.begin_value();
            output.object(7);
            output.field("readSequence", sequence_);
            output.field("viewRevision", presentation_.revision());
            output.field("simulationStep", presentation_.steps());
            output.field("reset", presentation_.reset_pending());
            output.field("resetRevision", presentation_.reset_revision());
            output.text("liveCurrentSpaceChanged");
            if (const auto navigation = presentation_.navigation()) {
                output.object(1);
                output.field("sequence", *navigation);
            } else
                output.null_value();
            output.text("view");
            presentation_.append_projection(
                output,
                view_,
                read,
                previous ? &*previous : nullptr,
                simple_mode_
            );
            return;
        }
        begin_read_reply(output);
        switch (operation) {
        case skb2::Query::board_read: {
            keys(payload, {"space"});
            const auto space = payload.contains("space") ? integer(payload.at("space"), true)
                                                         : read.current_space();
            const auto found = read.find_room(space).has_value();
            output.object(found ? 2U : 1U);
            output.field("kind", found ? "ready" : "not-found");
            if (found) {
                output.text("board");
                GameView::append_board(output, view_.board(read, space), presentation_.epoch());
            }
            break;
        }
        case skb2::Query::studio_instances: {
            keys(payload, {"itemIds", "itemUid", "itemUids", "space"});
            GameView::InstanceFilter filters;
            const auto identities = [&](const char *key, auto &output_values, auto admit) {
                if (const auto values = payload.find(key)) {
                    if (!values->is_array() || values->empty() || values->size() > 200)
                        malformed("Instance filter requires one through 200 identities.");
                    output_values.reserve(values->size());
                    for (const auto value : *values)
                        output_values.push_back(admit(value));
                }
            };
            identities("itemIds", filters.items, [](WireValue value) {
                return integer(value, true);
            });
            identities("itemUids", filters.definitions, [](WireValue value) {
                return uid(value);
            });
            if (const auto definition = payload.find("itemUid"))
                filters.definition = uid(*definition);
            if (const auto space = payload.find("space"))
                filters.space = integer(*space, true);
            view_.append_instances(output, read, filters);
            break;
        }
        case skb2::Query::studio_production_status: {
            keys(payload, {"ownerItemId"});
            view_.append_production_status(
                output,
                read,
                integer(field(payload, "ownerItemId"), true)
            );
            break;
        }
        case skb2::Query::studio_board_text: {
            keys(payload, {"space"});
            const auto space = payload.contains("space") ? integer(payload.at("space"), true)
                                                         : read.current_space();
            view_.append_board_text(output, read, space);
            break;
        }
        case skb2::Query::studio_inspect_state: {
            keys(payload, {"focus"});
            const auto focus = field(payload, "focus");
            const auto kind = text(field(focus, "kind"));
            if (kind == "world") {
                keys(focus, {"kind"});
                output.object(2);
                output.field("kind", "world");
                output.text("value");
                append_world_state(output, read);
            } else {
                if (kind != "item")
                    malformed("Unknown diagnostic focus.");
                keys(focus, {"kind", "itemId"});
                view_.append_inspection(output, read, integer(field(focus, "itemId"), true));
            }
            break;
        }
        case skb2::Query::checkpoint_validate: {
            keys(payload, {"checkpoint"});
            static_cast<void>(WorldAdmission::checkpoint(field(payload, "checkpoint"), *catalog_));
            output.object(0);
            break;
        }
        default:
            throw Failure(FailureCode::operation, "Unknown native query.");
        }
    } catch (const WireShapeError &) {
        malformed("Invalid native query shape.");
    } catch (const std::invalid_argument &) {
        malformed("Invalid native query value.");
    }
    void Engine::append_control(WireValue request, BinaryReplyWriter &output) try {
        keys(request, {"op", "payload"});
        const auto operation = read_operation<skb2::Control>(request);
        const auto &payload = field(request, "payload");
        std::variant<std::monostate, std::uint64_t, bool> reply;
        switch (operation) {
        case skb2::Control::view_set: {
            keys(payload, {"viewRevision", "boardObservationRevision", "detail"});
            const auto revision = integer(field(payload, "viewRevision"));
            std::optional<std::uint64_t> observation, watch;
            Identity target = 0;
            const auto &board = field(payload, "boardObservationRevision");
            if (!board.is_null()) {
                observation = integer(board);
                if (*observation > revision)
                    malformed("Board observation exceeds its view revision.");
            }
            const auto &detail = field(payload, "detail");
            if (!detail.is_null()) {
                keys(detail, {"watchId", "target"});
                watch = integer(field(detail, "watchId"));
                const auto &selected = field(detail, "target");
                keys(selected, {"kind", "itemId"});
                if (text(field(selected, "kind")) != "instance")
                    malformed("Unknown Detail selection.");
                target = integer(field(selected, "itemId"), true);
            }
            presentation_.set_selection(revision, observation, watch, target, sequence_);
            reply = presentation_.revision();
            break;
        }
        case skb2::Control::interaction_target: {
            keys(payload, {"interactionId", "targetRevision", "target"});
            const auto id = integer(field(payload, "interactionId"));
            const auto revision = integer(field(payload, "targetRevision"));
            const auto &target = field(payload, "target");
            presentation_.target(
                id,
                revision,
                target.is_null() ? std::nullopt : std::optional{ui_target(target)}
            );
            break;
        }
        case skb2::Control::publication_consume: {
            keys(
                payload,
                {"throughSequence", "viewRevision", "resetRevision", "navigationSequence"}
            );
            const auto through = integer(field(payload, "throughSequence"));
            const auto revision = integer(field(payload, "viewRevision"));
            const auto reset = integer(field(payload, "resetRevision"));
            if (through > sequence_ || revision > presentation_.revision() ||
                reset > presentation_.reset_revision())
                malformed("Publication receipt exceeds the native presentation.");
            const auto &navigation = field(payload, "navigationSequence");
            const auto selected =
                navigation.is_null() ? std::nullopt : std::optional{integer(navigation)};
            if (selected && *selected > through)
                malformed("Navigation receipt exceeds publication sequence.");
            presentation_.consume(through, revision, reset, selected);
            reply = presentation_.pending();
            break;
        }
        case skb2::Control::publication_reset: {
            keys(payload, {});
            presentation_.reset();
            break;
        }
        default:
            throw Failure(FailureCode::operation, "Unknown native presentation control.");
        }
        begin_read_reply(output);
        output.object(std::holds_alternative<std::monostate>(reply) ? 0U : 1U);
        if (const auto *revision = std::get_if<std::uint64_t>(&reply))
            output.field("viewRevision", *revision);
        else if (const auto *pending = std::get_if<bool>(&reply))
            output.field("pending", *pending);
    } catch (const WireShapeError &) {
        malformed("Invalid native presentation shape.");
    } catch (const std::invalid_argument &) {
        malformed("Invalid native presentation value.");
    }

    void Engine::append_world_inspection(BinaryReplyWriter &output) const {
        std::optional<Failure> integrity_error;
        try {
            WorldInspector::inspect(world_);
        } catch (const Failure &error) {
            // New-world defaults may deliberately await the first command's full
            // admission. Explicit inspection cannot move that failure into creation.
            integrity_error = error;
        }
        output.begin_value();
        output.object(integrity_error ? 3U : 2U);
        output.field("engine", "engine");
        output.field("worldIntegrity", !integrity_error);
        if (integrity_error) {
            output.text("worldIntegrityError");
            output.failure(*integrity_error);
        }
    }

    void Engine::append_diagnostics(BinaryReplyWriter &output) const {
        const auto memory = world_.memory().diagnostics();
        const auto read = world_.read();
        output.begin_value();
        output.object(8);
        output.field("engine", "engine");
        output.text("storage");
        output.object(3);
        output.field("items", read.item_count());
        output.field("spaces", read.room_count());
        output.field("jobs", read.job_count());
        output.text("lastCommand");
        output.object(5);
        output.field("sequence", sequence_);
        output.field("identityCursor", issuer_.cursor());
        output.field("failed", failure_.has_value());
        output.field("events", published_.size());
        output.text("error");
        if (failure_)
            output.failure(*failure_);
        else
            output.null_value();
        output.text("pages");
        output.object(6);
        output.field("current", memory.current_pages);
        output.field("live", memory.live_pages);
        output.field("peakLive", memory.peak_live_pages);
        output.field("clones", memory.page_clones);
        output.field("allocationRequests", memory.allocation_requests);
        output.field("guardLanes", memory.guard_lanes);
        output.text("operations");
        output.array(1);
        output.object(5);
        output.field("operation", "command");
        output.field("calls", profile_calls_);
        output.field("elapsedNs", profile_elapsed_ns_);
        output.field("maximumNs", profile_maximum_ns_);
        output.field("workUnits", profile_calls_);
        const auto count = std::min<std::uint64_t>(profile_calls_, profile_trace_.size());
        output.text("records");
        output.array(static_cast<std::size_t>(count));
        for (std::uint64_t i = 0; i < count; ++i) {
            const auto index = profile_calls_ <= profile_trace_.size()
                                   ? i
                                   : (profile_calls_ + i) % profile_trace_.size();
            const auto &record = profile_trace_[static_cast<std::size_t>(index)];
            output.object(4);
            output.field("sequence", record.sequence);
            output.field("identityCursor", record.cursor);
            output.field("elapsedNs", record.elapsed_ns);
            output.field("failed", record.failed);
        }
        output.field(
            "overwrittenRecords",
            profile_trace_.empty() || profile_calls_ <= profile_trace_.size()
                ? 0
                : profile_calls_ - profile_trace_.size()
        );
        const auto last = output.last_completed();
        output.text("output");
        output.object(3);
        output.field("lastCompletedBytes", last.bytes);
        output.field("lastCompletedCapacity", last.capacity);
        output.field("lastCompletedGrowths", last.growths);
    }
} // namespace serakki
