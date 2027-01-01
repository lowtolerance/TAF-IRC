# TAF-IRC

A standalone multi-server IRC client for Node 24 and 26. The MIT-licensed TAF runtime subset in vendor is shared with TAF-Commander. There are no external npm dependencies or Nightline services to install.

~~~sh
git clone https://github.com/lowtolerance/TAF-IRC.git
cd TAF-IRC
npm ci
npm start
~~~

Use a terminal at least 60 columns by 12 rows. At 78 columns the channel roster appears. SGR mouse support is detected on compatible local terminals. All actions are available from a keyboard.

## First conversation

Replace the example server and nickname with your own. Enter one line at a time. Wait for the server welcome before joining and for the channel to open before typing.

~~~text
/connect irc.example.org Skylark
/join #bbs
Hello everyone!
/query Alice
~~~

Repeat /connect from any tab to add another network. The number beside each conversation identifies its server. A plus count indicates unread activity. Select a server or any of its chats to issue commands on that network.

| Action | Keyboard or command | Mouse |
| --- | --- | --- |
| Switch conversation | Tab or Shift-Tab | Click a chat |
| Next unread conversation | F6 or /next | Click Unread |
| Find in this chat | F7 or /find text | Click Find |
| Open private conversation | /query nick or /msg nick message | Click a channel member |
| Scroll messages | PgUp, PgDn, End | Wheel over chat |
| Browse people | /names refreshes the roster | Wheel over people |
| Edit a draft | Arrows, Home, End, Backspace, Delete, Esc to clear | Click the input line |
| Send | Enter | Use Enter |
| Help, connect, join, message | F1, F2, F3, F4 | Click footer |
| Leave channel | /part or F5 | Click Close |
| Close private chat or disconnect selected server | /close or F5 | Click Close |
| Quit all networks | /quit or F10 | Click Quit |

Use /nick newname to change nickname, /me for an action and // for a literal leading slash. Each chat has its own draft and a 300-line in-memory history. Limit of eight servers and 100 total tabs. No transcripts or credentials are saved.

**Catching up.** F6 checks private messages and whole-nickname mentions
marked `!` first, then other unread chats marked `+`. It cycles across
networks and leaves the current draft where it is.

**Find.** Press F7 even in the middle of a draft. Type up to 128 printable
ASCII characters to search retained messages locally, newest first. Search
ignores case and includes words split across display rows. Enter or Up goes
to an older matching message, Down goes newer, and the wheel works too.
Esc or F7 restores the draft and reading position. No search text goes to IRC.

## Connection policy

/connect host nick [port] [plain] uses verified TLS on port 6697 by default. For an explicitly trusted local test server use /connect 127.0.0.1 sam 6667 plain. Plain mode exposes traffic. IRC private messages are visible to the network operators. This version supports basic IRC registration without SASL or server passwords. Reconnect manually with /close and /connect. Display and keyboard input use printable ASCII for traditional terminal compatibility.

The exported irc function runs under TAF runApp. This standalone application allows the local user to choose network destinations. A shared BBS deployment would need a host-controlled connection policy before granting callers access.

## Verification

npm test requires the OpenSSL CLI for a temporary untrusted certificate check. It starts disposable IRC fixtures on loopback and runs the TAF terminal in memory. It checks registration, PING, two networks with identical channel names, public and private routing, nickname changes, PART, disconnect, malformed input, keyboard and mouse. CI runs the same suite on Windows and Linux.


## TAF 1.6 client support

Use `npm start -- --detect` at an interactive terminal to negotiate capabilities once.
Startup stays passive by default. Choose `--ansi` instead for keyboard-only CP437
or add `--keyboard-only` to disable pointer input. Add `--client-report` for a
redacted JSON report on stderr after exit. Use a literal `--` before filenames
matching options. Audio, file access and network permissions remain independent.
The vendored runtime source is pinned in `vendor/TAF-REVISION`. Embedded hosts
own their connection and should supply the scoped TAF app view directly.

With `--detect`, a client that supports RBI, such as Relay's experimental build, draws the app from
instructions. Add `--no-rbi` to stay in text, for example to copy from a Relay build without `VIEW1`.
Every other terminal gets the same output as before.

Pass `--bytes-per-second=2400` for adaptive drawing based on an estimated
link speed. File transfers keep their own limits. Use `--reduced-motion`
to set the caller's motion preference. Both work with passive `--ansi`
and with opt-in `--detect`.

Page Up pauses live following for the current chat. Each channel keeps
its own reading position as messages arrive or the terminal changes size.
End returns to the latest message. If the current message leaves the
300-line history, reading resumes at the oldest remaining entry.
