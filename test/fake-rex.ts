// A fake `rex` for the Rex session host tests, with the JSON shapes of rex 1.0.1: `rex ls --json`
// lists the sessions without their windows, `rex window ls -s <session> --json` lists one session's
// windows. It logs each call to $FAKE_REX_DIR/log. A file $FAKE_REX_DIR/<sub>-fail (sub: ls, new,
// window-ls, window-new, window-close, send, send-key) makes that call fail: its first line is the exit code, the
// rest goes to stderr.

import { writeFileSync } from "node:fs"
import { join } from "node:path"

export const FAKE_REX = `#!/usr/bin/env bash
printf '%s\\n' "$*" >> "$FAKE_REX_DIR/log"
case "$1" in
  ls) sub=ls ;;
  window) sub="window-$2" ;;
  send) sub=send ;;
  send-key) sub=send-key ;;
  *) sub=new ;;
esac
if [ -f "$FAKE_REX_DIR/$sub-fail" ]; then
  code=$(head -n 1 "$FAKE_REX_DIR/$sub-fail")
  tail -n +2 "$FAKE_REX_DIR/$sub-fail" >&2
  exit "$code"
fi
case "$sub" in
  new)
    # rex new <label>: the session is listed from now on
    printf '{"sessions":[{"session_id":"session:%s","label":"%s"}]}' "$2" "$2" > "$FAKE_REX_DIR/ls.json" ;;
  window-new)
    # rex window new -s <session> <label>: the session lists this one window from now on
    l=\${4#session:}
    printf '{"session_id":"session:%s","label":"%s","windows":[{"window_id":"window:%s-0","label":"%s"}]}' "$l" "$l" "$l" "$5" > "$FAKE_REX_DIR/windows-session_$l.json" ;;
  ls) cat "$FAKE_REX_DIR/ls.json" 2>/dev/null || echo '{"sessions":[]}' ;;
  window-ls)
    f="$FAKE_REX_DIR/windows-\${4//[:\\/]/_}.json"
    if [ -f "$f" ]; then cat "$f"; else echo "Error: session target \\"$4\\" not found" >&2; exit 3; fi ;;
esac
`

/** The live Rex sessions the fake lists: session label → its windows' labels. A session's id is
 * session:<label>, a window's id window:<label>-<index>. */
export const rexSessions = (dir: string, sessions: Record<string, ReadonlyArray<string>>) => {
  const id = (label: string) => `session:${label}`
  writeFileSync(
    join(dir, "ls.json"),
    JSON.stringify({ sessions: Object.keys(sessions).map((label) => ({ session_id: id(label), label })) }),
  )
  for (const [label, windows] of Object.entries(sessions))
    writeFileSync(
      join(dir, `windows-session_${label}.json`),
      JSON.stringify({
        session_id: id(label),
        label,
        windows: windows.map((w, i) => ({ window_id: `window:${label}-${i}`, label: w })),
      }),
    )
}
