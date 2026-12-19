// PM-03: recognition observations, not an editable document or shared file-format fork.
import Foundation

enum ReadingDirection: String, Codable { case ltr, rtl }
struct PanelBounds: Codable, Equatable {
    let x: Double, y: Double, w: Double, h: Double
    var right: Double { x+w }
    var bottom: Double { y+h }
    var area: Double { w*h }
    func intersection(_ b: Self) -> Double {
        max(0,min(right,b.right)-max(x,b.x))*max(0,min(bottom,b.bottom)-max(y,b.y))
    }
    func iou(_ b: Self) -> Double {
        let overlap=intersection(b)
        return overlap/(area+b.area-overlap)
    }
    func contains(_ b: Self, tolerance: Double = 0.003) -> Bool {
        x<=b.x+tolerance && y<=b.y+tolerance && right>=b.right-tolerance && bottom>=b.bottom-tolerance
    }
    var trimEdges: [String] {
        // A geometric contact tolerance, not an invented printer's bleed allowance.
        [(x,"left"),(y,"top"),(1-right,"right"),(1-bottom,"bottom")].filter{$0.0<=0.004}.map{$0.1}
    }
    static let page = Self(x:0,y:0,w:1,h:1)
}
struct RecognizedPanel: Codable {
    let id: String
    let order: Int
    let bounds: PanelBounds
    let geometryStatus: String // measured | inferred
    let evidence: String // vector | raster | combined | fallback
    let borderPresent: Bool
    let borderStatus: String // measured | inferred
    let trimEdges: [String]
    let bleedStatus: String // measured | inferred | unknown
}
struct PanelMargins: Codable {
    let left: Double, top: Double, right: Double, bottom: Double
    let status: String
}
struct GutterObservation: Codable {
    let from: String, to: String, axis: String
    let width: Double, spanStart: Double, spanEnd: Double
}
struct PageRecognition: Codable {
    let page: Int, widthPt: Double, heightPt: Double, rotation: Int
    let direction: ReadingDirection
    let kind: String // framed | unframed | blank
    let panels: [RecognizedPanel]
    let margins: PanelMargins?
    let gutters: [GutterObservation]
    let diagnostics: [String]
    let rasterUsed: Bool
}
private struct Candidate {
    let bounds: PanelBounds
    var evidence: String
}
private struct RasterEvidence {
    var candidates: [Candidate] = []
    var partition: [Candidate] = []
    var blank = false
    var edgeInk: [String] = []
    var limited = false
}
private struct LineRun {
    var start: Int, end: Int, first: Int, last: Int
    var center: Double { Double(first+last)/2+0.5 }
}

enum RecognitionResolution: String {
    case baseline, scale150, scale200, adaptive
    var multiplier: Double { self == .scale150 ? 1.5 : self == .scale200 ? 2 : 1 }
}
struct RasterPassMeasurement: Codable {
    let width: Int, height: Int
    let multiplier: Double
}

enum PanelRecognizer {
    // Limits are per page, independent of the ingestion limits.
    static let maxCandidates=512
    static let maxLines=256
    static let maxPanels=128

    static func recognize(_ page: DecodedPage, direction: ReadingDirection = .ltr,
                          cancelled: () -> Bool = { false },
                          resolution: RecognitionResolution = .adaptive,
                          onRasterPass: (RasterPassMeasurement) -> Void = { _ in }) throws -> PageRecognition {
        if resolution != .adaptive {
            return try recognizePass(page,direction:direction,cancelled:cancelled,resolution:resolution,onRasterPass:onRasterPass)
        }
        let first=try recognizePass(page,direction:direction,cancelled:cancelled,resolution:.baseline,onRasterPass:onRasterPass)
        // A large cell next to several smaller, aligned cells can conceal an
        // unresolved gutter. Do not retry complete uniform grids merely because
        // their artwork consumed the rectangle line budget.
        guard first.kind=="framed",first.diagnostics.contains("gutter_partition_recovered"),
              hasMixedSpan(first.panels.map(\.bounds)) else { return first }
        if cancelled() { throw PDFIngestionError.cancelled }
        let second:PageRecognition
        do {
            second=try recognizePass(page,direction:direction,cancelled:cancelled,resolution:.scale150,onRasterPass:onRasterPass)
        } catch PDFIngestionError.cancelled {
            throw PDFIngestionError.cancelled
        } catch {
            if cancelled() { throw PDFIngestionError.cancelled }
            return PageRecognition(page:first.page,widthPt:first.widthPt,heightPt:first.heightPt,
                rotation:first.rotation,direction:first.direction,kind:first.kind,panels:first.panels,
                margins:first.margins,gutters:first.gutters,diagnostics:first.diagnostics+["analysis_retry_150","analysis_retry_failed_retained_baseline"],
                rasterUsed:first.rasterUsed)
        }
        if cancelled() { throw PDFIngestionError.cancelled }
        if second.diagnostics.contains("gutter_partition_recovered"),
           let refined=corroboratedRefinement(first.panels.map(\.bounds),second.panels.map(\.bounds)) {
            let candidates=refined.map { bounds in
                let evidence=first.panels.first(where:{$0.bounds==bounds})?.evidence
                    ?? second.panels.first(where:{$0.bounds==bounds})?.evidence ?? "raster"
                return Candidate(bounds:bounds,evidence:evidence)
            }
            return framedResult(page.metadata,direction:direction,selected:candidates,
                diagnostics:first.diagnostics+["analysis_retry_150","analysis_retry_accepted"],rasterUsed:true)
        }
        return PageRecognition(page:first.page,widthPt:first.widthPt,heightPt:first.heightPt,
            rotation:first.rotation,direction:first.direction,kind:first.kind,panels:first.panels,
            margins:first.margins,gutters:first.gutters,
            diagnostics:first.diagnostics+["analysis_retry_150","analysis_retry_retained_baseline"],
            rasterUsed:first.rasterUsed)
    }

