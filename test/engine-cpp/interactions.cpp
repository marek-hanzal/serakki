#include "game_config/schema/game_config.hpp"
#include "game_persistence/service/read_state.hpp"
#include "game_persistence/service/write_state.hpp"
#include "game_runtime/service/item_storage.hpp"
#include "item_apply_receive/service/apply_receive.hpp"
#include "item_interaction/service/drop_item.hpp"
#include "item_interaction/service/hold_item.hpp"
#include "item_interaction/service/release_item.hpp"
#include "item_move/fn/read_move_path.hpp"
#include "item_move/service/apply_move.hpp"
#include "production_input/fn/allocate_materials.hpp"
#include "runtime_identity/service/issue_identity.hpp"

#include <fstream>
#include <stdexcept>

namespace {
using namespace serakki;
using Json = nlohmann::ordered_json;
void require(bool condition, const char *message) {
    if (!condition)
        throw std::runtime_error(message);
}
Json fixture() {
    std::ifstream source{"test/engine-rust/move-drop.json"};
    require(source.is_open(), "Shared synthetic movement fixture must be readable");
    return Json::parse(source);
}
Checkpoint checkpoint(const Json &source, const GameConfig &config,
                      const std::shared_ptr<RuntimeMemory> &memory,
                      const std::shared_ptr<SymbolTable> &symbols) {
    auto revisions = Json::object();
    for (const auto &item : source.at("state").at("items")) {
        const auto &id = item.at("id").get_ref<const std::string &>();
        revisions[id] = "revision:" + id;
    }
    return read_checkpoint({{"sequence", 12}, {"state", source.at("state")}}, revisions, config,
                           memory, symbols);
}
const RuntimeItem &item(const RuntimeState &state, std::string_view id,
                        const std::shared_ptr<RuntimeMemory> &memory) {
    const auto handle = state.find_item(IdentityText{id, memory});
    if (!handle)
        throw std::logic_error("Synthetic interaction participant must remain live");
    return state.item(*handle);
}
Symbol uid(SymbolTable &symbols, std::string_view text) {
    const auto value = symbols.find(text);
    if (!value)
        throw std::logic_error("Synthetic interaction Config identity is missing");
    return *value;
}
std::int32_t counter(const RuntimeState &state, const RuntimeItem &owner, Symbol identity) {
    const auto *value = state.counter(owner, identity);
    if (!value)
        throw std::logic_error("Synthetic interaction Counter must remain present");
    return value->value.hundredths();
}

// The native path primitive cannot prove that actual contact selects one rule,
// keeps actor position, and acknowledges its owner before applying branch effects.
void routed_selected_contact() {
    const auto source = fixture();
    auto memory = std::make_shared<RuntimeMemory>();
    auto symbols = std::make_shared<SymbolTable>(memory);
    GameConfig config{source.at("config"), symbols, memory};
    auto initial = checkpoint(source, config, memory, symbols);
    RuntimeDraft draft{initial.state, memory};
    RuntimeIdentity identity{"contact", memory};
    ConditionEvaluator conditions{config, memory};
    MaterialAllocationScratch materials{memory.get()};
    MovePathScratch moves{memory.get()};
    SeededRandom random{"move-seed", memory};
    const ResolvedMove movement{item(draft.state, "mover", memory).id, uid(*symbols, "mover"),
                                Selector{SelectorKind::item, uid(*symbols, "contact")}};
    std::uint16_t allowance = 128;
    auto status = apply_move(draft, movement, initial.state, config, identity, conditions,
                             materials, moves, random, allowance);
    require(status.has_value() && item(draft.state, "mover", memory).position() == Position{1, 0} &&
                allowance == 127,
            "Move must route one actual step toward the nearest reachable local target");
    auto actor = item(draft.state, "mover", memory);
    actor.x = 3;
    actor.y = 1;
    const auto actor_handle = draft.state.find_item(actor.id);
    if (!actor_handle)
        throw std::logic_error("Synthetic movement actor must remain live");
    write_item(draft, *actor_handle, actor);
    const auto gate = uid(*symbols, "gate");
    for (std::size_t offset = 0; offset < actor.counters.count; ++offset) {
        const auto index = static_cast<std::size_t>(actor.counters.begin) + offset;
        auto receipt = draft.state.counters.at(index);
        if (receipt.uid != gate)
            continue;
        const auto one = CounterNumber::from_hundredths(100);
        if (!one)
            throw std::logic_error("Synthetic gate scalar must be valid");
        receipt.state.value = *one;
        draft.state.counters.set(index, receipt);
    }
    draft.facts.clear();
    const auto facts = draft.state;
    status = apply_move(draft, movement, facts, config, identity, conditions, materials, moves,
                        random, allowance);
    const auto &after = item(draft.state, "mover", memory);
    require(status.has_value() && after.position() == Position{3, 1} &&
                after.interaction_sequence == 1 && after.has_interaction_sequence() &&
                counter(draft.state, after, uid(*symbols, "hits")) == 200,
            "Selected contact must keep position and apply exactly the first Apply branch");
    require(draft.facts.size() >= 2 &&
                std::holds_alternative<ItemMoved>(std::get<GameEvent>(draft.facts[0])) &&
                std::holds_alternative<ItemInteracted>(std::get<GameEvent>(draft.facts[1])),
            "Movement and contact facts must precede interaction branch facts");
    const auto &event = std::get<ItemInteracted>(std::get<GameEvent>(draft.facts[1]));
    require(event.via == InteractionVia::move && event.target_item_id.text() == "goal",
            "Contact must retain its exact original Board endpoint and movement receipt");
}

// An accepted first branch must disappear when a later branch blocks. The owned
// hold release alone survives, while external acknowledgements remain consumed.
void owned_release_and_blocked_branch() {
    auto source = fixture();
    source["state"]["items"][0]["counters"]["gate"]["value"] = 1;
    source["config"]["items"]["mover"]["interactions"][0]["receiver"] = {
        {"type", "sequence"},
        {"outcome",
         Json::array({{{"type", "item"},
                       {"subject", "item"},
                       {"placement", "drop"},
                       {"itemUid", "parcel"},
                       {"quantity", {{"min", 4'294'967'296ULL}, {"max", 4'294'967'296ULL}}}}})}};
    auto memory = std::make_shared<RuntimeMemory>();
    auto symbols = std::make_shared<SymbolTable>(memory);
    GameConfig config{source.at("config"), symbols, memory};
    const auto initial = checkpoint(source, config, memory, symbols);
    RuntimeDraft draft{initial.state, memory};
    RuntimeIdentity identity{"blocked", memory};
    ConditionEvaluator conditions{config, memory};
    MaterialAllocationScratch materials{memory.get()};
    MovePathScratch moves{memory.get()};
    const auto before = item(draft.state, "mover", memory);
    const auto target = item(draft.state, "goal", memory);
    const BoardItemReference reference{before.id, before.item_uid, before.location()};
    const auto acquired = hold_item(draft, reference, identity);
    const auto *hold = std::get_if<ItemHold>(&acquired);
    require(hold != nullptr, "Synthetic player source must acquire its exact hold");
    if (!hold)
        throw std::logic_error("Synthetic hold precondition failed");
    const DropCommand command =
        SemanticDropCommand{hold->hold_id,
                            reference,
                            {target.location(), SemanticOccupant{target.id, target.item_uid}}};
    const auto result = drop_item(draft, command, config, identity, conditions, materials, moves);
    const auto *rejection = std::get_if<DropRejected>(&result);
    const auto &after = item(draft.state, "mover", memory);
    require(rejection && rejection->reason == DropRejectedReason::blocked && after.is_available() &&
                after.revision == before.revision && after.position() == before.position() &&
                !after.has_interaction_sequence() &&
                counter(draft.state, after, uid(*symbols, "hits")) == 0 && draft.facts.empty(),
            "Rejected contact must retain only release and discard first branch, cursor, revision "
            "and facts");
    require(issue_identity(identity).text() == "blocked:5",
            "Rolled-back binding and branch revisions must stay consumed");
    const auto successor = hold_item(draft, reference, identity);
    const auto *second = std::get_if<ItemHold>(&successor);
    if (!second)
        throw std::logic_error("Synthetic successor hold must be acquired");
    require(std::holds_alternative<ReleaseNoop>(release_item(draft, *hold)) &&
                item(draft.state, "mover", memory).hold_id == second->hold_id,
            "Late cleanup must preserve the successor hold");
    static_cast<void>(release_item(draft, *second));
    const BoardLocation cell{before.space, {256, 0}};
    const DropCommand exact = ExactDropCommand{
        {}, {IdentityText{"retired", memory}, IdentityText{"stale", memory}, cell}, {cell, {}}};
    require(std::holds_alternative<DropIgnored>(
                drop_item(draft, exact, config, identity, conditions, materials, moves)),
            "Exact same-cell tools must retain their established pre-admission no-op");
    const DropCommand semantic = SemanticDropCommand{
        {}, {IdentityText{"retired", memory}, before.item_uid, cell}, {cell, {}}};
    const auto stale = drop_item(draft, semantic, config, identity, conditions, materials, moves);
    const auto *stale_source = std::get_if<DropRejected>(&stale);
    require(stale_source && stale_source->reason == DropRejectedReason::stale_source,
            "Semantic same-cell intent must still admit its current source");
}
} // namespace
void run_interaction_tests() {
    routed_selected_contact();
    owned_release_and_blocked_branch();
}
