# Control laptop setup

Run these on the **work laptop**. Install Docker Desktop, Git and Python 3 first.
Connect all machines to the booth LAN. No file sharing or Remote Login is needed.

## First checkout

```bash
git clone https://github.com/temporalio/reinvent-2026-demos.git "$HOME/reinvent-2026-demos"
cd "$HOME/reinvent-2026-demos"
```

For an existing checkout, open Terminal in that repo.

## Set this machine's role

```bash
cat > .env <<'ENV'
ROLE=control
ENV
```

## Start the controller

```bash
git switch main
git pull --ff-only
./scripts/local.sh
open http://localhost:15102/config
```

Startup prints the LAN IP to use on the booths. The admin page is localhost-only.

## Pair the booth you are setting up now

For booth 3:

```bash
./scripts/local.sh pair --station 3
```

Read the printed one-time code to the person running the booth's fetch command.
The six-digit code looks like `123-456`. It expires in two minutes, allows at most
five attempts, and works once. Repeat for stations 1, 2 and 4
when each is ready. No file needs copying.

## Unlock restart and online/offline controls

```bash
cat tmp/station-pairing/operator.key
```

Enter that key in **Station supervisor** on this laptop's admin page. Keep it here.

## Adjust booth displays

Open `http://localhost:15102/config`, unlock controls and select a station.
Resize/move controls preview on that booth. **Save settings** keeps the change;
**Discard draft** restores it. **Save control iframe defaults** also stores a
preset that booths can load and cache locally.

## Enable Agentic SDLC once for the event

Use the existing sandbox on the trusted control laptop. There is one shared
repository for all four stations; do not create another account or repository.

```bash
gh auth login --hostname github.com --web --git-protocol https
gh auth status
gh repo view temporal-aws-reinvent-2026/reinvent-sdlc-sandbox --web
gh run list --repo temporal-aws-reinvent-2026/reinvent-sdlc-sandbox --limit 10
```

For staff approvals, sign in as `iandouglas`: that is the required reviewer
currently configured on `plan-approval`, `merge-approval`, and `production`.
Open the pending run in GitHub Actions, choose **Review deployments**, and approve
the requested environment. The runtime PAT uses the temporary sandbox account;
it is a separate credential from your staff browser login.

Finish the [GitHub/worker checklist](AGENTIC-SDLC-GITHUB.md) on a trusted laptop:
install the sandbox token in Fieldkit, connect and activate its signed webhook,
and rehearse all scenarios before removing the launch gate. The four booths share
that backend; they need no GitHub login, PAT, provider key or webhook forwarder.

## Restart services or check them

```bash
./scripts/local.sh
./scripts/local.sh status
./scripts/local.sh logs control-hub
```

Keep the controller's Docker data volume. It stores settings and pairing credentials.
Booths retain their last settings when this laptop leaves the LAN.

[Booth commands](booth-setup.md) · [How it works](STATION-SUPERVISOR.md)

### Demo usage history

Unlock Mission control at `http://localhost:15102/config` and open **Demo usage ·
all time**. It shows demo-open totals across all booths and each station's count,
including repeat visits. These are opens, not completed interactions or unique
visitors. Opening a blocked demo does not count. Recording starts after each
Mini installs this update; earlier usage cannot be reconstructed reliably.

Each Mini saves pending receipts to its supervisor support directory, independent
of internet access. Signed station polls send up to ten receipts at a time to the
laptop. The laptop deduplicates retries and acknowledges only durable receipts;
only that acknowledgement removes a Mini's pending copy. Browser storage holds
receipts until the native supervisor confirms its disk copy. Clearing browser
storage before that confirmation can lose pending opens. The normal managed
station URL is required; direct hosted pages are not counted.

The laptop keeps these files in `~/riv/demo-usage/`, outside Git and Docker's
container filesystem:

- `demo-usage.sqlite3`: permanent receipts, with no automatic expiry.
- `demo-usage.csv`: totals by demo and station, updated automatically.
- `demo-opens.csv`: individual opens with UTC opening and receipt timestamps.

You can open either CSV after re:Invent without starting Docker or connecting to
the booths. Copy the entire folder for a backup while the control hub is stopped,
or copy the CSV files at any time. The admin screen also offers a CSV download.
Keep this folder when removing Docker volumes or uninstalling the demo stack.
No attendee names, emails, photos, tokens, or IP addresses are recorded here.