    // Structural uncertainty signal, not a learned template: one rectangle
    // shares a side with at least two distinct non-overlapping neighboring cells.
    static func hasMixedSpan(_ boxes:[PanelBounds])->Bool {
        for (i,a) in boxes.enumerated() {
            for vertical in [true,false] {
                for leading in [true,false] {
                    let lo=vertical ? a.y:a.x,hi=vertical ? a.bottom:a.right
                    let edge=vertical ? (leading ? a.x:a.right):(leading ? a.y:a.bottom)
                    let neighbors=boxes.enumerated().compactMap { (j,b)->(Double,Double)? in
                        guard i != j else { return nil }
                        let opposite=vertical ? (leading ? b.right:b.x):(leading ? b.bottom:b.y)
                        let gap=leading ? edge-opposite:opposite-edge
                        let low=vertical ? b.y:b.x,high=vertical ? b.bottom:b.right
                        guard gap >= -0.004,gap <= 0.04,
                              low >= lo-0.012,high <= hi+0.012,high-low < (hi-lo)*0.85,
                              min(hi,high)-max(lo,low)>0.03 else { return nil }
                        return (low,high)
                    }.sorted{$0.0<$1.0}
                    if neighbors.count>=2 && neighbors.last!.0>=neighbors.first!.1-0.004 { return true }
                }
            }
        }
        return false
    }

    // A retry may split existing cells, but may not merge, remove, shift or
    // invent an unrelated region. Every refined cell has exactly one parent;
    // its siblings must preserve the parent's outer span and most of its area.
    static func corroboratedRefinement(_ old:[PanelBounds],_ next:[PanelBounds])->[PanelBounds]? {
        guard !old.isEmpty,next.count>old.count,next.count<=maxPanels else { return nil }
        var groups=Array(repeating:[PanelBounds](),count:old.count)
        for b in next {
            let parents=old.indices.filter{old[$0].contains(b,tolerance:0.012) && old[$0].intersection(b)/b.area>=0.96}
            guard parents.count==1 else { return nil }
            groups[parents[0]].append(b)
        }
        var result:[PanelBounds]=[]
        for (i,a) in old.enumerated() {
            let cells=groups[i]
            guard !cells.isEmpty else { return nil }
            if cells.count==1 {
                guard a.iou(cells[0])>=0.90 else { return nil }
                result.append(a)
                continue
            }
            // Extra cells must also continue an independently observed gutter
            // in the neighboring baseline tier/column. Otherwise interior art
            // can create a convincing, but entirely spurious, new cut.
            let horizontal=cells.allSatisfy{abs($0.x-a.x)<=0.012 && abs($0.right-a.right)<=0.012}
            let vertical=cells.allSatisfy{abs($0.y-a.y)<=0.012 && abs($0.bottom-a.bottom)<=0.012}
            guard horizontal != vertical else { result.append(a);continue }
            let ordered=cells.sorted{horizontal ? $0.y<$1.y:$0.x<$1.x}
            func corroborated(_ cut:Double)->Bool {
                for leading in [true,false] {
                    let edge=horizontal ? (leading ? a.x:a.right):(leading ? a.y:a.bottom)
                    let neighbors=old.enumerated().compactMap { (j,b)->(Double,Double)? in
                        guard i != j else { return nil }
                        let opposite=horizontal ? (leading ? b.right:b.x):(leading ? b.bottom:b.y)
                        let gap=leading ? edge-opposite:opposite-edge
                        guard gap >= -0.004,gap <= 0.04 else { return nil }
                        return horizontal ? (b.y,b.bottom):(b.x,b.right)
                    }
                    for u in neighbors { for v in neighbors where v.0>=u.1-0.004 && v.0-u.1<=0.04 {
                        if abs((u.1+v.0)/2-cut)<=0.012 { return true }
                    }}
                }
                return false
            }
            var aligned=true
            for j in 1..<ordered.count {
                let before=horizontal ? ordered[j-1].bottom:ordered[j-1].right
                let after=horizontal ? ordered[j].y:ordered[j].x
                if after<before-0.004 || !corroborated((before+after)/2) { aligned=false;break }
            }
            guard aligned else { result.append(a);continue }
            guard abs(cells.map(\.x).min()!-a.x)<=0.012,abs(cells.map(\.y).min()!-a.y)<=0.012,
                  abs(cells.map(\.right).max()!-a.right)<=0.012,abs(cells.map(\.bottom).max()!-a.bottom)<=0.012,
                  cells.reduce(0.0,{$0+a.intersection($1)})/a.area>=0.85 else { return nil }
            for j in cells.indices { for k in cells.indices where k>j {
                guard cells[j].intersection(cells[k]) <= min(cells[j].area,cells[k].area)*0.01 else { return nil }
            }}
            result.append(contentsOf:ordered)
        }
        return result.count>old.count ? result:nil
    }

