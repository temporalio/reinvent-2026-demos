// macOS JavaScript for Automation. AppKit does not require System Events control.
ObjC.import('AppKit');
ObjC.import('Foundation');

function run(argv) {
  if (!argv.length) throw new Error('Wallpaper directory is required.');
  const directory = argv[0].replace(/\/$/, '');
  const checkOnly = argv[1] === '--check';
  const screens = $.NSScreen.screens;
  const count = Number(screens.count);
  const plans = [];
  for (let i = 0; i < count; i++) {
    const screen = screens.objectAtIndex(i);
    const size = screen.frame.size;
    const orientation = size.height > size.width ? 'portrait' : 'landscape';
    const path = directory + '/temporal-space-' + orientation + '.png';
    if (!$.NSFileManager.defaultManager.fileExistsAtPath(path)) throw new Error('Missing wallpaper: ' + path);
    plans.push({width: size.width, height: size.height, orientation: orientation, file: path});
    if (!checkOnly) {
      const error = Ref();
      const ok = $.NSWorkspace.sharedWorkspace.setDesktopImageURLForScreenOptionsError(
        $.NSURL.fileURLWithPath(path), screen, $({}), error);
      if (!ok) throw new Error('macOS could not set the wallpaper: ' + ObjC.unwrap(error[0].localizedDescription));
    }
  }
  if (!count) return 'Wallpaper files saved; no active display was available.';
  return checkOnly ? JSON.stringify(plans) : 'Temporal wallpaper applied to ' + count + ' display(s).';
}
