#pragma once
#include <istream>
#include <sstream>
#include <stdexcept>
#include <string>
#include <vector>

// Historical .path: four integers in the header, then one multi-column
// battle per line. A dsh guide has ONE wild id per line, starting on line 1.
// Never silently discard the first id or infer an empty opening.
inline std::vector<int> wildGuide(std::istream &input) {
    std::vector<int> ids;
    std::string line;
    bool first = true, native = false, bosses = false, seen[32]{};
    while (std::getline(input, line)) {
        if (line.find_first_not_of(" \t\r") == std::string::npos) continue;
        std::istringstream row(line);
        if (native && line.substr(line.find_first_not_of(" \t\r"),5) == "ranks") break;
        std::vector<int> fields;
        int n;
        while (row >> n) fields.push_back(n);
        if (!row.eof() || fields.empty()) throw std::runtime_error("invalid numeric guide row");
        if (first) {
            first = false;
            native = fields.size() == 4;
            if (native) continue;
        }
        if (native ? fields.size() < 2 : fields.size() != 1) throw std::runtime_error("mixed or unknown guide format");
        int f = fields.front();
        if (native && f >= 32 && f <= 34) { bosses = true; continue; }
        if (bosses || f < 0 || f >= 32 || seen[f]) throw std::runtime_error("invalid or duplicate wild id");
        seen[f] = true;
        ids.push_back(f);
    }
    if (ids.empty()) throw std::runtime_error("guide contains no wild battles");
    return ids;
}
