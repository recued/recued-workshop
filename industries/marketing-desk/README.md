# Marketing Desk

Choose a shared campaign and decide which public questions deserve your team’s time.
Recued keeps the campaign, runs discovery and records the decisions. You can continue using
**Marketing & Audience Growth** on its own.

## Try a morning review

Open [Workshop setup](../../app/SETUP.md#open-workshop-for-the-first-time), select **Marketing Desk**
and choose **Try a morning review**. This works without Recued or an account.

1. In **Cedar Inn · Independent hotels**, search for `auditor`. One question matches. The other
   stays beside it because keeping either question takes both.
2. Compare the dates. Choose **Use as lead** on the question that best describes the problem.
   Check the lead and group size before you confirm **Keep**.
3. On the next question, try **Pass on this find** and choose **Already answered**.
4. Switch to **Cedar Inn · Local weekends** to try the reader’s view.

![The morning review compares related questions from two sources](../../app/guide/morning-review.png)

The hotel, questions and choices are examples. The example opens no websites and saves nothing.
Close the practice window and open it again to start over.

## Connect a real campaign

**Live review requires Marketing & Audience Growth v5.** Recued 26.12.28 lacks this feature.
If v5 or the Workshop packs are unavailable, use practice until you have a compatible Recued
build and the packs are available in its marketplace. Existing campaigns can stay in Recued.

1. In Recued, install or update **Marketing & Audience Growth**. Pick a saved campaign with
   daily review enabled. After a v5 upgrade, review and save **Setup** for each campaign and
   restart any schedule you still want. **Saving Setup removes all existing shares for that
   campaign.** Finish changes before sharing it.
2. In Workshop, choose **Set up Marketing Desk** and follow the [installation guide](../../app/SETUP.md#install-an-app).
   Workshop installs the screens and creates a **Marketing Desk · Owner** account. It leaves
   your existing campaign pack and sharing choices alone.
3. Under **People and screens**, give each teammate their own account and sign-in code.
   Choose **Reader** to compare questions or **Reviewer** to allow decisions. Find the
   **Recued contract** ID under their name.
4. In Recued, open the campaign’s **Review** and expand **Share this review with Marketing Desk**.
   Under **Active contract**, choose **Marketing Desk · Owner** or **Marketing Desk ·** followed
   by the person’s name. Match the ID from Workshop. Select **Review read access** or
   **Review decision access**, check the campaign and person, then confirm.
5. Open the staff app, choose **Refresh** and select a campaign. Repeat sharing separately
   for each person and campaign. Only a Reviewer with decision access can keep or pass.

Anyone using the same code acts as that account. Keep it private. To withdraw one campaign,
remove the contract under **Marketing Desk access** in Recued. To retire the account, also
turn it off in Workshop under **People and screens**.

## Work through the questions

- Search titles and excerpts or choose a source. Filters work on this device and select
  **whole groups**. The group total includes every find that Keep will take. **Open original**
  opens the displayed site in a new tab when a safe link is available.
- **Keep** saves the group with your chosen lead for the owner in Recued and uses weekly
  capacity. **Pass** affects only the selected find. Choose a reason and confirm.
  Nothing is posted or sent. After confirmation the view reloads and shows the remaining
  questions in that group or moves on to the next group.
- If Recued asks for approval, the owner should check the request there. Use **Check approval**
  in Workshop to check the same request. If the review changed, read it again before choosing.
  If a result is uncertain after an interruption, check the campaign and approvals in Recued.
  Workshop never automatically repeats a decision.
- The live screen needs a connection. Workshop clears questions when you leave or hide the page,
  when a check fails or when the review expires after five minutes. **Refresh** checks sharing
  again. If a campaign is missing, ask the owner to check the account, grants and sharing. A
  paused campaign or one running a check may be unavailable. If the list is empty, no active
  campaign is shared with you. **You’re caught up** means the selected campaign has no eligible
  groups to review.

## Compare companies

Choose **Audience explorer** in practice to try this with six fictional agencies. In **Group by**,
choose **Team size** and select **10–50**. Three agencies appear. Two match and one has a
name and website conflict. Choose **Show all** to compare them with Studio Hill, whose team
size is unknown. No searches or account connections are needed for practice.

![Six fictional agencies grouped by team size in the audience explorer](../../app/guide/audience-explorer.png)

**Live company samples require Marketing & Audience Growth v6.** Public questions still work
with v5. To add company access, open Workshop setup. Enable **Company samples for Readers**
or **Company decisions for Reviewers** for the roles you want. This adds the corresponding
company recipes to those roles, including later accounts. It leaves operation permissions
and approval choices alone. In Recued, open **Companies**, save a sample, and share that
sample separately with each named contract. A new sample, removal or saving campaign Setup
ends the previous share. Recheck schedules after upgrading.

| Access | Additional recipe permission | Required operation |
| --- | --- | --- |
| Both roles when enabled | `recipe.recued-core/read-audience-companies` | `core.work-entity.campaign.review` |
| Reviewer decisions | `recipe.recued-core/decide-audience-company` | `core.work-entity.campaign.decide` |

- Choose a shared sample. Group by industry, location, team size, technology, fit or decision.
  Each bar counts the current search results in the sample. It cannot tell you total market size.
- **Compare** up to three companies. Check source dates and reasons. A missing or disputed detail
  stays unknown. A public signal such as a hiring announcement says nothing certain about buying plans.
- Reviewers with decision access can select undecided rows. Choose **Review keep** or **Review dismiss**.
  Read the full list, including any selections outside your filter. Confirm once.
- Each decision is checked separately. A changed sample, an approval request or an uncertain result
  stops the batch. Check the result, refresh and select any remaining rows again. Only the owner can
  undo a decision in Recued. Keeping a company creates no customer and sends nothing.

## Hand off one company

**Try it offline.** In **Audience explorer**, select Birch Lane, choose **Review keep** and
confirm the selection. Choose **Hand off**, **Use existing company** and **Confirm handoff**.
Choose **Add practice examples** to see four companies at different stages. Open Birch Lane,
choose **Plan follow-up**, assign Taylor and choose a date and time. Record a conversation.
Birch Lane moves to **Conversation**. Its trial and conversion stay empty. Close practice
to discard the example.

**For a real handoff**, install Customer Desk in the same Workshop, connected to the same
Recued. Turn on **Prospects from Marketing Desk** in Customer Desk setup. Reopen both staff
apps. The reviewer needs **Company decisions for Reviewers** and decision access to this
saved sample in Recued. The receiving manager needs their own Customer Desk account.

On one **Kept** company, check its name and website. Choose the route that fits your team.

| Who will review it? | What to choose |
| --- | --- |
| You, signed into both apps | **Open in Customer Desk** opens a private review. Available for the two Owner accounts or when Workshop Manager links your reviewer and manager accounts to one active employee. Both apps must be reachable on the same host. |
| A manager working later | **Hand off → Send to manager inbox**. Managers can review the request for up to 24 hours. The first to open it reserves it. |
| One manager you choose | **Hand off → Create private code**. Share the code privately. It expires after five minutes or when Workshop restarts. |

Finish your batch decisions before handing off. A new decision changes the sample revision.
Workshop checks the original share and revision again before opening and saving. If they
change, review the latest sample and make a new handoff. After a Workshop restart, reopen
**Audience explorer** with the original reviewer account to reconnect pending inbox requests.

The manager [checks existing companies and confirms the handoff](../customer-desk/README.md#track-a-prospect).
This saves the name, domain, sample date, fit and a source link when available. The reviewer
gets no access to the customer register or subsequent conversations.

Keeping a company, generating a code and opening the preview all leave Customer Desk unchanged.
Once accepted, the activity stays in Customer Desk even if the owner later stops sharing the sample.
Neither app sends a message or creates a sale.

## Compare marketing results

**Try the example.** Before installing, select **Marketing Desk → Try marketing results**.
After installation, open **Workshop Manager → Marketing results → See example** on the Workshop
computer. Two fictional campaigns have 24 prospects. Partner agencies has four recorded
conversions from 14 prospects. With CAD 480 in spend, that works out to CAD 120 per
conversion. The other campaign has no spend entered. Switch **Group by** to **Team size** to
compare the types of companies that converted. The example uses no customer data.

![Example of campaign results and acquisition costs in Workshop Manager](../../app/guide/marketing-results.png)

**Use your own results**

1. Set up both apps and [enable handoffs](#hand-off-one-company). In **Workshop Manager →
   Marketing results**, choose **Turn on reporting** and connect as the Recued owner if asked.
   This is optional and starts off.
2. Refresh **Audience explorer**. For each new handoff, the encrypted reference includes
   the campaign and any cited industry, location and team size group. The manager reviews
   the handoff. It counts only after the discovery activity is saved in Customer Desk.
3. In Customer Desk, [record each outcome](../customer-desk/README.md#track-a-prospect)
   when it happens. In Workshop Manager choose **View results** or **Refresh** for the latest
   counts. Corrections and withdrawals apply the next time you read the report.
4. Choose **Group by** to compare campaigns, industries, locations or team sizes. **Compare
   rates for** changes the bars and the suggestions for your next search. A rate is the
   share of accepted prospects in that group with that outcome. A conversion does not
   imply a conversation or a trial.
5. For a campaign, choose **Add spend**. Enter the total cost of acquiring the tracked
   prospects in that campaign and choose the currency. **Edit spend** replaces the total.
   Enter zero for known free acquisition. **Clear spend** marks the cost unknown.

The report covers active prospects over the whole tracking period. Compare like periods
when you enter spend. If you archive a prospect, check whether to adjust the total.
Campaigns keep separate totals and currencies. A dash means no recorded outcome to divide by.
Treat suggestions as ideas to test. Partial coverage, small groups and newer campaigns with
less time to convert can all change the comparison. No search, message or sale is triggered.

Each company counts once under its first accepted campaign, even if another campaign
finds it again. Earlier handoffs and unreadable references appear separately under
**Without attribution**. Workshop never guesses a campaign from contact details.
**Unknown** means a group label is missing, unsuitable for display or lacks evidence.

**Privacy.** Only the owner can open this report on the Workshop computer. Campaign totals
and spending stay out of both staff apps. The owner sees group counts without a customer
list. Small groups can still be recognizable. Turning reporting off stops new references
and closes access to the report. Previously approved activities keep their encrypted
references. Spend stays in the original Workshop settings. Restore the original Workshop
backup along with the Recued records to read that history on a new computer, then turn
reporting on again.

## What stays in Recued

Public review shows complete groups of eligible finds. Company review shows separately shared facts and evidence. Private links, campaign instructions,
contact details, notes, drafts, conversation history, previously processed finds and Recued’s private campaign reports
stay in Recued. Leave discovery, schedules and campaign settings there too. Reading a group
makes no new search or AI call. Marketing Desk has no customer page or wall screen.

Workshop uses the staff member’s named contract. It grants these permissions at setup and
leaves Recued’s normal recipe and step approvals in place for campaign access.

| Role | Recipe permission | Operation permission |
| --- | --- | --- |
| Both | `recipe.recued-core/read-audience-review` | `core.work-entity.campaign.review` |
| Reviewer also gets | `recipe.recued-core/decide-audience-find` | `core.work-entity.campaign.decide` |

[Workshop overview](../../README.md) · [Staff access](../../app/SETUP.md#people-and-screens) · [Developer checks](../../shared/DEVELOPMENT.md#tests-and-generated-files)
