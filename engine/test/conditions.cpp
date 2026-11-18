#include "condition/service/conditions.hpp"
#include "game_error/error/failure.hpp"
#include "support/wire_fixture.hpp"

#include <stdexcept>
#include <tuple>
#include <utility>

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
                {"trigger", "open"},
                {"groups", Fixture::array({20})},
                {"counters",
                 Fixture::array({{{"uid", 10}, {"initial", 5}, {"min", 0}, {"max", 10}}})},
                {"conditions",
                 Fixture::array(
                     {{{"uid", 30},
                       {"root", {{"type", "counter"}, {"counterUid", 10}, {"max", 5}}}},
                      {{"uid", 31},
                       {"root", {{"type", "counter"}, {"counterUid", 10}, {"min", 7}}}},
                      {{"uid", 32},
                       {"root",
                        {{"type", "group"},
                         {"uid", 33},
                         {"operator", "and"},
                         {"children",
                          Fixture::array(
                              {{{"type", "counter"}, {"counterUid", 10}, {"max", 5}},
                               {{"type", "range"},
                                {"query", {{"selector", {{"type", "any"}}}, {"distance", "any"}}},
                                {"max", 0}},
                               {{"type", "in-space"}, {"spaceUid", 101}},
                               {{"type", "atmosphere-phase"},
                                {"atmosphereUid", 200},
                                {"phaseUid", 202},
                                {"space", {{"type", "origin"}}}}}
                          )}}}},
                      {{"uid", 40},
                       {"root",
                        {{"type", "group"},
                         {"uid", 41},
                         {"operator", "or"},
                         {"children",
                          Fixture::array(
                              {{{"type", "time"}, {"min", 0}, {"max", 1439}},
                               {{"type", "counter"}, {"counterUid", 10}, {"not", true}},
                               {{"type", "counter"}, {"counterUid", 11}, {"hasHint", true}}}
                          )}}}},
                      {{"uid", 50}, {"root", {{"type", "counter"}, {"counterUid", 999}}}},
                      {{"uid", 51},
                       {"root",
                        {{"type", "group"},
                         {"uid", 52},
                         {"operator", "or"},
                         {"children",
                          Fixture::array(
                              {{{"type", "time"}, {"min", 0}, {"max", 1439}},
                               {{"type", "range"},
                                {"query",
                                 {{"selector", {{"type", "group"}, {"groupUid", 999}}},
                                  {"distance", "any"}}}}}
                          )}}}},
                      {{"uid", 60},
                       {"root",
                        {{"type", "pattern"},
                         {"cells",
                          Fixture::array(
                              {{{"dx", 0},
                                {"dy", 0},
                                {"expect", {{"type", "item"}, {"itemUid", 1}}}},
                               {{"dx", 1}, {"dy", 0}, {"expect", "empty"}}}
                          )}}}},
                      {{"uid", 61},
                       {"root",
                        {{"type", "pattern"},
                         {"cells",
                          Fixture::array(
                              {{{"dx", 0}, {"dy", 0}, {"expect", {{"type", "any"}}}},
                               {{"dx", 1}, {"dy", 0}, {"expect", "empty"}}}
                          )}}}},
                      {{"uid", 70},
                       {"root",
                        {{"type", "group"},
                         {"uid", 71},
                         {"operator", "and"},
                         {"children",
                          Fixture::array(
                              {{{"type", "counter"}, {"counterUid", 10}, {"min", 9}},
                               {{"type", "counter"},
                                {"counterUid", 10},
                                {"min", 8},
                                {"hasHint", true}}}
                          )}}}},
                      {{"uid", 80},
                       {"root",
                        {{"type", "range"},
                         {"query",
                          {{"selector", {{"type", "group"}, {"groupUid", 20}}},
                           {"distance", "far"}}},
                         {"min", 1},
                         {"max", 1}}}},
                      {{"uid", 90},
                       {"root",
                        {{"type", "pattern"},
                         {"cells",
                          Fixture::array(
                              {{{"dx", 0}, {"dy", 0}, {"expect", {{"type", "any"}}}},
                               {{"dx", 1}, {"dy", 0}, {"expect", {{"type", "any"}}}},
                               {{"dx", -1}, {"dy", 0}, {"expect", "empty"}},
                               {{"dx", 0}, {"dy", -1}, {"expect", "empty"}}}
                          )}}}},
                      {{"uid", 91},
                       {"root",
                        {{"type", "pattern"},
                         {"cells",
                          Fixture::array(
                              {{{"dx", 0}, {"dy", 0}, {"expect", {{"type", "any"}}}},
                               {{"dx", -1}, {"dy", 0}, {"expect", {{"type", "any"}}}},
                               {{"dx", 1}, {"dy", 0}, {"expect", "empty"}},
                               {{"dx", 0}, {"dy", 1}, {"expect", "empty"}}}
                          )}}}},
                      {{"uid", 92},
                       {"root",
                        {{"type", "pattern"},
                         {"cells",
                          Fixture::array(
                              {{{"dx", 0},
                                {"dy", 0},
                                {"expect", {{"type", "group"}, {"groupUid", 20}}}},
                               {{"dx", 1},
                                {"dy", 0},
                                {"expect", {{"type", "item"}, {"itemUid", 1}}}},
                               {{"dx", -1}, {"dy", 0}, {"expect", "empty"}},
                               {{"dx", 0}, {"dy", -1}, {"expect", "empty"}}}
                          )}}}},
                      {{"uid", 93},
                       {"root",
                        {{"type", "pattern"},
                         {"cells",
                          Fixture::array(
                              {{{"dx", 0},
                                {"dy", 0},
                                {"expect", {{"type", "group"}, {"groupUid", 20}}}},
                               {{"dx", -1},
                                {"dy", 0},
                                {"expect", {{"type", "item"}, {"itemUid", 1}}}},
                               {{"dx", 1}, {"dy", 0}, {"expect", "empty"}},
                               {{"dx", 0}, {"dy", 1}, {"expect", "empty"}}}
                          )}}}},
                      {{"uid", 94},
                       {"root",
                        {{"type", "pattern"},
                         {"cells",
                          Fixture::array(
                              {{{"dx", 1}, {"dy", 0}, {"expect", "empty"}},
                               {{"dx", 1}, {"dy", 0}, {"expect", {{"type", "any"}}}}}
                          )}}}},
                      {{"uid", 95},
                       {"root",
                        {{"type", "pattern"},
                         {"cells",
                          Fixture::array(
                              {{{"dx", 1}, {"dy", 0}, {"expect", {{"type", "any"}}}},
                               {{"dx", 1}, {"dy", 0}, {"expect", "empty"}}}
                          )}}}},
                      {{"uid", 96},
                       {"root",
                        {{"type", "pattern"},
                         {"cells",
                          Fixture::array(
                              {{{"dx", 1},
                                {"dy", 0},
                                {"expect", {{"type", "item"}, {"itemUid", 2}}}},
                               {{"dx", 1},
                                {"dy", 0},
                                {"expect", {{"type", "group"}, {"groupUid", 20}}}}}
                          )}}}},
                      {{"uid", 97},
                       {"root",
                        {{"type", "pattern"},
                         {"cells",
                          Fixture::array(
                              {{{"dx", 1},
                                {"dy", 0},
                                {"expect", {{"type", "group"}, {"groupUid", 20}}}},
                               {{"dx", 1},
                                {"dy", 0},
                                {"expect", {{"type", "item"}, {"itemUid", 2}}}}}
                          )}}}}}
                 )}}},
              {"2", {{"ui", "detail"}, {"trigger", "open"}}}}},
            {"spaces",
             Fixture::array(
                 {{{"uid", 100},
                   {"width", 4},
                   {"height", 4},
                   {"mask", Fixture::array({{{"x", 1}, {"y", 1}}})},
                   {"board", Fixture::array()},
                   {"atmosphereUid", 200}},
                  {{"uid", 101},
                   {"width", 3},
                   {"height", 3},
                   {"board", Fixture::array()},
                   {"atmosphereUid", 200}},
                  {{"uid", 102},
                   {"width", 64},
                   {"height", 64},
                   {"board", Fixture::array()},
                   {"atmosphereUid", 200}}}
             )},
            {"counters", Fixture::array({{{"uid", 10}}, {{"uid", 11}}})},
            {"groups", Fixture::array({{{"uid", 20}}})},
            {"atmospheres",
             Fixture::array(
                 {{{"uid", 200},
                   {"lighting",
                    {{"phases",
                      Fixture::array(
                          {{{"uid", 201}, {"time", 0}}, {{"uid", 202}, {"time", 800}}}
                      )}}}}}
             )},
            {"start",
             {{"currentSpaceUid", 100},
              {"time", 900},
              {"initialSpaceUids", Fixture::array({100})}}}};
    }

    // These are the retired Condition reader's product risks. Exercise the actual
    // compiled programs and World receipts; no second runtime is constructed here.
    void ordered_boolean_and_admission() {
        auto definitions = authored();
        definitions["start"]["time"] = 360.25;
        definitions["items"]["1"]["conditions"] = Fixture::array(
            {{{"uid", 300},
              {"root",
               {{"type", "group"},
                {"uid", 301},
                {"operator", "and"},
                {"children",
                 Fixture::array(
                     {{{"type", "time"},
                       {"min", 600},
                       {"max", 900},
                       {"not", true},
                       {"hasHint", true}},
                      {{"type", "time"}, {"min", 0}, {"max", 360.25}, {"hasHint", true}}}
                 )}}}},
             {{"uid", 302},
              {"root",
               {{"type", "group"},
                {"uid", 303},
                {"operator", "and"},
                {"children",
                 Fixture::array(
                     {{{"type", "time"}, {"min", 0}, {"max", 360.25}, {"hasHint", true}},
                      {{"type", "time"},
                       {"min", 0},
                       {"max", 360.25},
                       {"not", true},
                       {"hasHint", true}}}
                 )}}}},
             {{"uid", 304},
              {"root",
               {{"type", "group"},
                {"uid", 305},
                {"operator", "or"},
                {"not", true},
                {"children",
                 Fixture::array(
                     {{{"type", "time"}, {"min", 0}, {"max", 360.25}},
                      {{"type", "time"}, {"min", 600}, {"max", 900}, {"hasHint", true}}}
                 )}}}},
             {{"uid", 306},
              {"root",
               {{"type", "group"},
                {"uid", 307},
                {"operator", "and"},
                {"children",
                 Fixture::array(
                     {{{"type", "time"}, {"min", 360.25}, {"max", 360.25}, {"not", true}},
                      {{"type", "group"},
                       {"uid", 308},
                       {"operator", "or"},
                       {"not", true},
                       {"children",
                        Fixture::array(
                            {{{"type", "time"}, {"min", 360.25}, {"max", 360.25}},
                             {{"type", "group"},
                              {"uid", 309},
                              {"operator", "and"},
                              {"children",
                               Fixture::array(
                                   {{{"type", "time"},
                                     {"min", 360.25},
                                     {"max", 360.25},
                                     {"hasHint", true}},
                                    {{"type", "time"},
                                     {"min", 360.25},
                                     {"max", 360.25},
                                     {"hasHint", true}}}
                               )}}}
                        )}}}
                 )}}}},
             {{"uid", 310}, {"root", {{"type", "time"}, {"min", 1320}, {"max", 360.25}}}},
             {{"uid", 311}, {"root", {{"type", "time"}, {"min", 360.25}, {"max", 360.25}}}},
             {{"uid", 312},
              {"root",
               {{"type", "group"},
                {"uid", 313},
                {"operator", "or"},
                {"children",
                 Fixture::array(
                     {{{"type", "time"}, {"min", 0}, {"max", 1439}},
                      {{"type", "counter"}, {"counterUid", 10}, {"min", 0}}}
                 )}}}},
             {{"uid", 314},
              {"root",
               {{"type", "group"},
                {"uid", 315},
                {"operator", "and"},
                {"not", true},
                {"children",
                 Fixture::array({{{"type", "counter"}, {"counterUid", 10}, {"min", 0}}})}}}},
             {{"uid", 316}, {"root", {{"type", "has-counter"}, {"counterUid", 10}, {"not", true}}}},
             {{"uid", 317},
              {"root",
               {{"type", "group"},
                {"uid", 318},
                {"operator", "or"},
                {"children",
                 Fixture::array(
                     {{{"type", "has-counter"}, {"counterUid", 10}, {"not", true}},
                      {{"type", "counter"}, {"counterUid", 10}, {"min", 0}}}
                 )}}}},
             {{"uid", 319},
              {"root",
               {{"type", "group"},
                {"uid", 320},
                {"operator", "or"},
                {"children",
                 Fixture::array(
                     {{{"type", "counter"}, {"counterUid", 10}, {"min", 1}},
                      {{"type", "counter"}, {"counterUid", 11}, {"min", 1}, {"hasHint", true}},
                      {{"type", "counter"}, {"counterUid", 10}, {"min", 1}, {"hasHint", true}}}
                 )}}}},
             {{"uid", 321},
              {"root",
               {{"type", "group"},
                {"uid", 322},
                {"operator", "or"},
                {"children",
                 Fixture::array(
                     {{{"type", "time"}, {"min", 0}, {"max", 1439}},
                      {{"type", "in-space"}, {"spaceUid", 100}}}
                 )}}}},
             {{"uid", 323},
              {"root",
               {{"type", "group"},
                {"uid", 324},
                {"operator", "or"},
                {"children",
                 Fixture::array(
                     {{{"type", "time"}, {"min", 0}, {"max", 1439}},
                      {{"type", "in-space"}, {"spaceUid", 999}}}
                 )}}}},
             {{"uid", 325},
              {"root",
               {{"type", "range"},
                {"min", 1},
                {"query",
                 {{"selector", {{"type", "item"}, {"itemUid", 999}}}, {"distance", "any"}}}}}}}
        );
        const Catalog catalog{FixtureInput(definitions)};
        IdentityIssuer issuer;
        World world(catalog, issuer);
        UndoScope setup(world.memory());
        const auto home = world.initialize_space(catalog.space_slot(100), 0);
        world.navigate(home);
        const auto owner = world.create_item(catalog.item_slot(1), home, 0, 0);
        const auto empty = world.create_item(catalog.item_slot(2), home, 1, 0);
        Conditions conditions(catalog);
        const CatalogReference author{1, catalog.item_slot(1)};
        const FrameFacts facts{world.read(),
                               {},
                               world.read().item_id(owner),
                               BoardLocation{home, 0, 0},
                               world.read(),
                               author};
        const auto pass = conditions.evaluate(300, facts, true);
        const auto fail = conditions.evaluate(302, facts, true);
        const auto absent_hint = conditions.evaluate(304, facts, true);
        require(
            pass.active && pass.witness.group_uid == 301 && pass.witness.rule_index == 0 &&
                !pass.has_hint && !fail.active && fail.has_hint && fail.witness.group_uid == 303 &&
                fail.witness.rule_index == 1 && !absent_hint.active && !absent_hint.has_hint &&
                absent_hint.witness.group_uid == 305 && absent_hint.witness.rule_index == 0,
            "Ordered AND/OR/NOT changed the deciding witness or invented a fallback hint"
        );
        const auto explained = conditions.evaluate(306, facts, true);
        const auto boolean = conditions.evaluate(306, facts, false);
        require(
            !explained.active && explained.has_hint && explained.witness.group_uid == 309 &&
                explained.witness.rule_index == 0 && !boolean.active && !boolean.has_hint &&
                boolean.witness.group_uid == 307 && boolean.witness.rule_index == 0,
            "Nested NOT changed ordered explanation or evaluated past the silent Boolean blocker"
        );
        require(
            conditions.evaluate(310, facts).active && conditions.evaluate(311, facts).active,
            "Overnight endpoints and exact fractional clock equality must be inclusive"
        );
        for (const auto &[value, active] : {std::pair<double, bool>{1320, true},
                                            {0, true},
                                            {360.25, true},
                                            {360.2501, false},
                                            {1319.9999, false}}) {
            const auto time = Clock::admit(value);
            if (!time)
                throw std::runtime_error("Overnight fixture clock was invalid");
            world.assign_time(*time);
            require(
                conditions.evaluate(310, facts).active == active &&
                    conditions.evaluate(311, facts).active == (value == 360.25),
                "Inclusive overnight range or exact fractional clock changed at an adjacent "
                "boundary"
            );
        }
        const auto original_time = Clock::admit(360.25);
        if (!original_time)
            throw std::runtime_error("Condition fixture clock was invalid");
        world.assign_time(*original_time);
        const FrameFacts no_counter{world.read(),
                                    SelfReceipt{world.read(), empty},
                                    world.read().item_id(empty),
                                    {},
                                    world.read(),
                                    author};
        require(
            !conditions.evaluate(312, no_counter).active &&
                !conditions.evaluate(314, no_counter).active &&
                conditions.evaluate(316, no_counter).active &&
                !conditions.evaluate(317, no_counter).active,
            "Missing numeric receipts must disable the entire Condition outside OR/NOT, while "
            "presence remains negatable"
        );
        const auto missing = conditions.evaluate(319, no_counter, true);
        require(
            !missing.active && missing.has_hint && missing.witness.group_uid == 320 &&
                missing.witness.rule_index == 1 &&
                conditions.evaluate(319, no_counter, false).witness.rule_index == 0,
            "Missing numeric explanation must select the first hinted prerequisite after a "
            "silent one"
        );
        const auto rejects = [&](
                                 DefinitionId uid,
                                 FrameFacts candidate,
                                 FailureTag tag,
                                 std::initializer_list<std::pair<FailureField, Fixture>> expected
                             ) {
            try {
                static_cast<void>(conditions.evaluate(uid, candidate));
            } catch (const Failure &failure) {
                auto fields = Fixture::array({failure.wire_code()});
                for (const auto &[field, value] : expected)
                    fields.push_back(Fixture::array({std::to_underlying(field), value}));
                return failure.tag() == tag && wire_failure(failure) == fields;
            }
            return false;
        };
        auto candidate = facts;
        candidate.origin.reset();
        require(
            rejects(
                321,
                candidate,
                FailureTag::condition,
                {{FailureField::definitions_uid, 1},
                 {FailureField::condition_uid, 321},
                 {FailureField::ruleset_uid, 322},
                 {FailureField::rule_index, 1},
                 {FailureField::reason, "missing-origin"}}
            ),
            "Later spatial prerequisites must admit origin before a passing OR alternative"
        );
        auto absent_room = facts;
        absent_room.origin = BoardLocation{999, 0, 0};
        require(
            rejects(321, absent_room, FailureTag::space, {{FailureField::space, 999}}),
            "An uninitialized origin must preserve its exact missing instance failure"
        );
        auto invalid_origin = facts;
        invalid_origin.origin = BoardLocation{home, 4, 0};
        require(
            rejects(
                321,
                invalid_origin,
                FailureTag::condition,
                {{FailureField::definitions_uid, 1},
                 {FailureField::condition_uid, 321},
                 {FailureField::ruleset_uid, 322},
                 {FailureField::rule_index, 1},
                 {FailureField::reason, "invalid-origin"}}
            ) &&
                rejects(
                    323,
                    facts,
                    FailureTag::condition,
                    {{FailureField::definitions_uid, 1},
                     {FailureField::condition_uid, 323},
                     {FailureField::ruleset_uid, 324},
                     {FailureField::rule_index, 1},
                     {FailureField::reason, "missing-space"},
                     {FailureField::space_uid, 999}}
                ) &&
                rejects(325, facts, FailureTag::item, {{FailureField::item_uid, 999}}) &&
                rejects(
                    999,
                    facts,
                    FailureTag::condition,
                    {{FailureField::definitions_uid, 1},
                     {FailureField::condition_uid, 999},
                     {FailureField::reason, "missing-condition"}}
                ),
            "Condition preflight must preserve exact invalid origin and missing static references"
        );
        auto invalid_self = facts;
        invalid_self.self.emplace(world.read(), empty);
        require(
            rejects(
                300,
                invalid_self,
                FailureTag::condition,
                {{FailureField::definitions_uid, 1},
                 {FailureField::condition_uid, 300},
                 {FailureField::reason, "invalid-subject"}}
            ),
            "An explicit Self receipt must match the supplied subject identity even for a "
            "time-only gate"
        );
    }

    void population_ranges_and_directional_patterns() {
        auto definitions = authored();
        definitions["spaces"][0]["width"] = 10;
        definitions["spaces"][0]["height"] = 10;
        definitions["spaces"][0]["mask"] = Fixture::array();
        auto &programs = definitions["items"]["1"]["conditions"];
        programs = Fixture::array();
        const Fixture query{{"selector", {{"type", "item"}, {"itemUid", 2}}}, {"distance", "any"}};
        const Fixture bounds = Fixture::array(
            {{{"max", 0}},
             {{"min", 0}},
             {{"min", 2}},
             {{"max", 2}},
             {{"min", 2}, {"max", 2}},
             {{"min", 1}, {"max", 3}},
             {{"min", 1}}}
        );
        DefinitionId uid = 400;
        for (const auto &bound : bounds) {
            Fixture root{{"type", "range"}, {"query", query}};
            for (const auto &[key, value] : bound.members())
                root[key] = value;
            programs.push_back({{"uid", uid++}, {"root", root}});
        }
        programs.push_back(
            Fixture{{"uid", 410},
                    {"root",
                     {{"type", "pattern"},
                      {"hasHint", true},
                      {"cells",
                       Fixture::array(
                           {{{"dx", 1}, {"dy", 0}, {"expect", {{"type", "item"}, {"itemUid", 2}}}},
                            {{"dx", -1}, {"dy", 0}, {"expect", {{"type", "any"}}}},
                            {{"dx", 1}, {"dy", 1}, {"expect", "empty"}}}
                       )}}}}
        );
        programs.push_back(
            Fixture{{"uid", 411},
                    {"root",
                     {{"type", "pattern"},
                      {"cells",
                       Fixture::array(
                           {{{"dx", -1}, {"dy", -1}, {"expect", "empty"}},
                            {{"dx", 0}, {"dy", -1}, {"expect", "empty"}},
                            {{"dx", 1}, {"dy", -1}, {"expect", "empty"}},
                            {{"dx", -1}, {"dy", 0}, {"expect", "empty"}},
                            {{"dx", 1}, {"dy", 0}, {"expect", "empty"}},
                            {{"dx", -1}, {"dy", 1}, {"expect", "empty"}},
                            {{"dx", 0}, {"dy", 1}, {"expect", "empty"}},
                            {{"dx", 1}, {"dy", 1}, {"expect", "empty"}}}
                       )}}}}
        );
        programs.push_back(
            Fixture{{"uid", 412},
                    {"root",
                     {{"type", "pattern"},
                      {"cells",
                       Fixture::array({{{"dx", 1}, {"dy", 0}, {"expect", {{"type", "any"}}}}})}}}}
        );
        const Catalog catalog{FixtureInput(definitions)};
        IdentityIssuer issuer;
        World world(catalog, issuer);
        UndoScope setup(world.memory());
        const auto home = world.initialize_space(catalog.space_slot(100), 0);
        world.navigate(home);
        const auto owner = world.create_item(catalog.item_slot(1), home, 2, 2);
        const auto other =
            world.initialize_space(catalog.space_slot(101), world.read().item_id(owner));
        static_cast<void>(world.create_item(catalog.item_slot(2), other, 0, 0));
        Conditions conditions(catalog);
        const CatalogReference author{1, catalog.item_slot(1)};
        const auto facts = [&] {
            return FrameFacts{world.read(),
                              {},
                              world.read().item_id(owner),
                              BoardLocation{home, 2, 2},
                              world.read(),
                              author};
        };
        const bool expected[4][7] = {{true, true, false, true, false, false, false},
                                     {false, true, false, true, false, true, true},
                                     {false, true, true, true, true, true, true},
                                     {false, true, true, false, false, true, true}};
        for (std::uint32_t count = 0; count != 4; ++count) {
            if (count)
                static_cast<void>(world.create_item(catalog.item_slot(2), home, count + 3, 2));
            for (std::uint32_t index = 0; index != 7; ++index)
                require(
                    conditions.evaluate(400 + index, facts()).active == expected[count][index],
                    "Exists/exact/one-sided inclusive ranges changed a zero or boundary count"
                );
        }
        const auto right = world.create_item(catalog.item_slot(2), home, 3, 2);
        static_cast<void>(world.create_item(catalog.item_slot(1), home, 1, 2));
        ReadFence pinned(world.memory());
        const auto population = world.read(pinned);
        require(
            conditions.evaluate(410, facts()).active,
            "Directional Pattern must match every positive selector before its final empty guard"
        );
        const auto blocker = world.create_item(catalog.item_slot(2), home, 3, 3);
        require(
            !conditions.evaluate(410, facts(), true).active &&
                conditions.evaluate(410, facts(), true).has_hint,
            "A later occupied empty guard must reject a Pattern after positive cells match"
        );
        world.relocate_item(right, {other, 1, 0});
        const FrameFacts old{population,
                             {},
                             world.read().item_id(owner),
                             BoardLocation{home, 2, 2},
                             world.read(),
                             author};
        require(
            conditions.evaluate(410, old).active && !conditions.evaluate(410, facts()).active,
            "Pinned Pattern cells must ignore later context occupants and a same-coordinate remote "
            "identity"
        );
        static_cast<void>(world.retire_item_tree(blocker));
        world.relocate_item(right, {home, 2, 1});
        require(
            !conditions.evaluate(410, facts()).active,
            "A matching Item in the wrong direction must not satisfy the Pattern"
        );
        world.relocate_item(right, {home, 3, 2});
        require(
            conditions.evaluate(410, facts()).active,
            "Restoring the exact directional occupant must restore the Pattern truth"
        );
        static_cast<void>(world.create_item(catalog.item_slot(2), home, 3, 3));
        static_cast<void>(world.create_item(catalog.item_slot(2), home, 4, 4));
        const Selector any;
        const BoardLocation origin{home, 2, 2};
        require(
            world.read().population_count(any, Reach::self, origin) == 1 &&
                world.read().population_count(any, Reach::adjacent, origin) == 3 &&
                world.read().population_count(any, Reach::two, origin) == 2 &&
                world.read().population_count(any, Reach::adjacent_or_two, origin) == 5 &&
                world.read().population_count(any, Reach::away, origin) == 7 &&
                world.read().population_count(any, Reach::board, origin) == 8 &&
                world.read().population_count(any, Reach::world, origin) == 9,
            "Close/Near/Close+Near/Far must exclude Self and other Boards without changing exact "
            "rings"
        );
        require(
            !conditions.evaluate(411, facts()).active && conditions.evaluate(412, facts()).active,
            "An empty-only Pattern must still reject an occupied neighbor"
        );
        for (auto item = world.read().first_item(); item.slot != no_slot;) {
            const auto next = world.read().next_item(item);
            if (item != owner)
                static_cast<void>(world.retire_item_tree(item));
            item = next;
        }
        require(
            conditions.evaluate(411, facts()).active && !conditions.evaluate(412, facts()).active,
            "An empty-only Pattern must admit all eight empty cells without inventing a positive "
            "occupant"
        );
        world.relocate_item(owner, {home, 0, 0});
        const FrameFacts corner{world.read(),
                                {},
                                world.read().item_id(owner),
                                BoardLocation{home, 0, 0},
                                world.read(),
                                author};
        require(
            conditions.evaluate(411, corner).active && !conditions.evaluate(412, corner).active,
            "Empty Pattern cells outside the Board must remain empty at a corner"
        );
    }

    void exact_space_and_atmosphere_context() {
        auto definitions = authored();
        definitions["atmospheres"] = Fixture::array(
            {{{"uid", 200},
              {"lighting",
               {{"phases",
                 Fixture::array(
                     {{{"uid", 201}, {"time", 0.1}, {"blend", {{"duration", 30.2}}}},
                      {{"uid", 202}, {"time", 720}, {"blend", {{"duration", 30}}}},
                      {{"uid", 203}, {"time", 1080}, {"blend", {{"duration", 0}}}}}
                 )}}}},
             {{"uid", 210}, {"lighting", {{"phases", Fixture::array()}}}}}
        );
        auto &programs = definitions["items"]["1"]["conditions"];
        programs = Fixture::array(
            {{{"uid", 500}, {"root", {{"type", "in-space"}, {"spaceUid", 100}}}},
             {{"uid", 501},
              {"root",
               {{"type", "atmosphere-phase"},
                {"space", {{"type", "origin"}}},
                {"atmosphereUid", 200},
                {"phaseUid", 201}}}},
             {{"uid", 502},
              {"root",
               {{"type", "atmosphere-phase"},
                {"space", {{"type", "origin"}}},
                {"atmosphereUid", 200},
                {"phaseUid", 202}}}},
             {{"uid", 503},
              {"root",
               {{"type", "atmosphere-phase"},
                {"space", {{"type", "origin"}}},
                {"atmosphereUid", 200},
                {"phaseUid", 203}}}},
             {{"uid", 504},
              {"root",
               {{"type", "atmosphere-phase"},
                {"space", {{"type", "origin"}}},
                {"atmosphereUid", 200}}}},
             {{"uid", 505},
              {"root",
               {{"type", "atmosphere-phase"},
                {"space", {{"type", "origin"}}},
                {"atmosphereUid", 210}}}},
             {{"uid", 506},
              {"root",
               {{"type", "atmosphere-phase"},
                {"space", {{"type", "origin"}}},
                {"atmosphereUid", 210},
                {"not", true}}}},
             {{"uid", 507},
              {"root",
               {{"type", "atmosphere-phase"},
                {"space", {{"type", "space"}, {"spaceUid", 100}}},
                {"atmosphereUid", 200}}}},
             {{"uid", 508},
              {"root",
               {{"type", "atmosphere-phase"},
                {"space", {{"type", "space"}, {"spaceUid", 102}}},
                {"atmosphereUid", 200}}}},
             {{"uid", 509},
              {"root",
               {{"type", "atmosphere-phase"},
                {"space", {{"type", "origin"}}},
                {"atmosphereUid", 999}}}},
             {{"uid", 510},
              {"root",
               {{"type", "atmosphere-phase"},
                {"space", {{"type", "origin"}}},
                {"atmosphereUid", 210},
                {"phaseUid", 202}}}},
             {{"uid", 511},
              {"root",
               {{"type", "atmosphere-phase"},
                {"space", {{"type", "space"}, {"spaceUid", 999}}},
                {"atmosphereUid", 200}}}}}
        );
        const Catalog catalog{FixtureInput(definitions)};
        IdentityIssuer issuer;
        World world(catalog, issuer);
        UndoScope setup(world.memory());
        const auto home = world.initialize_space(catalog.space_slot(100), 0);
        const auto away = world.initialize_space(catalog.space_slot(101), 0);
        const auto owner = world.create_item(catalog.item_slot(1), home, 0, 0);
        const auto inventory =
            world.initialize_space(catalog.space_slot(100), world.read().item_id(owner));
        world.navigate(away);
        Conditions conditions(catalog);
        const CatalogReference author{1, catalog.item_slot(1)};
        const auto facts = [&](Identity space) {
            return FrameFacts{world.read(),
                              {},
                              0,
                              BoardLocation{space, 0, 0},
                              world.read(),
                              author};
        };
        require(
            conditions.evaluate(500, facts(home)).active &&
                conditions.evaluate(500, facts(inventory)).active &&
                !conditions.evaluate(500, facts(away)).active,
            "In-Space must use the exact global/owned instance active definition without Self or "
            "viewed-Space inference"
        );
        ReadFence pinned(world.memory());
        const auto original = world.read(pinned);
        static_cast<void>(world.reset_space(inventory, catalog.space_slot(101)));
        const FrameFacts reset_context{original,
                                       {},
                                       0,
                                       BoardLocation{inventory, 0, 0},
                                       world.read(),
                                       author};
        require(
            !conditions.evaluate(500, reset_context).active &&
                conditions
                    .evaluate(
                        500,
                        FrameFacts{world.read(), {}, 0, BoardLocation{home, 0, 0}, original, author}
                    )
                    .active,
            "Space reset must use admitted context active definition while preserving the original "
            "creating address"
        );
        const std::pair<double, DefinitionId> phases[] = {{1409.8999, 503},
                                                          {1409.9, 503},
                                                          {0, 503},
                                                          {0.1, 501},
                                                          {689.9999, 501},
                                                          {690, 501},
                                                          {719.9999, 501},
                                                          {720, 502},
                                                          {1080, 503}};
        for (const auto &[time, active] : phases) {
            const auto admitted = Clock::admit(time);
            if (!admitted)
                throw std::runtime_error("Atmosphere phase fixture clock was invalid");
            world.assign_time(*admitted);
            for (DefinitionId phase = 501; phase != 504; ++phase)
                require(
                    conditions.evaluate(phase, facts(home)).active == (phase == active),
                    "Daily blend duration must not advance the logical phase before its exact "
                    "fractional boundary"
                );
        }
        const auto time = Clock::admit(690);
        if (!time)
            throw std::runtime_error("Atmosphere handoff fixture clock was invalid");
        world.assign_time(*time);
        ReadFence before_handoff(world.memory());
        const auto source = world.read(before_handoff);
        world.select_atmosphere(inventory, 210, 2);
        const FrameFacts old_environment{world.read(),
                                         {},
                                         0,
                                         BoardLocation{inventory, 0, 0},
                                         source,
                                         author};
        const FrameFacts new_environment{source,
                                         {},
                                         0,
                                         BoardLocation{inventory, 0, 0},
                                         world.read(),
                                         author};
        require(
            conditions.evaluate(504, old_environment).active &&
                !conditions.evaluate(505, old_environment).active &&
                !conditions.evaluate(504, new_environment).active &&
                conditions.evaluate(505, new_environment).active &&
                !conditions.evaluate(506, new_environment).active &&
                conditions.evaluate(507, facts(inventory)).active &&
                !conditions.evaluate(508, facts(home)).active,
            "Atmosphere handoff must immediately expose its target identity, honor pinned context, "
            "and keep named globals distinct from Inventory instances"
        );
        const auto room = world.read().find_room(inventory);
        const auto environment = room ? world.read().atmosphere(*room) : std::nullopt;
        require(
            environment && environment->transition && environment->transition->elapsed == 0,
            "Condition reads must not advance or finish an Atmosphere transition"
        );
        const FrameFacts pinned_clock{source,
                                      {},
                                      0,
                                      BoardLocation{home, 0, 0},
                                      world.read(),
                                      author};
        const auto noon = Clock::admit(720);
        if (!noon)
            throw std::runtime_error("Atmosphere noon fixture clock was invalid");
        world.assign_time(*noon);
        require(
            conditions.evaluate(501, pinned_clock).active &&
                !conditions.evaluate(502, pinned_clock).active &&
                conditions.evaluate(502, facts(home)).active,
            "Atmosphere phase must use the pinned population clock with the separately admitted "
            "environment"
        );
        for (const auto &[uid, reason, field, value] :
             {std::tuple<DefinitionId, const char *, FailureField, DefinitionId>{
                  509,
                  "missing-atmosphere",
                  FailureField::atmosphere_uid,
                  999},
              {510, "missing-atmosphere-phase", FailureField::phase_uid, 202},
              {511, "missing-space", FailureField::space_uid, 999}}) {
            bool rejected = false;
            try {
                static_cast<void>(conditions.evaluate(uid, facts(home)));
            } catch (const Failure &failure) {
                const auto error = wire_failure(failure);
                rejected = failure.tag() == FailureTag::condition &&
                           wire_reference(error, FailureField::reason) == reason &&
                           wire_reference(error, field) == value &&
                           wire_reference(error, FailureField::condition_uid) == uid &&
                           wire_reference(error, FailureField::definitions_uid) == 1;
            }
            require(
                rejected,
                "Atmosphere-only admission must reject absent definitions and phase "
                "references rather than returning false"
            );
        }
    }
} // namespace

