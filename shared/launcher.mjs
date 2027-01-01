/** What a double-click starts on a Mac. A browser marks everything it downloads. In a marked folder macOS stops Workshop's image library, which
 *  Apple has not checked, and the app would hang without a word. So the launcher looks for the mark first and says how to take it off.
 *  It never takes it off by itself: that is up to the owner of the Mac. */
export const macLauncher = (option) => `#!/bin/sh
cd "$(dirname "$0")/Workshop files" || exit 1
if xattr -p com.apple.quarantine runtime/node >/dev/null 2>&1; then
  cat <<'END'

Your Mac still blocks parts of this download. Allow this folder once:

1. Press Command-N for a new Terminal window.
2. Type  xattr -dr com.apple.quarantine  and a space.
   Drag the Recued Workshop folder into that window and press Return.
3. Double-click Open Workshop.command again.

END
  exit 1
fi
exec ./runtime/node app/server/main.mjs ${option}
`;
