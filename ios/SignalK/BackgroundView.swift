import SignalKCore
import SignalKServer
import SwiftUI

/// What is behind Home for someone, or for everyone who hasn't chosen their own. Choosing it saves it.
struct BackgroundView: View {
    /// Whether it is everyone's, which only an admin chooses.
    var isDefault = false
    @Environment(Session.self) private var session
    @Environment(\.isNight) private var isNight
    @State private var isReading = true

    /// The boat's is a choice of its own, and no background is one too.
    private enum Choice: Hashable {
        case standard
        case own(Background)

        var background: Background? { if case .own(let background) = self { background } else { nil } }
    }

    var body: some View {
        Group {
            if let background = session.background, !isDefault || background.isBoatKnown && background.isBoatCurrent {
                list(background)
            } else if isReading || !isDefault {
                ProgressView()
            } else {
                ContentUnavailableView {
                    MessageLabel("Couldn’t load the default", systemImage: "exclamationmark.triangle")
                } actions: { Button("Try again") { Task { await read() } } }
            }
        }
        .navigationTitle("Background")
        .navigationBarTitleDisplayMode(.inline)
        // Another admin may have changed it.
        .task(id: session.link?.address) { if isDefault { await read() } }
        .onDisappear { session.forgetBackgroundProblem() }
    }

    private func list(_ background: ChosenBackground) -> some View {
        List {
            Section {
                Picker(isDefault ? "Default" : "Background", selection: Binding { picked(background) } set: { save($0, background) }) {
                    if hasDefault { row(nil, background.isBoatKnown ? session.name(of: background.boat ?? .automatic) : " ") }
                    row(.automatic, "A photo to suit the weather and the light.")
                    row(Background.none, "The plain page.")
                    ForEach(photos(background), id: \.self) { row($0) }
                }
                .pickerStyle(.inline)
                .labelsHidden()
            } header: { if isDefault { Text("Default") } } footer: { if isNight { Text("The Night colors show no photo, to keep your night vision.") } }
            if !session.photos.all.isEmpty { Section { NavigationLink("Select photo…", value: Step.settings(.photos(asDefault: isDefault))) } }
        }
        .disabled(session.backgroundSave?.isUnderWay == true)
        .onChange(of: last?.problem) { if let problem = $1 { AccessibilityNotification.Announcement("\(failure(isDefault)). \(problem)").post() } }
    }

    private func read() async {
        isReading = true
        await session.loadHome()
        isReading = false
    }

    private var last: BackgroundSave? { session.backgroundSave.flatMap { $0.isDefault == isDefault ? $0 : nil } }

    /// The photo someone chose, and one that is being saved or couldn't be.
    private func photos(_ background: ChosenBackground) -> [Background] {
        let chosen = isDefault ? background.boat : background.own
        return [chosen, last?.choice == chosen ? nil : last?.choice].compactMap(\.self).filter { if case .photo = $0 { true } else { false } }
    }

    /// With security off Signal K keeps nothing for everyone, so there is no default to follow.
    private var hasDefault: Bool { !isDefault && session.access?.isOpen == false }

    private func picked(_ background: ChosenBackground) -> Choice {
        if let last, last.isUnderWay { return last.choice.map(Choice.own) ?? .standard }
        if isDefault { return .own(background.boat ?? .automatic) }
        return background.own.map(Choice.own) ?? (hasDefault ? .standard : .own(.automatic))
    }

    private func row(_ background: Background?, _ line: String? = nil) -> some View {
        let choice = background.map(Choice.own) ?? .standard
        return VStack(alignment: .leading, spacing: 2) {
            Text(session.name(of: background))
            if let line { Text(line).font(.subheadline).foregroundStyle(.secondary) }
            if let last, let problem = last.problem, last.choice == background { Text("\(failure(isDefault)). \(problem)").font(.subheadline).foregroundStyle(.wrong) }
        }
        .tag(choice)
    }

    private func save(_ choice: Choice, _ background: ChosenBackground) {
        guard choice != picked(background) else { return }
        Task { [session, isDefault] in await session.chooseBackground(choice.background, asDefault: isDefault) }
    }
}

private func failure(_ isDefault: Bool) -> String { isDefault ? "Couldn’t change the default" : "Couldn’t save" }

/// All the photos to choose one from, which can be narrowed to a kind of scene. Choosing one saves it.
struct PhotosView: View {
    let isDefault: Bool
    @Environment(Session.self) private var session
    @State private var kind = PhotoKind.all
    @State private var shown = Self.step
    @State private var problem = ""
    @State private var isTelling = false

