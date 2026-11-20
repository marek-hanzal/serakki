#import <Cocoa/Cocoa.h>
#import <MetalKit/MetalKit.h>

// Chromium presents IOSurfaces rather than a hookable drawable. This transparent
// child presents only Valve's pixels; the existing BrowserWindow still renders
// the game, owns geometry and receives input through Steam's native event hook.
// Closed grammar exception: this file holds only the MTKView subclass/delegate and
// the serakki_overlay_attach/detach C ABI. SDK pointers stay in steam.cpp, policy in
// TypeScript, and attachSteamOverlaySurfaceFx owns the scoped lifetime.
@interface SerakkiSteamOverlayView : MTKView<MTKViewDelegate>
@property(strong) id<MTLCommandQueue> queue;
@property(strong) id<MTLCommandBuffer> lastCommand;
@end

@implementation SerakkiSteamOverlayView
- (NSView *)hitTest:(NSPoint)point {
    (void)point;
    return nil;
}
- (void)mtkView:(MTKView *)view drawableSizeWillChange:(CGSize)size {
    (void)view;
    (void)size;
}
- (void)drawInMTKView:(MTKView *)view {
    @autoreleasepool {
        MTLRenderPassDescriptor *pass = view.currentRenderPassDescriptor;
        id<CAMetalDrawable> drawable = view.currentDrawable;
        if (!pass || !drawable) return;
        id<MTLCommandBuffer> command = [self.queue commandBuffer];
        id<MTLRenderCommandEncoder> encoder = [command renderCommandEncoderWithDescriptor:pass];
        if (!command || !encoder) return;
        [encoder endEncoding];
        [command presentDrawable:drawable];
        [command commit];
        self.lastCommand = command;
    }
}
@end

void *serakki_overlay_attach(void *handle) {
    if (![NSThread isMainThread] || !handle) return NULL;
    NSView *parent = (__bridge NSView *)handle;
    id<MTLDevice> device = MTLCreateSystemDefaultDevice();
    if (!device) return NULL;
    id<MTLCommandQueue> queue = [device newCommandQueue];
    if (!queue) return NULL;
    SerakkiSteamOverlayView *view = [[SerakkiSteamOverlayView alloc] initWithFrame:parent.bounds device:device];
    if (!view) return NULL;
    view.queue = queue;
    view.delegate = view;
    view.clearColor = MTLClearColorMake(0, 0, 0, 0);
    view.colorPixelFormat = MTLPixelFormatBGRA8Unorm;
    view.framebufferOnly = YES;
    view.preferredFramesPerSecond = 33;
    view.enableSetNeedsDisplay = NO;
    view.paused = NO;
    view.autoresizingMask = NSViewWidthSizable | NSViewHeightSizable;
    view.layer.opaque = NO;
    [parent addSubview:view positioned:NSWindowAbove relativeTo:nil];
    return (__bridge_retained void *)view;
}

void serakki_overlay_detach(void *handle) {
    if (![NSThread isMainThread] || !handle) return;
    SerakkiSteamOverlayView *view = CFBridgingRelease(handle);
    view.paused = YES;
    view.delegate = nil;
    [view.lastCommand waitUntilCompleted];
    [view removeFromSuperview];
}
