#include "catalog/service/catalog.hpp"
#include "support/wire_fixture.hpp"

#include <cstdint>
#include <limits>
#include <stdexcept>

namespace {
    using namespace serakki::test;
    using namespace serakki;

    void require(bool value, const char *message) {
        if (!value)
            throw std::runtime_error(message);
    }

    Fixture authored() {
        return Fixture{
            {"items",
             {{"1",
               {{"ui", "detail"},
                {"trigger", "action"},
                {"groups", Fixture::array({20})},
                {"counters",
                 Fixture::array({{{"uid", 10}, {"initial", 1}, {"min", 0}, {"max", 5}}})},
                {"production",
                 {{"lines",
                   Fixture::array(
                       {{{"uid", 40},
                         {"runtimeMs", 100},
                         {"available", 30},
                         {"input", Fixture::array()},
                         {"outcome",
                          {{"type", "sequence"},
                           {"outcome",
                            Fixture::array(
                                {{{"type", "counter"}, {"counterUid", 10}, {"delta", 1}}}
                            )}}}}}
                   )}}},
                {"interval",
                 Fixture::array(
                     {{{"uid", 52},
                       {"intervalMs", 1000},
                       {"type", "sequence"},
                       {"available", 30},
                       {"outcome",
                        Fixture::array({{{"type", "counter"}, {"counterUid", 10}, {"delta", 1}}})}},
                      {{"uid", 51},
                       {"intervalMs", 500},
                       {"type", "roll"},
                       {"roll", Fixture::array({{{"chance", 0}, {"outcome", nullptr}}})}}}
                 )},
                {"interactions",
                 Fixture::array(
                     {{{"uid", 60},
                       {"on", "apply"},
                       {"selector", {{"type", "any"}}},
                       {"dragged", {{"type", "sequence"}, {"outcome", Fixture::array()}}}}}
                 )},
                {"conditions",
                 Fixture::array(
                     {{{"uid", 30},
                       {"root",
                        {{"type", "group"},
                         {"uid", 31},
                         {"operator", "and"},
                         {"not", true},
                         {"children",
                          Fixture::array(
                              {{{"type", "counter"}, {"counterUid", 10}, {"min", 1}},
                               {{"type", "range"},
                                {"query",
                                 {{"selector", {{"type", "group"}, {"groupUid", 20}}},
                                  {"distance", "spaces"}}},
                                {"min", 1},
                                {"hasHint", true}}}
                          )}}}}}
                 )}}}}},
            {"spaces",
             Fixture::array(
                 {{{"uid", 2},
                   {"width", 2},
                   {"height", 2},
                   {"mask", Fixture::array({{{"x", 1}, {"y", 1}}})},
                   {"board", Fixture::array({{{"x", 0}, {"y", 0}, {"itemUid", 1}}})},
                   {"atmosphereUid", 70}}}
             )},
            {"atmospheres",
             Fixture::array(
                 {{{"uid", 70},
                   {"lighting", {{"phases", Fixture::array({{{"uid", 71}, {"time", 0}}})}}}}}
             )},
            {"counters", Fixture::array({{{"uid", 10}}})},
            {"groups", Fixture::array({{{"uid", 20}}})},
            {"music", {{"playlists", {{"80", Fixture::object()}}}, {"defaultPlaylistUid", 80}}},
            {"start",
             {{"currentSpaceUid", 2}, {"time", 0}, {"initialSpaceUids", Fixture::array({2})}}}};
    }
} // namespace