    /// Enough to fill the screen a few times over. Each one shown is a photo the boat fetches and keeps.
    private static let step = 48
    private static let pexels = URL(string: "https://www.pexels.com")!

    var body: some View {
        let matching = session.photos.all.filter(kind.has)
        ScrollView {
            VStack(alignment: .leading, spacing: 16) {
                ScrollView(.horizontal) {
                    HStack { ForEach(PhotoKind.allCases, id: \.self, content: button) }.padding(.horizontal)
                }
                .scrollIndicators(.hidden)
                .padding(.horizontal, -16)
                LazyVGrid(columns: [GridItem(.adaptive(minimum: 150), spacing: 8)], spacing: 8) {
                    ForEach(matching.prefix(shown)) { photo in
                        SmallPhoto(photo: photo, isChosen: photo.id == chosen) { save(photo) }
                    }
                }
                .disabled(!canChoose)
                if matching.count > shown { Button("Show more") { shown += Self.step }.buttonStyle(.bordered).controlSize(.large).frame(maxWidth: .infinity) }
                if !matching.isEmpty {
                    Link(destination: Self.pexels) { Text("Photos provided by Pexels.").frame(minHeight: 44).contentShape(.rect) }.font(.footnote)
                }
            }
            .padding()
        }
        .background(Color(.systemGroupedBackground))
        .navigationTitle("Photos")
        .navigationBarTitleDisplayMode(.inline)
        .task(id: session.link?.address) { await session.loadPhotos() }
        .onChange(of: session.backgroundSave?.problem) {
            guard let why = $1, session.backgroundSave?.isDefault == isDefault else { return }
            problem = why
            isTelling = true
        }
        .onChange(of: isTelling) { if !$1 { session.forgetBackgroundProblem() } }
        .notice(failure(isDefault), isPresented: $isTelling, message: problem)
    }

    private var canChoose: Bool {
        guard let background = session.background, session.backgroundSave?.isUnderWay != true else { return false }
        return !isDefault || background.isBoatKnown && background.isBoatCurrent
    }

    private var chosen: Int? {
        let saving = session.backgroundSave.flatMap { $0.isDefault == isDefault && $0.isUnderWay ? $0.choice : nil }
        guard case .photo(let id) = saving ?? (isDefault ? session.background?.boat : session.background?.own) else { return nil }
        return id
    }

    @ViewBuilder private func button(_ each: PhotoKind) -> some View {
        let button = Button(each.rawValue) {
            kind = each
            shown = Self.step
        }
        .buttonBorderShape(.capsule)
        if each == kind { button.mainButton().accessibilityAddTraits(.isSelected) } else { button.buttonStyle(.bordered).foregroundStyle(.primary) }
    }

    private func save(_ photo: Photo) {
        guard photo.id != chosen else { return }
        Task { [session, isDefault] in await session.chooseBackground(.photo(photo.id), asDefault: isDefault) }
    }
}

/// One of the photos to choose from, over its average color, which stands in when the boat can't get it.
private struct SmallPhoto: View {
    let photo: Photo
    let isChosen: Bool
    let onChoose: () -> Void
    @Environment(Session.self) private var session
    @Environment(\.isNight) private var isNight
    @State private var image: UIImage?

    var body: some View {
        Button(action: onChoose) {
            Color(rgb: UInt32(photo.color.dropFirst(), radix: 16) ?? 0)
                .aspectRatio(1.6, contentMode: .fit)
                .overlay { if let image { Image(uiImage: image).resizable().scaledToFill() } }
                .reddenedAtNight(isNight)
                .overlay(alignment: .bottomTrailing) {
                    if isChosen {
                        Image(systemName: "checkmark.circle.fill").symbolRenderingMode(.palette).foregroundStyle(Color(.systemBackground), .tint).font(.title2).padding(6)
                    }
                }
                .clipShape(.rect(cornerRadius: 12))
                .overlay { if isChosen { RoundedRectangle(cornerRadius: 12).strokeBorder(.tint, lineWidth: 3) } }
                .contentShape(.rect)
        }
        .buttonStyle(.plain)
        .accessibilityLabel("Photo by \(photo.by)")
        .accessibilityAddTraits(isChosen ? .isSelected : [])
        .task(id: "\(photo.id) \(session.link?.address ?? "")") {
            guard image == nil, session.link != nil, let data = try? await session.smallData(of: photo) else { return }
            image = await UIImage(data: data)?.byPreparingForDisplay()
        }
    }
}
