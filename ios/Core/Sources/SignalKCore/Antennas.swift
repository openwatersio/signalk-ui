import Foundation

/// How the form of the GPS antennas maps to what the server keeps, which the page's file leaves to code. The web's is in
/// src/settings/antennas.ts.
public enum Antennas {
    /// Whether an answer is about the antennas. Any other would draw as no antennas, and saving that would remove them all.
    static func isAnswer(_ loaded: JSON) -> Bool { loaded["correction"]?.string != nil && loaded["sensors"]?.array != nil }

    /// Whether an answer to a save says that it was kept. Signal K says "ok" once it has written them down, and answers
    /// with an error when it couldn't.
    static func isSaved(_ answer: JSON) -> Bool { answer["result"] == "ok" }

    static func form(from loaded: JSON) -> JSON {
        let antennas = (loaded["sensors"]?.array ?? []).map { sensor -> JSON in
            var antenna = JSON.Object()
            antenna["id"] = sensor["sensorId"]
            if let source = sensor["$source"]?.string, !source.isEmpty { antenna["source"] = .string(source) }
            if let fromBow = sensor["fromBow"], fromBow != .null { antenna["fromBow"] = fromBow }
            // Asked as a side and a distance, because the keyboards for numbers have no minus.
            let fromCenter = sensor["fromCenter"]?.number
            antenna["side"] = (fromCenter ?? 0) < 0 ? "port" : "starboard"
            antenna["fromCenter"] = fromCenter.map { .number(abs($0)) }
            return .object(antenna)
        }
        var form = JSON.Object()
        form["correction"] = loaded["correction"]
        form["antennas"] = .array(antennas)
        return .object(form)
    }

    static func body(for form: JSON) -> JSON {
        let antennas = form["antennas"]?.array ?? []
        var taken = Set(antennas.compactMap { $0["id"]?.string })
        func newID() -> String {
            let id = (1...).lazy.map { "gnss\($0)" }.first { !taken.contains($0) }!
            taken.insert(id)
            return id
        }
        let sensors = antennas.map { antenna -> JSON in
            let distance = antenna["fromCenter"]?.number
            let isToPort = antenna["side"] == "port" && distance != 0
            return .object([
                "sensorId": .string(antenna["id"]?.string ?? newID()),
                "$source": antenna["source"] ?? "",
                "fromBow": antenna["fromBow"] ?? .null,
                "fromCenter": distance.map { .number(isToPort ? -$0 : $0) } ?? .null
            ])
        }
        return .object(["correction": form["correction"] ?? "off", "sensors": .array(sensors)])
    }

    /// The sources that the value of `navigation.position` came from.
    public static func reporting(_ position: JSON) -> [String] {
        (position["values"]?.object?.keys ?? []) + [position["$source"]?.string].compactMap(\.self)
    }

    /// The sources that report a position, and any already set up that are quiet right now.
    public static func sources(reporting: [String], in loaded: JSON) -> [String] {
        let saved = (loaded["sensors"]?.array ?? []).compactMap { $0["$source"]?.string }.filter { !$0.isEmpty }
        return Set(reporting + saved).sorted()
    }
}
