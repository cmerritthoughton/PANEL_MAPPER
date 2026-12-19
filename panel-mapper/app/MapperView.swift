import SwiftUI

struct MapperView: View {
    @ObservedObject var session: MapperSession

    var body: some View {
        VStack(alignment:.leading,spacing:20) {
            VStack(alignment:.leading,spacing:5) {
                Text("Panel Mapper").font(.system(size:30,weight:.semibold))
                Text("Convert a comic PDF into an editable, artwork-free Panel Foundry project.")
                    .font(.subheadline).foregroundStyle(.secondary)
            }
            Divider()
            VStack(alignment:.leading,spacing:16) {
                VStack(alignment:.leading,spacing:7) {
                    Text("Source PDF").font(.headline)
                    HStack(spacing:10) {
                        Image(systemName:"doc.richtext").foregroundStyle(.secondary)
                        Text(session.input?.lastPathComponent ?? "No PDF selected")
                            .lineLimit(1).truncationMode(.middle)
                            .foregroundStyle(session.input == nil ? Color.secondary : Color.primary)
                            .help(session.input?.path ?? "")
                            .frame(maxWidth:.infinity,alignment:.leading)
                        Button("Choose PDF…") { session.choosePDF() }
                    }
                }
                HStack {
                    Text("Reading direction").font(.headline)
                    Spacer()
                    Picker("Reading direction",selection:$session.direction) {
                        Text("Left to right").tag(ReadingDirection.ltr)
                        Text("Right to left").tag(ReadingDirection.rtl)
                    }.labelsHidden().pickerStyle(.segmented).frame(width:230)
                        .accessibilityLabel("Reading direction")
                }
                Toggle("Fit mixed page sizes to the dominant trim",isOn:$session.fitPageSizes)
                    .help("Keep every page; proportionally fit and center differently sized pages, recording the adjustment. Turn off for strict trim matching.")
                VStack(alignment:.leading,spacing:7) {
                    Text("Output folder").font(.headline)
                    HStack(spacing:10) {
                        Image(systemName:"folder").foregroundStyle(.secondary)
                        Text(session.folder?.path ?? "No folder selected")
                            .lineLimit(1).truncationMode(.middle)
                            .foregroundStyle(session.folder == nil ? Color.secondary : Color.primary)
                            .help(session.folder?.path ?? "")
                            .frame(maxWidth:.infinity,alignment:.leading)
                        Button("Choose Folder…") { session.chooseFolder() }
                    }
                    TextField("Project name",text:$session.stem)
                        .textFieldStyle(.roundedBorder).accessibilityLabel("Project name")
                    if let name = session.outputName {
                        Text(name).font(.caption).foregroundStyle(.secondary).lineLimit(1).truncationMode(.middle)
                    }
                }
            }.disabled(session.busy)
            Divider()
            VStack(alignment:.leading,spacing:9) {
                HStack {
                    Text(session.phase).font(.headline)
                    Spacer()
                    if session.busy && !session.indeterminate {
                        Text("\(Int(session.fraction*100))%").monospacedDigit().foregroundStyle(.secondary)
                    }
                }
                if session.indeterminate { ProgressView().controlSize(.small) }
                else { ProgressView(value:session.fraction).accessibilityLabel("Mapping progress") }
                Text(session.message).foregroundStyle(.secondary).font(.subheadline)
                if let error = session.errorMessage {
                    ScrollView {
                        Text(error).font(.callout).foregroundStyle(Color.red)
                            .textSelection(.enabled).frame(maxWidth:.infinity,alignment:.leading)
                    }.frame(maxHeight:76)
                }
                if let output = session.completedURL {
                    Text(output.lastPathComponent).font(.callout.weight(.medium)).lineLimit(1).truncationMode(.middle)
                    Text("In Panel Foundry, use Open project to edit this file. The diagnostic report and run summary are saved beside it.")
                        .font(.caption).foregroundStyle(.secondary).fixedSize(horizontal:false,vertical:true)
                }
            }
            HStack {
                if session.completedURL != nil { Button("Show in Finder") { session.revealOutput() } }
                Spacer()
                Button("Cancel") { session.cancel() }.disabled(!session.busy || session.cancelling)
                Button("Map PDF") { session.start() }
                    .buttonStyle(.borderedProminent).keyboardShortcut(.defaultAction)
                    .disabled(!session.canMap)
            }
            Text("Local processing. No source PDF or artwork is embedded in the output.")
                .font(.caption).foregroundStyle(.secondary)
        }
        .padding(28)
        .frame(width:550)
        .fixedSize(horizontal:true,vertical:true)
    }
}
