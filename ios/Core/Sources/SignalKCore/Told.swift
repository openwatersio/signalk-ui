/// What this device has announced, kept while the app is closed so that opening it doesn't announce the same again.
public struct Told: Sendable, Equatable, Codable {
    private struct One: Equatable, Codable {
        var loudness: Int
        var serverID: String?
        var createdAt: String?
    }

    private var byID: [String: One] = [:]

    public init() {}

    /// Notes one, and says whether it's news: one that is louder than last time, or that ended and was raised again.
    public mutating func tell(_ id: String, loudness: Int, serverID: String? = nil, createdAt: String? = nil) -> Bool {
        let last = byID.updateValue(One(loudness: loudness, serverID: serverID, createdAt: createdAt), forKey: id)
        guard let last else { return true }
        // Most keep one id for good and carry no time, so one raised again while the app was closed looks like the last.
        return loudness > last.loudness || areDifferent(serverID, last.serverID) || areDifferent(createdAt, last.createdAt)
    }

    /// Forgets those that are over, and says which they were.
    public mutating func forget(where isOver: (String) -> Bool) -> [String] {
        let over = byID.keys.filter(isOver)
        for id in over { byID[id] = nil }
        return over
    }
}
