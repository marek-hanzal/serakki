#include "config/fn/compile.hpp"
#include "config/schema/config.hpp"
#include "skb3-message/schema/kind.hpp"
#include "skb3-tree/fn/root.hpp"
#include "skb3-tree/schema/tree.hpp"
#include "skb3-writer/fn/buffer.hpp"
#include "skb3-writer/fn/write.hpp"
#include "skb3/schema/writer.hpp"
#include "skb3_value.hpp"

#include <array>
#include <cstdint>
#include <cstdio>
#include <span>
#include <string_view>

namespace wire = serakki::skb3;

using serakki::config::Config;

void test_flat_map();
void test_vector();
void test_timing_wheel();
void test_skb3_roundtrip();
void test_skb3_tagged_admission();
void test_clock();
void test_counter();
void test_contact_precedence();
void test_outcome_stops_when_inventory_origin_is_destroyed(const Config &cfg);
void test_world_transactions(const Config &cfg);
void test_world_savepoint_model(const Config &cfg);
void test_world_indexes(const Config &cfg);
void test_runtime_state_rejects_inventory_cycle(const Config &cfg);
void test_construct_rejects_invalid_config(std::span<const std::uint8_t> config);
void test_session_checkpoint_replay(std::span<const std::uint8_t> config);
void test_session_item_spawn_and_remove(std::span<const std::uint8_t> config);

struct AuthoredBoardCell {
    std::uint64_t item_uid;
    std::uint64_t x;
    std::uint64_t y;
};

