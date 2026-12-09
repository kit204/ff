# Deed Poll Bureau: Google Ads campaign

`deed-poll-bureau-campaign.csv` holds two Search campaigns, ready to import into Google Ads Editor. **Everything imports paused**, so nothing spends money until you turn it on.

| Campaign | Daily budget | Contents |
|---|---|---|
| GOOG_Search_NonBrand_DeedPoll | £20 (placeholder) | 4 ad groups, 4 ads, 23 keywords, 20 negative keywords |
| GOOG_Search_Brand_DeedPollBureau | £5 (placeholder) | 1 ad group, 1 ad, 3 brand keywords |

Both campaigns are set to: Google Search only (no search partners or Display Network); English; England, Wales and Northern Ireland only (your deed poll doesn't cover Scotland); Manual CPC with a maximum of £1.00 per click in every ad group. With Manual CPC, Google never charges more than this per click.

## Import steps

1. Install Google Ads Editor (free, from Google) and sign in to your Google Ads account.
2. Go to **Account → Import → From file**, and choose `deed-poll-bureau-campaign.csv`.
3. Editor shows a preview. Check that it found 2 campaigns, 5 ad groups and 5 ads. If a column isn't recognised, map it by hand in the preview.
4. Open each campaign and check these settings, then change any that are wrong:
   - **Locations → Location options:** "Presence: people in or regularly in your targeted locations".
   - **Networks:** Search Network only. Untick Search partners and Display Network.
   - **Budget:** replace the £20 and £5 placeholders with your real daily budget.
5. Add the assets below (Editor's **Shared library → Assets**, or later in the Google Ads website).
6. Click **Post** to upload. The campaigns arrive paused.

## Assets to add by hand

**Sitelinks** (apply to both campaigns):

| Text | Description 1 | Description 2 | URL |
|---|---|---|---|
| Prices From £15 | Essential, Complete or Premium | Postage from £2.99 | https://www.deedpollbureau.co.uk/#prices |
| Our Guarantee | Not accepted? Reprint or refund | Reply within one working day | https://www.deedpollbureau.co.uk/guarantee |
| How It Works | Type your name, we check it | Sign with one witness | https://www.deedpollbureau.co.uk/#how-it-works |
| Where It's Accepted | Passport, licence, bank and more | What each one asks you for | https://www.deedpollbureau.co.uk/#accepted |
| Child Deed Polls | For children under 16 | Same price as adult deed polls | https://www.deedpollbureau.co.uk/#child |
| Questions | Is a deed poll legally valid? | Who can be my witness? | https://www.deedpollbureau.co.uk/#questions |

Change these URLs to your real page addresses. If Google rejects sitelinks that all go to sections of one page, give each one its own page.

**Callouts:**
- Checked by a Person
- Proof Before Printing
- 10,000+ Since 2016
- No Solicitor Needed
- Free Who-to-Tell E-Book
- Next-Day Delivery Option

**Structured snippet:** header "Service catalog". Values: Adult deed polls, Child deed polls, After marriage, After divorce, Title changes.

## Before you switch it on

- [ ] The site is live at www.deedpollbureau.co.uk. Google rejects ads that point to a site that doesn't work.
- [ ] Placeholders are filled in: the phone number (020 0000 0000), company name, company number, address, ICO number.
- [ ] A cookie consent banner is live, and the cookies section of the privacy policy is updated. Google Ads tracking uses cookies.
- [ ] Postage is shown next to the price, e.g. "from £15 + postage".
- [ ] A line near the top of the page says you're an independent company, not part of government.
- [ ] Conversion tracking is set up and counts a sale only when payment succeeds. Test it with a real order.
- [ ] Billing and advertiser verification are done in Google Ads.
- [ ] Check whether Google requires certification for "government documents and official services" in the UK. If it does, apply for it.

## After launch

- Check **search terms** every week. Add irrelevant searches as negative keywords.
- Leave bids and budgets alone for the first 1–2 weeks. Change them by about 20% at a time.
- After about 15–30 sales a month, you can switch to Maximise conversions or Target CPA. Those strategies can pay more than £1 for some clicks; if you want to keep a hard £1 cap, stay on Manual CPC.
- Report brand and generic searches separately. Brand sales are cheap because those people already know you.
