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

## What stays in Recued

Only complete groups of eligible public finds appear here. Private links, campaign instructions,
contact details, notes, drafts, conversation history, previously processed finds and owner reports
stay in Recued. Leave discovery, schedules and campaign settings there too. Reading a group
makes no new search or AI call. Marketing Desk has no customer page or wall screen.

Workshop uses the staff member’s named contract. It grants these permissions at setup and
leaves Recued’s normal recipe and step approvals in place for campaign access.

| Role | Recipe permission | Operation permission |
| --- | --- | --- |
| Both | `recipe.recued-core/read-audience-review` | `core.work-entity.campaign.review` |
| Reviewer also gets | `recipe.recued-core/decide-audience-find` | `core.work-entity.campaign.decide` |

[Workshop overview](../../README.md) · [Staff access](../../app/SETUP.md#people-and-screens) · [Developer checks](../../shared/DEVELOPMENT.md#tests-and-generated-files)