// The new executor has no inherited proof of read-fence ownership or admission
// order. These observations distinguish pinned population, captured Self and
// context geometry, then protect non-Boolean prerequisites and hint selection.
void run_condition_tests() {
    ordered_boolean_and_admission();
    population_ranges_and_directional_patterns();
    exact_space_and_atmosphere_context();
    Catalog catalog{FixtureInput(authored())};
    IdentityIssuer issuer;
    World world(catalog, issuer);
    Conditions conditions(catalog);
    const auto delta = CounterNumber::admit(2);
    if (!delta)
        throw std::runtime_error("Condition delta fixture is invalid");
    const CatalogReference author{1, catalog.item_slot(1)};
    Identity home = 0;
    ItemHandle owner;
    {
        UndoScope boot(world.memory());
        home = world.initialize_space(catalog.space_slot(100), 0);
        world.navigate(home);
        owner = world.create_item(author.slot, home, 0, 0);
        boot.commit();
    }
    const auto owner_id = world.read().item_id(owner);
    ReadFence population_fence(world.memory());
    const auto population = world.read(population_fence);
    UndoScope changes(world.memory());
    const auto inventory = world.initialize_space(catalog.space_slot(101), owner_id);
    const auto newborn = world.create_item(author.slot, inventory, 0, 0);
    const auto newborn_id = world.read().item_id(newborn);
    ReadFence self_fence(world.memory());
    const auto receipt = world.read(self_fence);
    require(
        world.change_counter(newborn, catalog.counter_slot(10), *delta),
        "Condition receipt setup failed"
    );
    const auto later = Clock::admit(10);
    if (!later)
        throw std::runtime_error("Condition clock fixture is invalid");
    world.assign_time(*later);
    const FrameFacts newborn_frame{population,
                                   SelfReceipt{receipt, newborn},
                                   newborn_id,
                                   BoardLocation{inventory, 0, 0},
                                   world.read(),
                                   author};
    require(
        conditions.evaluate(32, newborn_frame).active,
        "A newborn must use captured Counter, pinned population/clock, and newly admitted "
        "context geometry"
    );
    static_cast<void>(world.retire_item_tree(newborn));
    require(
        conditions.evaluate(32, newborn_frame).active,
        "Logical death in context must not replace the exact captured Self receipt"
    );

    require(
        world.change_counter(owner, catalog.counter_slot(10), *delta),
        "Condition lazy subject setup failed"
    );
    const FrameFacts owner_frame{population,
                                 {},
                                 owner_id,
                                 BoardLocation{home, 0, 0},
                                 world.read(),
                                 author};
    require(
        conditions.evaluate(30, owner_frame).active && !conditions.evaluate(31, owner_frame).active,
        "Lazy Self must prefer the pinned population over a changed context receipt"
    );
    require(
        !conditions.evaluate(70, owner_frame, false).has_hint &&
            conditions.evaluate(70, owner_frame, false).witness.rule_index == 0 &&
            conditions.evaluate(70, owner_frame, true).has_hint &&
            conditions.evaluate(70, owner_frame, true).witness.rule_index == 1,
        "Explanation must select the first relevant failed hint without changing gameplay truth"
    );

    const auto empty = world.create_item(catalog.item_slot(2), home, 1, 0);
    const auto empty_id = world.read().item_id(empty);
    const FrameFacts empty_frame{population,
                                 SelfReceipt{world.read(), empty},
                                 empty_id,
                                 BoardLocation{home, 0, 0},
                                 world.read(),
                                 author};
    const auto missing = conditions.evaluate(40, empty_frame, true);
    require(
        !missing.active && missing.has_hint && missing.witness.group_uid == 41 &&
            missing.witness.rule_index == 2 &&
            conditions.evaluate(40, empty_frame, false).witness.rule_index == 1,
        "Missing numeric receipts must reject the entire Condition before OR/NOT and retain "
        "hint priority"
    );

    require(
        conditions.evaluate(60, owner_frame).active && conditions.evaluate(61, owner_frame).active,
        "Typed grid and occupancy-mask Pattern paths must both read pinned population occupancy"
    );
    const auto near = world.create_item(author.slot, home, 0, 1);
    const FrameFacts current_frame{world.read(),
                                   {},
                                   owner_id,
                                   BoardLocation{home, 0, 0},
                                   world.read(),
                                   author};
    require(
        conditions.evaluate(80, current_frame).active &&
            !conditions.evaluate(80, owner_frame).active,
        "Local far-range queries must include adjacent group members and exclude later "
        "population births"
    );
    static_cast<void>(near);

    bool rejected = false;
    const FrameFacts missing_frame{population, {}, newborn_id, {}, world.read(), author};
    try {
        static_cast<void>(conditions.evaluate(50, missing_frame));
    } catch (const Failure &failure) {
        const auto error = wire_failure(failure);
        rejected = failure.tag() == FailureTag::condition &&
                   wire_reference(error, FailureField::reason) == "missing-subject" &&
                   wire_reference(error, FailureField::counter_uid) == 999;
    }
    require(rejected, "Missing Self admission must precede missing Counter catalogue admission");
    rejected = false;
    try {
        static_cast<void>(conditions.evaluate(51, missing_frame));
    } catch (const Failure &failure) {
        const auto error = wire_failure(failure);
        rejected = failure.tag() == FailureTag::condition &&
                   wire_reference(error, FailureField::reason) == "missing-group" &&
                   wire_reference(error, FailureField::group_uid) == 999 &&
                   wire_reference(error, FailureField::ruleset_uid) == 52 &&
                   wire_reference(error, FailureField::rule_index) == 1;
    }
    require(
        rejected,
        "A static selector failure must precede missing origin even in a short-circuited OR body"
    );
    rejected = false;
    const FrameFacts invalid_origin{population,
                                    {},
                                    owner_id,
                                    BoardLocation{home, 1ULL << 40U, 0},
                                    world.read(),
                                    author};
    try {
        static_cast<void>(conditions.evaluate(60, invalid_origin));
    } catch (const Failure &failure) {
        rejected = wire_reference(wire_failure(failure), FailureField::reason) == "invalid-origin";
    }
    require(
        rejected,
        "Origin admission must reject wide raw coordinates before a grid or signed-offset read"
    );

    const auto condition_slot = catalog.item_at(author.slot).conditions.front();
    require(
        conditions.evaluate(CatalogReference{30, condition_slot}, owner_frame).active,
        "Compiled gates must enter the same executor through their direct immutable address"
    );

    const auto edges = world.initialize_space(catalog.space_slot(102), 0);
    const auto first = world.create_item(author.slot, edges, 0, 0);
    static_cast<void>(world.create_item(author.slot, edges, 1, 0));
    const auto last = world.create_item(author.slot, edges, 63, 63);
    static_cast<void>(world.create_item(author.slot, edges, 62, 63));
    const FrameFacts first_edge{world.read(),
                                {},
                                world.read().item_id(first),
                                BoardLocation{edges, 0, 0},
                                world.read(),
                                author};
    const FrameFacts last_edge{world.read(),
                               {},
                               world.read().item_id(last),
                               BoardLocation{edges, 63, 63},
                               world.read(),
                               author};
    require(
        conditions.evaluate(90, first_edge).active && conditions.evaluate(91, last_edge).active &&
            conditions.evaluate(92, first_edge).active && conditions.evaluate(93, last_edge).active,
        "Mask and typed Patterns must retain exact 0/63 occupants and off-Board emptiness"
    );
    require(
        conditions.evaluate(94, first_edge).active && !conditions.evaluate(95, first_edge).active &&
            conditions.evaluate(96, first_edge).active &&
            !conditions.evaluate(97, first_edge).active,
        "Valid repeated Pattern offsets must use the last authored mask or typed selector"
    );
}