    private static func recognizePass(_ page: DecodedPage,direction:ReadingDirection,
                                      cancelled:()->Bool,resolution:RecognitionResolution,
                                      onRasterPass:(RasterPassMeasurement)->Void)throws->PageRecognition {
        if cancelled() { throw PDFIngestionError.cancelled }
        var diagnostics:[String]=[]
        let vector=vectorCandidates(page.vector)
        if vector.limited { diagnostics.append("vector_candidate_limit") }
        // Uncertain vector streams and pages with no rectangular stroke need pixel evidence.
        // Complete simple strokes take the fast path. Mixed/complex content gets a second opinion.
        let rasterUsed=page.vector.requiresRaster || vector.candidates.isEmpty || vector.limited
            || page.vector.paths.count > vector.candidates.count
        var raster=RasterEvidence()
        if rasterUsed {
            raster=try page.withRaster(analysisScale:resolution.multiplier) { r in
                let baseLong=min(1000,max(page.metadata.widthPt,page.metadata.heightPt))
                let factor=Double(max(r.width,r.height))/max(1,baseLong.rounded())
                onRasterPass(RasterPassMeasurement(width:r.width,height:r.height,multiplier:factor))
                return try rasterCandidates(r,scale:factor,cancelled:cancelled)
            }
            if raster.limited { diagnostics.append("raster_line_limit") }
        }
        if page.vector.incomplete { diagnostics.append("incomplete_vector_evidence") }
        if page.vector.externalObjectOperators>0 { diagnostics.append("external_objects_raster_checked") }

        var candidates=vector.candidates
        for r in raster.candidates {
            if let i=candidates.firstIndex(where:{$0.bounds.iou(r.bounds)>=0.90}) {
                candidates[i].evidence="combined"
            } else if candidates.count<maxCandidates { candidates.append(r) }
            else if !diagnostics.contains("candidate_limit") { diagnostics.append("candidate_limit") }
        }
        // Uncertain or clipped vector geometry is never promoted on its own.
        if page.vector.incomplete {
            candidates.removeAll{$0.evidence=="vector"}
        }
        if cancelled() { throw PDFIngestionError.cancelled }
        var selected=select(candidates,diagnostics:&diagnostics)
        // A complete partition supported by paired frame edges and clear gutters is
        // stronger evidence than isolated rectangle combinations inside dense art.
        if raster.partition.count>1 {
            let matches = selected.count == raster.partition.count && raster.partition.allSatisfy { r in
                selected.contains { $0.bounds.iou(r.bounds) >= 0.90 }
            }
            if !matches && (page.vector.incomplete || vector.candidates.isEmpty || raster.limited) {
                selected=raster.partition
                diagnostics.removeAll { ["nested_rectangle_suppressed_inset_not_supported","enclosing_frame_suppressed","overlapping_rectangles_ambiguous"].contains($0) }
                diagnostics.append("gutter_partition_recovered")
            }
        }
        let metadata=page.metadata
        if selected.isEmpty {
            if rasterUsed && raster.blank && !raster.limited {
                return PageRecognition(page:metadata.page,widthPt:metadata.widthPt,heightPt:metadata.heightPt,
                    rotation:metadata.rotation,direction:direction,kind:"blank",panels:[],margins:nil,gutters:[],
                    diagnostics:diagnostics+["blank_no_visible_ink"],rasterUsed:true)
            }
            // There is no reliable way to distinguish borderless inset art from bleed
            // when the visual content itself does not reach the edge. Never fabricate a border.
            let panel=RecognizedPanel(id:"p1",order:1,bounds:.page,geometryStatus:"inferred",
                evidence:"fallback",borderPresent:false,borderStatus:"inferred",
                trimEdges:raster.edgeInk,bleedStatus:raster.edgeInk.isEmpty ? "unknown":"inferred")
            return PageRecognition(page:metadata.page,widthPt:metadata.widthPt,heightPt:metadata.heightPt,
                rotation:metadata.rotation,direction:direction,kind:"unframed",panels:[panel],
                margins:PanelMargins(left:0,top:0,right:0,bottom:0,status:"inferred"),gutters:[],
                diagnostics:diagnostics+["unframed_region_inferred","unframed_extent_and_edge_contact_uncertain"],rasterUsed:rasterUsed)
        }

        return framedResult(metadata,direction:direction,selected:selected,diagnostics:diagnostics,rasterUsed:rasterUsed)
    }

