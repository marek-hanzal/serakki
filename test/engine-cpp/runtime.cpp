#include "game_runtime/service/runtime.hpp"
#include "counter/service/apply_change.hpp"
#include "game_config/schema/game_config.hpp"
#include "game_persistence/service/read_state.hpp"
#include "game_persistence/service/write_state.hpp"
#include "game_runtime/service/item_storage.hpp"
#include "production_input/service/line_inputs.hpp"
#include "runtime_identity/service/issue_identity.hpp"
#include "space/service/remove_item.hpp"

#include <array>
#include <fstream>
#include <stdexcept>

namespace {
using namespace serakki;
void require(bool value, const char *message) {
    if (!value)
        throw std::runtime_error(message);
}

// Array-level proofs do not establish canonical publication. A late invalid
// candidate must discard actual writes, facts and gameplay entropy while keeping
// externally issued identities consumed, even when a caller retains old pages.
void atomic_publication_and_retirement() {
    std::ifstream input("test/engine-rust/job-completion.json");
    const auto fixture = nlohmann::ordered_json::parse(input);
    auto memory = std::make_shared<RuntimeMemory>();
    auto symbols = std::make_shared<SymbolTable>(memory);
    GameConfig config(fixture.at("config"), symbols, memory);
    RuntimeIdentity identity("native-runtime", memory);
    const auto initial = read_state(fixture.at("state"), config, identity, memory, symbols);
    Runtime runtime(initial, 0, "publication-proof", memory);
    Runtime control(initial, 0, "publication-proof", memory);
    const auto before = write_state(runtime.state(), config);
    const auto owner_id = initial.item(0).id;
    const auto charge_symbol = symbols->find("charge");
    if (!charge_symbol)
        throw std::runtime_error("Runtime fixture requires the charge Counter definition");
    const auto charge = *charge_symbol;
    const auto delta = *CounterNumber::from_number(-1);
    const std::array tape{IdentityText("discarded:revision", memory),
                          IdentityText("discarded:extra", memory)};
    identity.begin_replay(tape);
    bool rejected = false;
    try {
        runtime.transact(
            config, [&](const RuntimeState &, RuntimeDraft &draft, SeededRandom &random) {
                static_cast<void>(random.next_f64());
                const auto handle = *draft.state.find_item(owner_id);
                const auto changed =
                    apply_counter_change(draft, handle, charge, delta, config, identity);
                require(changed.has_value(),
                        "Admitted Counter change must apply before the late failure");
                static_cast<void>(issue_identity(identity));
                auto item = draft.state.item(handle);
                item.x = 63;
                write_item(draft, handle, std::move(item));
            });
    } catch (const EngineError &error) {
        rejected = error.tag() == DomainTag::runtime_invalid;
    }
    const auto replay = identity.finish_replay();
    require(rejected && replay.status == IdentityReplayStatus::matched && replay.consumed == 2,
            "Late admission failure must preserve both external identity draws");
    require(runtime.sequence() == 0 && runtime.events().size() == 0 &&
                write_state(runtime.state(), config) == before,
            "Rejected publication must expose neither partial world nor events");
    const auto draw = [](const RuntimeState &, RuntimeDraft &, SeededRandom &random) {
        return random.next_f64();
    };
    require(runtime.transact(config, draw) == control.transact(config, draw),
            "Rejected publication must not consume canonical gameplay entropy");

    runtime.transact(config, [](const RuntimeState &prior, RuntimeDraft &draft, SeededRandom &) {
        draft.state.time = prior.time.advance_step();
        draft.touch();
        draft.state.time = prior.time;
    });
    require(runtime.sequence() == 1 && write_state(runtime.state(), config) == before,
            "Adopted equal-valued mutations retain TS publication provenance");
    runtime.transact(config, [](const RuntimeState &, RuntimeDraft &, SeededRandom &) {});
    require(runtime.sequence() == 1, "A true no-op must not publish another transition");
    runtime.transact(config, [&](const RuntimeState &, RuntimeDraft &draft, SeededRandom &) {
        draft.facts.emplace_back(GameEvent{SpaceReset{
            draft.state.current_space, draft.state.space_definition(draft.state.current_space)}});
    });
    require(runtime.sequence() == 2 && runtime.events().size() == 1,
            "An event-only operation still owns one canonical transition");

    const auto pinned = runtime.state();
    const auto retired = pinned.item_handle(pinned.item_count() - 1);
    const auto retired_id = pinned.item(retired).id;
    const auto replacement =
        runtime.transact(config, [&](const RuntimeState &, RuntimeDraft &draft, SeededRandom &) {
            auto successor = draft.state.item(retired);
            retire_item(draft, draft.state.item_count() - 1);
            successor.id = IdentityText("new-stock", memory);
            return append_item(draft, std::move(successor));
        });
    bool stale = false;
    try {
        static_cast<void>(runtime.state().item(retired));
    } catch (const std::logic_error &) {
        stale = true;
    }
    require(stale && replacement.slot == retired.slot &&
                replacement.generation != retired.generation &&
                pinned.item(retired).id == retired_id &&
                runtime.state().item(replacement).id.text() == "new-stock",
            "Physical reuse must invalidate old handles while retained snapshots keep their exact "
            "identities");

    Runtime exhausted(initial, 9'007'199'254'740'991, "publication-proof", memory);
    rejected = false;
    try {
        exhausted.transact(config, [](const RuntimeState &, RuntimeDraft &draft, SeededRandom &) {
            draft.state.entry_seen = !draft.state.entry_seen;
            draft.touch();
        });
    } catch (const EngineError &error) {
        rejected = error.code() == ErrorCode::invalid_runtime;
    }
    require(rejected && write_state(exhausted.state(), config) == before,
            "Sequence exhaustion must reject before assigning the accepted candidate");

    // A full-payload alias write may read the later occurrence. Borrowed source
    // ranges must not be freed beneath the first occurrence during that transfer.
    RuntimeDraft aliases(initial, memory);
    const auto first_handle = aliases.state.find_item(owner_id);
    if (!first_handle)
        throw std::runtime_error("The alias proof requires its original live owner");
    const auto first = *first_handle;
    auto second = aliases.state.item(first);
    auto receipt = aliases.state.counters.at(second.counters.begin);
    receipt.state.value = *CounterNumber::from_number(7);
    const std::array counter_rows{receipt};
    second.counters = aliases.state.counters.allocate(counter_rows);
    second.x = 4;
    const auto later = append_item(aliases, std::move(second));
    const auto alias_predecessor = aliases.state;
    write_item_aliases(aliases, aliases.state.item(later));
    retire_item(aliases, aliases.state.item_count() - 1);
    require(
        aliases.state.counter(aliases.state.item(first), charge)->value.number() == 7 &&
            alias_predecessor.counter(alias_predecessor.item(first), charge)->value.number() == 5 &&
            alias_predecessor.counter(alias_predecessor.item(later), charge)->value.number() == 7,
        "Alias receipt cloning must survive either retirement and preserve old snapshots");
    second = aliases.state.item(first);
    const auto first_receipt = aliases.state.counters.at(second.counters.begin);
    const std::array copied_rows{first_receipt};
    second.counters = aliases.state.counters.allocate(copied_rows);
    second.x = 3;
    static_cast<void>(append_item(aliases, std::move(second)));
    while (aliases.state.jobs.size() != 0)
        aliases.state.jobs.pop_back();
    const auto removed = remove_item(aliases, aliases.state.item(first).id, config);
    require(removed.has_value() && !aliases.state.find_item(owner_id) &&
                aliases.state.counters.live_size() == 0,
            "All-ID retirement must pin a borrowed source ID before releasing its first slot");

    // An unpublished alias candidate can filter out a held first occurrence while
    // keeping a later free one. Candidate labels must return the same external ID;
    // actual payment still admits the first live occurrence before any destruction.
    RuntimeDraft payment(initial, memory);
    const auto stock_handle = payment.state.find_item(IdentityText{"stock", memory});
    const auto payer_handle = payment.state.find_item(IdentityText{"sweeper", memory});
    if (!stock_handle || !payer_handle)
        throw std::runtime_error("Material proof requires the shared fixture's stock and payer");
    const auto payer = payment.state.item(*payer_handle);
    const auto *definition = config.item(payer.item_uid);
    if (!definition || !definition->production || definition->production->lines.empty())
        throw std::runtime_error("Material proof requires the authored sweeper Line");
    const auto free_stock = payment.state.item(*stock_handle);
    auto held_stock = free_stock;
    held_stock.hold_id = IdentityText{"held-first", memory};
    write_item(payment, *stock_handle, std::move(held_stock));
    static_cast<void>(append_item(payment, free_stock));
    const auto payment_before = write_state(payment.state, config);
    MaterialAllocationScratch materials(memory.get());
    const auto plans = resolve_inputs(payment.state, payer, definition->production->lines.front(),
                                      config, materials, memory);
    static_cast<void>(allocate_materials({}, materials));
    require(!plans.unavailable && plans.plans.size() == 1 && plans.item_ids.size() == 1 &&
                plans.item_ids[0] == free_stock.id && plans.plans[0].items.count == 1,
            "Filtered candidate representatives must retain owned external plan IDs");
    const auto status = apply_inputs(payment, plans, config);
    if (status)
        throw std::runtime_error("A later free alias must not bypass held-first payment admission");
    const auto *failure = std::get_if<InputRunPlanFailure>(&status.error().reason);
    require(failure && failure->reason == InputPlanFailure::stale_or_duplicated &&
                failure->item_id == free_stock.id &&
                write_state(payment.state, config) == payment_before && payment.facts.empty() &&
                payment.state.item(*stock_handle).hold_id.text() == "held-first",
            "Held-first material refusal must preserve its exact world and pending facts");

    const auto other_memory = std::make_shared<RuntimeMemory>();
    rejected = false;
    try {
        Runtime foreign(initial, 0, "same-seed", other_memory);
    } catch (const EngineError &error) {
        rejected = error.code() == ErrorCode::invalid_runtime;
    }
    require(rejected,
            "One Runtime cannot compare receipt identities from different memory namespaces");
    rejected = false;
    try {
        runtime.transact(config, [&](const RuntimeState &, RuntimeDraft &draft, SeededRandom &) {
            draft.state = RuntimeState(other_memory, symbols);
            draft.touch();
        });
    } catch (const EngineError &error) {
        rejected = error.code() == ErrorCode::invalid_runtime;
    }
    require(rejected && runtime.state().memory() == memory,
            "A candidate cannot replace its namespace through whole-State assignment");
}
} // namespace

void run_runtime_tests() { atomic_publication_and_retirement(); }
