#include "game_error/error/failure.hpp"
#include "receipt/service/receipt_arena.hpp"
#include "session/schema/identity.hpp"
#include "session/service/engine.hpp"
#include "support/wire_fixture.hpp"
#include "wire/service/binary_reply.hpp"
#include "wire/service/wire_bytes.hpp"
#include "world/service/world.hpp"
#include <array>
#include <bit>
#include <cmath>
#include <cstring>
#include <limits>
#include <stdexcept>

namespace {
    using namespace serakki::test;

    void require(bool condition, const char *message) {
        if (!condition)
            throw std::runtime_error(message);
    }

    void binary_reply_layout() {
        using namespace serakki;
        const Catalog catalog{FixtureInput(
            Fixture{{"items", Fixture::object()},
                    {"spaces",
                     Fixture::array(
                         {{{"uid", 100}, {"width", 1}, {"height", 1}, {"board", Fixture::array()}}}
                     )},
                    {"start",
                     {{"time", 0},
                      {"currentSpaceUid", 100},
                      {"initialSpaceUids", Fixture::array({100})}}}}
        )};
        IdentityIssuer issuer;
        World world(catalog, issuer);
        ReceiptArena arena;
        std::vector<std::uint32_t> published;
        WireBytes output;
        BinaryReplyWriter writer(output);
        CommandResult result;
        writer.reply(last_identity, 0, published, arena, world.read(), result, nullptr);
        const std::array<unsigned char, 28> empty{0x53,
                                                  0x4b,
                                                  0x42,
                                                  0x32,
                                                  0x01,
                                                  0x00,
                                                  0xff,
                                                  0xff,
                                                  0xff,
                                                  0xff,
                                                  0xff,
                                                  0xff,
                                                  0x3f,
                                                  0x43};
        require(
            output.view().size() == empty.size() &&
                std::memcmp(output.view().data(), empty.data(), empty.size()) == 0,
            "SKB2 compact reply lost fixed field widths, little endian order or safe53 exactness"
        );
        const auto retained = std::string(output.view());
        output.complete();
        const auto completed = output.last_completed();
        output.clear();
        writer.reply(0, 0, published, arena, world.read(), result, nullptr, -0.0);
        require(
            output.view().size() == 36 && output.view()[5] == 1 &&
                static_cast<unsigned char>(output.view().back()) == 0x80 &&
                completed.bytes == retained.size(),
            "Binary reply normalized signed zero or invalidated the completed output boundary"
        );

        CapturedItem captured{last_identity,
                              3,
                              4,
                              10,
                              {1, 2, 3},
                              std::vector<NamedCounter>{},
                              std::vector<NamedPhase>{}};
        const auto terminal = arena.capture(std::move(captured));
        published.push_back(arena.append<RemovalRecord>(RemovalRecord{terminal}));
        result = TerminalResult{terminal};
        output.clear();
        writer.reply(0, last_identity, published, arena, world.read(), result, nullptr);
        const auto bytes = output.view();
        require(
            bytes.size() > 94 && bytes[22] == 1 && bytes[26] == 10 && bytes[43] == 7 &&
                bytes.substr(80, 8) == std::string_view("\0\0\0\0\0\0\0\0", 8) && bytes[88] == 0 &&
                bytes[89] == 6 && bytes[90] == 7,
            "Removal must use packed Item fields; terminal result must use a counted object with "
            "actual empty receipts"
        );
        published.clear();
        const Failure failure(
            Failure::Interaction{17, false, 0, {false, 23, {0, 0}, true}},
            "Internal interaction diagnostic"
        );
        output.clear();
        writer.reply(0, 0, published, arena, world.read(), result, &failure);
        require(
            output.view()[26] == 1 && output.view()[27] == 6 &&
                output.view().find("Internal interaction diagnostic") == std::string_view::npos &&
                retained.size() == empty.size(),
            "Compact refusal lost its counted object or exposed internal text"
        );
        std::string payload("SKB2\0", 5);
        payload.append(output.view().substr(27));
        require(
            read_fixture(payload).at("detail") == Fixture{{"reason", "availability-unmet"},
                                                          {"condition",
                                                           {{"active", false},
                                                            {"hasHint", true},
                                                            {"conditionUid", 23},
                                                            {"ruleIndex", 0}}}},
            "Compact refusal lost its typed Condition witness"
        );
    }

    using namespace serakki;

