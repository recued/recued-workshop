/** What opens when somebody clicks Recued Workshop on a Mac. It runs the app with the Node.js beside it and has no window of its own: the app's
 *  pages are in the browser. `--manager` opens them, whether the app runs already or not. */
#import <Cocoa/Cocoa.h>

static NSMenuItem *item(NSString *title, SEL does, NSString *key) { return [[NSMenuItem alloc] initWithTitle:title action:does keyEquivalent:key]; }

static void tell(NSString *what, NSString *more) {
  NSAlert *alert = [NSAlert new];
  alert.messageText = what;
  alert.informativeText = more;
  [NSApp activateIgnoringOtherApps:YES];
  [alert runModal];
}

@interface Starter : NSObject <NSApplicationDelegate>
@end

@implementation Starter {
  NSTask *_app;
  BOOL _opening, _stopping, _quitting;
  id<NSObject> _awake;
}

/** `begun`: it has said its first word. `over`: it has ended, and what it complained about. Nothing of what it says is kept, because that has the
 *  link for the owner alone in it. */
- (NSTask *)run:(NSString *)what begun:(void (^)(void))begun over:(void (^)(int code, NSString *why))over {
  NSString *complaints = [NSTemporaryDirectory() stringByAppendingPathComponent:NSUUID.UUID.UUIDString];
  [NSFileManager.defaultManager createFileAtPath:complaints contents:nil attributes:@{ NSFilePosixPermissions: @0600 }];
  NSPipe *words = [NSPipe pipe];
  words.fileHandleForReading.readabilityHandler = ^(NSFileHandle *from) {
    if (from.availableData.length == 0) from.readabilityHandler = nil;
    else dispatch_async(dispatch_get_main_queue(), begun);
  };
  NSTask *task = [NSTask new];
  NSURL *files = [NSBundle.mainBundle.resourceURL URLByAppendingPathComponent:@"Workshop files"];
  task.executableURL = [NSBundle.mainBundle.executableURL.URLByDeletingLastPathComponent URLByAppendingPathComponent:@"node"];
  task.currentDirectoryURL = files;
  task.arguments = @[ [files URLByAppendingPathComponent:@"app/server/main.mjs"].path, what, @"--app" ];
  task.standardInput = NSFileHandle.fileHandleWithNullDevice;
  task.standardOutput = words;
  task.standardError = [NSFileHandle fileHandleForWritingAtPath:complaints];
  task.qualityOfService = NSQualityOfServiceUserInitiated;
  void (^ended)(int) = ^(int code) {
    NSString *why = [NSString stringWithContentsOfFile:complaints encoding:NSUTF8StringEncoding error:nil] ?: @"";
    [NSFileManager.defaultManager removeItemAtPath:complaints error:nil];
    over(code, why.length > 900 ? [why substringFromIndex:why.length - 900] : why);
  };
  task.terminationHandler = ^(NSTask *done) { dispatch_async(dispatch_get_main_queue(), ^{ ended(done.terminationStatus); }); };
  NSError *error;
  if (![task launchAndReturnError:&error]) dispatch_async(dispatch_get_main_queue(), ^{ ended(1); });
  return task;
}

- (void)open:(id)sender {
  // One that is just starting opens its page by itself. A second one now would not find it yet, and start another.
  if (_opening || _stopping || _quitting) return;
  BOOL stays = _app == nil;
  _opening = YES;
  NSTask *one = [self run:@"--manager" begun:^{ self->_opening = NO; } over:^(int code, NSString *why) {
    self->_opening = NO;
    if (stays) self->_app = nil;
    if (self->_quitting) [NSApp replyToApplicationShouldTerminate:YES];
    else if (code != 0 && !self->_stopping) {
      tell(@"Recued Workshop did not open", why);
      if (stays) [NSApp terminate:nil];
    }
  }];
  if (stays) _app = one;
}

/** Also the one that the computer started by itself. */
- (void)stop:(id)sender {
  if (_stopping || _quitting) return;
  _stopping = YES;
  [self run:@"--stop" begun:^{} over:^(int code, NSString *why) {
    self->_stopping = NO;
    if (code == 0) [NSApp terminate:nil];
    else tell(@"Recued Workshop did not stop", why);
  }];
}

- (void)applicationWillFinishLaunching:(NSNotification *)note {
  NSMenuItem *first = [NSMenuItem new];
  first.submenu = [NSMenu new];
  first.submenu.itemArray = @[
    item(@"About Recued Workshop", @selector(orderFrontStandardAboutPanel:), @""), NSMenuItem.separatorItem,
    item(@"Open Workshop", @selector(open:), @"o"), item(@"Stop Workshop", @selector(stop:), @""), NSMenuItem.separatorItem,
    item(@"Quit Recued Workshop", @selector(terminate:), @"q"),
  ];
  NSApp.mainMenu = [NSMenu new];
  [NSApp.mainMenu addItem:first];
}

- (void)applicationDidFinishLaunching:(NSNotification *)note {
  // macOS runs a download that nobody has moved yet from a place that is gone afterwards, and so is the disk image it came in.
  NSNumber *passing;
  [NSBundle.mainBundle.bundleURL getResourceValue:&passing forKey:NSURLVolumeIsReadOnlyKey error:nil];
  if (passing.boolValue) {
    tell(@"Move Recued Workshop first", @"Drag Recued Workshop into your Applications folder. Then open it from there.");
    [NSApp terminate:nil];
    return;
  }
  // The shop's phones wait for its answers, so the Mac is not to slow it down because it shows no window.
  _awake = [NSProcessInfo.processInfo beginActivityWithOptions:NSActivityUserInitiatedAllowingIdleSystemSleep reason:@"The shop uses it"];
  [self open:nil];
}

- (BOOL)applicationShouldHandleReopen:(NSApplication *)app hasVisibleWindows:(BOOL)visible {
  [self open:nil];
  return NO;
}

- (NSMenu *)applicationDockMenu:(NSApplication *)app {
  NSMenu *menu = [NSMenu new];
  menu.itemArray = @[ item(@"Open Workshop", @selector(open:), @""), item(@"Stop Workshop", @selector(stop:), @"") ];
  return menu;
}

/** The app ends with this one, unless it starts by itself: then it goes on without a window. Either way it needs a moment. */
- (NSApplicationTerminateReply)applicationShouldTerminate:(NSApplication *)app {
  if (_app == nil) return NSTerminateNow;
  _quitting = YES;
  [_app terminate];
  NSTask *slow = _app;
  dispatch_after(dispatch_time(DISPATCH_TIME_NOW, 25 * NSEC_PER_SEC), dispatch_get_main_queue(), ^{ if (slow.running) kill(slow.processIdentifier, SIGKILL); });
  return NSTerminateLater;
}
@end

int main(void) {
  @autoreleasepool {
    Starter *starter = [Starter new];
    NSApplication.sharedApplication.delegate = starter;
    [NSApp setActivationPolicy:NSApplicationActivationPolicyRegular];
    [NSApp run];
  }
  return 0;
}