    private static func framedResult(_ metadata:SourcePageMetadata,direction:ReadingDirection,
                                     selected:[Candidate],diagnostics inputDiagnostics:[String],rasterUsed:Bool)->PageRecognition {
        var diagnostics=inputDiagnostics
        var ambiguous=false
        let ordered=readingOrder(selected,direction:direction,ambiguous:&ambiguous)
        if ambiguous { diagnostics.append("reading_order_inferred_no_clear_gutter") }
        let panels=ordered.enumerated().map{ i,c in
            RecognizedPanel(id:"p\(i+1)",order:i+1,bounds:c.bounds,geometryStatus:"measured",evidence:c.evidence,
                borderPresent:true,borderStatus:"measured",trimEdges:c.bounds.trimEdges,bleedStatus:"measured")
        }
        let boxes=panels.map(\.bounds)
        let margins=PanelMargins(left:boxes.map(\.x).min()!,top:boxes.map(\.y).min()!,
                                 right:1-boxes.map(\.right).max()!,bottom:1-boxes.map(\.bottom).max()!,status:"measured")
        return PageRecognition(page:metadata.page,widthPt:metadata.widthPt,heightPt:metadata.heightPt,
            rotation:metadata.rotation,direction:direction,kind:"framed",panels:panels,margins:margins,
            gutters:gutters(panels),diagnostics:diagnostics,rasterUsed:rasterUsed)
    }

    private static func vectorCandidates(_ evidence: VectorEvidence) -> (candidates:[Candidate],limited:Bool) {
        var out:[Candidate]=[]
        for path in evidence.paths where !path.clippedOrUncertain && ["stroke","fillStroke"].contains(path.paint) {
            // Exactly one explicitly closed, straight, axis-aligned rectangle.
            // Do not treat arbitrary control-point bounding boxes as observed panels.
            let p=path.points
            guard path.rectangleEligible, p.count==5 else { continue }
            let minX=p.map(\.x).min()!,maxX=p.map(\.x).max()!,minY=p.map(\.y).min()!,maxY=p.map(\.y).max()!
            let eps=0.00001
            guard abs(p[0].x-p[4].x)<eps,abs(p[0].y-p[4].y)<eps,
                (0..<4).allSatisfy({i in
                    let a=p[i],b=p[i+1]
                    return (abs(a.x-b.x)<eps && abs(a.y-b.y)>eps) || (abs(a.y-b.y)<eps && abs(a.x-b.x)>eps)
                }), p.prefix(4).allSatisfy({a in
                    (abs(a.x-minX)<eps || abs(a.x-maxX)<eps) && (abs(a.y-minY)<eps || abs(a.y-maxY)<eps)
                }), Set(p.prefix(4).map{"\(abs($0.x-minX)<eps):\(abs($0.y-minY)<eps)"}).count==4
            else { continue }
            // A partially cropped frame is not four measured visible sides. Raster may
            // recover it, but never snap its hidden border to the trim.
            guard minX>=(-eps),minY>=(-eps),maxX<=1+eps,maxY<=1+eps,
                  maxX-minX>=0.06,maxY-minY>=0.06 else { continue }
            let x=max(0,minX),y=max(0,minY)
            let b=PanelBounds(x:x,y:y,w:min(1,maxX)-x,h:min(1,maxY)-y)
            if out.count>=maxCandidates { return (out,true) }
            out.append(Candidate(bounds:b,evidence:"vector"))
        }
        return (out,false)
    }