    std::string generic(std::initializer_list<unsigned char> body) {
        std::string bytes("\x53\x4b\x42\x32\0", 5);
        for (const auto byte : body)
            bytes.push_back(static_cast<char>(byte));
        return bytes;
    }

    void rejects(std::string_view bytes) {
        bool refused = false;
        try {
            static_cast<void>(WireInput(bytes));
        } catch (const Failure &failure) {
            refused = failure.code() == FailureCode::message;
        }
        require(refused, "Malformed bytes crossed SKB2 admission");
    }

    void generic_values() {
        WireBytes output;
        BinaryReplyWriter writer(output);
        const Fixture fixed =
            Fixture::array({nullptr, false, true, -0.0, "š", {{"x", Fixture::array()}}});
        write_fixture(writer, fixed);
        const auto expected_bytes =
            generic({5, 6, 0,    0,    0, 0, 1, 2, 3, 0, 0, 0, 0, 0,   0, 0, 0x80, 4, 2, 0,
                     0, 0, 0xc5, 0xa1, 6, 1, 0, 0, 0, 1, 0, 0, 0, 'x', 5, 0, 0,    0, 0});
        require(
            output.view() == expected_bytes && read_fixture(expected_bytes) == fixed,
            "SKB2 generic tags, counts, UTF-8 or little-endian F64 changed"
        );
        for (std::size_t size = 0; size < expected_bytes.size(); ++size)
            rejects(std::string_view(expected_bytes).substr(0, size));
        output.clear();
        const Fixture source{{"z", -0.0},
                             {"10", 2},
                             {"2", 3},
                             {"01", 4},
                             {"4294967295", 5},
                             {"a",
                              Fixture::array(
                                  {false,
                                   true,
                                   nullptr,
                                   last_identity,
                                   "š",
                                   std::string("\xef\xbb\xbf", 3),
                                   std::string("\0", 1)}
                              )},
                             {"__proto__", {{"safe", true}}}};
        write_fixture(writer, source);
        const auto retained = std::string(output.view());
        const auto decoded = read_fixture(retained);
        const std::vector<std::string>
            expected{"2", "10", "z", "01", "4294967295", "a", "__proto__"};
        std::vector<std::string> keys;
        for (const auto &entry : decoded.members())
            keys.push_back(entry.first);
        require(
            keys == expected && std::signbit(decoded.at("z").number<double>()) &&
                decoded.at("a") == source.at("a") &&
                decoded.at("__proto__") == source.at("__proto__"),
            "Generic values lost JS key order, signed zero, safe53, UTF-8/BOM/NUL or own prototype "
            "key"
        );
        output.complete();
        const auto completed = output.last_completed();
        output.clear();
        writer.begin_value();
        writer.object(2);
        writer.text("same");
        writer.integer_value(1);
        writer.text("same");
        writer.integer_value(2);
        require(
            read_fixture(output.view()).at("same") == 2 && completed.bytes == retained.size() &&
                read_fixture(retained) == decoded,
            "Duplicate-key last-wins semantics or completed byte ownership changed"
        );
        output.clear();
        writer.begin_value();
        for (unsigned index = 0; index < 8000; ++index)
            writer.array(1);
        writer.null_value();
        const WireInput traversed(output.view());
        auto entry = traversed.root();
        for (unsigned index = 0; index < 8000; ++index) {
            require(entry.is_array() && entry.size() == 1, "Deep generic array lost a frame");
            entry = entry.at(0);
        }
        require(entry.is_null(), "Deep generic traversal lost its leaf");
        output.release();
        require(
            output.view().empty() && output.last_completed().bytes == 0,
            "Wire release retained a completed response"
        );
    }

    void malformed_values() {
        const auto valid = generic({6, 1, 0, 0, 0, 1, 0, 0, 0, 'x', 2});
        for (std::size_t size = 0; size < valid.size(); ++size)
            rejects(std::string_view(valid).substr(0, size));
        rejects(valid + std::string(1, '\0'));
        rejects("{\"op\":\"game.start\"}");
        auto old = generic({0});
        old[3] = '1';
        rejects(old);
        auto command = generic({0});
        command[4] = 1;
        rejects(command);
        auto unknown = generic({0});
        unknown[4] = 2;
        rejects(unknown);
        rejects(generic({7}));
        rejects(generic({4, 255, 255, 255, 255}));
        rejects(generic({5, 255, 255, 255, 255}));
        rejects(generic({6, 255, 255, 255, 255}));
        rejects(generic({4, 2, 0, 0, 0, 0xc0, 0xaf}));
        rejects(generic({4, 3, 0, 0, 0, 0xed, 0xa0, 0x80}));
        rejects(generic({4, 4, 0, 0, 0, 0xf4, 0x90, 0x80, 0x80}));
        rejects(generic({6, 1, 0, 0, 0, 2, 0, 0, 0, 0xc0, 0xaf, 0}));
        for (const auto value : {std::numeric_limits<double>::infinity(),
                                 -std::numeric_limits<double>::infinity(),
                                 std::numeric_limits<double>::quiet_NaN()}) {
            auto bytes = generic({3});
            const auto bits = std::bit_cast<std::uint64_t>(value);
            for (unsigned shift = 0; shift < 64; shift += 8)
                bytes.push_back(static_cast<char>((bits >> shift) & 255U));
            rejects(bytes);
        }
    }

