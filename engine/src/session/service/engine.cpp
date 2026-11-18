#include "session/service/engine.hpp"
#include "receipt/service/retirement.hpp"
#include "wire/service/read_interaction.hpp"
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
using Json = nlohmann::ordered_json;
[[noreturn]] void malformed(const char *message) { throw Failure(FailureCode::message, message); }
void keys(const Json &value, std::initializer_list<std::string_view> allowed,
          const char *wrong = "Message fields must be objects.",
          const char *unknown = "Message contains unknown field.") {
    if (!value.is_object())
        malformed(wrong);
    for (const auto &[key, ignored] : value.items()) {
        static_cast<void>(ignored);
        if (std::ranges::find(allowed, key) == allowed.end())
            malformed(unknown);
    }
}
const Json &field(const Json &value, std::string_view key,
                  const char *missing = "Message is missing a required field.") {
    const auto found = value.find(key);
    if (found == value.end())
        malformed(missing);
    return *found;
}
std::string_view text(const Json &value) {
    if (!value.is_string())
        malformed("Message tag must be a string.");
    return value.get_ref<const std::string &>();
}
bool flag(const Json &value) {
    if (!value.is_boolean())
        malformed("Message flag must be boolean.");
    return value.get<bool>();
}
double number(const Json &value) {
    if (!value.is_number())
        malformed("Message scalar must be numeric.");
    return value.get<double>();
}
Identity integer(const Json &value, bool positive = false, const char *error = nullptr) {
    if (!error)
        error = positive ? "Message identity must be positive safe integer."
                         : "Message integer is outside safe range.";
    if (!value.is_number())
        malformed(error);
    const auto scalar = value.get<double>();
    if (!std::isfinite(scalar) || scalar < (positive ? 1.0 : 0.0) ||
        scalar > static_cast<double>(last_identity) || std::floor(scalar) != scalar)
        malformed(error);
    return static_cast<Identity>(scalar);
}
DefinitionId uid(const Json &value,
                 const char *error = "Message definition UID must be positive u32.") {
    const auto result = integer(value, true, error);
    if (result > UINT32_MAX)
        malformed(error);
    return static_cast<DefinitionId>(result);
}
BoardLocation location(const Json &value, bool item = false) {
    const auto object = [&](const Json &source, std::initializer_list<std::string_view> allowed) {
        if (item)
            keys(source, allowed, "Item command must be an object.",
                 "Item command contains an unknown field.");
        else
            keys(source, allowed);
    };
    const auto read = [&](const Json &source, std::string_view key) -> const Json & {
        return field(source, key,
                     item ? "Item command is missing a required field."
                          : "Message is missing a required field.");
    };
    object(value, {"space", "position"});
    const auto &point = read(value, "position");
    object(point, {"x", "y"});
    return {
        integer(read(value, "space"), true,
                item ? "Item command identity must be a positive safe integer." : nullptr),
        integer(read(point, "x"), false,
                item ? "Item command coordinate must be a safe nonnegative integer." : nullptr),
        integer(read(point, "y"), false,
                item ? "Item command coordinate must be a safe nonnegative integer." : nullptr)};
}
void origin(const Json &value) {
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
ItemReference reference(const Json &value) {
    const auto read = [&](std::string_view key) -> const Json & {
        return field(value, key, "Item command is missing a required field.");
    };
    ItemReference result;
    result.exact = value.contains("revision");
    if (result.exact) {
        keys(value, {"itemId", "revision"}, "Item command must be an object.",
             "Item command contains an unknown field.");
        result.item =
            integer(read("itemId"), true, "Item command identity must be a positive safe integer.");
        result.revision = integer(read("revision"), true,
                                  "Item command identity must be a positive safe integer.");
    } else {
        keys(value, {"itemId", "itemUid", "location"}, "Item command must be an object.",
             "Item command contains an unknown field.");
        result.item =
            integer(read("itemId"), true, "Item command identity must be a positive safe integer.");
        result.definition = uid(read("itemUid"), "Item command UID must be a positive u32 number.");
        result.location = location(read("location"), true);
    }
    return result;
}
ItemHandle resolve(const WorldRead &read, const ItemReference &selected) {
    const auto item = read.find_item(selected.item);
    if (selected.exact) {
        if (!item)
            throw Failure(FailureTag::item, {{"itemId", selected.item}},
                          "The command Item is missing.");
        if (read.revision(*item) != selected.revision)
            throw Failure(FailureTag::revision, {{"entityId", selected.item}},
                          "The Item reference is stale.");
    } else if (!item || read.item_definition(*item) != selected.definition ||
               read.location(*item) != selected.location) {
        throw Failure(FailureTag::board_reference, {{"itemId", selected.item}},
                      "The Item no longer has the selected identity and location.");
    }
    if (!item)
        throw std::logic_error("Reference admission lost its exact Item.");
    return *item;
}
void unheld(const WorldRead &read, ItemHandle item) {
    if (read.hold(item))
        throw Failure(FailureTag::held, {{"itemId", read.item_id(item)}},
                      "The Item is held by an interaction.");
}
const CatalogSpace &geometry(const WorldRead &read, Identity space) {
    const auto room = read.find_room(space);
    if (!room) {
        auto data = Json::object();
        if (space)
            data["space"] = space;
        throw Failure(FailureTag::space, std::move(data), "Space has no active Board geometry.");
    }
    return read.catalog().space_at(read.room_active_definition(*room));
}
} // namespace