    private static func rasterCandidates(_ raster: RasterView, scale: Double, cancelled: () -> Bool) throws -> RasterEvidence {
        let w=raster.width,h=raster.height
        func px(_ n:Int)->Int { max(1,Int((Double(n)*scale).rounded())) }
        var result=RasterEvidence()
        if w<12 || h<12 { result.limited=true; return result }
        func dark(_ x:Int,_ y:Int) -> Bool {
            x>=0 && x<w && y>=0 && y<h && raster.bytes[y*raster.stride+x]<185
        }
        // Extract thin horizontal runs, allowing one-pixel scan gaps. Thick saturated
        // bands are not stroke borders. Cap line accumulation before pairwise search.
        var active:[LineRun]=[], lines:[LineRun]=[]
        let minRun=max(px(8),Int(Double(w)*0.055)), maxThickness=max(px(5),Int(Double(h)*0.013))
        var ink=0, topInk=0,bottomInk=0,leftInk=0,rightInk=0
        let edgeBand=max(1,min(w,h)/100)
        for y in 0..<h {
            if y%16==0 && cancelled() { throw PDFIngestionError.cancelled }
            // Count actual ink separately from line extraction; edge contact is an
            // indication, not proof that an infinite panel is full bleed.
            for x in 0..<w where dark(x,y) {
                ink+=1
                if y<edgeBand { topInk+=1 }; if y>=h-edgeBand { bottomInk+=1 }
                if x<edgeBand { leftInk+=1 }; if x>=w-edgeBand { rightInk+=1 }
            }
            var still:[LineRun]=[]
            for run in active {
                if y-run.last>1 {
                    if run.last-run.first<maxThickness {
                        if lines.count<maxLines { lines.append(run) } else { result.limited=true }
                    }
                } else { still.append(run) }
            }
            active=still
            if result.limited { continue }
            var x=0
            while x<w {
                if !dark(x,y) { x+=1; continue }
                let a=x
                var end=x
                x+=1
                while x<w {
                    if dark(x,y) { end=x }
                    if x-end>px(2) { break }
                    x+=1
                }
                if end-a+1<minRun { continue }
                if let i=active.firstIndex(where:{$0.last==y-1 && abs($0.start-a)<=px(3) && abs($0.end-end)<=px(3)}) {
                    active[i].last=y
                } else if active.count<maxLines { active.append(LineRun(start:a,end:end,first:y,last:y)) }
                else { result.limited=true; break }
            }
        }
        for run in active where run.last-run.first<maxThickness {
            if lines.count<maxLines { lines.append(run) } else { result.limited=true }
        }
        result.blank=ink==0
        let edgeTests=[("left",leftInk,h),("top",topInk,w),("right",rightInk,h),("bottom",bottomInk,w)]
        result.edgeInk=edgeTests.filter{Double($0.1)/Double(edgeBand*$0.2)>=0.08}.map{$0.0}
        // Independent of the bounded rectangle-run list: never lose the page's
        // structural gutters merely because texture filled that list.
        result.partition=try gutterPartition(raster,scale:scale,cancelled:cancelled)
        lines.sort{$0.center<$1.center}
        func support(_ x:Int,_ a:Int,_ b:Int) -> Double {
            let step=max(1,(b-a)/100)
            var good=0,n=0,gap=0,longestGap=0
            for y in stride(from:a,through:b,by:step) {
                n+=1
                if (-px(3)...px(3)).contains(where:{dark(x+$0,y)}) { good+=1; gap=0 }
                else { gap+=1; longestGap=max(longestGap,gap) }
            }
            return n>0 && longestGap<=max(1,n/40) ? Double(good)/Double(n):0
        }
        for i in lines.indices {
            if i%8==0 && cancelled() { throw PDFIngestionError.cancelled }
            for j in lines.indices where j>i {
                let a=lines[i],b=lines[j]
                if b.center-a.center<Double(h)*0.06 || abs(a.start-b.start)>px(4) || abs(a.end-b.end)>px(4) { continue }
                let left=(a.start+b.start)/2,right=(a.end+b.end)/2
                if support(left,Int(a.center),Int(b.center))<0.97 || support(right,Int(a.center),Int(b.center))<0.97 { continue }
                // Run centers are stroke center estimates, independent of panel width.
                let x=(Double(left)+0.5)/Double(w),y=a.center/Double(h)
                let rect=PanelBounds(x:x,y:y,w:Double(right-left)/Double(w),h:(b.center-a.center)/Double(h))
                guard rect.w>=0.06,rect.h>=0.06 else { continue }
                if result.candidates.contains(where:{$0.bounds.iou(rect)>0.91}) { continue }
                if result.candidates.count>=maxCandidates { result.limited=true; return result }
                result.candidates.append(Candidate(bounds:rect,evidence:"raster"))
            }
        }
        return result
    }

