import Foundation

/// How the form of the GPS antennas maps to what the server keeps, which the page's file leaves to code. The web's is in
/// src/settings/antennas.ts.
public enum Antennas {
    /// What Signal K adds to an antenna's name for the source of the position it corrected. An antenna with that source
    /// does nothing.
    private static let corrected = ".ccrp"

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

    /// The receivers in the server's answer, or nothing when it is an answer about something else.
    public static func reporting(_ answer: JSON) -> [String]? {
        guard let listed = answer.array else { return nil }
        let sources = listed.compactMap(\.string)
        return sources.count == listed.count ? sources : nil
    }

    /// The receivers that report a position, and any already set up that are quiet right now.
    public static func sources(reporting: [String], in loaded: JSON) -> [String] {
        let saved = (loaded["sensors"]?.array ?? []).compactMap { $0["$source"]?.string }.filter { !$0.isEmpty }
        return Set(reporting.filter { !$0.hasSuffix(corrected) } + saved).sorted()
    }
}
