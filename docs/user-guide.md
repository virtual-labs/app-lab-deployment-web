# Lab Deployment Tool: User Guide

This guide is for Virtual Labs staff who use the Lab Deployment tool. It
explains what each page does and how to complete everyday tasks.

For how the application is built, see the
[Technical Guide](./technical-guide.md).

## Contents

1. [What the tool does](#1-what-the-tool-does)
2. [Signing in](#2-signing-in)
3. [Roles: who can do what](#3-roles-who-can-do-what)
4. [Finding your way around](#4-finding-your-way-around)
5. [Dashboard: Summary](#5-dashboard-summary)
6. [Dashboard: Labs and Experiments](#6-dashboard-labs-and-experiments)
7. [Onboard Lab and lab repositories (Admins)](#7-onboard-lab-and-lab-repositories-admins)
8. [Host New Lab](#8-host-new-lab)
9. [Rehost Lab](#9-rehost-lab)
10. [View Deploy Queue](#10-view-deploy-queue)
11. [Reports (Admins)](#11-reports-admins)
12. [Users (Admins)](#12-users-admins)
13. [Questions and problems](#13-questions-and-problems)

---

## 1. What the tool does

The Lab Deployment tool is where the Virtual Labs team:

- sees how many labs and experiments are hosted, by phase, institute, domain
  and financial year
- looks up any hosted lab and its lab descriptor (`lab-descriptor.json`)
- deploys one or more labs to the Virtual Labs website in one go, or reverts a
  lab to its previous version
- keeps the full history of every hosting
- creates new experiment and lab repositories on GitHub from forum requests (Onboard Lab, and step 1 of Host New Lab)
- manages who can use the tool and what they are allowed to do

## 2. Signing in

**You don't need to sign in to look at the Dashboard.** Anyone with the
tool's link sees **Summary** and **Labs and Experiments**, with the filters and
CSV download. Without signing in, nothing can be changed, a lab's experiment
list doesn't open, and the other pages are not shown.

To use everything else:

1. Choose **Sign in with GitHub** at the top right.
2. GitHub asks you to approve the tool the first time. Approve it.
3. You return to the tool, signed in. Your GitHub name and your role show at
   the top left of the page.

You get more than the public view only if an Admin has added your GitHub
username on the **Users** page. If you see **No access yet** after signing
in, ask an Admin to add you; **Sign out** on that page takes you back to the
public view.

To sign out, open the menu under your picture or initial at the top right and
choose **Logout**.

## 3. Roles: who can do what

Every user has one role. An Admin sets it on the Users page, and a change
takes effect straight away.

| What you can do | Not signed in | Viewer | Reporter | Deployer | Admin |
|---|:---:|:---:|:---:|:---:|:---:|
| See Summary and Labs and Experiments | ✓ | ✓ | ✓ | ✓ | ✓ |
| Open a lab's experiment list | | ✓ | ✓ | ✓ | ✓ |
| Help | short visitor guide | ✓ | ✓ | ✓ | ✓ |
| Edit a lab's **Reported date** | | | ✓ | | ✓ |
| Host New Lab, Rehost Lab, View Deploy Queue: add, deploy and revert labs; edit descriptors | | | | ✓ | ✓ |
| Onboard Lab (experiment repositories) and Host New Lab step 1 (lab repository) | | | | | ✓ |
| Reports: onboarding history and hosting history | | | | | ✓ |
| Add users, change roles, turn access off | | | | | ✓ |

Everyone starts on the Summary.

## 4. Finding your way around

The left menu lists the pages you can open. You only see the pages your role
allows.

- **Dashboard** (everyone): **Summary** and **Labs and Experiments**
- **Onboard Lab** (Admins): creates experiment repositories
- **Host New Lab** (Deployers and Admins)
- **Rehost Lab** (Deployers and Admins)
- **View Deploy Queue** (Deployers and Admins). The number beside it shows
  how many labs are waiting.
- **Reports** (Admins): **Onboarding History** and **Hosting History**
- **Admin** section (Admins only): **Users**
- **Help**: opens this guide. (Visitors who aren't signed in get a short
  guide to the two Dashboard pages instead.)

Dashboard and Reports are groups. Selecting a closed group opens
it and its first page; it then stays open, whatever else you open, until you
select it again to close it.

**Collapse menu** at the bottom of the menu shrinks it to icons, which leaves
more room for wide tables. Hover over an icon to see its name. On a narrow
screen the menu is always shown as icons.

While a deployment is running, the other pages are locked until it finishes,
and the menu shows **Deployment in progress**.

### Filters

On Summary, Labs and Experiments, Onboarding History and Hosting History, the
**Filters** panel sits in the left menu, under the page's group. (If the menu
is collapsed or the screen is narrow, the same filters show at the top of the
page instead.)

- The panel starts closed: select **Filters** to open or close it. When
  filters are set, the heading shows how many, with **Clear all**, and the
  number of rows shown stays visible even with the panel closed.
- Inside, each filter (Institute, Domain, and so on) also starts closed:
  select one to open it.
- If the open panel makes the menu taller than the screen, the menu scrolls;
  its items keep their size.

On the Dashboard pages:

- **Search labs**: text in the lab, repository, institute or domain name.
- **Institute**, **Domain** and **Phase**: tick one or more boxes. The number
  beside each option is how many labs it would show with the other filters
  you've set. Long lists show the first six; **+ N more** shows the rest, and
  each has its own search box. Select a heading to open or close it.
- The panel shows how many labs match, and **Clear all** resets everything.

The Dashboard filters are shared by both Dashboard pages: what you set on one
still applies on the other. Every figure and table follows them.

## 5. Dashboard: Summary

The Summary gives the overall picture of what is hosted.

At the top, the **totals**: labs hosted, experiments, institutes, domains,
and the date of the last hosting. Below them, four tabs:

- **Financial year wise**: labs and experiments developed in each
  financial year (April to March), counted by each lab's First Hosted Date.
  Labs without a recorded date are counted in a **not recorded yet** row, so
  the total always matches the number of hosted labs.
- **Phase wise**: one card per phase with its labs, experiments and share
  of all labs. A new phase (for example Phase 4) appears by itself.
- **Institute wise** and **Domain wise**: labs,
  experiments and labs per phase.

The page remembers the tab you last opened.

**Tip:** select a phase card, or a row in the institute or domain table, to
open Labs and Experiments filtered to it.

## 6. Dashboard: Labs and Experiments

This page lists every hosted lab, following the filters.

- The **Hosted labs** table: S. No, Lab, Institute, Domain, Phase,
  Experiments, First hosted, Last updated, Reported date and Version.
  - Select a column heading to sort by it.
  - Select a lab's name to open the lab's website.
  - Select a version to see that release on GitHub.
- **Download CSV** saves the rows currently shown (after filters) as a CSV
  file you can open in Excel or Google Sheets.

### Seeing a lab's experiments

Signed in, select the number in a lab's **Experiments** column. The page lists the
experiments deployed in that lab. Use **← Back to Labs and Experiments** to
return; your filters are kept.

### Editing the Reported date (Reporters and Admins)

Each lab has one Reported date.

1. Select the pencil next to the date.
2. Pick a date (it can't be in the future), or clear it.
3. Save. The new date shows at once.

The tool records who changed the date and when. Note that the starting
Reported dates were placeholder values; Reporters should correct them.

## 7. Onboard Lab and lab repositories (Admins)

These make new repositories in the `virtual-labs` GitHub organization, before
a lab is hosted:

- **Onboard Lab** in the menu opens **Experiment repositories** (7.1).
- A **lab repository** (7.2) is created in step 1 of **Host New Lab**.

Each person can create up to 30 repositories an hour, and everyone together
up to 60. The page shows how many you have left and, at the limit, when you
can create the next one.

The tool never deletes or changes existing repositories, never posts comments
on GitHub, and never sets custom domains.

### 7.1 Experiment repositories (Onboard Lab)

Use this when a forum request (an issue in `engineers-forum`) asks for new
experiment repositories.

1. Fill in the form:
   - **Issue link** (required): the forum request
   - **Institute**
   - **Lab Name** (required)
   - **Topics**: comma separated, for example `iitk, phase-4`. All
     repositories in the list get the same topics.
   - **Primary GitHub handle** and **Secondary handle(s)**: the developers
     who will get write access
   - **Experiment names**: one per line, up to 20. Numbering at the start of
     a line (`1.`, `2)`, `IV.`, bullets) is removed by itself.
2. Choose **Check the list**. The page shows the repository name for each
   experiment and flags:
   - names repeated within the list
   - names that already exist on GitHub
   - problems with the handles

   You can edit a suggested short name before creating (up to three words).
3. Choose **Create N repositories**. Repositories are created one at a time, and each row
   shows its result.

**What each repository gets:**

- the name `exp-<short-name>-<institute>`, for example
  `exp-stepper-motor-iitk`. DLBG repositories end in `-dei`.
- created from the experiment template, public
- branches `main`, `testing` and `dev`
- the description `This experiment belongs to <Lab Name> . Full Name:
  <Experiment Name>`
- the topics you entered
- write access for every handle you listed (never admin)
- the website link `https://virtual-labs.github.io/<repository>/`

**GitHub Pages:** the website is published from the `gh-pages` branch, which
GitHub Actions creates the first time the template's workflow runs. If the
branch is ready when the repository is created, Pages is switched on straight
away. Otherwise, it waits in the **Waiting for GitHub Pages** table under the form
on Onboard Lab. A few minutes later, choose **Set up Pages** on its row, or
**Set up Pages for N waiting** for all of them. If the branch isn't there yet,
the row says so; try again later. Once Pages is set up, the repository leaves
this table and is listed in **Reports › Onboarding History** (with every other
repository created).

**Draft comment for the issue:** after a list is created, the page shows a
draft comment with the experiment names and repository links. You can edit
it. **Copy and open the issue** copies the draft and opens the issue. Paste it
into the comment box, check it, and post it yourself.

**Start a new list** clears the form.

### 7.2 Lab repository (Host New Lab, step 1)

Use this when a lab hosting request issue asks for a lab repository.

1. Paste the issue link and choose **Read the issue**. The tool fills in the
   form from the issue:
   - Lab Name and Phase
   - Broad Area, suggested from the discipline
   - Introduction and Objective
   - Course alignment and Target audience (UG and PG)
   - the experiments table: name, repository and tag
2. Check the suggested **repository name** (`lab-<short-name>-<institute>`)
   and **base address** (`<initials>-<institute>.vlabs.ac.in`). You can edit
   both, and any other field.
3. Choose **Check**. The tool confirms that:
   - every experiment repository exists and has the tag listed
   - the repository name is free
   - the base address is not already used by another lab

   Any problem blocks creation. If you change the form after checking,
   choose **Check again**. The page also shows the exact `lab-descriptor.json` that will be
   written.
4. Choose **Create lab repository**. The tool creates the repository (public,
   `main` branch only) and writes `lab-descriptor.json` into it.

Lab repositories get no developer access, topics, website link, Pages or
comment draft; the comment follows after hosting. Host the lab afterwards in
the usual way, through **Host New Lab**.

## 8. Host New Lab

Deployers and Admins. Use this for a lab that has never been hosted. It has
two steps.

**Step 1: Lab repository** (Admins). The lab repository form (section 7.2):
create the lab's repository from its hosting
request issue. If the lab repository is already created, select **Next** to
go on to step 2. Deployers start on step 2; if the repository doesn't exist
yet, ask an Admin to create it.

**Step 2: Host the lab.** You can go back to step 1 with the step buttons at
the top.

1. Paste the lab's GitHub repository link (for example
   `https://github.com/virtual-labs/lab-...`) and choose **Load**.
2. The tool reads the lab's `lab-descriptor.json` and shows the lab name,
   institute, discipline, lab address, repository and descriptor. Check them.
3. Choose **Add lab**. (If the lab is already in the tool, its details are
   updated.)
4. Choose **Add to deploy queue** and fill in the hosting request details
   (see [View Deploy Queue](#10-view-deploy-queue)). Then deploy it from the queue.

**Host another lab** clears the page.

## 9. Rehost Lab

Deployers and Admins. Use this to deploy a hosted lab's latest content, or to
revert it to its previous version. Open **Rehost Lab**.

1. Type part of a lab name (or its repository, institute or discipline) and
   choose **Search**.
2. Select a lab in the results. Its lab descriptor opens on the right.
3. Choose **Add to deploy** on the lab and fill in the hosting request
   details (see [View Deploy Queue](#10-view-deploy-queue)).

The descriptor panel:

- shows **Valid Descriptor** (green) or **Invalid Descriptor** (red). The
  descriptor is checked against the official Virtual Labs descriptor schema,
  and any errors are listed.
- can be edited. Choose **Save** to commit the change to
  `lab-descriptor.json` in the lab's GitHub repository (on its default
  branch).

**Tip:** fix every error before saving; a lab with an invalid descriptor may
fail to deploy.

Host New Lab and Rehost Lab have a **View Deploy Queue** button at the top
right, with the number of labs waiting.

## 10. View Deploy Queue

Deployers and Admins can deploy several labs at once. Open **View Deploy
Queue** in the menu, or the button of the same name on Host New Lab and
Rehost Lab. The number
beside it shows how many labs are waiting.

### Step 1: add labs to the queue

1. From **Host New Lab** (**Add to deploy queue**) or **Rehost Lab**
   (**Add to deploy**), add the lab.
2. Fill in the hosting request details:
   - **Hosting Request URL**: the link to the request: the forum issue, or a
     comment on it (a link ending `#issuecomment-…`)
   - **Requester GitHub handle**: filled in from the link: the person who
     wrote the comment, or who opened the issue. Change it if someone else
     should be tagged.
   - **Requester Name** (filled in from their GitHub profile if empty)
   - **Request Date**
   - **Remarks** (optional)
3. Choose **Add to deploy**. Repeat for each lab.

### Step 2: check the queue

Open **View Deploy Queue**. Each row shows the lab, its repository and descriptor,
the **Existing tag** (version now live) and the **New tag** it will get, and
the hosting request details.

For each lab:

- choose the **Workflow**: the GitHub Actions workflow that builds and
  publishes the lab (for example the production deployment for Phase 3 labs,
  or a testing deployment)
- tick **Revert to Previous** only if you want to roll the lab back to its
  previous version instead of deploying the latest content
- remove a lab you added by mistake with the red **X** at the start of its
  row; the **X** in the heading empties the whole queue

### Step 3: deploy

Choose **Deploy N labs** at the top right. All labs in the queue start
together. The **Status** and **Conclusion** columns update by themselves:

| Status | Meaning |
|---|---|
| Waiting / Started | the request was sent to GitHub |
| Queued / In progress | GitHub Actions is building the lab |
| Reverting | (revert only) the lab is being moved back to its previous version |
| Adding tag | the build worked; the new version tag is being created |
| Adding analytics | the hosting is being recorded in the tool |
| Done | finished: the lab is live and recorded |
| Failed | something went wrong; see the Conclusion column |

When a normal deployment succeeds, the tool creates the next version tag (for
example `v1.0.4` after `v1.0.3`) and records the hosting in Hosting History. A
revert records the hosting without a new tag.

**Note:** a revert moves the lab's default branch back to the commit of the
previous tag. Any changes made after that tag are no longer on the branch.
Only revert when you are sure.

**Tip:** stay on the page until every lab shows Done or Failed. If a lab
fails, open its repository's **Actions** tab on GitHub to see why, fix the
problem, and deploy it again.

### Step 4: tell the requester

When a lab shows Done, **Messages for the hosting requests** appears at the
top of the queue with a message for it, tagging the requester's GitHub
handle:

| The lab | Message |
|---|---|
| Never hosted before | `@handle The lab is hosted successfully.` then `URL: <the lab's address>` and `Please check and approve.` |
| Hosted before | `@handle The lab is rehosted successfully.` |
| Reverted (Revert to Previous ticked) | `@handle The lab is reverted to the previous version.` |

"Hosted before" comes from the tool's own hosting records, so it doesn't
matter whether you added the lab from Host New Lab or Rehost Lab.

You can edit the message. **Copy and open the issue** copies it and opens the
hosting request link (the comment, if you gave a comment link); paste it in
the comment box, check it, and post it. The tool never posts it for you.
Failed labs get no message. The messages stay until you leave or reload the
page, or remove the lab from the queue.

## 11. Reports (Admins)

Select **Reports** in the menu; it has two pages.

### 11.1 Onboarding History

The bottom of the page lists every request: when, who, the issue, the
repository, the experiment or lab, the developers, the status and Pages.
Failed attempts are listed too, with the reason.

**Filters** (in the left menu): search (repository, experiment, lab, issue or
developer); **Type** (experiment or lab repository), **Institute**,
**Status**, **GitHub Pages** (set up, waiting, not applicable) and **Requested
by**, with counts; and **Requested on**, a From and To date.

### 11.2 Hosting History

The full history of hostings, newest first.

- **Totals** at the top summarise the hostings shown.
- **Filters** (in the left menu, see [Filters](#filters)):
  - **Search labs**: text in the lab, institute, remarks, requester and other
    text columns
  - **Institute**, **Phase**, **Status** and **Hosted by**: tick one or more
    boxes, with counts
  - **Date**: pick which date (Request Date or Hosting Date), then From and
    To
  - **Experiments**: a minimum and maximum number
- Select a column heading to sort.

## 12. Users (Admins)

The Users page controls who can sign in.

- **Add a user**: enter their GitHub username, pick a role, and choose **Add
  user**.
- **Change a role**: pick a new role in the user's row.
- **Turn off / Turn on**: blocks or restores sign-in without deleting the
  user.
- **Remove**: deletes the user from the tool.

The table shows when each user was added, who added them, and when they were
last seen. The tool always keeps at least one active Admin, and you can't
remove or turn off your own account.

## 13. Questions and problems

**"No access yet" after signing in.** Your GitHub username isn't on
the Users page, or your access was turned off. Ask an Admin. You can still
see the Dashboard without signing in.

**I can't see a page or button.** Your role doesn't include it; see
[Roles](#3-roles-who-can-do-what).

**Pages are locked.** A deployment is running. Wait until every lab in the
deploy queue shows Done or Failed.

**A deployment failed.** Check the Conclusion column, then the lab
repository's **Actions** tab on GitHub. Common causes are an invalid
descriptor or a failing workflow.

**A new experiment repository's website doesn't work.** The template's
workflow may not have run yet. Wait a few minutes and choose **Set up Pages**.
If `gh-pages` never appears, make a small change on the repository's
`testing` branch (for example, edit the README on GitHub) so the workflow runs,
then choose **Set up Pages**.

**Onboard Lab says the limit is reached.** The page shows when you can
create the next repository.

**The numbers look wrong.** Check whether a filter is set; the Filters panel
shows how many labs are included, and **Clear all** resets them.