// This new core cannot reuse old-core compiler objects as proof: incorrect dense
// linking mutates the wrong canonical lane, while eager body admission can reject
// an otherwise usable game before a selected operation reaches that operand.
void run_catalog_tests() {
    auto source = authored();
    source["items"]["1"]["groups"].push_back(20);
    source["items"]["1"]["groups"].push_back(999);
    source["items"]["1"]["counters"].push_back(
        {{"uid", 10}, {"initial", 3}, {"min", 0}, {"max", 5}}
    );
    constexpr auto largest_uid = std::numeric_limits<std::uint32_t>::max();
    source["items"]["4294967295"] = {{"uid", largest_uid}, {"ui", "detail"}, {"trigger", "open"}};
    Catalog catalog{FixtureInput(source)};
    const auto &item = *catalog.item(1);
    const auto *sparse = catalog.item(largest_uid);
    require(
        sparse && sparse->uid == largest_uid && sparse->slot != item.slot &&
            catalog.item_at(catalog.item_slot(largest_uid)).uid == largest_uid &&
            catalog.item_at(catalog.item_slot(1)).uid == 1,
        "A maximum-u32 authored UID must resolve exactly beside an ordinary Item UID"
    );
    require(
        item.counters[0].counter.slot == 0 && item.groups[0].slot == 0 &&
            item.counters[0].receipt.bounds.present == 3,
        "Authored sparse identities must resolve to the exact canonical counter/group lanes"
    );
    require(
        item.groups.size() == 3 && !item.groups.back().found() && item.indexed_groups.size() == 1 &&
            item.indexed_groups[0] == 0 && item.counters.size() == 1 &&
            item.counters[0].receipt.value.number() == 3,
        "Compiled membership must deduplicate known groups and last-value Counter defaults "
        "while retaining authored group references"
    );
    const auto &recipe = catalog.recipe_at(item.recipes[0]);
    require(
        recipe.available.slot == item.conditions[0] && recipe.owner == item.slot,
        "An Outcome compiled before Conditions must link its forward gate in the same owner"
    );
    const auto &program = catalog.condition_at(item.conditions[0]);
    const auto code = catalog.code(program.code);
    const auto probes = catalog.probes(program.probes);
    require(
        code.size() == 3 && code[0].code == ConditionCode::some &&
            code[0].end == program.code.begin + 3 && code[1].inverted && code[2].inverted &&
            code[0].last_hint == program.code.begin + 2 && probes.size() == 2 &&
            probes[0].kind == ProbeKind::counter && probes[1].kind == ProbeKind::origin &&
            catalog.prerequisites(program.prerequisites).size() == 1,
        "Negation lowering must retain independent authored admission and numeric prerequisites"
    );
    require(
        item.intervals && (*item.intervals)[0].receipt_slot == 1 &&
            (*item.intervals)[1].receipt_slot == 0 &&
            *catalog.interval_at_receipt(item.slot, 0).uid == 51 &&
            *catalog.interval_at_receipt(item.slot, 1).uid == 52,
        "Timer receipt addresses must preserve UID sorting without reordering authored execution"
    );
    const auto &missed = catalog.outcome((*item.intervals)[1].outcome);
    const auto &chance_choice = catalog.choices(*missed.choices)[0];
    const auto &chance = catalog.chances(*chance_choice.entries)[0];
    require(
        chance.chance && *chance.chance == 0 && !chance.effects &&
            catalog.space(2)->contains({0, 0}) && !catalog.space(2)->contains({1, 1}) &&
            catalog.space(2)->board->at(0).item.slot == item.slot,
        "An unselected roll body must remain deferred while initial Board addresses are concrete"
    );

    source["items"]["1"]["interval"][0]["intervalMs"] = "later";
    source["items"]["1"]["ui"] = "later";
    source["start"]["time"] = 1500;
    Catalog deferred{FixtureInput(source)};
    require(
        !deferred.item(1)->intervals->at(0).period_ms && !deferred.item(1)->ui &&
            !deferred.startup().time,
        "Timer headers, Item presentation and startup Clock must retain their exact read boundary"
    );

    source = authored();
    source["items"]["1"]["conditions"][0]["root"] =
        Fixture{{"type", "pattern"},
                {"cells",
                 Fixture::array(
                     {{{"dx", 0}, {"dy", 0}, {"expect", {{"type", "item"}, {"itemUid", 999}}}},
                      {{"dx", 0}, {"dy", 0}, {"expect", {{"type", "any"}}}}}
                 )}};
    Catalog missing{FixtureInput(source)};
    const auto &missing_program = *missing.condition(missing.item_slot(1), 30);
    const auto missing_probes = missing.probes(missing_program.probes);
    require(
        missing_probes.size() == 1 && missing_probes[0].kind == ProbeKind::fault &&
            missing.fault(missing_probes[0].operand).reason == FaultReason::missing_item &&
            missing.fault(missing_probes[0].operand).reference == 999,
        "A later overwrite of a Pattern cell must not hide its earlier selector admission failure"
    );

    source = authored();
    source["items"]["1"]["interval"][0] = Fixture{
        {"uid", 52},
        {"intervalMs", 1000},
        {"type", "roll-set"},
        {"sets",
         Fixture::array({{{"type", "sequence"}, {"weight", 0}, {"outcome", Fixture::array()}}})}};
    bool rejected = false;
    try {
        Catalog invalid{FixtureInput(source)};
    } catch (const CatalogAdmissionError &error) {
        rejected = error.invalid_message;
    }
    require(
        rejected,
        "Invalid weighted alternatives remain eager even inside a deferred interval owner"
    );

    source = authored();
    source["items"]["1"]["interval"][0] =
        Fixture{{"uid", 52},
                {"intervalMs", 1000},
                {"type", "roll-set"},
                {"sets",
                 Fixture::array(
                     {{{"type", "sequence"}, {"weight", 1e308}, {"outcome", Fixture::array()}},
                      {{"type", "sequence"}, {"weight", 1e308}, {"outcome", Fixture::array()}}}
                 )}};
    rejected = false;
    try {
        Catalog invalid{FixtureInput(source)};
    } catch (const CatalogAdmissionError &error) {
        rejected = error.invalid_message;
    }
    require(rejected, "Finite weights whose sum overflows must reject during Catalog admission");

    source = authored();
    source["items"]["1"]["production"]["lines"][0]["outcome"]["outcome"][0]["counterUid"] = 0;
    rejected = false;
    try {
        Catalog invalid{FixtureInput(source)};
    } catch (const CatalogAdmissionError &error) {
        rejected = !error.invalid_message;
    }
    require(
        rejected,
        "An invalid authored UID in Production must escape operand lowering during "
        "Config admission"
    );
    source = authored();
    source["items"]["1"]["interval"][0]["outcome"][0]["counterUid"] = 0;
    Catalog invalid_interval{FixtureInput(source)};
    require(
        !invalid_interval.item(1)->intervals,
        "The same malformed Outcome UID in an Interval belongs to its enclosing deferred array "
        "boundary"
    );

    source = authored();
    source["items"]["1"]["counters"].push_back(
        {{"uid", 10}, {"initial", 3}, {"min", 0}, {"max", 5}}
    );
    source["items"]["1"]["counters"][0].erase("min");
    source["items"]["1"]["counters"][0].erase("max");
    rejected = false;
    try {
        Catalog invalid{FixtureInput(source)};
    } catch (const CatalogAdmissionError &error) {
        rejected = !error.invalid_message;
    }
    require(
        rejected,
        "An invalid earlier Counter row must fail before a later duplicate can "
        "replace its default value"
    );
}
