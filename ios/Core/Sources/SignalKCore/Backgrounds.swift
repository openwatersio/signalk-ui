import Foundation

/// What a photo shows, or what it is like around the boat. A part the boat doesn't know is missing.
public struct PhotoScene: Sendable, Equatable {
    public enum Part: String, CaseIterable, Sendable { case sky, light, sea, activity, setting, moon }
    private var parts: [Part: String] = [:]

    public init() {}

    init(_ json: JSON) {
        for part in Part.allCases { parts[part] = json[part.rawValue]?.string }
    }

    public subscript(part: Part) -> String? {
        get { parts[part] }
        set { parts[part] = newValue }
    }

    /// How much each part counts. The sky and the light are what a glance out of the hatch shows.
    private static let weights: [Part: Double] = [.sky: 4, .light: 4, .sea: 2, .activity: 2, .setting: 1, .moon: 1]
    /// What is close enough to pass for one another, for half the credit.
    private static let near: [Part: [Set<String>]] = [
        .sky: [["clear", "cloud"], ["cloud", "overcast"], ["overcast", "fog"], ["overcast", "rain"], ["rain", "storm"]],
        .light: [["dawn", "golden"], ["golden", "dusk"], ["dawn", "dusk"], ["dusk", "night"]],
        .sea: [["glassy", "calm"], ["calm", "breezy"], ["breezy", "heavy"]],
        .activity: [["anchored", "docked"], ["sailing", "motoring"]],
        .setting: [["ocean", "coast"], ["coast", "harbor"], ["coast", "tropical"], ["coast", "highlatitude"]]
    ]

    /// How well a photo of this scene fits what it is like outside. Only what the boat knows is counted.
    func fits(_ outside: PhotoScene) -> Double {
        outside.parts.reduce(0) { score, each in
            let (part, wanted) = each
            guard let shown = parts[part] else { return score }
            if shown == wanted { return score + Self.weights[part]! }
            return score + (Self.near[part]?.contains([shown, wanted]) == true ? Self.weights[part]! / 2 : 0)
        }
    }
}

/// A photo that can be behind Home. The boat gets them from Pexels.
public struct Photo: Sendable, Equatable, Identifiable {
    public let id: Int
    public let scene: PhotoScene
    /// From 0 for black to 1 for white.
    public let brightness: Double
    /// Its average color, such as "#5C5045", for until it has come.
    public let color: String
    public let by: String
    /// Its page on Pexels, where it has one on the web. The boat says where, and another kind of address could do something else, such as start a call.
    public let page: URL?
    /// The boat already has it, so it shows without the internet.
    public let isKept: Bool

    init?(_ json: JSON) {
        guard let id = json["id"]?.number.flatMap(Int.init(exactly:)), let brightness = json["brightness"]?.number else { return nil }
        self.id = id
        self.brightness = brightness
        scene = PhotoScene(json)
        color = json["color"]?.string ?? "#000000"
        by = json["by"]?.string ?? ""
        page = json["url"]?.string.flatMap { URL(string: $0) }.flatMap { $0.scheme == "https" ? $0 : nil }
        isKept = json["kept"]?.bool == true
    }

    /// Where the boat has the photo itself.
    public var path: String { "\(Self.list)/\(id).jpg" }
    /// Where it has a small copy, for a list of them.
    public var smallPath: String { "\(Self.list)/\(id).small.jpg" }
    /// Where it lists them all.
    public static let list = "/signalk-ui/backgrounds"

    /// As bright as a photo may be after dark, as a share of full white.
    static let nightLimit = 0.2

    /// How much black to lay over it, from 0 to 1. After dark a photo of a bright day would light up the cabin. A boat that
    /// doesn't say how light it is leaves that to the look.
    public func dim(light: String?, look: Look) -> Double {
        let isDark = light.map { ["night", "dusk", "dawn"].contains($0) } ?? (look != .light)
        return isDark && brightness > 0 ? max(0, 1 - Self.nightLimit / brightness) : 0
    }

    /// A steady shuffle, so photos that fit equally well don't come in the order they were found.
    fileprivate var shuffled: UInt32 { UInt32(truncatingIfNeeded: id) &* 2_654_435_761 }
}

/// A kind of scene that the photos can be narrowed down to.
public enum PhotoKind: String, CaseIterable, Sendable {
    case all = "All"
    case fair = "Fair"
    case low = "Sunrise and sunset"
    case night = "Night"
    case foul = "Foul weather"
    case fog = "Fog"
    case tropics = "Tropics"
    case highLatitudes = "High latitudes"
    case underWay = "Under way"
    case atAnchor = "At anchor"

    public func has(_ photo: Photo) -> Bool {
        func shows(_ part: PhotoScene.Part, _ any: String...) -> Bool { photo.scene[part].map(any.contains) ?? false }
        return switch self {
        case .all: true
        case .fair: shows(.light, "day") && shows(.sky, "clear", "cloud")
        case .low: shows(.light, "golden", "dawn")
        case .night: shows(.light, "night", "dusk")
        case .foul: shows(.sky, "storm", "rain") || shows(.sea, "heavy")
        case .fog: shows(.sky, "fog")
        case .tropics: shows(.setting, "tropical")
        case .highLatitudes: shows(.setting, "highlatitude")
        case .underWay: shows(.activity, "sailing", "motoring")
        case .atAnchor: shows(.activity, "anchored", "docked")
        }
    }
}

