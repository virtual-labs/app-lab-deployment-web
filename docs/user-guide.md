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
7. [Lab Search and lab descriptors](#7-lab-search-and-lab-descriptors)
8. [Adding a new lab](#8-adding-a-new-lab)
9. [Deploying labs](#9-deploying-labs)
10. [Hosting Info](#10-hosting-info)
11. [Create Repo (Admins)](#11-create-repo-admins)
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
- creates new experiment and lab repositories on GitHub from forum requests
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
| Search labs and read lab descriptors | | ✓ | ✓ | ✓ | ✓ |
| See Hosting Info | | ✓ | ✓ | ✓ | ✓ |
| Edit a lab's **Reported date** | | | ✓ | | ✓ |
| Edit and save lab descriptors | | | | ✓ | ✓ |
| Add labs, deploy labs, revert labs | | | | ✓ | ✓ |
| Create experiment and lab repositories | | | | | ✓ |
| Add users, change roles, turn access off | | | | | ✓ |

After signing in, Viewers and Reporters start on the Summary; Deployers and
Admins start on Lab Search.

## 4. Finding your way around

The left menu lists the pages you can open. You only see the pages your role
allows.

- **Dashboard**: select it to show or hide its two pages:
  - **Summary**
  - **Labs and Experiments**
- **Lab Search**
- **Deploy List** (Deployers and Admins). The number beside it shows how many
  labs are waiting in the list.
- **Hosting Info**
- **Create Repo** (Admins)
- **Admin** section (Admins only): **Users**

**Collapse menu** at the bottom of the menu shrinks it to icons, which leaves
more room for wide tables. Hover over an icon to see its name. On a narrow
screen the menu is always shown as icons.

While a deployment is running, the other pages are locked until it finishes,
and the menu shows **Deployment in progress**.

### Dashboard filters

On Summary and Labs and Experiments, the **Filters** panel sits in the left
menu, under the Dashboard pages. (If the menu is collapsed, the Dashboard
items are closed, or the screen is narrow, the same filters show at the top of
the page instead.)

- **Search labs**: text in the lab, repository, institute or domain name.
- **Institute**, **Domain** and **Phase**: tick one or more boxes. The number
  beside each option is how many labs it would show with the other filters
  you've set. Long lists show the first six; **+ N more** shows the rest, and
  each has its own search box. Select a heading to open or close it.
- The panel shows how many labs match, and **Clear all** resets everything.

The filters are shared by both pages: what you set on one still applies on
the other. Every figure and table follows them.

## 5. Dashboard: Summary

The Summary gives the overall picture of what is hosted.

At the top, the **totals**: labs hosted, experiments, institutes, domains,
and the date of the last hosting. Below them, four tabs:

- **Financial Year wise summary**: labs and experiments developed in each
  financial year (April to March), counted by each lab's First Hosted Date.
  Labs without a recorded date are counted in a **not recorded yet** row, so
  the total always matches the number of hosted labs.
- **Labs by phase**: one card per phase with its labs, experiments and share
  of all labs. A new phase (for example Phase 4) appears by itself.
- **Institute-wise hosted summary** and **Domain-wise hosted summary**: labs,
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

## 7. Lab Search and lab descriptors

1. Open **Lab Search**.
2. Type part of a lab name and choose **Search**.
3. Select a lab in the results. Its lab descriptor opens on the right.

The descriptor panel:

- shows **Valid Descriptor** (green) or **Invalid Descriptor** (red). The
  descriptor is checked against the official Virtual Labs descriptor schema,
  and any errors are listed.
- for **Viewers and Reporters**, is read-only.
- for **Deployers and Admins**, can be edited. Choose **Save** to commit the
  change to `lab-descriptor.json` in the lab's GitHub repository (on its
  default branch).

**Tip:** fix every error before saving; a lab with an invalid descriptor may
fail to deploy.

## 8. Adding a new lab

Deployers and Admins can add a lab that is not yet in the tool.

1. Choose **Add lab** at the top right.
2. Paste the lab's GitHub repository link (for example
   `https://github.com/virtual-labs/lab-...`) and choose **Load**.
3. The tool reads the lab's descriptor and fills in the institute, lab name,
   lab link, discipline and descriptor link. Check them.
4. Choose **Add**. If the lab already exists, its details are updated instead.

The lab then appears in Lab Search and can be deployed.

## 9. Deploying labs

Deployers and Admins can deploy several labs at once.

### Step 1: add labs to the Deploy List

1. In **Lab Search**, find the lab and choose **Add to deploy**.
2. Fill in the hosting request details:
   - **Hosting Request URL**: the link to the request (for example the forum
     issue)
   - **Requester Name**
   - **Request Date**
   - **Remarks** (optional)
3. Choose **Add to deploy**. Repeat for each lab.

### Step 2: check the Deploy List

Open **Deploy List**. Each row shows the lab, its repository and descriptor,
the **Existing tag** (version now live) and the **New tag** it will get, and
the hosting request details.

For each lab:

- choose the **Workflow**: the GitHub Actions workflow that builds and
  publishes the lab (for example the production deployment for Phase 3 labs,
  or a testing deployment)
- tick **Revert to Previous** only if you want to roll the lab back to its
  previous version instead of deploying the latest content
- remove a lab you added by mistake with the red **X** at the start of its
  row; the **X** in the heading empties the whole list

### Step 3: deploy

Choose **Deploy** at the top of the page. All labs in the list start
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
example `v1.0.4` after `v1.0.3`) and records the hosting in Hosting Info. A
revert records the hosting without a new tag.

**Note:** a revert moves the lab's default branch back to the commit of the
previous tag. Any changes made after that tag are no longer on the branch.
Only revert when you are sure.

**Tip:** stay on the page until every lab shows Done or Failed. If a lab
fails, open its repository's **Actions** tab on GitHub to see why, fix the
problem, and deploy it again.

## 10. Hosting Info

Hosting Info is the full history of hostings, newest first.

- **Totals** at the top summarise the hostings shown.
- **Filters**:
  - **Date**: pick a date column, then a From and To date
  - **Experiments**: a minimum and maximum number
  - **Search**: text in all columns or in one column (lab, institute,
    requester, and so on)
- Select a column heading to sort.

## 11. Create Repo (Admins)

Create Repo makes new repositories in the `virtual-labs` GitHub organization.
The page offers two options: **Experiment repositories** and **Lab
repository**.

Each person can create up to 30 repositories an hour, and everyone together
up to 60. The page shows how many you have left and, at the limit, when you
can create the next one.

The tool never deletes or changes existing repositories, never posts comments
on GitHub, and never sets custom domains.

### 11.1 Experiment repositories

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
away. Otherwise, a few minutes later choose **Set up Pages** on the
repository's row in the history, or **Set up Pages for N waiting** for all of
them.

**Draft comment for the issue:** after a list is created, the page shows a
draft comment with the experiment names and repository links. You can edit
it. **Copy and open the issue** copies the draft and opens the issue. Paste it
into the comment box, check it, and post it yourself.

**Start a new list** clears the form.

### 11.2 Lab repository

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
the usual way, through the Deploy List.

### 11.3 History

The bottom of the page lists every request: when, who, the issue, the
repository, the experiment or lab, the developers, the status and Pages.
Failed attempts are listed too, with the reason.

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
Deploy List shows Done or Failed.

**A deployment failed.** Check the Conclusion column, then the lab
repository's **Actions** tab on GitHub. Common causes are an invalid
descriptor or a failing workflow.

**A new experiment repository's website doesn't work.** The template's
workflow may not have run yet. Wait a few minutes and choose **Set up Pages**.
If `gh-pages` never appears, make a small change on the repository's
`testing` branch (for example, edit the README on GitHub) so the workflow runs,
then choose **Set up Pages**.

**Create Repo says the limit is reached.** The page shows when you can
create the next repository.

**The numbers look wrong.** Check whether a filter is set; the Filters panel
shows how many labs are included, and **Clear all** resets them.
