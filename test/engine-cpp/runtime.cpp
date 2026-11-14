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
#include <string>

namespace {
using namespace serakki;
void require(bool value, const char *message) {
    if (!value)
        throw std::runtime_error(message);
}

// These distinct IDs share the FNV-1a fingerprint 0xac23ffff, forcing both exact
// equality and a probe cluster across the table's end. The rows are deliberately
// unpublished: ordinary committed worlds reject duplicate external identities.
void lookup_aliases_and_collisions(const RuntimeState &initial) {
    const auto &memory = initial.memory();
    auto state = initial;
    const auto original_owner = state.item(0);
    const auto owner_handle = state.item_handle(0);
    const auto stock = state.item(state.item_count() - 1);
    const IdentityText first_id{"costarring:68525", memory}, second_id{"liquid:68525", memory};
    require(!state.find_item(first_id), "An absent ID must warm an exact predecessor lookup");
    auto value = stock;
    value.id = first_id;
    const auto first = state.append_item(value);
    value.id = second_id;
    const auto second = state.append_item(value);
    require(state.find_item(first_id) == first && state.find_item(second_id) == second &&
                state.item_lookup_diagnostics().hash_collisions > 0,
            "A full fingerprint collision must retain two distinct exact identities");
    const auto pinned = state;
    state.retire_item(initial.item_count());
    const auto detached = state.item_lookup_diagnostics();
    require(!state.find_item(first_id) && state.find_item(second_id) == second &&
                detached.shifted_buckets > 0 && detached.bucket_copies.page_detachments > 0 &&
                detached.bucket_copies.copied_bytes > 0 && detached.link_copies.copied_bytes > 0,
            "Backshift across a wrapped cluster must preserve the other collision key");
    value.item_uid = original_owner.item_uid;
    const auto reused = state.append_item(value);
    require(reused.slot == first.slot && reused.generation != first.generation &&
                state.find_item(second_id) == second &&
                state.find_item(second_id, original_owner.item_uid) == reused,
            "A lower reused physical slot must follow its earlier canonical ID alias");
    state.retire_item(initial.item_count());
    require(state.find_item(second_id) == reused && !state.find_item(second_id, stock.item_uid) &&
                pinned.find_item(first_id) == first && pinned.find_item(second_id) == second,
            "Head retirement must advance aliases without changing pinned predecessors");
    auto renamed = state.item(owner_handle);
    renamed.id = second_id;
    state.write_item(owner_handle, renamed);
    require(state.find_item(second_id) == owner_handle,
            "An earlier ID rewrite must rebuild first occurrence from canonical order");
    const auto before_uid = state;
    renamed.item_uid = stock.item_uid;
    state.write_item(owner_handle, renamed);
    require(state.find_item(second_id) == owner_handle &&
                state.find_item(second_id, original_owner.item_uid) == reused &&
                before_uid.find_item(second_id, original_owner.item_uid) == owner_handle,
            "Pair lookup must read the live UID without changing its predecessor's payload");
    value = stock;
    value.id = second_id;
    const auto tail = state.append_item(value);
    state.retire_item(initial.item_count());
    require(!state.find_item(second_id, original_owner.item_uid) &&
                state.find_item(second_id) == owner_handle,
            "Retiring the middle alias must unlink exactly that physical occurrence");
    state.retire_item(state.item_count() - 1);
    state.retire_item(0);
    require(!state.find_item(second_id) && pinned.item(first).id == first_id &&
                before_uid.item(owner_handle).id == second_id &&
                before_uid.item(reused).id == second_id && tail.slot == second.slot,
            "Tail and final head retirement must leave retained lookup versions unchanged");

    auto growing = pinned;
    for (std::size_t index = 0; index < 32; ++index) {
        value.id = IdentityText{"grown:" + std::to_string(index), memory};
        const auto appended = growing.append_item(value);
        require(growing.find_item(value.id) == appended,
                "Lookup growth must preserve each newly appended exact identity");
    }
    require(growing.item_lookup_diagnostics().buckets > pinned.item_lookup_diagnostics().buckets &&
                growing.find_item(first_id) == first && growing.find_item(second_id) == second &&
                !pinned.find_item(value.id),
            "Growth must retain colliding heads and keep its predecessor's table unchanged");

    auto incomplete = initial;
    RuntimeItem absent;
    static_cast<void>(incomplete.append_item(absent));
    require(incomplete.find_item(original_owner.id) == owner_handle,
            "A valid prefix lookup must not admit an incomplete later native builder row");
    bool rejected = false;
    try {
        static_cast<void>(incomplete.find_item(first_id));
    } catch (const std::logic_error &) {
        rejected = true;
    }
    require(rejected, "A miss must retain the original later-row failure precedence");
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
    require(runtime.state().find_item(owner_id, initial.item(0).item_uid).has_value(),
            "The rejected transaction proof must start with warm canonical lookup metadata");
    const auto before_rejection = runtime.state();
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
                auto transient = draft.state.item(draft.state.item_count() - 1);
                transient.id = IdentityText{"discarded-index-member", memory};
                const auto transient_id = transient.id;
                const auto appended = append_item(draft, std::move(transient));
                require(draft.state.find_item(transient_id) == appended,
                        "The rejected draft must actually detach and update lookup metadata");
                retire_item(draft, draft.state.item_count() - 1);
                require(!draft.state.find_item(transient_id),
                        "A rejected draft must also unlink its temporary metadata before failure");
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
    require(before_rejection.find_item(owner_id) == runtime.state().find_item(owner_id) &&
                runtime.state().item_slot_count() == before_rejection.item_slot_count() &&
                !runtime.state().find_item(IdentityText{"discarded-index-member", memory}),
            "A rejected descendant must leave its predecessor's warm lookup usable");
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

    lookup_aliases_and_collisions(initial);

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
