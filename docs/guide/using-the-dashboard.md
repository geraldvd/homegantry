# Using the Dashboard

Everything on this page works without configuration, also on a read-only dashboard.

![Dashboard grouped by category](/m4-group-category.png)

## Search

Type in the search box at the top, or press <kbd>/</kbd> from anywhere on the page to jump into it.

- Search looks at the **name**, **description**, **category**, **stack** and **URL host** (for example `nas.example`
  or `192.168.1.100`) of each service. Case and accents are ignored: `mediatheque` finds "Médiathèque".
- With several words, every word must match somewhere.
- Results are one list, best first: services whose **name starts with** the query, then services whose name contains
  it, then matches in other fields. Ties follow the sort order, then the name.
- <kbd>Enter</kbd> opens the first result in a new tab, <kbd>↓</kbd> moves to the results, <kbd>Esc</kbd> clears the
  search and leaves the box.
- The query is kept in the address bar (`?q=jellyfin`), so you can bookmark a search.
- Hidden services are never searched. Stopped containers are only searched while **Show Stopped Containers** is on; if
  a stopped container would have matched, the "no results" message says so.

![Search results for "media"](/m4-search.png)

## Keyboard shortcuts

Press <kbd>?</kbd> (or click **Keyboard shortcuts** in the footer) for this overview.

| Key                            | Action                                                        |
| ------------------------------ | ------------------------------------------------------------- |
| <kbd>/</kbd>                   | Search                                                        |
| <kbd>Esc</kbd>                 | Clear the search, or close a dialog or the settings           |
| <kbd>Enter</kbd>               | Open the first result (in the search box) or the focused card |
| <kbd>←</kbd> <kbd>→</kbd>      | Previous / next service, in reading order across groups       |
| <kbd>↑</kbd> <kbd>↓</kbd>      | Service above / below in the grid                             |
| <kbd>Home</kbd> <kbd>End</kbd> | First / last service                                          |
| <kbd>e</kbd>                   | Edit the focused service (only when editing is unlocked)      |
| <kbd>?</kbd>                   | Show the shortcut overview                                    |

Shortcuts never fire while you type in a field. <kbd>Tab</kbd> also works as usual: the focused card has a visible
ring, dialogs and the settings drawer keep focus inside until you close them, and focus returns to where you were.

![A card focused with the keyboard](/m4-keyboard-focus.png)

When you hide a service (the eye button on its card, or **Hidden** in the edit dialog), focus moves to the next card,
or to the previous one if it was the last.

## Helpers

A database, a cache, a dump or backup sidecar or the many containers of an app such as Nextcloud All-in-One are not
cards of their own: they are **helpers** of the app's card. The card shows **+N helpers**; click it to list each helper
with its status (**Running**, **Stopped**, **Restarting**, **Unhealthy**, or **Finished** for a one-shot job that
exited without an error). A helper with its own interface, like the Nextcloud AIO master container, links to it.

