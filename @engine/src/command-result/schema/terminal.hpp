#pragma once

#include <cstdint>

namespace serakki::command::result {

/*
 * References the final Item snapshot retained by this command's Records.
 */
struct TerminalResult {
    std::uint32_t capture = 0;
};

}
