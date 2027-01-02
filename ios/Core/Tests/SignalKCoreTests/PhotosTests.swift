import Foundation
import Testing

@testable import SignalKCore

@Suite struct PhotosTests {
    private let now = Date(timeIntervalSince1970: 1_782_043_200)
    private let choice = Background.automatic

    private func photo(_ id: Int, isKept: Bool = false, sky: String = "clear") -> JSON {
        .object(["id": .number(Double(id)), "brightness": .number(0.5), "sky": .string(sky), "kept": .bool(isKept)])
    }
    private func photos(_ all: JSON...) -> Photos { Photos(.object(["photos": .array(all)])) }
    private var scene: PhotoScene { PhotoScene(.object(["sky": "storm"])) }

    @Test func readsWhatTheBoatLists() {
        #expect(photos(photo(1), .object(["by": "Nobody"])).all.map(\.id) == [1])
        #expect(Photos("<html>").all.isEmpty)
    }

    @Test func aPhotosPageIsOnTheWeb() {
        func page(_ url: String) -> URL? { Photo(.object(["id": .number(1), "brightness": .number(0.5), "url": .string(url)]))?.page }
        #expect(page("https://www.pexels.com/photo/1/")?.host() == "www.pexels.com")
        #expect(page("tel:112") == nil && page("") == nil)
    }

    @Test func aPhotoThatIsGoneIsLeftOut() {
        var photos = photos(photo(1), photo(2, sky: "storm"))
        #expect(photos.shown(choice, scene: scene, now: now)?.photo.id == 2)
        photos.failed(2, status: 404, now: now)
        #expect(photos.shown(choice, scene: scene, now: now + 1_000_000)?.photo.id == 1)
        // Someone picked it, and another has to do.
        #expect(photos.shown(.photo(2), scene: scene, now: now)?.photo.id == 1)
    }

    @Test func oneThatCannotBeDrawnIsTriedAgainInAnHour() {
        var photos = photos(photo(1), photo(2, sky: "storm"))
        photos.failed(2, status: 200, now: now)
        #expect(photos.shown(choice, scene: scene, now: now + 3599)?.photo.id == 1)
        #expect(photos.shown(choice, scene: scene, now: now + 3600)?.photo.id == 2)
    }

    @Test func aBoatThatIsOfflineShowsOneItHas() {
        var photos = photos(photo(1, isKept: true), photo(2, sky: "storm"), photo(3, sky: "storm"))
        photos.failed(2, status: 502, now: now)
        #expect(photos.shown(choice, scene: scene, now: now)?.photo.id == 1)
        #expect(photos.shown(choice, scene: scene, now: now + 3600)?.photo.id != 1)
    }

    @Test(arguments: [
        (#"{"light":"day","sky":"cloud","sea":"calm","setting":"tropical","activity":"anchored"}"#, [.all, .fair, .tropics, .atAnchor]),
        (#"{"light":"day","sky":"overcast","sea":"heavy","setting":"highlatitude","activity":"sailing"}"#, [.all, .foul, .highLatitudes, .underWay]),
        (#"{"light":"dawn","sky":"fog","activity":"docked"}"#, [.all, .low, .fog, .atAnchor]),
        (#"{"light":"golden","sky":"rain","activity":"motoring"}"#, [.all, .low, .foul, .underWay]),
        (#"{"light":"dusk","sky":"clear"}"#, [.all, .night]),
        ("{}", [.all])
    ] as [(String, [PhotoKind])])
    func narrowsThemDownToAKindOfScene(_ scene: String, _ kinds: [PhotoKind]) throws {
        let photo = try #require(try Photo(.object(JSON.parse(scene).object!.merging(["id": .number(1), "brightness": .number(0.5)]))))
        #expect(PhotoKind.allCases.filter { $0.has(photo) } == kinds)
        #expect(photo.smallPath == "/signalk-ui/backgrounds/1.small.jpg")
    }

    @Test(arguments: [Background.automatic, .none, .photo(66107)]) func aChoiceReadsBackAsItWasSaved(_ choice: Background) {
        #expect(Background(choice.json) == choice)
    }

    @Test(arguments: [nil, .null, .object([:]), .object(["kind": "photo"]), .object(["kind": "other"])] as [JSON?])
    func anythingElseIsNoChoice(_ json: JSON?) { #expect(Background(json) == nil) }
}