static serakki::skb3::Writer make_test_config(
    std::span<const AuthoredBoardCell> unopened_board = {},
    std::int64_t extra_group_uid = 82,
    std::uint64_t group_count = 64
) {
    serakki::skb3::Writer w;
    wire::writer::begin(w, serakki::skb3::message::Kind::value);
    wire::fixture::object(w, 6);
    wire::writer::text(w, "counters");
    wire::fixture::array(w, 1);
    wire::fixture::object(w, 1);
    wire::fixture::field(w, "uid", std::uint64_t{101});

    wire::writer::text(w, "groups");
    wire::fixture::array(w, group_count);
    const auto write_group = [&](std::uint64_t uid) {
        wire::fixture::object(w, 1);
        wire::fixture::field(w, "uid", uid);
    };
    /* The populated Groups occupy the final two indices of the catalog. */
    for (std::uint64_t index = 0; index < group_count - 2; ++index) {
        write_group(500 + index);
    }
    write_group(81);
    write_group(82);

    wire::writer::text(w, "start");
    wire::fixture::object(w, 3);
    wire::fixture::field(w, "timeOfDayMs", std::uint64_t{43'200'000});
    wire::fixture::field(w, "currentSpaceUid", std::uint64_t{10});
    wire::writer::text(w, "initialSpaceUids");
    wire::fixture::array(w, 1);
    wire::fixture::integer(w, 10);

    wire::writer::text(w, "items");
    wire::fixture::object(w, 2);
    wire::writer::text(w, "1");
    wire::fixture::object(w, 8);
    wire::fixture::field(w, "uid", std::uint64_t{1});
    wire::fixture::field(w, "ui", "production");
    wire::fixture::field(w, "trigger", "open");
    wire::writer::text(w, "artwork");
    wire::fixture::object(w, 1);
    wire::fixture::field(w, "materialUid", std::uint64_t{50});
    wire::writer::text(w, "groups");
    wire::fixture::array(w, 1);
    wire::fixture::integer(w, 81);
    wire::writer::text(w, "counters");
    wire::fixture::array(w, 1);
    wire::fixture::object(w, 4);
    wire::fixture::field(w, "uid", std::uint64_t{101});
    wire::fixture::field(w, "initial", 5);
    wire::fixture::field(w, "min", 0);
    wire::fixture::field(w, "max", 20);
    wire::writer::text(w, "interval");
    wire::fixture::array(w, 1);
    wire::fixture::object(w, 4);
    wire::fixture::field(w, "uid", std::uint64_t{201});
    wire::fixture::field(w, "intervalMs", std::uint64_t{300});
    wire::fixture::field(w, "type", "sequence");
    wire::writer::text(w, "outcome");
    wire::fixture::array(w, 1);
    wire::fixture::object(w, 3);
    wire::fixture::field(w, "type", "counter");
    wire::fixture::field(w, "counterUid", std::uint64_t{101});
    wire::fixture::field(w, "delta", 1);

    wire::writer::text(w, "production");
    wire::fixture::object(w, 1);
    wire::writer::text(w, "lines");
    wire::fixture::array(w, 1);
    wire::fixture::object(w, 4);
    wire::fixture::field(w, "uid", 301U);
    wire::fixture::field(w, "runtimeMs", 52'200U);
    wire::writer::text(w, "input");
    wire::fixture::array(w, 0);
    wire::writer::text(w, "outcome");
    wire::fixture::object(w, 2);
    wire::fixture::field(w, "type", "sequence");
    wire::writer::text(w, "outcome");
    wire::fixture::array(w, 1);
    wire::fixture::object(w, 3);
    wire::fixture::field(w, "type", "counter");
    wire::fixture::field(w, "counterUid", 101U);
    wire::fixture::field(w, "delta", -4);

    wire::writer::text(w, "2");
    wire::fixture::object(w, 6);
    wire::fixture::field(w, "uid", 2U);
    wire::fixture::field(w, "ui", "production");
    wire::fixture::field(w, "trigger", "open");
    wire::writer::text(w, "artwork");
    wire::fixture::object(w, 1);
    wire::fixture::field(w, "materialUid", 50U);
    wire::writer::text(w, "groups");
    wire::fixture::array(w, 2);
    wire::fixture::integer(w, extra_group_uid);
    wire::fixture::integer(w, 81);
    wire::writer::text(w, "conditions");
    wire::fixture::array(w, 1);
    wire::fixture::object(w, 2);
    wire::fixture::field(w, "uid", 401U);
    wire::writer::text(w, "root");
    wire::fixture::object(w, 3);
    wire::fixture::field(w, "type", "range");
    wire::fixture::field(w, "max", 0U);
    wire::writer::text(w, "query");
    wire::fixture::object(w, 2);
    wire::fixture::field(w, "distance", "close");
    wire::writer::text(w, "selector");
    wire::fixture::object(w, 2);
    wire::fixture::field(w, "type", "item");
    wire::fixture::field(w, "itemUid", 2U);

    wire::writer::text(w, "spaces");
    wire::fixture::array(w, 2);
    constexpr std::array home_board{AuthoredBoardCell{1, 0, 0}, AuthoredBoardCell{1, 1, 0}};
    for (std::uint64_t suid : {std::uint64_t{10}, std::uint64_t{11}}) {
        wire::fixture::object(w, 6);
        wire::fixture::field(w, "uid", suid);
        wire::fixture::field(w, "width", suid == 11 ? 64U : 4U);
        wire::fixture::field(w, "height", 4U);
        wire::writer::text(w, "mask");
        if (suid == 11) {
            wire::fixture::array(w, 1);
            wire::fixture::object(w, 2);
            wire::fixture::field(w, "x", 1U);
            wire::fixture::field(w, "y", 1U);
        } else {
            wire::fixture::array(w, 0);
        }
        wire::writer::text(w, "board");
        const auto board = suid == 10 ? std::span<const AuthoredBoardCell>{home_board} : unopened_board;
        wire::fixture::array(w, board.size());
        for (const auto &cell : board) {
            wire::fixture::object(w, 3);
            wire::fixture::field(w, "x", cell.x);
            wire::fixture::field(w, "y", cell.y);
            wire::fixture::field(w, "itemUid", cell.item_uid);
        }
        wire::fixture::field(w, "atmosphereUid", std::uint64_t{30});
    }

    wire::writer::text(w, "atmospheres");
    wire::fixture::array(w, 1);
    wire::fixture::object(w, 2);
    wire::fixture::field(w, "uid", std::uint64_t{30});
    wire::writer::text(w, "lighting");
    wire::fixture::object(w, 1);
    wire::writer::text(w, "phases");
    wire::fixture::array(w, 0);
    return w;
}

static Config compile_test_config(const serakki::skb3::Writer &writer) {
    wire::tree::Tree tree;
    wire::fixture::parse(tree, wire::writer::bytes(writer));
    return serakki::config::compile(wire::tree::root(tree));
}

int main() {
    test_flat_map();
    test_vector();
    test_timing_wheel();
    test_skb3_roundtrip();
    test_skb3_tagged_admission();
    test_clock();
    test_counter();
    test_contact_precedence();
    const std::array duplicate_cell{AuthoredBoardCell{1, 0, 0}, AuthoredBoardCell{2, 0, 0}};
    const std::array disabled_cell{AuthoredBoardCell{1, 1, 1}};
    const std::array outside_board{AuthoredBoardCell{1, 64, 0}};
    const std::array missing_item{AuthoredBoardCell{99, 0, 0}};
    test_construct_rejects_invalid_config(wire::writer::bytes(make_test_config(duplicate_cell)));
    test_construct_rejects_invalid_config(wire::writer::bytes(make_test_config(disabled_cell)));
    test_construct_rejects_invalid_config(wire::writer::bytes(make_test_config(outside_board)));
    test_construct_rejects_invalid_config(wire::writer::bytes(make_test_config(missing_item)));
    test_construct_rejects_invalid_config(wire::writer::bytes(make_test_config({}, 999)));
    test_construct_rejects_invalid_config(wire::writer::bytes(make_test_config({}, 81)));
    const auto excess_groups = make_test_config({}, 82, 65);
    test_construct_rejects_invalid_config(wire::writer::bytes(excess_groups));
    const serakki::skb3::Writer config = make_test_config();
    const Config cfg = compile_test_config(config);
    test_world_transactions(cfg);
    test_world_savepoint_model(cfg);
    test_world_indexes(cfg);
    test_runtime_state_rejects_inventory_cycle(cfg);
    test_outcome_stops_when_inventory_origin_is_destroyed(cfg);
    test_session_checkpoint_replay(wire::writer::bytes(config));
    test_session_item_spawn_and_remove(wire::writer::bytes(config));
    std::printf("All engine native tests passed.\n");
    return 0;
}