A helper with its own Traefik route has its own [exposure badge](/guide/traefik#exposure-badges) in that list. When a
helper is less protected than its app, for example a public admin page of an app behind a login, the card itself says so
next to its own badge: **Helper: Public**. The tooltip names the helper.

If a helper is stopped, restarting or unhealthy, the **+N helpers** button turns amber with a warning sign. The app's
own status does not change: a running Nextcloud with a stopped Redis is still **Up**, with the warning next to it.
Helpers are not health-checked.

When you hide an app, its helpers are hidden with it. They come back when you show the app again. To keep one on the
dashboard, set its card to _Always its own card_ (below); a database or cache you also have to show once, under **Hidden
services** in the settings.

With `HOMEGANTRY_SHOW_STOPPED=false` a stopped app card is left out together with its helpers, even the ones that are
still running (a worker or a database). Turn stopped containers on, or give the helper a card of its own (below), to
keep it on the dashboard.

![A Nextcloud card with its helpers expanded](/m7-helpers.png)

![A card whose dump sidecar has stopped: the helpers button shows a warning](/m7-helper-warning.png)

To change what is folded, unlock editing and open the edit dialog:

- **Card**: _Automatic_ (the [rules](/guide/knowledge-base#helper-containers)), _Always its own card_, or
  _Helper of …_ any other card.
- **Helpers** (on an app's card): **Detach** gives that helper its own card again.

The same works with the `homegantry.partof` [label](/guide/docker-labels#helper-containers). To see every container as
a card of its own, turn on **Show helpers as separate cards** in the settings.

## Your own apps (the Other group)

Containers HomeGantry does not recognise land in **Other**, with a letter avatar. One line at the top of the group
says how to fix that: give the container a name, icon and category with the `homegantry.name`, `homegantry.icon`
and `homegantry.category` [labels](/guide/docker-labels), or in the edit dialog. If it is a public image, add it to
the [knowledge base](/guide/knowledge-base#add-a-service-to-the-knowledge-base) for everyone.

## Editing a service

With editing unlocked, the pencil on a card (or <kbd>e</kbd>) opens the edit dialog. Only the fields you change are
stored as an override; the rest keep following what HomeGantry detects, so a later label or Knowledge Base change still
shows up. Clear a field to go back to its auto-detected value. **Revert to auto-detected** removes the whole override.

Edits belong to the service, not to one container: they are kept when the container is recreated, for example by an
image update. A Compose container is known by its project and service name, any other container by its name. With
another project or service name it is a new service, and it is visible until you hide it again.

## Hidden services

**Hidden services** in the settings (editing must be unlocked) lists every service that is hidden, by you or by default
like a database without an app. **Show** brings its card back. Visitors never get this list. Not in it are:

- stopped containers, unless stopped containers are shown;
- services of a stack that is hidden: show the stack first;
- containers left out with a [label](/guide/docker-labels#hiding-containers).

Of a scaled Compose service each container has its own card. When one is hidden, containers of that service with a
higher number are hidden too, until you show them. So a hidden service stays hidden when you scale it up, and hiding
the first of several hides the others as well. When only one container is left, an edit counts for the whole service,
whatever its number: show it, and the container that comes back beside it is visible too.

Two containers with the same Compose project, service and number, such as a copy made by hand, share one edit: showing one
shows both.

## Grouping

Choose **Group by** in the settings drawer (editing must be unlocked; the choice is stored with the other dashboard
settings, so every viewer sees the same grouping):

| Group by               | Groups                                                                                         |
| ---------------------- | ---------------------------------------------------------------------------------------------- |
| **Category** (default) | The service category. Empty (the default for manual services) and `Other` go to **Other**.     |
| **Stack**              | The Docker Compose project (its display name if you set one). Services without a stack: Other. |
| **Host**               | The host name of the service URL, without port. Services without a link: **Other**.            |

Groups are sorted by name (numbers in numeric order, so `192.168.1.20` comes before `192.168.1.100`), and **Other** is
always last. Inside a group, services keep their sort order, then name.

Click a group heading to collapse it. Which groups are collapsed is remembered in your browser only (`localStorage`);
it is not sent to the server and does not affect other viewers.

## Status on a card

Each card shows **one** status:

| Status          | Meaning                                                                                        |
| --------------- | ---------------------------------------------------------------------------------------------- |
| **Up**          | The [health check](/guide/health-checks) got an answer below HTTP 500                          |
| **Down**        | The health check failed. For a container the tooltip says that the container itself is running |
| **TLS error**   | The certificate could not be verified                                                          |
| **Not checked** | The check gave no usable result                                                                |
| **Running**     | The container runs, but there is no health result (checks off or not run yet)                  |
| **Stopped**     | The container is not running                                                                   |

Traefik and manual services without a health result show no status. The tooltip shows the details and when the
service was last checked; that time is refreshed at least every 30 seconds while checks run. **Show Status** in the
settings hides the status.

## Phones and tablets

The dashboard works from 360 px wide: one column on phones, the search box on its own row, buttons and controls at
least 44 px tall, and the settings and dialogs full-screen. Text fields use 16 px text on phones and tablets, so iOS
does not zoom in when you tap one. On touch screens the edit buttons of a card are always
visible (there is no hover).

<p>
  <img src="/m4-phone.png" alt="Dashboard on a 360 px phone" width="240" />
  <img src="/m4-tablet.png" alt="Dashboard on an 820 px tablet" width="340" />
  <img src="/m4-phone-settings.png" alt="The settings drawer on a 360 px phone" width="240" />
</p>
