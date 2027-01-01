# Auto Repair

For an independent garage that repairs its customers' cars, with some people at a front desk and some in the workshop.

## Try the front desk

In Workshop, choose **Auto Repair → Try a practice repair**. Receive Sam’s car, record worn brakes,
share a $280 quotation and answer it from the driver’s view. Try the other answer to see how the board changes.

In **Preferences**, choose **Small garage** for the front desk, **Full-service workshop**
for mechanics and a wall screen, or **Online bookings** for the driver’s page. After installation, enter your rates and select **Check my setup**.
It remembers your choices. Only you can grant access or turn on email. Use **Staff** to
[manage employees](../../app/SETUP.md#staff-in-auto-repair-customer-desk-and-queue-desk).

The staff board shows **Awaiting approval**, **Overdue work** and **Ready to collect**. Tap one to filter
the cards. Tap it again to see the whole board.

## Hand over the workshop

Open **Shift desk** on the workshop board to check for unanswered quotations, late promises and vehicles
ready for collection. Record a VIN, warranty or parts order under **All records** and leave a handover
for the next mechanic. The front desk has a separate list for contact work and upcoming maintenance.
In **All records**, open a vehicle and choose **Parts and time**. Enter the expected repair minutes.
For each part, enter the quantity, supplier and expected date. Move it from **needed** to **ordered**
and **received** as work progresses. Contact the supplier directly. Workshop records when each step
happens. **Technician workload** totals planned minutes by assignee and highlights late parts.
The **Delayed parts** automation flags parts still on order after three business days. It also checks
the original **Parts on order** field. Clear that field when those orders arrive.
[Adjust the timing and turn on staff alerts](../../app/SETUP.md#set-up-staff-alerts).

## Bring your spreadsheets

Open [Bring your data](../../app/SETUP.md#bring-your-data) in **Setup assistant** to choose a list.
Check the headings, skipped columns and existing values. Before replacing a customer list, review
changed rows and entries that would disappear. Empty cells in the new list replace old values too.
Workshop checks the saved copy on the device. It creates no bookings or visits from the file.

**Import history** in setup lets you undo an unchanged service price or staff row. When you replace a
customer and vehicle list saved on a private device, **Undo last import** restores the previous copy.
**Forget saved list** removes both copies. Drafts and visits already submitted stay unchanged.

- **Service prices**. In setup, choose **Import service prices**. Use **Service** and **Price**,
  such as Brake inspection and 45.50. Review new services and price changes before selecting rows to save.
  A matching name keeps its other settings. Check your currency and tax settings first.
- **Customers and vehicles**. At the front desk, open **Book a car in** or **Receive a car** and choose
  **Import customers & vehicles**. Use **Customer**, **Phone**, **Email**, **Plate** and **Car**.
  Each row needs a customer name or a plate. Format phone numbers and plates as text. Use one row per plate.
  Pick a row to fill a draft, check the details and save as usual.

The customer list can have up to 5,000 rows in CSV, TSV or the first sheet of an Excel workbook (.xlsx), up to 5 MB.
Only the selected details enter a booking or visit. **Keep list on this device** lets you reuse the list in both
forms on this browser. Use it only on a private device. **Forget saved list** removes the reference list.
Keep your original spreadsheet for other devices and backups.

## A car, from the booking to the way home

1. **It is booked in.** The driver picks what the car needs and a time that is free, on the shop's own page. Whoever calls is booked in by the
   front desk, from the same free times. Nobody gets a place twice.
2. **It comes in.** One tap makes the booking a visit, with everything the driver already wrote. A car nobody booked in is typed in at the desk.
3. **It is inspected.** A mechanic goes through the points on a phone, marks each one OK, soon or now, and takes photos and videos.
4. **It is quoted.** Work and parts get their prices from the shop's rates, and the front desk sends the driver a link.
5. **The driver decides.** On their own phone they see the pictures, choose the lines and say yes. No repair starts before that.
6. **It is repaired and handed over,** with your invoice on the driver's page if you like. What the driver declined is kept, and the day of the next
   service, so the shop can offer both later.

**The driver has one link for all of it.** It moves or cancels the booking, then says how far the car is, takes the answer to the quotation,
says when the car is ready, and has the invoice. Everybody at the shop sees the same board, on a phone, at the desk and on a wall screen. Recued keeps every
record and who changed it.

## A car with another tax

Each line has the tax in your rates: one percentage for work, and another for parts if you have one. When a driver pays none, or another one, press “Change the
tax” below the work and parts of their car. It is for that car only, and the form shows your usual tax beside it.

- **Do it before the driver says yes.** They agree to a price with its tax. A quotation that is with them already has to be sent again, and what they said yes to
  stays as it was agreed.
- **Leave the field empty** to give the car your usual tax again.
- **Where your prices include the tax,** the app takes your usual one out first. At 21%, a part of 121 costs a driver who pays none 100.

## Use a calculated price

If your role has [Pricing rules](../../app/SETUP.md#pricing-rules), open **Work and parts → Calculate a price**.
Choose a profile, enter the items and check the customer total. If asked, choose how the shop
normally **enters** prices. A shop that shows tax-inclusive totals to drivers might still type
prices before tax. Check **Your repair shop’s rates** if you are unsure.

Where the currency, tax and amounts match, choose **Use for Work** or **Use for Part**.
This fills in one new line for the whole calculation. Keep quantity at one and hours empty.
Review the description and price, save, then check the customer total before sending.
If you need itemised charges, different rates, a deposit or a separate rounding adjustment,
keep the breakdown and enter the lines separately. The normal quotation and approval steps still apply.

## The booking page

It is at the address you give your customers' page, for your website, Google Maps and a code on the wall. Until it has one, only the front desk
books.

- **Your times and your limits.** When a car can be brought in, how many at once and a day, how far ahead, and days you are closed. A service can have
  limits of its own, such as four a day and only until noon.
- **Booked at once, or after you say so,** for every booking or for one service.
- **The front desk can go over a limit,** when it says so. A driver cannot.
- **A price stays as it was booked.** When you change what a service costs, or stop offering it, that is for the next one who books.
- **It counts cars, not hours.** Which mechanic does what, and when, is not planned here.
- **It shows nobody's name.** Three open bookings for one number plate are the most, and one address gets six bookings an hour.
- **You can switch it off,** and only the front desk books. A driver can still cancel on their own page.
- **No booking gets lost while Recued asks you.** After an update Recued asks once more whether the page may book for drivers. Until you answer, the
  driver's page shows what they asked for and how to call you. If you say no, it tells them. It can take you until the next morning, also when the
  computer is off at night.

## Whom to contact

The list **To contact** fills itself, so nobody has to remember. **Nothing on it goes out by itself:** somebody at the front desk opens a card,
reads the message, changes it if they like, and sends it as a text message, on WhatsApp or by email, or calls. The same tap notes it for
everybody.

| On the list | When |
|:--|:--|
| Ready to collect | Once the car is, and again after a week |
| Comes next | For a booking on the next day you are open |
| No answer yet | Two days after a quotation, and again after a week |
| Said no to work | A week after the visit |
| Next service | A month before the day you wrote down when you handed the car over |
| Say thank you | The day after the visit, if you gave an address for reviews |

- **The words are yours.** Empty a message, and nobody is asked to send it.
- **The last three are offers.** A car gets one at a time, and none while it is at the shop or booked in. “No more offers” holds for the car, the phone
  number and the email address, until you take it back.
- **Tell drivers when they give you their number** that you may write about the next service, and that they can say no. What the law asks for
  differs by country.

## Your own day

Ask the AI in your Recued “what is on today at the shop?”, or run **Your shop today** there. It shows which cars come in, what waits for an answer from
you or from a driver, what was promised for today or before, what is ready to collect, and which parts are on order. “Who needs a call today?” is
**Whom to contact**, the same people as on your front desk's list.

**Tell it what changes, too:** “brakes cost 99 from now on”, “close the shop from January 5 to 7, we are on holiday”, “on Saturdays people can bring a car at 9 and
at 11”, “an hour of work costs 65”. That does the same as the setup page.

**Tell me each morning** sends you the numbers of it as one notification. It is off until you turn it on, on the setup page. It has no names or number
plates in it, and it stays silent on days you take no cars in and when there is nothing to say. Recued's own app shows it when you open it. To get it on
your phone, turn on a channel such as Telegram in Recued, under Settings → Notifications.

## Your own invoice

You write your invoices on paper, or in a program of your own? Once the car is ready, or later, press “Add your invoice” on it.

1. **Add it.** Photograph each page, or choose a PDF, and type the number and the total. The total starts as what the driver agreed to, and the app
   says so when yours is another one.
2. **Send it.** “Send the invoice” has a message ready with the driver's link, for a text message, WhatsApp or email. They open the invoice on their
   own page, where they find everything else about their car.
3. **Or email the files themselves.** Turn on “Send your own invoices as files by email” on the setup page. The photo or PDF is then in the email, so the
   driver needs no page of yours to open it.

- **You need none of it.** Hand over the paper and type only its number and total, or leave it out altogether.
- **The app writes no invoices itself.** What has to be on one and how they are numbered differs by country, so that stays with your paper or your
  program.
- **The driver sees it once you save it,** and no page that you hide from them. Change it later or take it off, and their page changes with it, also
  when the car has left.
- **Its pages lie on your computer,** in the folder with the pictures, and stay until you take them off. A PDF can have up to 20 MB.
- **A link needs a page it leads to.** While your customers' page has no address on the internet, the app offers no message with a link that nobody
  could open. An email with the files in it goes out all the same.
- **A car has one invoice:** your own, or the one in QuickBooks or Xero.

**To email the files,** you need a mailbox in Recued that can send. Choose it in “Your repair shop’s rates”.

- **An email carries up to 6 pages and 7 MB.** Many mailboxes take no larger email. When an invoice has more, the app says so and sends nothing. Add it as one
  smaller PDF then, or send the link.
- **Recued fetches the files from the app.** For that, turning it on makes a connection called “shop-app” in your Recued, and the setup page tells you at once when
  Recued does not get through to the app. If it stops working one day, turn it off and on again: that makes the connection anew.
- **Recued keeps a copy of every file it sent,** under Data → Files. Taking an invoice off in the app does not delete that copy, so delete it there as well if you
  want it gone.
- **Your front desk gets “Your mail” and “Your files” in Recued for this.** With them the app can send these emails, and it cannot read your mail or your other files.

## The invoice, in QuickBooks or Xero

If you keep your books in QuickBooks Online or Xero, the front desk makes the invoice there with one tap: when the car is ready, or later. It has a line for
each thing the driver said yes to, and the car keeps its number. This is off until you turn it on, on the setup page.

- **Nothing goes to the driver by itself.** You send the invoice from QuickBooks or Xero, and note there what was paid. In Xero it is a draft until somebody
  approves it, unless you choose otherwise.
- **A car never gets two.** When an answer was lost on the way, the next tap looks there for the invoice first.
- **QuickBooks or Xero works out the tax,** as it does for all your invoices, and the app changes nothing there. The car shows what the driver agreed to, what the
  invoice comes to, and the tax on it. A cent or two between them is only rounding: QuickBooks taxes the whole invoice at once, and the app each line. When it is
  more than that, the app tells you.
- **In the United States everybody pays the sales tax of your own place,** wherever they live, because that is where you hand the car over. Somebody whom QuickBooks
  has as exempt from sales tax pays none there. Set their car to 0% before you send the quotation, and the driver sees the same price.
- **A car you set to 0% has no tax on its invoice either.** Outside the United States, QuickBooks needs a tax code for that, so name it on the setup page. A car with
  any other tax of its own gets the usual one there, so look at that invoice before you send it.
- **It says what does not fit:** another total than was agreed to, a deposit that is not taken off yet, or a customer of that name with another email address.
- **Somebody else can pay,** such as an insurance company. The front desk writes their name on it instead of the driver's.
- **What happens there later is not seen here.** Delete an invoice there, and the car still shows it. Work the driver agrees to after the invoice is not on it.
  Put both right there, by hand. And if you ever put back a backup of your Recued, look there first for the cars of the days since.
- **When your tax changes,** say once more which tax code or tax rate it is there. No invoice is made before that. In the United States you need not: the app tells
  you when QuickBooks comes to something else.

**To connect it,** press “Turn it on” first. For Xero, the page then lists what Xero has to allow, and you press it once more. That puts the packs for it on your
Recued, and the page says what is missing. Then open “Accounting & Bookkeeping” for QuickBooks or Xero in Recued, and set up a connection under “Access”. For that you register an app of your own at [Intuit](https://developer.intuit.com) or
[Xero](https://developer.xero.com). Where Xero's connection asks for scopes, these are enough: `offline_access accounting.invoices accounting.contacts
accounting.settings.read`. Back on the setup page, say what stands for work and for parts there, and which tax code or tax rate is yours. Where QuickBooks works out the
sales tax by itself, the page does not ask for one. What stands for parts cannot be a product that QuickBooks counts as stock, because it would want to know how many
were sold.

**For QuickBooks, Intuit gives your app two pairs of keys.** The ones for development work at once, but only with a test company, which Intuit gives you as well. The
ones for production, for your real books, come after you fill in the details of your app and Intuit approves a questionnaire. It asks that of every app, even one that
only you use, and looks at each of them again every year. It also asks whether an AI gets any of your books. This app gives them to none. But an AI chat that you let into
your Recued can read what is kept with a car, and that includes the number, the total and the tax of its invoice.

**Your Recued needs no web address of its own for this.** Recued's form for QuickBooks shows the address that goes into your app at Intuit. For your real books it is a
page at app.recued.com, which hands the sign-in to the Recued on your own computer. Your keys never go there. The steps are in
[Recued's guide](https://recued.com/docs/guides/connections).

**What to enter at Intuit** where the details of your app want addresses:

| Intuit asks for | Enter |
|:--|:--|
| End User License Agreement | `https://github.com/recued/recued-workshop/blob/main/LICENSE` |
| Privacy Policy | `https://github.com/recued/recued-workshop/blob/main/industries/auto-repair/quickbooks/PRIVACY.md` |
| Host domain | `app.recued.com` |
| Launch URL, and connect or reconnect URL | `https://app.recued.com` |
| Disconnect URL | `https://github.com/recued/recued-workshop/blob/main/industries/auto-repair/quickbooks/DISCONNECTED.md` |

[The privacy page](quickbooks/PRIVACY.md) says what this part does with your books, so read it before you put your name to it. Nobody has filled in Intuit's form with these
addresses yet. If it refuses one, try a page of your own website.

⚠ QuickBooks was tried on 24 December 2026, with two test companies in the United States: one whose sales tax is set up by hand, and one in California where QuickBooks
works it out by itself. The sign-in for real books, companies in other countries, and Xero were only tried with made-up ones, written from what each says of its API.
Look at your first invoices there before you send them.

## What it leaves out

Selling or renting cars, a parts store, payments and working hours. It writes no invoices itself: you add your own, or QuickBooks or Xero makes them. The
driver's yes is kept with a typed name and the time. What counts as a signed order differs by country, so ask what yours needs.

## Make it yours

| To change | Do this |
|:--|:--|
| Hourly rate, currency, tax on work and on parts, whether your prices include it, the shop's name and phone | “Your repair shop’s rates”, on the setup page |
| The tax of one car | “Change the tax”, below its work and parts |
| When cars can come in, what drivers can book, the days you are closed, and whether drivers book online at all | “Your booking times”, “What drivers can book” and “Days you are closed” |
| The address of the booking page, and its code to print | “A page for your customers” |
| Who works here | “People and screens”. Someone at the front desk, a mechanic and a wall screen each have their own list |
| The name at the top, the colour and the logo | “Name, colour and logo” |
| Words, stages, screens, the points of an inspection | “Words, stages and lists”, with any AI chat, or [LAYOUT.md](../../app/LAYOUT.md) by hand |
| What your messages to drivers say, and who wants offers after all | “Your messages to drivers” |
| Whether you are told each morning how the day stands, and at what time | “Tell me each morning” |
| Quotations and messages by email, or an AI that puts the work into the driver's words | Turn it on there. The first needs a mailbox in Recued, the second an AI |
| Your own invoices as files in an email | “Send your own invoices as files by email”. It needs a mailbox in Recued too |
| Invoices in QuickBooks or Xero, which account or product they name, and the days to pay | “Invoices in QuickBooks” or “Invoices in Xero” |

[Open the setup page](../../app/SETUP.md#open-setup-again-start-or-stop) to enter the rates before the first quotation or the first price of a service. The same form has the shop's name and
phone number that drivers see where they book. Nothing else is needed to start: booking begins with usual times and five services, for you to change.

## What is here

- `kit.mjs` is what the setup page knows of a garage: who works there, what each may do, and what it asks for.
- `pack.mjs` is the pack: its records, its recipes and its layout, with `booking.mjs` for the bookings, `contact.mjs` for the list “To contact”, `today.mjs` for the owner's day, `steps.mjs` for the steps they share and
  `usual.mjs` for what holds until the owner says otherwise. `npm run packs` writes `pack.json` and `recipes/` from it.
- `quickbooks/` and `xero/` are the two add-ons for invoices, each a pack of its own that only a shop that turns it on gets. `invoice.mjs` has what holds for both.
- `email/` is the add-on that emails the shop's own invoice as a file.
- `test/` tries it as a shop does. `repair-day.ts` and `hands.mjs` are the people in those tests, and `made-up-books.ts` is the QuickBooks and the Xero.