/// What someone chose to have behind Home.
public enum Background: Sendable, Equatable, Hashable {
    /// A photo to suit the weather and the light.
    case automatic
    case none
    case photo(Int)

    /// What was saved. Anything else reads as no choice.
    public init?(_ json: JSON?) {
        switch json?["kind"]?.string {
        case "auto": self = .automatic
        case "none": self = .none
        case "photo":
            guard let id = json?["id"]?.number.flatMap(Int.init(exactly:)) else { return nil }
            self = .photo(id)
        default: return nil
        }
    }

    /// What to save.
    public var json: JSON {
        switch self {
        case .automatic: .object(["kind": "auto"])
        case .none: .object(["kind": "none"])
        case .photo(let id): .object(["kind": "photo", "id": .number(Double(id))])
        }
    }
}

/// The photos there are, and which of them couldn't be had.
public struct Photos: Sendable, Equatable {
    public struct Shown: Sendable, Equatable {
        public let photo: Photo
        /// Someone picked it, so it stays until they pick another.
        public let isChosen: Bool
    }

    public var all: [Photo]
    /// Photos the boat couldn't fetch, most likely because it is offline, and when the last of them failed.
    private var missing: Set<Int> = []
    private var failedAt: Date?
    /// Photos left out though the boat can be reached, and until when.
    private var left: [Int: Date] = [:]

    /// How long the boat is taken to be offline after a photo fails. After it, every photo is tried again.
    private static let retry: TimeInterval = 3600
    /// Photos this close to the best fit take turns with it, so a steady week isn't one photo.
    private static let close = 1.5

    public init() { all = [] }

    /// The boat's list. A server without the plugin has none.
    public init(_ json: JSON?) { all = (json?["photos"]?.array ?? []).compactMap(Photo.init) }

    /// The one to show: none, the one someone picked, or one to suit the scene outside. It is the same all day and another
    /// tomorrow, and each skip moves on to the next. A picked photo that is gone gives way to one that suits the scene.
    public func shown(_ choice: Background, scene: PhotoScene, skipped: Int = 0, now: Date, zone: TimeZone = .current) -> Shown? {
        let isOffline = failedAt.map { now.timeIntervalSince($0) < Self.retry } ?? false
        let found = all.filter { !(left[$0.id].map { now < $0 } ?? false) && !(isOffline && missing.contains($0.id)) }
        return Self.shown(found, choice, scene: scene, skipped: skipped, now: now, zone: zone, canFetch: !isOffline)
    }

    static func shown(_ photos: [Photo], _ choice: Background, scene: PhotoScene, skipped: Int, now: Date, zone: TimeZone, canFetch: Bool) -> Shown? {
        if choice == .none { return nil }
        if case .photo(let id) = choice, let chosen = photos.first(where: { $0.id == id }) { return Shown(photo: chosen, isChosen: true) }
        let able = canFetch ? photos : photos.filter(\.isKept)
        let dim = able.filter { $0.brightness <= Photo.nightLimit }
        let fits = (scene[.light] == "night" && !dim.isEmpty ? dim : able).map { (photo: $0, fit: $0.scene.fits(scene)) }
        guard let best = fits.map(\.fit).max() else { return nil }
        let turns = fits.filter { $0.fit >= best - Self.close }.map(\.photo).sorted { $0.shuffled < $1.shuffled }
        // A day by the device's clock, so the photo changes overnight wherever the boat is.
        let day = Int(((now.timeIntervalSince1970 + Double(zone.secondsFromGMT(for: now))) / 86400).rounded(.down))
        let turn = (day + skipped) % turns.count
        return Shown(photo: turns[turn < 0 ? turn + turns.count : turn], isChosen: false)
    }

    /// Leaves out a photo that wouldn't come.
    ///
    /// - Parameter status: What the boat answered, or none when nothing came. Only a photo the boat couldn't reach Pexels for
    ///   says it is offline. Pexels no longer has one that isn't found, and one that came and can't be drawn is tried again later.
    public mutating func failed(_ id: Int, status: Int?, now: Date) {
        switch status {
        case 404: left[id] = .distantFuture
        case 200: left[id] = now + Self.retry
        default:
            if let failedAt, now.timeIntervalSince(failedAt) < Self.retry { missing.insert(id) } else { missing = [id] }
            failedAt = now
        }
    }
}

extension PhotoScene {
    /// Below this a low is close or overhead. Standard pressure is 101,325 Pa.
    private static let low = 100_500.0
    /// A near gale, force 7, in meters a second.
    private static let strongWind = 13.9
    /// How far ahead foul weather already sets the scene.
    private static let ahead: TimeInterval = 12 * 3600

