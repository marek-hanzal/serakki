#include "check.hpp"
#include "config/schema/config.hpp"
#include "contact/fn/build.hpp"
#include "contact/fn/select.hpp"
#include "contact/schema/direction.hpp"
#include "contact/schema/index.hpp"
#include "contact/schema/rule.hpp"
#include "definition/schema/index.hpp"
#include "definition/schema/reference.hpp"
#include "group/schema/catalog.hpp"
#include "group/schema/membership.hpp"
#include "item/schema/catalog.hpp"
#include "item/schema/definition.hpp"
#include "selector/schema/kind.hpp"
#include "selector/schema/selector.hpp"

#include <array>
#include <vector>

void test_contact_precedence() {
    using serakki::contact::Direction;
    using serakki::contact::Rule;
    using serakki::definition::Index;
    using serakki::group::Membership;
    using serakki::selector::Kind;

    const Rule receive_any{.on = Direction::receive};
    for (const Index count : std::array{512U, 513U}) {
        serakki::config::Config config;
        config.items.entries.resize(count);
        config.groups.uids.resize(Membership::kLimit);
        const Index both_groups = count - 1;
        auto &source = config.items.entries[0];
        auto &target = config.items.entries[both_groups];
        source.interactions = {
            receive_any,
            {.selector = {Kind::group, {.index = 63}}},
            {.selector = {Kind::item, {.index = 1}}},
            {.selector = {Kind::item, {.index = 1}}},
            {.selector = {Kind::group, {.index = 0}}},
            {},
            {.selector = {Kind::item, {.index = 2}}},
        };
        config.items.entries[1].groups.mask = 1;
        target.groups.mask = (Membership::Mask{1} << 63) | 1;
        target.interactions = {receive_any};
        config.contacts = serakki::contact::build(config);

        /* Bit 63 precedes bit 0 in authored order and Apply precedes Receive. */
        ENGINE_CHECK(serakki::contact::select(config, 0, both_groups) == &source.interactions[1]);
        ENGINE_CHECK(serakki::contact::select(config, 0, 1) == &source.interactions[2]);
        ENGINE_CHECK(serakki::contact::select(config, 0, 2) == &source.interactions[5]);
        ENGINE_CHECK(serakki::contact::select(config, 2, both_groups) == &target.interactions[0]);
        ENGINE_CHECK(serakki::contact::select(config, both_groups, 2) == nullptr);
    }
}
