import AppKit
let dir = URL(fileURLWithPath: CommandLine.arguments[1])
try FileManager.default.createDirectory(at: dir, withIntermediateDirectories: true)
for size in [16,32,128,256,512] {
    for scale in [1,2] {
        let n = size * scale
        let bitmap = NSBitmapImageRep(bitmapDataPlanes:nil, pixelsWide:n, pixelsHigh:n, bitsPerSample:8,
            samplesPerPixel:4, hasAlpha:true, isPlanar:false, colorSpaceName:.deviceRGB, bytesPerRow:0, bitsPerPixel:0)!
        NSGraphicsContext.current = NSGraphicsContext(bitmapImageRep:bitmap)
        NSGraphicsContext.current!.cgContext.scaleBy(x: CGFloat(n)/1024,y: CGFloat(n)/1024)
        let tile = NSBezierPath(roundedRect:NSRect(x:92,y:92,width:840,height:840),xRadius:188,yRadius:188)
        NSGradient(starting:NSColor(white:0.19,alpha:1),ending:NSColor(white:0.04,alpha:1))!.draw(in:tile,angle:-90)
        NSColor(red:0.55,green:0.95,blue:0.79,alpha:1).setFill()
        for (i,h) in [156,372,564,300,156].enumerated() {
            NSBezierPath(roundedRect:NSRect(x:224+i*125,y:512-h/2,width:76,height:h),xRadius:38,yRadius:38).fill()
        }
        NSGraphicsContext.current=nil
        let name = "icon_\(size)x\(size)" + (scale==2 ? "@2x" : "") + ".png"
        try bitmap.representation(using:.png,properties:[:])!.write(to:dir.appendingPathComponent(name))
    }
}
