# Recued Workshop

Ready-made setups of [Recued](https://recued.com), one for each industry. Each is a bundle: an app for the people who work there
and for their customers, the packs that keep its records in Recued, and settings that suit the industry.

| Industry | For |
|:--|:--|
| **[Auto Repair](industries/auto-repair)** | a garage that repairs its customers' cars |
| **[Event Photos](industries/event-photos)** | a team checking who needs a photo, reviewing matches and sharing personal galleries |
| **[Queue Desk](industries/queue-desk)** | a front desk where people take a number and wait |

Staff use the app on a phone, at a desk and on a wall screen. A customer can book a repair and approve work line by line,
take a number at a desk, or check in to an event and receive a private link to approved pictures.
Every record is in Recued, and every tap runs with the key of the person who made it, so nobody can do more than the owner turned on.

## What is here

| Folder | What it is |
|:--|:--|
| `industries/` | One folder for each industry: its pack, its layout, its add-ons, its tests |
| `app/` | The app. It is the same for every industry and has no word of any in it |
| `shared/` | The **Shop App** pack every industry needs, and what all packs are written with |
| `test/` | The app's own tests, and the throwaway shop they run against |

What makes the app a repair shop or a front desk is a *layout*: words, stages, screens, checklists and look. An industry's pack brings
one, and the shop changes what it likes.

## What it needs

A computer in the shop that stays on, and Recued 26.12.26 or newer. Its owner has to have opened Recued once.
Workshop uses [Node.js 24.x](https://nodejs.org/dist/latest-v24.x/). On Windows the installer can get it for you.
The copy of Node.js inside Recued runs Recued itself.

The setup page takes the packs from [Recued's marketplace](https://recued.com/publishers/recued-workshop) by itself.

## Set it up

### With a desktop ZIP

Extract the whole **Recued Workshop** folder somewhere it can stay. Open Recued, then double-click **Open Workshop**
and follow [the steps in the browser](#in-the-browser). The ZIP includes Node.js 24.x and the app's dependencies.
To change settings later, double-click **Open Workshop** again. **Stop Workshop** takes the pages offline.
The ZIP is an unsigned preview. It still needs the corresponding packs in Recued or on its marketplace.

### Windows

Open **Windows PowerShell 5.1** or **PowerShell 7** in the account that will run the shop. Paste this one line.

```powershell
Invoke-RestMethod https://raw.githubusercontent.com/recued/recued-workshop/main/install.ps1 | Invoke-Expression
```

This runs [the installer](install.ps1) and downloads Workshop from this repository's `main` branch. It puts the app in
`%LOCALAPPDATA%\Recued Workshop`. If it cannot find Node.js 24.x with npm, it downloads and checks a private copy for
Workshop (x64 or ARM64). It leaves other programs' Node.js, your PATH and PowerShell's execution policy alone.

### Mac or Linux

Install Node.js 24.x with npm. In the Workshop folder, run

```sh
npm install
npm start
```

### In the browser

A page opens in the browser. If it does not, open the link in the terminal, on this computer: it works once, for ten minutes, and it is
for you alone. **Choose your industry and press Install.** The page says beforehand what the press does:

- It installs the industry's pack and the ones it needs. Every record stays in your Recued. The AI in your own Recued can use these packs
  too. If you do not want that, turn it off there, under Contracts.
- It makes a key for the screens, one for customers' pages if the industry has them, and yours. It lists what each can run, and nothing
  else is on. Those run without asking you first.
- It opens the app to phones on the shop's own network.
- It has this computer start the app by itself from then on. The page has a switch to turn that off.

If it stops halfway, press again. The keys it had made are turned off, at once or as soon as Recued answers, and the page names any that is
still on. The packs stay, with anything the install had filled in for the first day. That does no harm: the next press goes on with them.

For **Event Photos**, you can select **Try a practice event** before installing anything in Recued.
After installation, choose **Photographer** for camera imports, local face grouping and a ZIP per guest,
**Live event** for selfie check-in, or **In-house** for staff phones. Adjust the answers and press **Check my setup**. Follow the
[event checklist](industries/event-photos/README.md#event-checklist) on the computer running Workshop.
If you have headshots, select **Use existing profile photos**. The organiser's [People Library](industries/event-photos/README.md#use-existing-headshots)
can pair them with Excel, CSV or a Recued roster and check in just the guests who agreed to this event.
Scan your organiser code to open the app. In **People → [Staff Directory](industries/event-photos/README.md#staff-directory)** you can start a staff list
before the first event, review spreadsheet changes and manage returns and departures. Only the owner can give or
turn off Workshop access in **Setup → All settings → People and screens**.

**From then on the app starts by itself** as soon as you sign in to this computer. When the page says so, you can close the window you
started it in. Every phone stays signed in.

### Open setup again, start or stop

With a desktop ZIP, use the two launchers above. For a source or PowerShell install, run these in the app's folder.
After using the Windows installer, open PowerShell and run `Set-Location -LiteralPath "$env:LOCALAPPDATA\Recued Workshop"` first.

| What you want | Windows PowerShell | Mac or Linux |
|:--|:--|:--|
| Open the setup page | `.\workshop.cmd setup` | `npm run setup` |
| Start the app | `.\workshop.cmd start` | `npm start` |
| Stop the app | `.\workshop.cmd stop` | `npm stop` |

## Make it yours

[Open setup again](#open-setup-again-start-or-stop) whenever you like. Nothing else on the page is needed to start.

| On the page | What it does |
|:--|:--|
| What the industry needs from you | Auto Repair asks for your rates before the first booking or quotation, and for your booking times. It can also tell you each morning how the day stands. Queue Desk asks for more lines and counters |
| **People and screens** | Makes a code for each person or wall screen, by what they do. A code works for 15 minutes, and “Done” ends it at once. Turn someone off, and their phone is signed out |
| What needs something else first | Such as sending quotations, messages and your own invoices by email, which needs a mailbox in Recued, or making invoices in QuickBooks or Xero, which needs a connection to it there |
| **Name, colour and logo** | What people see at the top of every page |
| **Words, stages and lists** | You say what should be different, any AI chat writes it, and you look at it before anyone else does |
| **A page for your customers** | An address on the internet, so that customers book and answer by themselves. Without one you do both for them |
| **A safe address for the shop's phones** | https, so that nobody on the network can read along and the camera opens inside the app |
| **Starts by itself** | Whether this computer starts the app when you sign in, and whether that worked when it was tried |

**Never let two people share a code.** It is what says who did something. A tablet that several people use is one person, such as
"Counter".

**Recued on another computer?** The page asks for its address and a pairing code. Run `recued pair` on the computer that Recued runs on.
Give its https address if it has one: without https, anyone on the network between the two can read what passes, your keys with it.

**Other people have accounts on this computer?** While Recued is not running, a program in somebody else's account could wait at its
address. So the app asks the computer whose program answers, each time before it sends anything, and tells another account's program
nothing. A Recued that itself runs in another account or as administrator gets nothing either. If yours does, open “Recued runs on
another computer” before you install, and give its https address.

**From another device** the page opens only once the app has an https address, at `/setup` there, with a pairing code from Recued. Until
the app is installed, nothing but its own link opens it.

**While the page is open,** it is one of the devices in your Recued, "Workshop setup". It leaves when you press “Close the setup”, or 15
minutes after the last thing you did there. Closing the window alone does not end it sooner. If Recued did not answer at that moment, the
page says so: look in Recued under Settings → Devices, and revoke “Workshop setup” if it is still there. What stays are the keys: the app
itself can never do more than they can.

**For anything finer,** open a person's contract in Recued and turn single recipes on or off.

The settings are in `~/.recued-workshop/config.json`, which only you can read. `WORKSHOP_CONFIG` names another place. Its `secret` closes
the staff's cookies and makes the customers' links. Keep it: a new one ends every link that was sent and signs out every phone.

## Starting by itself

The computer starts the app as soon as you sign in to the account you installed it in, as it does with Recued.

| | |
|:--|:--|
| **A Mac** | tells you that software from “Node.js Foundation”, or “node”, can run in the background: that is this app. It may also ask whether “node” may open the app's folder, if that is in Documents, Desktop or Downloads, and whether it may find devices on your network, if Recued is on another computer. Allow both, or the app does not start, or does not reach Recued |
| **Windows** | has it in its Startup folder, as “Recued Workshop” |
| **Linux** | has it as a service of your account: `systemctl --user status recued-workshop`. On a computer that nobody signs in to, `sudo loginctl enable-linger $USER` starts it with the computer. Without systemd the app runs as long as its window is open |

- **To update a Windows install,** stop Workshop, open PowerShell outside its folder and run the installer again. It keeps the old folder
  beside the new one and tells you where it is. Your settings stay in your account.
- **After updating a source checkout,** run `npm install` and `npm start` in its folder.
- **After you moved its folder, or changed to another Node.js,** [start the app](#open-setup-again-start-or-stop) there once. Before you delete the folder, turn this off on
  the setup page.
- Without a window, the app writes what it has to say to `app.log`, beside its settings.

## Who can reach it

The app has two doors, and only one of them is for the internet:

| Door | Port | For |
|:--|:--|:--|
| Staff | 8790 | the shop's own network, or a private one such as Tailscale. It refuses everyone else |
| Customers | 8791 | this computer only, until you give it an address on the internet. It has the customers' pages and nothing else |

If another program has one of these ports when you install, the app takes the next two that are free.

**Your computer may ask once whether “Node.js” may be reached from the network.** Allow it: otherwise neither the shop's phones nor, on
the way with a name, your customers get in. On Windows, that takes an account that manages the computer. If somebody has said no, change it
in Windows Security, under Firewall & network protection → Allow an app through firewall, or on a Mac in System Settings, under Network →
Firewall → Options.

**At first the staff door is not https.** Then the app takes pictures with the phone's own camera app, and it does not open without the
network. ⚠ Anyone on that network can read what passes and pass for one of your people. So use a network that customers are not on, and get
https when you can.

### An address for your customers

There are three ways to put the customers' door on the internet. The setup page goes them with you, under “A page for your customers”:

| | You need | Your router | Who could read what passes |
|:--|:--|:--|:--|
| A name | one from Recued Pro, or one of your own | has to let customers in. Recued or the app asks it to | nobody |
| [Tailscale Funnel](https://tailscale.com/docs/features/tailscale-funnel) | an account there. Its free plan is not meant for a business | nothing | nobody |
| [Cloudflare Tunnel](https://developers.cloudflare.com/tunnel/get-started/) | a name of your own that is managed at Cloudflare | nothing | Cloudflare |

- **With a name, customers come straight to this computer.** Choose one that your Recued has, or write one of your own. The page says what one
  press does and what is in the way, and then the app does all of it, or takes all of it back:
  - **A name that opens Recued on this computer** can also open your customers' page. For example, you can keep using
    `https://shop.example.com` for Recued and give customers `https://shop.example.com/reception/shop`. If `shop` is taken, the app
    tries `shop-2`, `shop-3` and so on. It keeps a path that already leads here. A name that opens another program has no such paths.
  - Recued keeps the certificate up to date and asks your router for its public port, usually 443. The setup page shows the whole
    address, including the port if it is another one. The path works at every name that opens Recued.
  - **Reception has to be open to the internet.** If it is closed, the page tells you before you press. Opening it also opens whatever
    else you have switched on there. What you chose for your own network stays as it was. “Turn it off” removes the path if it
    still leads to the app. It leaves Reception and the router setting as they are.
  - If Recued does not know paths yet, update it first.
  - **For a name of your own that Recued does not have**, the app fetches [Caddy](https://caddyserver.com), a program of others ([THIRD-PARTY.md](THIRD-PARTY.md)), asks the router to
    lead the ports 443 and 80 to this computer, and has Caddy get a certificate from Let's Encrypt. Customers come to the app, which passes
    them on to Caddy as they are: only that opens what they send. It starts and ends with the app. The name has to lead to the internet
    address of your shop, also after your provider gave you another. A name from Recued Pro follows it by itself.
  - Some internet providers give a shop no address of its own. Then nobody can come in this way, so take one of the other two.
  - Many routers do what the app asks only when “UPnP” is on in their settings. Where yours does not, the page says what to set by hand.
  - Caddy and Recued cannot share port 443. To have both pages on that port, add the name in Recued under Settings → Server → Hostnames,
    then choose it on the setup page. Recued can open both on its own.
  - On Linux, where an ordinary account cannot open ports 443 and 80, the app takes 8443 and 8080 for Caddy and the router leads to those.
- **Tailscale needs no name, and nothing in your router.** Install it on this computer, sign in, and press “Get an address” on the setup
  page. The app has it lead visitors to the customers' door and to nothing else. The first time, Tailscale wants you to allow Funnel, and
  the page has the link. The address ends in `.ts.net` and stays the same. It works while Tailscale runs, so let that start with the
  computer, too.
- **Cloudflare:** in its dashboard, under Networking → Tunnels, create a tunnel, and run the command it shows on this computer. Then add a
  route of the kind “Published application”, with the name customers are to open and `http://127.0.0.1:8791` as its Service URL.

You can also write an https address in the field yourself. Include the path, if there is one, up to where the app opens.
The page tries the address when you save it. Open it once on a phone with its Wi-Fi off, too. That is how your customers come.

### https for the shop's phones

The staff door needs a name of yours and a certificate as well. With a Caddy that you look after yourself, this does both:

```
staff.example.com {
	@outside not remote_ip private_ranges 100.64.0.0/10
	abort @outside
	reverse_proxy 127.0.0.1:8790
}
```

Caddy gets the certificate over the ports 80 and 443, so they have to lead to this computer for this name too. Whoever comes from outside
gets no answer all the same. That is also so when a tunnel leads to this door by mistake: the app looks at whom a request was made for.

Only one program can have each port on this computer. If Recued has port 443, use another port or another computer for the staff's
Caddy. Turning off the customers' path in the app leaves Reception open if it was open.

If the app's own Caddy has the ports, you can use one Caddy for both doors instead. Turn the name off on the setup page, add the
following to your Caddy's settings and write the customers' address on the page.

```
offers.example.com {
	reverse_proxy 127.0.0.1:8791
}
```

With Caddy, Tailscale or Cloudflare, Reception can stay closed to the internet. The staff's door stays private whichever way you choose.

## Pictures

Photos and videos are ordinary files in the folder `Shop pictures` in your home folder. **Recued's backup does not have them, so put that
folder in yours,** and `~/.recued-workshop` with it. Recued keeps each file's name and fingerprint, what it shows and who took it.

Where a picture was taken is removed from it. A photo is made to fit 2000 by 2000. A video is kept as the phone made it. Videos
are deleted 90 days after the thing has left the board and photos are kept; the layout can change both (`pictures`).

**Event Photos** keeps each event in a separate folder. New imports retain a full-resolution JPEG for delivery
alongside smaller working copies. Imports and guest check-ins need a connection to Workshop. The optional
[local face scanner](industries/event-photos#local-face-matching) checks consenting guests' selfies and matches
camera batches using Python on the Workshop computer. Staff can [review by guest](industries/event-photos#review-by-guest),
approve selected portraits together and check group photos individually.
No AI service or model API key is needed. See [Event Photos](industries/event-photos) for setup and consent.

## Change how it looks

Under **Words, stages and lists**, write a few words about your shop: *"a small place, four stages, green."* Copy the text it makes into
any AI chat, and paste the answer back. It becomes a draft that nobody at work sees. Look at every screen of it with made-up data, and
publish it when you like it. The one before can be brought back.

[LAYOUT.md](app/LAYOUT.md) is the whole format, for writing one by hand. When a new layout shows something the app's own keys cannot run
yet, the page says what, and turns it on when you agree.

## Good to know

- **On an iPhone, use the page in Safari.** Put on the Home Screen, it is a separate copy with storage of its own, and has to be
  set up once more.
- **For work with checklists, a phone keeps what it could not send,** pictures and marks, until the network is back, also when the page was closed. A move
  to another stage does not wait, because someone else may have made one since.
- **When Recued is paused or does not answer,** the board stays and says when it was read.
- **When you update a pack, Recued asks you once for everybody** whether its recipes may go on running without asking. Answer it, or
  the next tap of each kind waits for you.
- **When your router gives the computer another address,** the phones no longer find it. The app says so when it starts, and
  [the setup page](#open-setup-again-start-or-stop) puts it right. A fixed address in the router saves you that.
- The app keeps no records. What it writes beside its settings are the last layouts that worked, which picture belongs to what,
  and what customers sent that waits for your yes, without their names. If you lose those three, the app reads the layouts again,
  old videos stay until you delete them, and a customer who waits is not told what you decided. With a name of your own, the folder `caddy`
  is there too, with that program, its certificate and its log. Without it, the app fetches the program anew.

## For developers

Use Node.js 24.x. In a Windows checkout, `npm.cmd ci` and `npm.cmd start` run the app in place. Use `npm.cmd` for the commands
below in PowerShell too. To try the installer with this checkout's files, run `.\install.ps1` from it.

Build a portable folder on macOS or Linux with `npm run desktop -- win32-x64 "../Recued Workshop"`. Use a new
destination for each build. The other targets are `win32-arm64`, `darwin-arm64` and `darwin-x64`. It checks the
Node archive, installs the target's locked production dependencies and creates double-click launchers. Zip the whole
folder with executable permissions preserved. For repeat builds, point `WORKSHOP_BUILD_CACHE` at the directory
holding the unmodified Node archives. The optional scanner downloads on request.

```sh
npm test              # the app by itself, and the packs' files. A few seconds
npm run test:packs    # the packs on a real Recued, and the checks Recued makes of every pack it brings
npm run test:shop     # all of it, in Chromium and WebKit, against a throwaway shop
npm run packs         # writes the packs again, after a change in a pack.mjs
npm run caddy 2.12.0  # goes over to that version of Caddy, once all its files are what its makers say
```

After `npm install`, `npm test` runs on any computer. The two after it need all of the source that Recued is made from, with every pack of
its marketplace and every test, and its [public repository](https://github.com/recued/recued) has only a part of that. So only Recued's
makers can run them, with that folder in `RECUED_SOURCE`. They change nothing there, and never use a Recued that is installed on the
computer.

**The app.** No word of any industry may appear in `app/`, and a test holds it to that. An industry that needs a new kind of screen adds
a block that every industry can use.

**The packs** are written by `shared/build.mjs` from the `pack.mjs` beside them. The rules that every recipe for staff keeps are in
`shared/parts.mjs`. Never change the JSON by hand.

- **An add-on** is a pack in a folder of its own inside an industry's, such as [`quickbooks`](industries/auto-repair/quickbooks). A shop gets it when its owner
  turns on what it is for: the kit says which packs that takes, and which connection. Where its recipe has Recued fetch files from the app, as
  [`email`](industries/auto-repair/email) does, `fetches` names the recipe that asks whether Recued gets through, and the setup makes the connection.
- **A release** raises the pack's `VERSION`, and the `version` of each recipe that is not as it was in the last one. For Shop App
  and Auto Repair those are all that change a record, because each names the version of the pack.
- ⚠ **Queue Desk for Staff changes the records of Recued's own Queue Desk,** and each change names the version of that pack
  (`WRITTEN_FOR` in its `pack.mjs`). A Recued that has just installed Queue Desk takes only the newest version. So when a release of
  Recued raises it, raise it here the same day, or nobody can call a number in a new shop. `npm run test:packs` finds it.
- **The app and the packs go together.** The app sends what a recipe asks for, so a recipe that asks for something new needs the
  app that sends it.
- **Each pack names the oldest Recued it works on** (`OLDEST_RECUED` in `shared/parts.mjs`), and an older one refuses to install it.
- ⚠ **They go to the marketplace under the name `recued-workshop`,** and that has to stay: a shop's records are kept under the
  publisher's name.

**A new industry** is a new folder in `industries/` with a `pack.mjs`, a layout and a `kit.mjs`. The kit is what the setup page knows of
it: who it is for, who works there and what each may do, and what it asks for. The tests, the page and `npm run packs` find the
folder by themselves. Give an AI [LAYOUT.md](app/LAYOUT.md) and a few sentences about the work: Queue Desk's layout was written that way.

## Licenses

The app is under the [GNU Affero General Public License 3.0](LICENSE). What others have made for it, with the license of each, is in
[THIRD-PARTY.md](THIRD-PARTY.md).