    private struct PixelBox {
        let l:Int,t:Int,r:Int,b:Int
    }
    private struct AxisProfile {
        let low:Int, high:Int
        let ink:[Double]
        let support:[Double]
        func value(_ x:Int)->Double { ink[x-low] }
        func line(_ x:Int)->Double { support[x-low] }
        // Refine a supported line to the actual darkest row/column, not the
        // widest support strip. Tie-break toward the gap-facing edge.
        func peak(_ a:Int,_ b:Int, towardHigh:Bool)->Int? {
            guard a<=b else { return nil }
            let range=max(low,a)...min(high,b)
            return range.max { x,y in
                let sx=value(x)+line(x)*0.15,sy=value(y)+line(y)*0.15
                return sx==sy ? (towardHigh ? x<y:x>y):sx<sy
            }
        }
    }
    private static func gutterPartition(_ raster:RasterView,scale:Double,cancelled:()->Bool)throws->[Candidate] {
        let w=raster.width,h=raster.height
        func px(_ n:Int)->Int { max(1,Int((Double(n)*scale).rounded())) }
        func dark(_ x:Int,_ y:Int)->Bool { raster.bytes[y*raster.stride+x]<185 }
        // A narrow support strip tolerates minor hand-drawn waviness and
        // antialiasing, but the gutter itself must be visibly low in ink.
        func profile(_ box:PixelBox,_ horizontal:Bool)throws->AxisProfile {
            let lo=horizontal ? box.t:box.l,hi=horizontal ? box.b:box.r
            let a=horizontal ? box.l:box.t,b=horizontal ? box.r:box.b
            var ink:[Double]=[],support:[Double]=[]
            for i in lo...hi {
                if i%16==0 && cancelled() { throw PDFIngestionError.cancelled }
                var raw=0,near=0
                for j in a...b {
                    if horizontal ? dark(j,i):dark(i,j) { raw+=1 }
                    if (-px(3)...px(3)).contains(where:{ d in
                        let k=i+d
                        return k>=0 && k<(horizontal ? h:w) && (horizontal ? dark(j,k):dark(k,j))
                    }) { near+=1 }
                }
                ink.append(Double(raw)/Double(b-a+1));support.append(Double(near)/Double(b-a+1))
            }
            return AxisProfile(low:lo,high:hi,ink:ink,support:support)
        }
        let page=PixelBox(l:0,t:0,r:w-1,b:h-1)
        // Only framed interiors qualify for this pass. Require a quiet margin
        // and a long outer frame stroke close beyond it on both axes.
        func outer(_ p:AxisProfile)->(Int,Int)? {
            let size=p.high-p.low+1,reach=max(px(8),Int(Double(size)*0.20))
            func edge(_ leading:Bool)->Int? {
                let indices=leading ? Array(p.low...min(p.high,p.low+reach)):Array((max(p.low,p.high-reach)...p.high).reversed())
                for i in indices {
                    guard p.value(i)>0.32,p.line(i)>0.66 else { continue }
                    let before=leading ? (i-px(8))...(i-px(2)):(i+px(2))...(i+px(8))
                    let samples=before.filter{$0>=p.low && $0<=p.high}
                    guard samples.count>=px(4),samples.filter({p.value($0)<0.07}).count>=px(4) else { continue }
                    return p.peak(max(p.low,i-px(2)),min(p.high,i+px(2)),towardHigh:!leading)
                }
                return nil
            }
            guard let l=edge(true),let r=edge(false),r-l>size/2 else { return nil }
            return (l,r)
        }
        guard let (l,r)=outer(try profile(page,false)) else { return [] }
        let strip=PixelBox(l:l,t:0,r:r,b:h-1)
        guard let (t,b)=outer(try profile(strip,true)) else { return [] }
        let root=PixelBox(l:l,t:t,r:r,b:b)
        let minX=max(px(12),Int(Double(w)*0.06)),minY=max(px(12),Int(Double(h)*0.06))
        // Find paired strokes facing a low-ink gap. Do not infer a regular
        // lattice or cut through ink: every split has its own pixel evidence.
        func cuts(_ p:AxisProfile,_ minimum:Int)->[(Int,Int)] {
            var result:[(Int,Int)]=[],quiet:[(Int,Int)]=[],i=p.low+minimum
            while i<=p.high-minimum {
                if p.value(i)>0.14 { i+=1;continue }
                let a=i
                while i<=p.high-minimum && p.value(i)<=0.14 { i+=1 }
                let z=i-1
                guard z-a+1>=px(2),z-a+1<=max(px(4),Int(Double(p.high-p.low)*0.10)),
                      a-1>=p.low+minimum,z+1<=p.high-minimum,
                      let left=p.peak(max(p.low,a-px(4)),a-1,towardHigh:true),
                      let right=p.peak(z+1,min(p.high,z+px(4)),towardHigh:false),
                      p.line(left)>=0.84,p.line(right)>=0.84,
                      p.value(left)>=0.48,p.value(right)>=0.48,
                      right-left>=px(3) else { continue }
                result.append((left,right))
                if z-a+1>=px(3),(a...z).allSatisfy({p.value($0)<=0.014}),
                    min(p.value(left),p.value(right))>=0.88 { quiet.append((left,right)) }
            }
            // A single ink line between two pale areas is not a pair of
            // independent panel borders. Reject overlapping proposed cuts.
            // On clean, strongly framed scans prefer fully white channels.
            // These survive dense crosshatching, whose intervals carry repeated
            // vertical artwork marks. On worn scans retain the broader evidence.
            if !quiet.isEmpty && result.count>=8 { result=quiet }
            else {
                return result.enumerated().filter { i,c in
                    !result.enumerated().contains { j,d in i != j && max(c.0,d.0)<=min(c.1,d.1)+minimum }
                }.map { $0.element }
            }
            func score(_ c:(Int,Int))->Double {
                min(p.value(c.0),p.value(c.1))+min(0.20,Double(c.1-c.0)/scale*0.018)
            }
            var accepted:[(Int,Int)]=[]
            for c in result.sorted(by:{score($0)>score($1)}) {
                if !accepted.contains(where:{max(c.0,$0.0)<=min(c.1,$0.1)+minimum}) { accepted.append(c) }
            }
            return accepted.sorted{$0.0<$1.0}
        }
        func supported(_ box:PixelBox)throws->Bool {
            let x=try profile(box,false),y=try profile(box,true)
            return x.line(box.l)>=0.68 && x.line(box.r)>=0.68 && y.line(box.t)>=0.68 && y.line(box.b)>=0.68
        }
        func intervals(_ lo:Int,_ hi:Int,_ cuts:[(Int,Int)])->[(Int,Int)] {
            zip([lo]+cuts.map{$0.1},cuts.map{$0.0}+[hi]).map{($0,$1)}
        }
        var leaves:[PixelBox]=[]
        // Where gutters run across the entire framed content in both axes,
        // use those shared measurements consistently. This avoids turning art
        // inside a regular grid into additional spurious tiers or columns.
        let rows=cuts(try profile(root,true),minY),cols=cuts(try profile(root,false),minX)
        if !rows.isEmpty && !cols.isEmpty {
            let grid=intervals(t,b,rows).flatMap { y in intervals(l,r,cols).map { x in
                PixelBox(l:x.0,t:y.0,r:x.1,b:y.1)
            }}
            if grid.count<=maxPanels, try grid.allSatisfy({try supported($0)}) {
                leaves=grid
            }
        }
        func visit(_ box:PixelBox,_ depth:Int)throws->Bool {
            if cancelled() { throw PDFIngestionError.cancelled }
            guard depth<12,leaves.count<maxPanels else { return false }
            // Horizontal first preserves tier-first reading order and permits
            // different column counts/widths within individual tiers.
            for horizontal in [true,false] {
                let c=cuts(try profile(box,horizontal),horizontal ? minY:minX)
                if c.isEmpty { continue }
                var start=horizontal ? box.t:box.l
                for (a,z) in c {
                    let child=horizontal ? PixelBox(l:box.l,t:start,r:box.r,b:a):PixelBox(l:start,t:box.t,r:a,b:box.b)
                    if !((horizontal ? child.b-child.t:child.r-child.l)>=(horizontal ? minY:minX)) { return false }
                    if try !visit(child,depth+1) { return false };start=z
                }
                let child=horizontal ? PixelBox(l:box.l,t:start,r:box.r,b:box.b):PixelBox(l:start,t:box.t,r:box.r,b:box.b)
                return try visit(child,depth+1)
            }
            // Every terminal cell must actually have four supported sides.
            guard try supported(box) else { return false }
            leaves.append(box);return true
        }
        if leaves.isEmpty { guard try visit(root,0) else { return [] } }
        guard leaves.count>1 else { return [] }
        return leaves.map { b in Candidate(bounds:PanelBounds(x:(Double(b.l)+0.5)/Double(w),y:(Double(b.t)+0.5)/Double(h),w:Double(b.r-b.l)/Double(w),h:Double(b.b-b.t)/Double(h)),evidence:"raster") }
    }

