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

namespace serakki::next {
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

Engine::Engine(std::unique_ptr<Catalog> catalog, Random::Words random, Identity cursor,
               std::uint64_t sequence, bool cheats)
    : catalog_(std::move(catalog)), issuer_(cursor), world_(*catalog_, issuer_),
      conditions_(*catalog_), planner_(*catalog_, conditions_), production_(*catalog_, conditions_),
      movement_(*catalog_, conditions_, planner_),
      executor_(*catalog_, planner_, production_, movement_),
      simulation_(*catalog_, conditions_, planner_, executor_), random_(random),
      sequence_(sequence), cheats_(cheats), candidate_cheats_(cheats) {}
Engine::Engine(std::unique_ptr<Catalog> catalog, AdmittedCheckpoint checkpoint, bool cheats)
    : catalog_(std::move(catalog)), issuer_(checkpoint.cursor), world_(checkpoint.world, issuer_),
      conditions_(*catalog_), planner_(*catalog_, conditions_), production_(*catalog_, conditions_),
      movement_(*catalog_, conditions_, planner_),
      executor_(*catalog_, planner_, production_, movement_),
      simulation_(*catalog_, conditions_, planner_, executor_), random_(checkpoint.random),
      sequence_(checkpoint.sequence), cheats_(cheats), candidate_cheats_(cheats) {}

std::unique_ptr<Engine> Engine::create(const Json &input) try {
    keys(input, {"config", "preferences", "initial", "diagnostics"});
    const auto &preferences = field(input, "preferences");
    keys(preferences, {"simpleMode", "cheats"});
    static_cast<void>(flag(field(preferences, "simpleMode")));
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
        if (options->contains("traceCapacity"))
            capacity = static_cast<std::size_t>(integer(options->at("traceCapacity")));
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
        if (operation != "simulation.advance")
            world_.settle_history(original_current);
        world_.settle_construction();
        project_receipts(original_current);
        const bool changed = before != world_.read().mutation_stamp() || !published_.empty() ||
                             candidate.words() != random_.words();
        if (changed && sequence_ == last_identity)
            throw Failure(FailureCode::runtime, "Commit sequence exhausted.");
        command.commit();
        if (changed)
            ++sequence_;
        random_ = candidate;
        cheats_ = candidate_cheats_;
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

CommandResult Engine::dispatch(std::string_view operation, const Json &payload, Random &candidate) {
    if (operation == "session.preferences") {
        keys(payload, {"simpleMode", "cheats"});
        static_cast<void>(flag(field(payload, "simpleMode")));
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
            receipts_.append<ResetRecord>(ResetRecord{id, room.uid});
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

void Engine::append_snapshot(JsonBytes &output) const {
    output.raw("{\"sequence\":");
    output.integer(sequence_);
    output.raw(",\"identityCursor\":");
    output.integer(issuer_.cursor());
    output.raw(",\"random\":[");
    for (std::size_t i = 0; i < random_.words().size(); ++i) {
        if (i)
            output.character(',');
        output.integer(random_.words()[i]);
    }
    output.raw("],\"state\":");
    encoding_.state(output, world_.read());
    output.character('}');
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
    Json result{{"engine", "engine-next"}, {"worldIntegrity", !integrity_error.has_value()}};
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
        {"engine", "engine-next"},
        {"storage",
         {{"items", world_.read().item_count()},
          {"spaces", world_.read().room_count()},
          {"jobs", world_.read().job_count()}}},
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
} // namespace serakki::next