namespace {
std::string_view ui_origin(const Json &value) {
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
GameView::Target ui_target(const Json &value) {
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

Engine::Engine(std::unique_ptr<Catalog> catalog, Random::Words random, Identity cursor,
               std::uint64_t sequence, bool cheats)
    : catalog_(std::move(catalog)), issuer_(cursor), world_(*catalog_, issuer_),
      conditions_(*catalog_), planner_(*catalog_, conditions_), production_(*catalog_, conditions_),
      movement_(*catalog_, conditions_, planner_),
      executor_(*catalog_, planner_, production_, movement_),
      simulation_(*catalog_, conditions_, planner_, executor_),
      view_(*catalog_, conditions_, movement_), random_(random), sequence_(sequence),
      cheats_(cheats), candidate_cheats_(cheats) {}
Engine::Engine(std::unique_ptr<Catalog> catalog, AdmittedCheckpoint checkpoint, bool cheats)
    : catalog_(std::move(catalog)), issuer_(checkpoint.cursor), world_(checkpoint.world, issuer_),
      conditions_(*catalog_), planner_(*catalog_, conditions_), production_(*catalog_, conditions_),
      movement_(*catalog_, conditions_, planner_),
      executor_(*catalog_, planner_, production_, movement_),
      simulation_(*catalog_, conditions_, planner_, executor_),
      view_(*catalog_, conditions_, movement_), random_(checkpoint.random),
      sequence_(checkpoint.sequence), cheats_(cheats), candidate_cheats_(cheats) {}

std::unique_ptr<Engine> Engine::create(const Json &input) try {
    keys(input, {"config", "preferences", "initial", "diagnostics"});
    const auto &preferences = field(input, "preferences");
    keys(preferences, {"simpleMode", "cheats"});
    const auto simple = flag(field(preferences, "simpleMode"));
    const auto cheats = flag(field(preferences, "cheats"));
    std::uint8_t profile = 0;
    std::size_t capacity = 0;
    if (const auto options = input.find("diagnostics"); options != input.end()) {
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
    throw Failure(error.invalid_message ? FailureCode::message : FailureCode::runtime,
                  error.what());
} catch (const Json::exception &) {
    malformed("Invalid numeric Engine input.");
} catch (const std::invalid_argument &) {
    malformed("Invalid numeric Engine input.");
}

void Engine::execute(const Json &request) {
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
        const auto operation = text(field(request, "op"));
        const auto &payload = field(request, "payload");
        auto candidate = random_;
        const auto original_current = world_.read().current_space();
        const auto before = world_.read().mutation_stamp();
        UndoScope command(world_.memory());
        result_ = dispatch(operation, payload, candidate);
        if (presentation_.invalidation(world_.read()) != GameView::Invalidation::none)
            if (const auto &lease = presentation_.interaction(); lease && lease->hold)
                static_cast<void>(world_.release_hold(lease->source.id, lease->hold));
        const auto *activation = std::get_if<ActivationResult>(&result_);
        const auto *accepted = std::get_if<bool>(&result_);
        const bool ui_read_only = (operation == "ui.item.activate" && activation &&
                                   *activation != ActivationResult::accepted) ||
                                  (operation == "ui.interaction.start" && accepted && !*accepted);
        if (!ui_read_only) {
            if (operation != "simulation.advance")
                world_.settle_history(original_current);
            world_.settle_construction();
            project_receipts(original_current);
        }
        const bool changed = before != world_.read().mutation_stamp() || !published_.empty() ||
                             candidate.words() != random_.words();
        if (changed && sequence_ == last_identity)
            throw Failure(FailureCode::runtime, "Commit sequence exhausted.");
        const auto steps = operation == "simulation.advance" ? integer(field(payload, "steps")) : 0;
        auto presentation = presentation_.prepare(world_.before(command), world_.read(), receipts_,
                                                  published_, sequence_ + (changed ? 1U : 0U),
                                                  steps, catalog_->startup().current_space.uid);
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
    } catch (const Json::exception &) {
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
                                           std::chrono::steady_clock::now() - began)
                                           .count());
        ++profile_calls_;
        profile_elapsed_ns_ += elapsed;
        profile_maximum_ns_ = std::max(profile_maximum_ns_, elapsed);
        if (!profile_trace_.empty())
            profile_trace_[(profile_calls_ - 1) % profile_trace_.size()] = {
                sequence_, elapsed, issuer_.cursor(), failure_.has_value()};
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
                throw Failure(FailureCode::runtime, "Commit sequence exhausted during release.");
            ReceiptArena empty;
            auto delta =
                presentation_.prepare(world_.before(cleanup), world_.read(), empty, {},
                                      sequence_ + 1, 0, catalog_->startup().current_space.uid);
            cleanup.commit();
            ++sequence_;
            presentation_.committed(std::move(delta));
        } else
            cleanup.commit();
    }
    presentation_.retire(id);
}

