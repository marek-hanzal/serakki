#pragma once

#include <memory>
#include <string_view>

namespace neon {
class Session;
}

namespace serakki::session {

/*
 * Opens a Session from a host's SKB3 Construct. It keeps the compiled Config
 * alive for the Runtime and its working buffers. A fresh Session starts with
 * the supplied seed. A restored Session resumes the saved Runtime, random
 * stream, identity cursor and publication sequence.
 */
std::unique_ptr<neon::Session> create(std::string_view bytes);

}