    void error_projection() {
        const Failure item(
            FailureTag::item,
            {{FailureField::item_id, 42}},
            "Internal diagnostic only"
        );
        require(
            wire_failure(item) == Fixture::array({0x00060002, Fixture::array({1, 42})}) &&
                item.wire_code() == static_cast<std::uint32_t>(FailureWireCode::item_not_found),
            "Typed errors must encode both error and reference IDs as numbers"
        );
        const Failure generic_error(FailureCode::runtime, "Internal runtime diagnostic");
        require(
            wire_failure(generic_error) == Fixture{{"code", 0x00020001}},
            "Generic error wire leaked internal text or changed its stable code"
        );
        const Failure empty(FailureTag::cheat_mode, "Internal cheats diagnostic");
        require(
            wire_failure(empty) == Fixture{{"code", 0x00030002}},
            "An empty typed error changed its wire shape"
        );
    }

    void binary_engine_ingress() {
        // Native fixtures send SKB2 through the same admission as both hosts.
        const auto input = Fixture{
            {"config",
             {{"items", Fixture::object()},
              {"spaces",
               Fixture::array(
                   {{{"uid", 100}, {"width", 1}, {"height", 1}, {"board", Fixture::array()}}}
               )},
              {"start",
               {{"time", 0},
                {"currentSpaceUid", 100},
                {"initialSpaceUids", Fixture::array({100})}}}}},
            {"preferences", {{"simpleMode", false}, {"cheats", false}}},
            {"initial", {{"kind", "new"}, {"random", Fixture::array({1, 2, 3, 4})}}}};
        WireBytes bytes;
        BinaryReplyWriter writer(bytes);
        write_fixture(writer, input);
        auto engine = [&] {
            const WireInput message(bytes.view());
            return Engine::create(message.root());
        }();
        const auto rejects_operation = [&](Fixture op, FailureWireCode code) {
            engine->execute(FixtureInput({{"op", op}, {"payload", Fixture::object()}}));
            bytes.clear();
            engine->append_diagnostics(writer);
            const auto last = read_fixture(bytes.view()).at("lastCommand");
            require(
                last.at("sequence") == 0 && last.at("error").at("code") == std::to_underlying(code),
                "An invalid command code was accepted or returned the wrong failure"
            );
        };
        rejects_operation(258, FailureWireCode::invalid_message);
        rejects_operation(2.5, FailureWireCode::invalid_message);
        rejects_operation("game.acknowledgeEntry", FailureWireCode::invalid_message);
        rejects_operation(std::to_underlying(skb2::Query::publication_context), FailureWireCode::unsupported_operation);
        rejects_operation(255, FailureWireCode::unsupported_operation);
        bytes.clear();
        // Known wire assignment for game.acknowledgeEntry, independent of the native enum.
        write_fixture(writer, {{"op", 2}, {"payload", Fixture::object()}});
        {
            const WireInput message(bytes.view());
            engine->execute(message.root());
        }
        bytes.clear();
        engine->append_snapshot(writer);
        const auto snapshot = read_fixture(bytes.view());
        require(
            snapshot.at("sequence") == 1 && snapshot.at("state").at("entrySeen") == true &&
                snapshot.at("random") == Fixture::array({1, 2, 3, 4}),
            "Binary constructor/command ingress or direct typed snapshot changed engine semantics"
        );
        bytes.clear();
        engine->append_diagnostics(writer);
        require(
            read_fixture(bytes.view()).contains("storage"),
            "Diagnostics did not use the generic SKB2 value"
        );
    }
} // namespace

void run_wire_tests() {
    binary_reply_layout();
    generic_values();
    malformed_values();
    error_projection();
    binary_engine_ingress();
}