    private static func select(_ input:[Candidate],diagnostics:inout [String]) -> [Candidate] {
        var unique:[Candidate]=[]
        let sorted=input.sorted{a,b in
            if a.bounds.area != b.bounds.area { return a.bounds.area>b.bounds.area }
            if a.bounds.y != b.bounds.y { return a.bounds.y<b.bounds.y }
            return a.bounds.x<b.bounds.x
        }
        for c in sorted where !unique.contains(where:{$0.bounds.iou(c.bounds)>0.90}) { unique.append(c) }
        // An enclosing decorative frame around multiple separated panels is less plausible
        // than the panels; one nested rectangle is presumed internal art in this MVP.
        let filtered=unique.filter{outer in
            let inside=Array(unique.filter{$0.bounds.area<outer.bounds.area*0.93 && outer.bounds.contains($0.bounds)}.prefix(32))
            let separated=inside.indices.contains{i in inside.indices.contains{j in
                j>i && inside[i].bounds.intersection(inside[j].bounds)<min(inside[i].bounds.area,inside[j].bounds.area)*0.03
            }}
            let substantial=separated && inside.reduce(0.0){$0+$1.bounds.area}>=outer.bounds.area*0.50
            if substantial && !diagnostics.contains("enclosing_frame_suppressed") { diagnostics.append("enclosing_frame_suppressed") }
            return !substantial
        }
        var selected:[Candidate]=[]
        for c in filtered {
            if selected.contains(where:{$0.bounds.contains(c.bounds)}) {
                if !diagnostics.contains("nested_rectangle_suppressed_inset_not_supported") { diagnostics.append("nested_rectangle_suppressed_inset_not_supported") }
                continue
            }
            if selected.contains(where:{$0.bounds.intersection(c.bounds)>min($0.bounds.area,c.bounds.area)*0.08}) {
                if !diagnostics.contains("overlapping_rectangles_ambiguous") { diagnostics.append("overlapping_rectangles_ambiguous") }
                continue
            }
            if selected.count>=maxPanels { diagnostics.append("panel_limit"); break }
            selected.append(c)
        }
        return selected
    }