CommandResult Engine::dispatch(std::string_view operation, const Json &payload, Random &candidate) {
    if (operation.starts_with("ui."))
        return ui_dispatch(operation, payload, candidate);
    if (operation == "session.preferences") {
        keys(payload, {"simpleMode", "cheats"});
        candidate_simple_mode_ = flag(field(payload, "simpleMode"));
        candidate_cheats_ = flag(field(payload, "cheats"));
        if (candidate_cheats_)
            world_.acknowledge_cheats();
        return std::monostate{};
    }
    if (operation == "game.acknowledgeEntry") {
        keys(payload, {});
        const bool fresh = !world_.read().entry_seen();
        world_.acknowledge_entry();
        return fresh;
    }
    if (operation == "cheat.setSpeedUp") {
        keys(payload, {"enabled"});
        world_.set_speed_up(flag(field(payload, "enabled")));
        return CheatsResult{world_.read().cheats_ever_enabled(), world_.read().speed_up()};
    }
    if (operation == "cheat.setWorldTime") {
        keys(payload, {"time"});
        const auto minutes = number(field(payload, "time"));
        if (!cheats_)
            throw Failure(FailureTag::cheat_mode, Json::object(),
                          "World time requires Cheat mode.");
        const auto time = Clock::admit(minutes);
        if (!time)
            throw Failure(FailureCode::runtime, "World time is outside its admitted range.");
        world_.assign_time(*time);
        return std::monostate{};
    }
    if (operation == "game.start") {
        keys(payload, {});
        if (world_.read().current_space() || world_.read().item_count() ||
            world_.read().room_count())
            throw Failure(FailureTag::not_empty, {{"itemCount", world_.read().item_count()}},
                          "The Game runtime is already initialized.");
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
    if (operation == "cheat.spawnItem") {
        keys(payload, {"itemUid", "origin"});
        const auto definition = uid(field(payload, "itemUid"));
        std::optional<BoardLocation> supplied;
        if (const auto found = payload.find("origin"); found != payload.end() && !found->is_null())
            supplied = location(*found);
        const auto *item = catalog_->item(definition);
        if (!item)
            throw Failure(FailureTag::item, {{"itemUid", definition}},
                          "Cheat Item definition is missing.");
        if (!cheats_)
            throw Failure(FailureTag::cheat_mode, Json::object(), "Cheats are disabled.");
        const auto space = supplied ? supplied->space : world_.read().current_space();
        const auto &board = geometry(world_.read(), space);
        const BoardLocation anchor =
            supplied.value_or(BoardLocation{space, board.width / 2U, board.height / 2U});
        const auto room = world_.read().find_room(space);
        if (!room)
            throw std::logic_error("Admitted Board lost its room.");
        std::optional<BoardLocation> chosen;
        auto best =
            std::tuple{std::numeric_limits<double>::infinity(), std::uint64_t{0}, std::uint64_t{0}};
        for (std::uint64_t y = 0; y < board.height; ++y) {
            auto cells = board.enabled_rows[static_cast<std::size_t>(y)] &
                         ~world_.read().occupied_row(*room, static_cast<std::uint8_t>(y));
            while (cells) {
                const auto x = static_cast<std::uint64_t>(std::countr_zero(cells));
                cells &= cells - 1U;
                const auto rank =
                    std::tuple{std::abs(static_cast<double>(x) - static_cast<double>(anchor.x)) +
                                   std::abs(static_cast<double>(y) - static_cast<double>(anchor.y)),
                               y, x};
                if (!chosen || rank < best) {
                    best = rank;
                    chosen = BoardLocation{space, x, y};
                }
            }
        }
        if (!chosen)
            throw Failure(FailureTag::placement, {{"reason", "board:full"}}, "board:full");
        return world_.create_item(item->slot, space, chosen->x, chosen->y);
    }
    if (operation == "interaction.hold") {
        const auto selected = reference(payload);
        if (selected.exact)
            malformed("Hold requires Board reference.");
        const auto item = world_.read().find_item(selected.item);
        if (!item || world_.read().item_definition(*item) != selected.definition ||
            world_.read().location(*item) != selected.location || world_.read().hold(*item))
            return std::monostate{};
        return HoldResult{selected.item, world_.acquire_hold(*item)};
    }
    if (operation == "interaction.release") {
        keys(payload, {"itemId", "holdId"});
        const auto item = integer(field(payload, "itemId"), true);
        const auto hold = integer(field(payload, "holdId"), true);
        static_cast<void>(world_.release_hold(item, hold));
        return std::monostate{};
    }
    if (operation == "cheat.removeItem") {
        keys(payload, {"origin", "item"});
        const auto &command_origin = field(payload, "origin");
        origin(command_origin);
        const auto selected = reference(field(payload, "item"));
        if ((text(field(command_origin, "kind")) == "tool") != selected.exact)
            malformed("Removal reference does not match origin.");
        if (!cheats_)
            throw Failure(FailureTag::cheat_mode, Json::object(), "Cheats are disabled.");
        const auto item = resolve(world_.read(), selected);
        if (!selected.exact && selected.location.space != world_.read().current_space())
            throw Failure(FailureTag::board_reference, {{"itemId", selected.item}},
                          "The Item is no longer in the active Space.");
        unheld(world_.read(), item);
        const auto before = world_.read();
        const auto position = before.location(item);
        const auto definition = before.item_definition(item);
        DefinitionId viewed_definition = 0;
        if (const auto viewed = before.find_room(before.current_space()))
            viewed_definition = catalog_->space_at(before.room_active_definition(*viewed)).uid;
        receipts_.append<RetirementRecord>(
            RetirementRecord{selected.item, 0, definition, position});
        auto removed = world_.retire_item_tree(item);
        const auto terminal =
            append_retired(receipts_, std::move(removed), selected.item, viewed_definition);
        if (!terminal)
            throw std::logic_error("Exact retirement lost its terminal capture.");
        return TerminalResult{*terminal};
    }
    if (operation == "studio.showSpace") {
        keys(payload, {"space"});
        const auto space = integer(field(payload, "space"), true);
        if (!world_.read().find_room(space))
            throw Failure(FailureTag::space, {{"space", space}},
                          "The selected Space is not initialized.");
        world_.navigate(space);
        return std::monostate{};
    }
    if (operation == "studio.relocateItem") {
        keys(payload, {"itemId", "location"});
        const auto item_id = integer(field(payload, "itemId"), true);
        const auto destination = location(field(payload, "location"));
        const auto item = world_.read().find_item(item_id);
        if (!item)
            throw Failure(FailureTag::item, {{"itemId", item_id}},
                          "The fixture Item does not exist.");
        unheld(world_.read(), *item);
        auto ancestor = destination.space;
        while (const auto room = world_.read().find_room(ancestor)) {
            const auto owner = world_.read().room_owner(*room);
            if (!owner)
                break;
            if (owner == item_id)
                throw Failure(FailureTag::placement, {{"reason", "inventory:self"}},
                              "inventory:self");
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
            throw Failure(FailureTag::placement, {{"reason", "board:full"}}, "board:full");
        const auto previous = world_.read().location(*item);
        const auto definition = world_.read().item_definition(*item);
        if (previous == destination)
            world_.revise_item(*item);
        else
            world_.relocate_item(*item, destination);
        receipts_.append<PlacementRecord>(
            PlacementRecord{item_id, item_id, definition, previous, destination});
        return RelocationResult{item_id, definition, previous, destination};
    }
    if (operation == "studio.resetSpace") {
        keys(payload, {"space", "spaceUid"});
        const auto space = integer(field(payload, "space"), true);
        const auto definition = uid(field(payload, "spaceUid"));
        const auto *board = catalog_->space(definition);
        if (!board)
            throw Failure(FailureTag::space, {{"spaceUid", definition}},
                          "Space definition is missing.");
        if (!world_.read().find_room(space))
            throw Failure(FailureTag::space, {{"space", space}}, "Space instance is missing.");
        auto reset = world_.reset_space(space, board->slot);
        static_cast<void>(
            append_retired(receipts_, std::move(reset.retired), 0, reset.evacuated_definition));
        receipts_.append<ResetRecord>(ResetRecord{space, definition});
        return std::monostate{};
    }
    if (operation == "production.start" || operation == "item.activate") {
        const bool activation = operation == "item.activate";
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
                throw Failure(FailureTag::board_reference, {{"itemId", owner_id}},
                              "The Item is no longer in the active Space.");
        } else {
            owner_id = integer(field(payload, "ownerItemId"), true);
            recipe_id = uid(field(payload, "productionUid"));
        }
        const auto owner = world_.read().find_item(owner_id);
        if (!owner)
            throw Failure(FailureTag::item, {{"itemId", owner_id}}, "Production owner is missing.");
        const auto definition = world_.read().item_definition_slot(*owner);
        auto recipe = catalog_->recipe_slot(definition, recipe_id);
        if (activation) {
            const auto &authored = catalog_->item_at(definition);
            if (!authored.production_present || authored.recipes.size() != 1)
                throw Failure(FailureTag::action_line, Json::object(),
                              "Action requires exactly one Production recipe.");
            recipe = authored.recipes.front();
        }
        if (recipe == missing_catalog_slot)
            throw Failure(FailureTag::recipe, {{"itemId", owner_id}, {"productionUid", recipe_id}},
                          "Production recipe is missing.");
        ReadFence fence(world_.memory());
        const auto pinned = world_.read(fence);
        const FrameFacts facts{pinned,   SelfReceipt{pinned, *owner},
                               owner_id, pinned.location(*owner),
                               pinned,   {pinned.item_definition(*owner), definition}};
        if (activation) {
            const auto visible = catalog_->recipe_at(recipe).visible;
            if (visible.uid && !conditions_.evaluate(visible, facts).active)
                throw Failure(FailureTag::action_line, Json::object(),
                              "The Action recipe is hidden.");
        }
        const auto started = production_.start(world_, receipts_, *owner, recipe, facts);
        if (!started)
            throw start_error(started.error());
        return world_.read().job(*started);
    }
    if (operation == "production.cancelJob") {
        keys(payload, {"origin", "ownerItemId", "jobId"});
        origin(field(payload, "origin"));
        const auto owner_id = integer(field(payload, "ownerItemId"), true);
        const auto job_id = integer(field(payload, "jobId"), true);
        const auto job = world_.read().find_job(job_id);
        if (!job || world_.read().job(*job).owner != owner_id)
            return false;
        const auto owner = world_.read().find_item(owner_id);
        if (!owner)
            throw std::logic_error("A paid Job lost its live owner.");
        unheld(world_.read(), *owner);
        const auto value = world_.read().job(*job);
        const auto space = world_.read().location(*owner).space;
        const auto definition = world_.read().item_definition(*owner);
        static_cast<void>(world_.erase_job(*job));
        receipts_.append<WorkRecord>(
            WorkRecord{WorkEvent::cancelled, space, job_id, owner_id, definition, value.recipe});
        return true;
    }
    if (operation == "simulation.advance") {
        keys(payload, {"steps"});
        const auto steps = integer(field(payload, "steps"));
        if (steps > 6000)
            malformed("Simulation advancement exceeds 6000 steps.");
        simulation_.advance(world_, receipts_, candidate, steps);
        return std::monostate{};
    }
    if (operation == "interaction.drop") {
        const auto command = read_drop_command(payload);
        ReadFence observation(world_.memory());
        return movement_.drop(world_, receipts_, command, world_.read(observation), candidate,
                              executor_);
    }
    if (operation == "internal.applyReceive") {
        const auto command = read_receive_command(payload);
        ReadFence observation(world_.memory());
        return movement_.receive(world_, receipts_, command, world_.read(observation), candidate,
                                 executor_);
    }
    throw Failure(FailureCode::operation, "Unknown native operation.");
}

CommandResult Engine::ui_dispatch(std::string_view operation, const Json &payload,
                                  Random &candidate) {
    if (operation == "ui.item.activate") {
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
        const FrameFacts facts{pinned,        SelfReceipt{pinned, *owner},
                               selected.item, pinned.location(*owner),
                               pinned,        {item.uid, item.slot}};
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
    if (operation == "ui.production.start" || operation == "ui.production.cancelJob") {
        const bool cancel = operation == "ui.production.cancelJob";
        if (cancel)
            keys(payload, {"origin", "ownerItemId", "ownerIdentity", "jobId"});
        else
            keys(payload, {"origin", "ownerItemId", "ownerIdentity", "productionUid"});
        if (ui_origin(field(payload, "origin")) == "tool")
            malformed("Player Line frontend requires an admitted UI origin.");
        const auto owner_id = integer(field(payload, "ownerItemId"), true);
        DefinitionId recipe_id = 0;
        Identity job_id = 0;
        if (cancel) {
            job_id = integer(field(payload, "jobId"), true);
            const auto job = world_.read().find_job(job_id);
            if (!job || world_.read().job(*job).owner != owner_id)
                return false;
            recipe_id = world_.read().job(*job).recipe;
        } else
            recipe_id = uid(field(payload, "productionUid"));
        const auto &identity = field(payload, "ownerIdentity");
        keys(identity, {"itemUid", "location"});
        const ItemReference selected{owner_id, 0, uid(field(identity, "itemUid")),
                                     location(field(identity, "location")), false};
        const auto owner = resolve(world_.read(), selected);
        const auto recipe =
            catalog_->recipe_slot(world_.read().item_definition_slot(owner), recipe_id);
        ReadFence fence(world_.memory());
        const auto read = world_.read(fence);
        if (recipe == missing_catalog_slot ||
            !view_.control_enabled(read, owner, recipe,
                                   cancel ? std::optional{job_id} : std::nullopt))
            throw Failure(FailureCode::control,
                          {{"itemId", owner_id}, {"productionUid", recipe_id}},
                          "Line control is unavailable.");
        Json core{{"origin", {{"kind", "tool"}}}, {"ownerItemId", owner_id}};
        core[cancel ? "jobId" : "productionUid"] = cancel ? job_id : recipe_id;
        return dispatch(cancel ? "production.cancelJob" : "production.start", core, candidate);
    }
    if (operation == "ui.cheat.removeItem") {
        keys(payload, {"origin", "item"});
        const auto kind = ui_origin(field(payload, "origin"));
        const auto selected = reference(field(payload, "item"));
        if (kind == "detail" || ((kind == "tool") != selected.exact))
            malformed("Removal reference does not match its UI origin.");
        if (!cheats_)
            throw Failure(FailureTag::cheat_mode, Json::object(), "Cheats are disabled.");
        const auto item = resolve(world_.read(), selected);
        return dispatch(
            "cheat.removeItem",
            {{"origin", {{"kind", "tool"}}},
             {"item", {{"itemId", selected.item}, {"revision", world_.read().revision(item)}}}},
            candidate);
    }
    if (operation == "ui.interaction.start") {
        keys(payload, {"interactionId", "origin", "source"});
        static_cast<void>(ui_origin(field(payload, "origin")));
        const auto id = integer(field(payload, "interactionId"));
        const auto source = reference(field(payload, "source"));
        if (source.exact)
            malformed("Interaction start requires semantic identity.");
        if (presentation_.is_retired(id))
            return false;
        if (presentation_.interaction())
            throw Failure(FailureTag::interaction_busy, {{"itemId", source.item}},
                          "Another interaction owns the source.");
        retire_ui_ = id;
        const auto owner = world_.read().find_item(source.item);
        if (!owner || world_.read().item_definition(*owner) != source.definition ||
            world_.read().location(*owner) != source.location || world_.read().hold(*owner))
            return false;
        const auto hold = world_.acquire_hold(*owner);
        if (!hold)
            return false;
        start_ui_ =
            GameView::Interaction{id,   0,  {source.item, source.definition, source.location},
                                  hold, {}, GameView::Invalidation::none};
        return true;
    }
    if (operation == "ui.interaction.cancel") {
        keys(payload, {"interactionId"});
        const auto id = integer(field(payload, "interactionId"));
        retire_ui_ = id;
        if (const auto &value = presentation_.interaction();
            value && value->id == id && value->hold)
            static_cast<void>(world_.release_hold(value->source.id, value->hold));
        return std::monostate{};
    }
    if (operation == "ui.interaction.execute") {
        const auto kind = text(field(payload, "kind"));
        DropCommand command;
        if (kind == "active") {
            keys(payload, {"kind", "interactionId", "target"});
            const auto id = integer(field(payload, "interactionId"));
            retire_ui_ = id;
            const auto &value = presentation_.interaction();
            if (!value || value->id != id || value->invalidated != GameView::Invalidation::none ||
                !value->hold)
                throw Failure(FailureTag::interaction_retired, Json::object(),
                              "Interaction no longer owns its source.");
            const auto target = ui_target(field(payload, "target"));
            command =
                SemanticDropCommand{value->hold, value->source, target.location, target.occupant};
        } else if (kind == "semantic") {
            keys(payload, {"kind", "origin", "source", "target"});
            static_cast<void>(ui_origin(field(payload, "origin")));
            command = read_drop_command({{"kind", "semantic"},
                                         {"source", field(payload, "source")},
                                         {"target", field(payload, "target")}});
        } else if (kind == "exact")
            command = read_drop_command(payload);
        else
            malformed("Unknown interaction execution kind.");
        ReadFence fence(world_.memory());
        return movement_.drop(world_, receipts_, command, world_.read(fence), candidate, executor_);
    }
    throw Failure(FailureCode::operation, "Unknown native UI operation.");
}

void Engine::append_snapshot(BinaryReplyWriter &output) const {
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
    encoding_.state(output, world_.read());
}
Json Engine::session_view(const WorldRead &read) const {
    DefinitionId definition = 0;
    if (const auto room = read.find_room(read.current_space()))
        definition = catalog_->space_at(read.room_active_definition(*room)).uid;
    return {{"worldTime", read.time().minutes()},
            {"currentSpace", read.current_space()},
            {"currentSpaceUid", definition},
            {"currentPlaylistUid", read.playlist() ? Json(read.playlist()) : Json(nullptr)},
            {"entrySeen", read.entry_seen()},
            {"cheats",
             {{"enabled", cheats_},
              {"everEnabled", read.cheats_ever_enabled()},
              {"speedUpGameplay", read.speed_up()}}}};
}
Json Engine::context(const WorldRead &read) const {
    return {{"readSequence", sequence_},
            {"identityCursor", issuer_.cursor()},
            {"projectionSequence", sequence_},
            {"session", session_view(read)},
            {"boardEpoch", presentation_.epoch()},
            {"detail", presentation_.detail_context()},
            {"population",
             {{"items", read.item_count()},
              {"jobs", read.job_count()},
              {"initializedSpaces", read.room_count()}}}};
}
void Engine::append_query(const Json &request, BinaryReplyWriter &output) try {
    keys(request, {"op", "payload"});
    const auto operation = text(field(request, "op"));
    const auto &payload = field(request, "payload");
    ReadFence fence(world_.memory());
    const auto read = world_.read(fence);
    if (operation == "publication.context") {
        keys(payload, {});
        output.value_message(context(read));
        return;
    }
    if (operation == "publication.read") {
        keys(payload, {"previousBoard"});
        const auto &previous = field(payload, "previousBoard");
        if (!previous.is_null()) {
            static_cast<void>(integer(field(previous, "boardEpoch")));
            static_cast<void>(integer(field(previous, "space"), true));
            const auto &actors = field(previous, "actors");
            if (!actors.is_array())
                malformed("Previous Board actors must be an array.");
            for (const auto &actor : actors) {
                static_cast<void>(integer(field(actor, "id"), true));
                static_cast<void>(uid(field(actor, "itemUid")));
                static_cast<void>(uid(field(actor, "materialUid")));
            }
        }
        const auto navigation = presentation_.navigation();
        output.value_message(
            {{"readSequence", sequence_},
             {"identityCursor", issuer_.cursor()},
             {"session", session_view(read)},
             {"viewRevision", presentation_.revision()},
             {"boardEpoch", presentation_.epoch()},
             {"simulationStep", presentation_.steps()},
             {"reset", presentation_.reset_pending()},
             {"resetRevision", presentation_.reset_revision()},
             {"liveCurrentSpaceChanged",
              navigation ? Json{{"sequence", *navigation}} : Json(nullptr)},
             {"view", presentation_.projection(view_, read, previous, simple_mode_)}});
        return;
    }
    Json value;
    if (operation == "board.read") {
        keys(payload, {"space"});
        const auto space =
            payload.contains("space") ? integer(payload.at("space"), true) : read.current_space();
        value = read.find_room(space)
                    ? Json{{"kind", "ready"},
                           {"board", view_.board(read, space, presentation_.epoch(), nullptr)}}
                    : Json{{"kind", "not-found"}};
    } else if (operation == "studio.instances") {
        keys(payload, {"itemIds", "itemUid", "itemUids", "space"});
        for (const auto *name : {"itemIds", "itemUids"})
            if (payload.contains(name)) {
                const auto &values = payload.at(name);
                if (!values.is_array() || values.empty() || values.size() > 200)
                    malformed("Instance filter requires one through 200 identities.");
                for (const auto &entry : values)
                    if (std::string_view(name) == "itemIds")
                        static_cast<void>(integer(entry, true));
                    else
                        static_cast<void>(uid(entry));
            }
        if (payload.contains("itemUid"))
            static_cast<void>(uid(payload.at("itemUid")));
        if (payload.contains("space"))
            static_cast<void>(integer(payload.at("space"), true));
        value = view_.instances(read, payload);
    } else if (operation == "studio.productionStatus") {
        keys(payload, {"ownerItemId"});
        value = view_.production_status(read, integer(field(payload, "ownerItemId"), true));
    } else if (operation == "studio.boardText") {
        keys(payload, {"space"});
        const auto space =
            payload.contains("space") ? integer(payload.at("space"), true) : read.current_space();
        value = view_.board_text(read, space);
    } else if (operation == "studio.inspectState") {
        keys(payload, {"focus"});
        const auto &focus = field(payload, "focus");
        const auto kind = text(field(focus, "kind"));
        if (kind == "world") {
            keys(focus, {"kind"});
            output.begin_value();
            output.object(3);
            output.text("readSequence");
            output.integer_value(sequence_);
            output.text("identityCursor");
            output.integer_value(issuer_.cursor());
            output.text("value");
            output.object(2);
            output.text("kind");
            output.string_value("world");
            output.text("value");
            encoding_.state(output, read);
            return;
        }
        if (kind != "item")
            malformed("Unknown diagnostic focus.");
        keys(focus, {"kind", "itemId"});
        value = view_.inspect(read, integer(field(focus, "itemId"), true));
    } else if (operation == "checkpoint.validate") {
        keys(payload, {"checkpoint"});
        static_cast<void>(WorldAdmission::checkpoint(field(payload, "checkpoint"), *catalog_));
        value = Json::object();
    } else
        throw Failure(FailureCode::operation, "Unknown native query.");
    output.value_message({{"readSequence", sequence_},
                          {"identityCursor", issuer_.cursor()},
                          {"value", std::move(value)}});
} catch (const Json::exception &) {
    malformed("Invalid native query shape.");
} catch (const std::invalid_argument &) {
    malformed("Invalid native query value.");
}
Json Engine::control(const Json &request) try {
    keys(request, {"op", "payload"});
    const auto operation = text(field(request, "op"));
    const auto &payload = field(request, "payload");
    Json value = Json::object();
    if (operation == "view.set") {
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
        value = {{"viewRevision", presentation_.revision()}};
    } else if (operation == "interaction.target") {
        keys(payload, {"interactionId", "targetRevision", "target"});
        const auto id = integer(field(payload, "interactionId"));
        const auto revision = integer(field(payload, "targetRevision"));
        const auto &target = field(payload, "target");
        presentation_.target(id, revision,
                             target.is_null() ? std::nullopt : std::optional{ui_target(target)});
    } else if (operation == "publication.consume") {
        keys(payload, {"throughSequence", "viewRevision", "resetRevision", "navigationSequence"});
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
        value = {{"pending", presentation_.pending()}};
    } else if (operation == "publication.reset") {
        keys(payload, {});
        presentation_.reset();
    } else
        throw Failure(FailureCode::operation, "Unknown native presentation control.");
    return {{"readSequence", sequence_},
            {"identityCursor", issuer_.cursor()},
            {"value", std::move(value)}};
} catch (const Json::exception &) {
    malformed("Invalid native presentation shape.");
} catch (const std::invalid_argument &) {
    malformed("Invalid native presentation value.");
}

Json Engine::inspect_world() const {
    std::optional<Failure> integrity_error;
    try {
        WorldInspector::inspect(world_);
    } catch (const Failure &error) {
        // New-world defaults may deliberately await the first command's full
        // admission. Explicit inspection cannot move that failure into creation.
        integrity_error = error;
    }
    Json result{{"engine", "engine"}, {"worldIntegrity", !integrity_error.has_value()}};
    if (integrity_error)
        result["worldIntegrityError"] = integrity_error->wire();
    return result;
}
Json Engine::diagnostics() const {
    const auto memory = world_.memory().diagnostics();
    Json trace = Json::array();
    const auto count = std::min<std::uint64_t>(profile_calls_, profile_trace_.size());
    for (std::uint64_t i = 0; i < count; ++i) {
        const auto index = profile_calls_ <= profile_trace_.size()
                               ? i
                               : (profile_calls_ + i) % profile_trace_.size();
        const auto &record = profile_trace_[static_cast<std::size_t>(index)];
        trace.push_back({{"sequence", record.sequence},
                         {"identityCursor", record.cursor},
                         {"elapsedNs", record.elapsed_ns},
                         {"failed", record.failed}});
    }
    Json result{
        {"engine", "engine"},
        {"storage",
         {{"items", world_.read().item_count()},
          {"spaces", world_.read().room_count()},
          {"jobs", world_.read().job_count()}}},
        {"lastCommand",
         {{"sequence", sequence_},
          {"identityCursor", issuer_.cursor()},
          {"failed", failure_.has_value()},
          {"events", published_.size()},
          {"error", failure_ ? failure_->wire() : Json(nullptr)}}},
        {"pages",
         {{"current", memory.current_pages},
          {"live", memory.live_pages},
          {"peakLive", memory.peak_live_pages},
          {"clones", memory.page_clones},
          {"allocationRequests", memory.allocation_requests},
          {"guardLanes", memory.guard_lanes}}},
        {"operations", Json::array({{{"operation", "command"},
                                     {"calls", profile_calls_},
                                     {"elapsedNs", profile_elapsed_ns_},
                                     {"maximumNs", profile_maximum_ns_},
                                     {"workUnits", profile_calls_}}})},
        {"records", std::move(trace)},
        {"overwrittenRecords", profile_trace_.empty() || profile_calls_ <= profile_trace_.size()
                                   ? 0
                                   : profile_calls_ - profile_trace_.size()}};
    return result;
}
} // namespace serakki