    /// What it is like outside, as far as the boat's data tells it.
    ///
    /// - Parameters:
    ///   - environment: The boat's `environment` data.
    ///   - state: Its `navigation.state`.
    ///   - forecast: Where the boat is, from the server's weather API.
    ///   - warnings: The same.
    public init(environment: JSON?, state: JSON?, forecast: JSON?, warnings: JSON?, now: Date) {
        func value(_ path: String...) -> JSON? { path.reduce(environment) { $0?[$1] }?["value"] }
        let light: String? = if let sun = value("sun")?.string {
            ["dawn": "dawn", "sunrise": "golden", "day": "day", "sunset": "golden", "dusk": "dusk", "night": "night"][sun]
        } else {
            value("mode")?.string.flatMap { ["day", "night"].contains($0) ? $0 : nil }
        }
        let wind = value("wind", "speedTrue")?.number ?? value("wind", "speedOverGround")?.number ?? value("wind", "speedApparent")?.number
        self[.light] = light
        // A forecast among the boat's own data is for where it is now.
        let published = environment?["forecast"].map { outlook in
            func part(_ path: String...) -> JSON? { path.reduce(outlook) { $0?[$1] }?["value"] }
            return Forecast(at: now, sky: Self.sky(
                words: "\(part("weather")?.string ?? "") \(part("description")?.string ?? "")", pressure: part("pressure")?.number,
                wind: part("wind", "speed")?.number, gust: part("wind", "gust")?.number, cover: nil))
        }
        self[.sky] = Self.sky(
            [published].compactMap(\.self) + (forecast?.array ?? []).compactMap(Self.step), warnings: warnings?.array ?? [],
            pressure: value("outside", "pressure")?.number, now: now)
        self[.sea] = if let waves = value("water", "waveSignificantHeight")?.number {
            waves < 0.1 ? "glassy" : waves < 0.5 ? "calm" : waves < 2 ? "breezy" : "heavy"
        } else {
            // Without waves, the wind that raises them: under 3 knots, under a moderate breeze, under a near gale.
            wind.map { $0 < 1.5 ? "glassy" : $0 < 5.5 ? "calm" : $0 < Self.strongWind ? "breezy" : "heavy" }
        }
        self[.activity] = (state?.string?.lowercased()).flatMap { ["anchored": "anchored", "moored": "docked", "sailing": "sailing", "motoring": "motoring"][$0] }
        // Warm water is the tropics and cold water the high latitudes, wherever on the chart the boat is.
        self[.setting] = value("water", "temperature")?.number.flatMap { $0 >= 297 ? "tropical" : $0 <= 283 ? "highlatitude" : nil }
        self[.moon] = light == "night" ? value("moon", "fraction")?.number.map { $0 >= 0.9 ? "full" : $0 <= 0.15 ? "stars" : "none" } : nil
    }

    /// One hour of a forecast.
    private struct Forecast {
        let at: Date
        let sky: String?
    }

    /// The worst weather wins: a clear hour now doesn't hide the squall due this afternoon.
    private static func sky(_ forecast: [Forecast], warnings: [JSON], pressure: Double?, now: Date) -> String? {
        func isSoon(_ from: Date, _ to: Date) -> Bool { from <= now + ahead && to >= now }
        // A warning that doesn't say when it ends counts for the moment it starts. A time that can't be read is never soon.
        func time(_ text: JSON?) -> Date? { text?.string.flatMap(date) }
        if warnings.contains(where: { warning in
            guard let from = time(warning["startTime"]), let to = time(warning["endTime"].flatMap { $0 == .null ? nil : $0 } ?? warning["startTime"]) else { return false }
            return isSoon(from, to)
        }) { return "storm" }
        let coming = forecast.filter { isSoon($0.at, $0.at + 3600) }.map(\.sky)
        if let foul = ["storm", "rain", "fog"].first(where: coming.contains) { return foul }
        if let pressure, pressure < low { return "storm" }
        // Fair weather is taken from the first step alone, which is the sky now.
        return forecast.lazy.compactMap(\.sky).first
    }

    private static func step(_ json: JSON) -> Forecast? {
        let outside = json["outside"], wind = json["wind"]
        return json["date"]?.string.flatMap(date).map {
            Forecast(at: $0, sky: sky(
                words: "\(json["description"]?.string ?? "") \(outside?["precipitationType"]?.string ?? "")", pressure: outside?["pressure"]?.number,
                wind: wind?["speedTrue"]?.number, gust: wind?["gust"]?.number, cover: outside?["cloudCover"]?.number))
        }
    }

    private static func sky(words: String, pressure: Double?, wind: Double?, gust: Double?, cover: Double?) -> String? {
        let words = words.lowercased()
        if words.contains(/\b(thunder|squall|tornado)/) || max(wind ?? 0, gust ?? 0) >= strongWind { return "storm" }
        if let pressure, pressure < low { return "storm" }
        if words.contains(/\b(rain|drizzle|snow|ice|sleet|shower)/) { return "rain" }
        if words.contains(/\b(fog|mist|haze)/) { return "fog" }
        if words.contains(/\bovercast/) || cover ?? 0 > 0.85 { return "overcast" }
        if words.contains(/\bcloud/) || cover ?? 0 > 0.3 { return "cloud" }
        return words.contains(/\b(clear|sun)/) || cover != nil ? "clear" : nil
    }
}