    private static func readingOrder(_ input:[Candidate],direction:ReadingDirection,ambiguous:inout Bool) -> [Candidate] {
        guard input.count>1 else { return input }
        // Recursive whitespace cuts: a complete horizontal gutter separates tiers;
        // otherwise a complete vertical gutter separates columns.
        func split(_ horizontal:Bool) -> ([Candidate],[Candidate])? {
            let sorted=input.sorted{
                let a=horizontal ? $0.bounds.y:$0.bounds.x,b=horizontal ? $1.bounds.y:$1.bounds.x
                return a<b
            }
            var end=horizontal ? sorted[0].bounds.bottom:sorted[0].bounds.right
            for i in 1..<sorted.count {
                let b=sorted[i].bounds,start=horizontal ? b.y:b.x
                if start-end>0.003 { return (Array(sorted[..<i]),Array(sorted[i...])) }
                end=max(end,horizontal ? b.bottom:b.right)
            }
            return nil
        }
        if let (a,b)=split(true) {
            return readingOrder(a,direction:direction,ambiguous:&ambiguous)+readingOrder(b,direction:direction,ambiguous:&ambiguous)
        }
        if let (a,b)=split(false) {
            let first=direction == .ltr ? a:b, second=direction == .ltr ? b:a
            return readingOrder(first,direction:direction,ambiguous:&ambiguous)+readingOrder(second,direction:direction,ambiguous:&ambiguous)
        }
        ambiguous=true
        return input.sorted{a,b in
            if a.bounds.y != b.bounds.y { return a.bounds.y<b.bounds.y }
            return direction == .ltr ? a.bounds.x<b.bounds.x:a.bounds.x>b.bounds.x
        }
    }

    private static func gutters(_ panels:[RecognizedPanel]) -> [GutterObservation] {
        var out:[GutterObservation]=[]
        for a in panels { for b in panels where a.id != b.id {
            for horizontal in [true,false] {
                let box=a.bounds,other=b.bounds
                let start=max(horizontal ? box.y:box.x,horizontal ? other.y:other.x)
                let end=min(horizontal ? box.bottom:box.right,horizontal ? other.bottom:other.right)
                let lo=horizontal ? box.right:box.bottom,hi=horizontal ? other.x:other.y
                guard hi-lo>0.002,end-start>0.015 else { continue }
                // Ignore pairs blocked by a nearer panel along the shared overlap.
                let blocked=panels.contains{c in
                    guard c.id != a.id && c.id != b.id else { return false }
                    let r=c.bounds
                    return (horizontal ? r.x:r.y)<hi-0.001 && (horizontal ? r.right:r.bottom)>lo+0.001
                        && min(end,horizontal ? r.bottom:r.right)-max(start,horizontal ? r.y:r.x)>0.015
                }
                if !blocked { out.append(GutterObservation(from:a.id,to:b.id,axis:horizontal ? "x":"y",
                    width:hi-lo,spanStart:start,spanEnd:end)) }
            }
        }}
        return out
    }
}
