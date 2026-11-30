// Close only the updater's window, after its process has exited.
function run(args) {
    if (args.length !== 1 || !/^\/dev\/ttys[0-9]+$/.test(args[0])) return;
    var terminal = Application('com.apple.Terminal');
    delay(1);
    for (var attempt = 0; attempt < 15; attempt++) {
        var windows = terminal.windows();
        for (var i = 0; i < windows.length; i++) {
            var tabs = windows[i].tabs();
            if (tabs.length === 1 && tabs[0].tty() === args[0]) {
                if (!tabs[0].busy()) {
                    terminal.close(windows[i], {saving: 'no'});
                    return;
                }
            }
        }
        delay(1);
    }
}
